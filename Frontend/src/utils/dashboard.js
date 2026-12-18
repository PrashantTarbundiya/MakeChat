// Model output may include commentary after the object. Stop at its matching
// brace without treating braces or escaped quotes in news headlines as syntax.
function firstObject(text) {
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (quoted && char === '\\') i++;
    else if (char === '"') quoted = !quoted;
    else if (!quoted && char === '{') depth++;
    else if (!quoted && char === '}' && --depth === 0) {
      return JSON.parse(text.slice(start, i + 1));
    }
  }
  return null;
}

const display = value => ['number', 'string'].includes(typeof value) ? String(value) : '';

export function parseDashboard(text) {
  if (typeof text !== 'string') return null;
  let data;
  try {
    data = firstObject(text);
  } catch {
    return null;
  }
  if (!data) return null;
  const keyStats = (Array.isArray(data.keyStats) ? data.keyStats : [])
    .map(stat => ({ label: display(stat?.label), value: display(stat?.value), trend: display(stat?.trend) }))
    .filter(stat => stat.label && stat.value);
  const news = (Array.isArray(data.news) ? data.news : [])
    .map(item => ({ time: display(item?.time), text: display(item?.text) }))
    .filter(item => item.text);
  const rawScore = display(data.sentiment?.score).trim();
  const hasScore = rawScore !== '' && Number.isFinite(Number(rawScore));
  if (!keyStats.length && !news.length && !hasScore) return null;
  const sentiment = hasScore ? {
    score: Math.min(100, Math.max(0, Number(rawScore))),
    label: display(data.sentiment.label),
  } : null;
  return { keyStats, news, sentiment };
}
