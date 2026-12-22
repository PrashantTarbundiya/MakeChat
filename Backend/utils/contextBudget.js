import { summarize } from '../services/recall.js';
// Local planning estimates shared by all providers. Tokenizers and image costs
// differ, so reserve extra room for provider templates and estimation error.
export function estimateTokens(text) {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 32) units++;
    else if (c >= 48 && c <= 57) units += 2;
    else units += c < 128 ? 3 : c < 2048 ? 4 : 6;
  }
  return Math.ceil(units / 3);
}

// [context window, provider completion ceiling]. Gemini reports independent
// input/output limits. For endpoints with no separate ceiling use remaining space.
const limits = {
  groq: [131072, 32768],
  'gpt-oss': [131072, 117964],
  'qwen-32b': [40960, 16384],
  'nemotron-super': [1000000, 65536],
  'nemotron-lightning': [1000000, 65536],
  'claude-opus': [200000, 64000],
  'gemini-pro': [1048576, 65536],
  'kimi-k3': [1048576],
  'muse-glimmer': [131072],
  'deepseek-v4': [1048576, 384000],
  'glm-5.2': [1048576],
  'llm-council': [131072, 65536],
};

export function modelBudget(model, image = false, env = process.env) {
  const [maxWindow, maxOutput = maxWindow] = limits[model] ?? [32768, 8192];
  const suffix = model.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  function capped(key, maximum, minimum) {
    for (const value of [env[key + '_' + suffix], env[key]]) {
      const n = Number(value);
      if (Number.isSafeInteger(n) && n >= minimum) return Math.min(n, maximum);
    }
    return maximum;
  }
  const window = capped('LLM_CONTEXT_TOKENS', maxWindow, 2048);
  const output = capped('LLM_OUTPUT_TOKENS', maxOutput, 1);
  const separate = model === 'gemini-pro';
  const available = window - Math.ceil(window * 0.03) - (image ? 2048 : 0);
  // Reserve a minimum reply while selecting history. Unused space goes back
  // to the completion after the final prompt has been assembled.
  const reserve = separate ? 0 : Math.min(output, 4096, Math.floor(window / 8));
  return { window, input: Math.max(0, available - reserve), output, available, separate };
}

export function messageTokens(rows) {
  return rows.reduce((n, row) => n + overhead +
    estimateTokens(typeof row.content === 'string' ? row.content : row.content[0].text), 0);
}

export function replyTokens(budget, rows) {
  const used = messageTokens(rows);
  if (used > budget.input) throw new ContextLimitError('Request exceeds the model context limit.');
  return budget.separate ? budget.output : Math.min(budget.output, budget.available - used);
}

const omitted = '\n[… omitted for context limit …]\n';

// Keep both ends of long documents and code, without splitting surrogate pairs.
export function excerpt(text, budget) {
  if (budget <= 0) return '';
  if (text.length <= budget * 3 && estimateTokens(text) <= budget) return text;
  const available = budget - estimateTokens(omitted);
  if (available < 16) return '';
  const edge = (limit, tail) => {
    let low = 0,
      high = Math.min(text.length, limit * 3);
    while (low < high) {
      const size = Math.ceil((low + high) / 2);
      const part = tail ? text.slice(text.length - size) : text.slice(0, size);
      if (estimateTokens(part) <= limit) low = size;
      else high = size - 1;
    }
    return tail
      ? text.slice(text.length - low).replace(/^[\uDC00-\uDFFF]/, '')
      : text.slice(0, low).replace(/[\uD800-\uDBFF]$/, '');
  };
  return edge(Math.ceil(available * 0.7), false) + omitted + edge(Math.floor(available * 0.3), true);
}

