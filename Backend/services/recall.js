// Sparse concept vectors keep private memories local. Expand terms with
// co-occurrences in the user's own corpus, with lower weight than direct matches.
const synonyms = new Map();
for (const group of [
  'job work occupation profession career employer',
  'city location home live located residence',
  'name called nickname',
  'language languages speak fluent',
  'food diet eat meal cuisine',
  'color colour palette theme',
  'prefer preferences favorite favourite like love',
  'code coding programming development developer',
  'javascript js',
  'typescript ts',
  'python py',
  'budget cost price spend spending',
  'deadline due schedule timeline',
  'error bug issue failure',
  'car automobile vehicle',
  'project app application',
  'design ui interface',
  'school university college education',
])
  for (const term of group.split(' ')) synonyms.set(term, group.split(' ')[0]);

function concepts(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}+#]{2,}/gu) || [];
  return new Set(
    words
      .filter(
        (w) =>
          !/^(what|the|my|that|your|which|this|have|with|how|about|for|you|can|and|was|are|does|from|me|of|it|to|do|is|in|an|on|as|be|at|please|tell|think|search)$/.test(
            w,
          ),
      )
      .map((w) => synonyms.get(w) || w),
  );
}

export function retrieve(query, facts, limit = 5) {
  const terms = concepts(query.slice(0, 3000));
  const rows = [
    ...new Set(facts.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.slice(0, 900))),
  ]
    .reverse()
    .map((text) => ({ text, keys: concepts(text) }));
  const counts = new Map(),
    related = new Set();
  for (const { keys } of rows) {
    const direct = [...keys].some((k) => terms.has(k));
    for (const key of keys) {
      counts.set(key, (counts.get(key) || 0) + 1);
      if (direct && keys.size < 24) related.add(key);
    }
  }
  return rows
    .map(({ text, keys }) => {
      let score = 0;
      for (const key of keys) {
        const weight = terms.has(key) ? 1 : related.has(key) && counts.get(key) < 6 ? 0.16 : 0;
        score += weight * Math.log(1 + rows.length / counts.get(key));
      }
      return { text, score: score / Math.sqrt(keys.size || 1) };
    })
    .filter((r) => r.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.text);
}

export function summarize(rows, query) {
  const lines = rows.flatMap((r) =>
    r.content
      .slice(0, 1500)
      .split(/[\n.!?]+/)
      .map((t) => t.trim())
      .filter((t) => t.length > 8 && !/\S{100}/.test(t) && !/[<>{}`]/.test(t))
      .slice(0, 3),
  );
  const decisions = lines.filter((t) =>
    /\b(agreed|decided|must|prefer|deadline|remember|never|require|chosen|goal|use)\b/i.test(t),
  );
  return [...new Set([lines[0], ...decisions.slice(-3), ...retrieve(query, lines, 3), lines.at(-1)])]
    .filter(Boolean)
    .map((t) => t.slice(0, 180))
    .join('\n');
}
