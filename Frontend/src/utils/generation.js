import { generationKind, interruptedText } from './generationProgress.js';
const mediaModels = new Set(['bytez-image', 'bytez-video', 'bytez-audio', 'bytez-music', 'flux-tts']);

export function webSearchIssue(text, model) {
  if (mediaModels.has(model)) return 'Choose a text model to search the web.';
  if (!text.trim()) return 'Type a web search query before sending.';
  if (/(?:^|\s)[@/][\w-]+(?=\s|$)/.test(text)) return 'Turn off Web search to use apps or skills.';
}

export function promptFor(text, requestedMode, webSearch = false) {
  const tagged = text.match(/^\[(Search|Think|Canvas):\s*/);
  const content = tagged ? text.slice(tagged[0].length).replace(/\]$/, '') : text;
  let mode = webSearch ? 'search' : requestedMode || tagged?.[1].toLowerCase();
  if (!mode && /^\[(?:3D|Diagram|Map|File):/i.test(text)) mode = 'normal';
  if (!mode) {
    if (/\b(?:latest|current|news|today|recent|what is happening|update on|search for|find information|search (?:the )?(?:web|internet|online)|look up|weather|real[- ]time)\b/i.test(text)) mode = 'search';
    else if (/analyze|compare|explain deeply|think about|reasoning|why|how does|complex/i.test(text)) mode = 'think';
    else mode = 'normal';
  }
  const label = { search: 'Search', think: 'Think', canvas: 'Canvas' }[mode];
  return { content, mode, message: label ? `[${label}: ${content}]` : content };
}

// Transport cap only. The backend chooses complete turns for each provider.
// Keep the transcript and its edit versions untouched for saving and display.
export function modelHistory(messages, end = messages.length, onOmitted) {
  const rows = [];
  // Bound the multipart field in UTF-8 bytes. The server selects turns by model.
  const encoder = new TextEncoder();
  let remaining = 4 * 1024 * 1024 - 2;
  for (let i = end - 1; i >= 0 && rows.length < 8192; i--) {
    const { role, content } = messages[i];
    if (!['assistant', 'user'].includes(role) || typeof content !== 'string') continue;
    const text = content.includes('data:') ? content.replace(/data:[\w.+/-]+;base64,[\w+/=]+/gi, '[media]') : content;
    // Leave room for the question paired with a very long answer.
    let size = Math.min(remaining, text.length);
    let bytes;
    let row;
    do {
      const part = text.length > size
        ? text.slice(0, size / 2).replace(/[\uD800-\uDBFF]$/, '') + '\n[… omitted …]\n'
          + text.slice(text.length - Math.floor(size / 2)).replace(/^[\uDC00-\uDFFF]/, '')
        : text;
      row = JSON.stringify({ role, content: part });
      bytes = encoder.encode(row).length + 1;
      size = Math.floor(size / 2);
    } while (!rows.length && bytes > remaining - 1024 && size > 0);
    if (bytes > remaining) break;
    rows.push(row);
    remaining -= bytes;
  }
  if (onOmitted && rows.length < end) {
    const stop = end - rows.length;
    const selected = [];
    for(let i=stop-1; i>=0 && selected.length<8; i--) {
      const {role, content} = messages[i];
      if(role !== 'user' || typeof content !== 'string') continue;
      if (selected.length<2 || i===0 || /\b(must|prefer|decided|require|remember|deadline|goal)\b/i.test(content.slice(0,500))) selected.push(content.slice(0,180));
    }
    if(selected.length) onOmitted(selected.reverse().join('\n'));
  }
  return '[' + rows.reverse().join(',') + ']';
}

// Keep only a possible delimiter prefix between chunks. Never rescan prior output.
export function createReply(model) {
  let answer = '', reasoning = '', pending = '', inside = false;
  const blocks = [];
  function append(text) {
    if (inside) blocks[blocks.length - 1] += text;
    else answer += text;
  }
  return {
    push({ content, reasoning: delta }) {
      if (delta) reasoning += delta;
      if (!content) return;
      if (mediaModels.has(model) && content.startsWith('<div class="loader-box"')) return;
      if (mediaModels.has(model) && content.includes('media-container')) {
        answer = content;
        pending = '';
        inside = false;
        return;
      }
      let text = pending + content;
      while (text) {
        const marker = inside ? '</think>' : '<think>';
        const offset = text.indexOf(marker);
        if (offset === -1) {
          let tail = Math.min(marker.length - 1, text.length);
          while (tail && !text.endsWith(marker.slice(0, tail))) tail--;
          append(text.slice(0, text.length - tail));
          text = text.slice(text.length - tail);
          break;
        }
        append(text.slice(0, offset));
        inside = !inside;
        if (inside) blocks.push('');
        text = text.slice(offset + marker.length);
      }
      pending = text;
    },
    hasAnswer: () => /\S/.test(answer),
    snapshot(final = false) {
      if (final) {
        append(pending);
        pending = '';
      }
      const content = final ? answer.replace(/<\d+\/\d+>/g, '').trim() : answer;
      const thinking = [reasoning, ...blocks.map(block => block.trim())].filter(Boolean).join('\n\n');
      return { content, thinking };
    }
  };
}

// The server emits a JSON object per data line followed by a terminal [DONE].
export async function readEvents(body, onEvent) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        if (data) onEvent(JSON.parse(data));
      }
      if (done) throw new Error('Response interrupted before completion.');
    }
  } finally {
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

const transitions = {
  preparing: ['streaming', 'failed', 'stopped'],
  streaming: ['completed', 'failed', 'stopped']
};

// One instance per chat. Only the mounted live reply subscribes to token updates.
export function createGeneration(model, mode, messages, prompt = '') {
  const controller = new AbortController();
  const reply = createReply(model);
  const listeners = new Set();
  const startedAt = Date.now();
  let thinkingMs;
  let calls = [];
  let usage;
  let progress;
  let retryConnector = false;
  let snapshot = reply.snapshot();
  let timer;
  const publish = () => {
    timer = undefined;
    snapshot = { ...reply.snapshot(), usage, toolCalls:calls, progress, thinkingMs };
    listeners.forEach(listener => listener());
  };
  return {
    model, mode, messages, controller, startedAt, kind: generationKind(model, mode, prompt), phase: 'preparing',
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    push(event) {
      if (event.retryConnector === true) retryConnector = true;
      if (event.progress) progress = event.progress;
      if (event.contextUsage) usage = event.contextUsage;

      if (event.toolApprovalRequired) calls = [...calls, { ...event.toolApprovalRequired,status:'pending' }];
      if (event.toolCall) calls = [...calls, { ...event.toolCall,status:'running' }];
      if (event.toolResult) calls = [...calls.filter(c=>c.status!=='running'),event.toolResult];
      reply.push(event);
      if (thinkingMs === undefined && event.content && reply.hasAnswer()) {
        thinkingMs = Math.max(1, Date.now() - startedAt);
      }
      if (listeners.size && timer === undefined) timer = setTimeout(publish, 50);
    },
    resume() {
      clearTimeout(timer);
      publish();
    },
    partial() {
      const result = reply.snapshot();
      return { ...result, content: interruptedText(this.kind, result.content) };
    },
    transition(next) {
      if (!transitions[this.phase]?.includes(next)) throw new Error(`Invalid transition ${this.phase} → ${next}`);
      this.phase = next;
      if (next === 'streaming') return;
      clearTimeout(timer);
      return { ...reply.snapshot(true),usage,retryConnector,toolCalls:calls,thinkingMs:thinkingMs ?? Math.max(1,Date.now()-startedAt) };
    }
  };
}

export function finishReply(run, outcome, previous) {
  const { content, thinking, toolCalls, usage, thinkingMs, retryConnector } = run.transition(outcome);
  if (toolCalls.some(c=>c.status==='pending')) return {
    role:'assistant', model:run.model, mode:run.mode, content:'Waiting for approval', toolCalls
  };
  if (outcome === 'failed' || (!content && !thinking)) return previous;
  const text = outcome === 'stopped' ? `${interruptedText(run.kind,content)} [Stopped]`.trim() : content;
  const versions = previous?.versions?.length ? previous.versions : previous ? [previous.content] : [];
  return {
    role: 'assistant', content: text, model: usage?.model || run.model, mode: run.mode, ...(usage && {usage}),
    ...(retryConnector && outcome === 'completed' && !toolCalls.length && { retryConnector: true }),
    ...(toolCalls.length && {toolCalls}), thinking: thinking || undefined, ...(thinking && { thinkingMs }), versions: [...versions, text], currentVersion: versions.length
  };
}