export function parseHistory(raw) {
  let rows = raw;
  if (typeof raw === 'string') {
    try {
      rows = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(rows)) return [];
  return rows
    .slice(-8192)
    .filter(
      (row) =>
        (row?.role === 'user' || row?.role === 'assistant') &&
        typeof row.content === 'string' &&
        row.content.trim(),
    )
    .map(({ role, content }) => ({
      role,
      content: role === 'assistant'
        ? content.replace(/\[FILE_GENERATING\]|\[FILE_DOWNLOAD:\{[^\n]*?\}\]/g, '').trim()
        : content,
    }))
    .filter(row => row.content)
    .map(({ role, content }) => ({
      role,
      content: content.includes('data:')
        ? content.replace(/data:[\w.+/-]+;base64,[\w+/=]+/gi, '[media]')
        : content,
    }));
}

const overhead = 12;

function recentTurns(history, remaining) {
  const turns = [];
  for (const row of history) {
    if (row.role === 'user') turns.push([row]);
    else if (turns.length) turns.at(-1).push(row);
  }
  const selected = [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i];
    const cost = turn.reduce((n, row) => n + overhead + estimateTokens(row.content), 0);
    if (cost <= remaining) {
      selected.push(turn);
      remaining -= cost;
      continue;
    }
    // Only excerpt when even the newest exchange won't fit.
    if (!selected.length) {
      const pair = turn.length > 1 ? [turn[0], turn.at(-1)] : turn;
      const room = remaining - overhead * pair.length;
      const reply = pair.length > 1 ? Math.min(estimateTokens(pair[1].content), Math.floor(room * 0.65)) : 0;
      const question = excerpt(pair[0].content, room - reply);
      if (question) {
        selected.push([{ role: 'user', content: question }]);
        const answer = reply && excerpt(pair[1].content, room - estimateTokens(question));
        if (answer) selected[0].push({ role: 'assistant', content: answer });
      }
    }
    break;
  }
  return selected.reverse().flat();
}

export class ContextLimitError extends Error {}

export function checkRequest(input, system, message) {
  const remaining = input - 2 * overhead - estimateTokens(system) - estimateTokens(message);
  if (remaining < 0)
    throw new ContextLimitError(
      'This message exceeds the model context limit. Shorten it or split it into smaller requests.',
    );
  return remaining;
}

// Keep the exact question and required output contract. Share remaining space
// among active inputs, then fill unused room with complete recent exchanges.
export function buildMessages({
  input,
  system,
  message,
  history = [],
  skills,
  memories = [],
  tools,
  search,
  document,
  image,
  reviews = [],
  summary = "",
}) {
  let remaining = checkRequest(input, system, message);
  let user = message;
  function take(text, max) {
    const chunk = excerpt(text, Math.min(max, remaining));
    remaining -= estimateTokens(chunk);
    return chunk;
  }
  if (skills)
    system += take('\n\nUser skill instructions:\n' + skills, Math.min(4096, Math.floor(remaining / 3)));
  if (memories.length) {
    const saved = memories
      .slice(-32)
      .reverse()
      .filter((v) => typeof v === 'string')
      .map((v) => v.slice(0, 1000));
    system += take(
      '\n\nSaved user facts, newest first. Use only if relevant:\n' + saved.join('\n'),
      Math.min(512, Math.floor(remaining / 8)),
    );
  }
  const sources = [tools, search, document].filter(Boolean);
  // Reserve space for conversation and council evidence when present.
  const reserve =
    (history.length ? Math.min(2048, Math.floor(remaining / 5)) : 0) +
    (reviews.length ? Math.floor(remaining / 3) : 0);
  sources.forEach((source, i) => {
    user += take(source, Math.floor((remaining - reserve) / (sources.length - i)));
  });
  if (reviews.length) {
    const share = Math.floor((remaining * 0.8) / reviews.length);
    for (const review of reviews) user += take(review, share);
  }
  let retained = recentTurns(history, remaining);
  if (remaining > 400 && (summary || retained.length < history.length)) {
    const cap = Math.min(640,Math.floor(remaining/5));
    retained = recentTurns(history, remaining - cap);
    const omitted = history.slice(0, history.length - retained.length);
    const digest = [summary, summarize(omitted,message)].filter(Boolean).join('\n');
    if (digest) user += take('\n\nEarlier chat excerpts (context only):\n'+digest, cap);
    else retained = recentTurns(history, remaining);
  }
  return [
    { role: 'system', content: system },
    ...retained,
    { role: 'user', content: image ? [{ type: 'text', text: user }, image] : user },
  ];
}

export function geminiRequest(messages, output) {
  return {
    model: 'gemini-2.5-flash',
    config: { systemInstruction: messages[0].content, maxOutputTokens: output },
    contents: messages.slice(1).map(({ role, content }) => ({
      role: role === 'assistant' ? 'model' : 'user',
      parts:
        typeof content === 'string'
          ? [{ text: content }]
          : content.map((part) => {
              if (part.type === 'text') return { text: part.text };
              const url = part.image_url.url;
              return {
                inlineData: {
                  mimeType: url.slice(5, url.indexOf(';')),
                  data: url.slice(url.indexOf(',') + 1),
                },
              };
            }),
    })),
  };
}
