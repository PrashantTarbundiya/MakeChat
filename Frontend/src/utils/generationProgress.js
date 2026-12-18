import { streamingMap } from './mapReply.js';
const media = new Map([
  ['bytez-image', 'image'],
  ['bytez-video', 'video'],
  ['flux-tts', 'audio'],
  ['bytez-audio', 'audio'],
  ['bytez-music', 'audio'],
]);
const fences = new Map([
  ['3d', '3d'],
  ['chart', 'chart'],
  ['map', 'map'],
  ['mermaid', 'diagram'],
  ['bento', 'dashboard'],
  ['csv', 'table'],
]);

export function generationKind(model, mode, message = '') {
  if (media.has(model)) return media.get(model);
  if (model === 'llm-council') return 'council';
  const tag = message.trimStart().match(/^\[(3d|diagram|file|map):/i);
  if (tag) return tag[1].toLowerCase();
  if (
    model === 'mode-3d' ||
    /\b(3d (scene|model|structure|visualization)|molecular structure)\b/i.test(message)
  )
    return '3d';
  if (/\b(knowledge graph|concept map|mind ?map)\b/i.test(message)) return 'graph';
  if (/\b(mermaid|flow ?chart|diagram|gantt)\b/i.test(message)) return 'diagram';
  if (/\b(dashboard|bento)\b/i.test(message)) return 'dashboard';
  if (/\b(charts?|graphs?|histogram|plot|heatmap|treemap)\b/i.test(message)) return 'chart';
  if (/\bmap (of|for)\b/i.test(message)) return 'map';
  return mode || 'normal';
}

function liveDetail(kind, body) {
  const lines = (body.match(/\n/g)?.length || 0) + (body.endsWith('\n') ? 0 : 1);
  const counts = [];
  const count = (pattern, unit) => {
    const n = body.match(pattern)?.length;
    if (n) counts.push(n + ' ' + unit + (n === 1 ? '' : 's'));
  };
  if (kind === 'graph') {
    count(/"id"\s*:/g, 'node');
    count(/"source"\s*:/g, 'link');
  } else if (kind === 'diagram') count(/-->|==>|---|->>|-\.->/g, 'connection');
  else if (kind === '3d') {
    count(/\bnew\s+(?:THREE\.)?\w*Geometry\s*\(/g, 'shape');
    count(/\bnew\s+(?:THREE\.)?\w*Material\s*\(/g, 'material');
  }
  if (counts.length) return counts.join(' · ');
  if (lines > 1) return lines.toLocaleString() + ' lines received';
  return body.length.toLocaleString() + ' characters received';
}

// Keep unfinished widget data out of Markdown, chart parsers and the scene sandbox.
// The final message always uses the original, unmodified response.
export function livePresentation(kind, content, progress = {}) {
  const stage = progress.stage;
  if (!content.trim()) return { kind: progress.kind || kind, stage };
  if (content.startsWith('Error:')) return { text: content };
  if (content.startsWith('<div class="media-container"')) return { kind, stage: 'received' };
  if (stage === 'exporting') return { kind: 'file', stage, text: content.split('[FILE_DOWNLOAD:')[0] };
  if (content.includes('[FILE_GENERATING]'))
    return { kind: 'file', stage: 'exporting', text: content.split('[FILE_GENERATING]')[0] };
  if (kind === 'map' || progress.kind === 'map') {
    const map = streamingMap(content);
    if (map) return map;
  }
  const marker = /(?:^|\n)[ \t]*```(3d|chart|mermaid|bento|map|csv)\b|\[KNOWLEDGE_GRAPH\]/i.exec(content);
  const html = !marker && /(?:^|\n)[ \t]*```(?:html|javascript)?\s*\n/i.exec(content);
  const widget =
    marker ||
    (html && (kind === '3d' || /THREE\.(?:Scene|PerspectiveCamera)|OrbitControls/.test(content))
      ? html
      : null);
  if (widget) {
    const type = marker ? fences.get(marker[1]?.toLowerCase()) || 'graph' : '3d';
    const body = content.slice(widget.index + widget[0].length).trimStart();
    const closed = type === 'graph' ? /\[\/KNOWLEDGE_GRAPH\]/i.test(body) : /^```[ \t]*$/m.test(body);
    return {
      kind: type,
      text: content.slice(0, widget.index).trimEnd(),
      stage: closed ? 'received' : 'building',
      detail: body && !closed ? liveDetail(type, body) : undefined,
    };
  }
  if (kind === '3d' && /^\s*(?:<!doctype|<html)/i.test(content))
    return { kind, stage: 'building', detail: liveDetail(kind, content) };
  if (/^\s*(?:`{1,3}\w*|\[[A-Z_]*)$/.test(content)) return { kind, stage };
  if (kind === '3d' && /^\s*```(?:html|javascript)?\s*$/i.test(content)) return { kind, stage };
  if (kind === 'file' || progress.kind === 'file') return { kind: 'file', stage: 'building', text: content };
  return { text: content };
}

// Never attempt to render interrupted scene code or half a JSON object on stop or reload.
export function interruptedText(kind, content) {
  const view = livePresentation(kind, content);
  if (view.stage === 'building' && view.kind !== 'file') return view.text || '';
  return content.replace('[FILE_GENERATING]', '').trimEnd();
}

// Exactly one part of the live reply owns the active indicator.
export function replyActivity(view, thinking, calls, connectionState) {
  if (calls?.some((call) => call.status === 'pending' || call.status === 'running')) return 'tool';
  if (['offline', 'database', 'failed'].includes(connectionState)) return 'connection';
  if (!view.kind) return 'answer';
  if (
    view.kind === 'think' ||
    (thinking?.trim() && ['normal', 'search', 'canvas', 'council'].includes(view.kind))
  )
    return 'thinking';
  return 'generation';
}
