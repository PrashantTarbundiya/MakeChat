const types = ['box', 'sphere', 'cone', 'cylinder', 'torus'];
const clamp = (n, lo, hi, fallback) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
function vector(v, key) {
  const scale = key === 'scale';
  return [0, 1, 2].map((i) => clamp(v?.[i], scale ? 0.1 : -10, 10, scale ? 1 : 0));
}
export function scene(text) {
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data.shapes) || data.shapes.length > 100 || !data.shapes.length) return null;
    return {
      type: 'geometry',
      light: clamp(data.light, 0, 6, 2.5),
      spin: !!data.spin,
      shapes: data.shapes.map((s) => ({
        type: types.includes(s.type) ? s.type : 'box',
        pos: vector(s.pos, 'pos'),
        scale: vector(s.scale, 'scale'),
        rotation: vector(s.rotation, 'rotation'),
        metal: clamp(s.metal, 0, 1, 0.25),
        color: /^#[\da-f]{6}$/i.test(s.color) ? s.color : '#46c699',
      })),
    };
  } catch {
    return null;
  }
}
export function cards(text) {
  try {
    return JSON.parse(text)
      .slice(0, 50)
      .map((c) => ({
        id: String(c.id || ''),
        x: clamp(c.x, -50000, 50000, 0),
        y: clamp(c.y, -50000, 50000, 0),
        name: String(c.name || 'Note').slice(0, 90),
        content: String(c.content || '').slice(0, 400000),
        language: String(c.language || 'text'),
      }));
  } catch {
    return [];
  }
}
export function linksFor(rows) {
  const keys = rows.map(
    (r) =>
      new Set(
        (r.title + ' ' + r.text)
          .toLowerCase()
          .match(/[\p{L}\p{N}]{4,}/gu)
          ?.filter(
            (w) =>
              ![
                'what',
                'make',
                'that',
                'from',
                'with',
                'this',
                'have',
                'please',
                'about',
                'your',
                'would',
                'just',
                'into',
                'only',
                'https',
                'there',
              ].includes(w),
          ),
      ),
  );
  const links = [];
  keys.forEach((words, i) => {
    for (let j = 0; j < i; j++) {
      const shared = [...words].filter((k) => keys[j].has(k));
      if (shared.length) links.push({ i, j, shared: shared.slice(0, 5) });
    }
  });
  return links.sort((a, b) => b.shared.length - a.shared.length);
}

export function validGeometry(data) {
  const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
  if (data.type === 'molecule') {
    return (
      Array.isArray(data.atoms) &&
      data.atoms.length > 0 &&
      data.atoms.length <= 1000 &&
      data.atoms.every((atom) => vector(atom?.pos)) &&
      (data.bonds === undefined ||
        (Array.isArray(data.bonds) &&
          data.bonds.length <= 3000 &&
          data.bonds.every(
            (bond) =>
              Array.isArray(bond) &&
              bond.length >= 2 &&
              bond.slice(0, 2).every((i) => Number.isInteger(i) && i >= 0 && i < data.atoms.length),
          )))
    );
  }
  return (
    Array.isArray(data.shapes) &&
    data.shapes.length > 0 &&
    data.shapes.length <= 1000 &&
    data.shapes.every(
      (shape) =>
        shape &&
        typeof shape === 'object' &&
        ['pos', 'scale', 'rotation'].every((k) => shape[k] === undefined || vector(shape[k])),
    )
  );
}
