export async function workspace(path, body, method = body ? 'POST' : 'GET', signal) {
  const response = await fetch(import.meta.env.VITE_API_URL + '/api/workspace' + path, {
    method,
    signal,
    headers: {
      Authorization: 'Bearer ' + localStorage.getItem('token'),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Workspace is unavailable.');
  return data;
}
export function visualKind(language, content = '') {
  const tag = (language || '').toLowerCase();
  if (['3d', 'threejs', 'molecule'].includes(tag)) return '3d';
  if (['chart', 'graph', 'echarts', 'knowledge_graph'].includes(tag)) return 'chart';
  if (tag === 'mermaid') return tag;
  if (/\[KNOWLEDGE_GRAPH\]/i.test(content)) return 'chart';
  if (
    /<script\b/i.test(content) &&
    /THREE\.(Scene|PerspectiveCamera)|OrbitControls|from\s*['"]three['"]/.test(content)
  )
    return '3d';
  if (content.trimStart().startsWith('{')) {
    try {
      const data = JSON.parse(content);
      if (Array.isArray(data.shapes) || data.type === 'molecule') return '3d';
      if (data.series || Array.isArray(data.nodes)) return 'chart';
    } catch {
      /* Leave incomplete source editable. */
    }
  }
  return null;
}
export function artifactFrom(text) {
  const graph = text.match(/\[KNOWLEDGE_GRAPH\]([\s\S]*?)\[\/KNOWLEDGE_GRAPH\]/i);
  const source = graph ? graph[1].trim() : text;
  const blocks = [...source.matchAll(/```([\w+-]*)[^\n]*\n([\s\S]*?)```/g)];
  const block = blocks.find((m) => visualKind(m[1], m[2])) || blocks[0];
  const content = block ? block[2] : source;
  const tag = block?.[1]?.toLowerCase() || (/^\s*<(?:html|!doctype)/i.test(source) ? 'html' : 'markdown');
  const language = graph ? 'graph' : visualKind(tag, content) || tag;
  return { name: 'Untitled ' + language, language, content, kind: 'artifact' };
}

export function canvasPoint(clientX, clientY, rect, view) {
  return { x: (clientX - rect.left - view.x) / view.z, y: (clientY - rect.top - view.y) / view.z };
}
export function fitBoard(rows, width, height) {
  if (!rows.length || !width || !height) return { x: 0, y: 0, z: 1 };
  const left = Math.min(...rows.map((r) => r.x)),
    top = Math.min(...rows.map((r) => r.y));
  const w = Math.max(...rows.map((r) => r.x)) + 298 - left,
    h = Math.max(...rows.map((r) => r.y)) + 248 - top;
  const z = Math.min(1, (width - 24) / w, (height - 24) / h);
  return { x: (width - w * z) / 2 - left * z, y: (height - h * z) / 2 - top * z, z: Math.max(0.001, z) };
}

export function branchMessages(messages, index) {
  return messages
    .slice(0, index + 1)
    .map(({ role, content, mode, model }) => ({ role, content, mode, model }));
}

// Start near the visible top left and find a free slot, even after cards were dragged.
export function nextSlot(rows, width, view) {
  const left = (14 - view.x) / view.z,
    top = (14 - view.y) / view.z;
  const columns = Math.max(1, Math.floor((width - 16) / (312 * view.z)));
  for (let i = 0; i <= 4 * rows.length; i++) {
    const x = left + (i % columns) * 312,
      y = top + Math.floor(i / columns) * 260;
    if (rows.every((other) => Math.abs(other.x - x) >= 310 || Math.abs(other.y - y) >= 256)) return { x, y };
  }
  return { x: left, y: Math.max(top, ...rows.map((r) => r.y + 260)) };
}
