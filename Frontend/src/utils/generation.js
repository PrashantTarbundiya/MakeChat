const mediaModels = new Set(['bytez-image', 'bytez-video', 'bytez-audio', 'bytez-music', 'flux-tts']);

export function promptFor(text, requestedMode) {
  const tagged = text.match(/^\[(Search|Think|Canvas):\s*/);
  const content = tagged ? text.slice(tagged[0].length).replace(/\]$/, '') : text;
  let mode = requestedMode || tagged?.[1].toLowerCase();
  if (!mode) {
    if (/latest|current|news|today|recent|what is happening|update on|search for|find information/i.test(text)) mode = 'search';
    else if (/analyze|compare|explain deeply|think about|reasoning|why|how does|complex/i.test(text)) mode = 'think';
    else mode = 'normal';
  }
  const label = { search: 'Search', think: 'Think', canvas: 'Canvas' }[mode];
  return { content, mode, message: label ? `[${label}: ${content}]` : content };
}

export function modelHistory(messages) {
  return JSON.stringify(messages.map(({ role, content }) => ({ role, content })));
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
export function createGeneration(model, mode, messages) {
  const controller = new AbortController();
  const reply = createReply(model);
  const listeners = new Set();
  let snapshot = reply.snapshot();
  let timer;
  const publish = () => {
    timer = undefined;
    snapshot = reply.snapshot();
    listeners.forEach(listener => listener());
  };
  return {
    model, mode, messages, controller, phase: 'preparing',
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    push(event) {
      reply.push(event);
      if (listeners.size && timer === undefined) timer = setTimeout(publish, 50);
    },
    resume() {
      clearTimeout(timer);
      publish();
    },
    partial: () => reply.snapshot(),
    transition(next) {
      if (!transitions[this.phase]?.includes(next)) throw new Error(`Invalid transition ${this.phase} → ${next}`);
      this.phase = next;
      if (next === 'streaming') return;
      clearTimeout(timer);
      return reply.snapshot(true);
    }
  };
}

export function finishReply(run, outcome, previous) {
  const { content, thinking } = run.transition(outcome);
  if (outcome === 'failed' || (!content && !thinking)) return previous;
  const text = outcome === 'stopped' ? `${content} [Stopped]`.trim() : content;
  const versions = previous?.versions?.length ? previous.versions : previous ? [previous.content] : [];
  return {
    role: 'assistant', content: text, model: run.model, mode: run.mode,
    thinking: thinking || undefined, versions: [...versions, text], currentVersion: versions.length
  };
}
