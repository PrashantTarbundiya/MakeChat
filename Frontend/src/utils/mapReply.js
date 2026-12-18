// Accept the model's raw map reply as well as tagged Markdown. Leave other JSON alone.
const label = /^\s*(?:\[Map:[^\]\n]*\]\s*)?(?:\*\*Thought for [^*\n]+\*\*\s*)?/i;
const number = (value) =>
  typeof value === 'number' || (typeof value === 'string' && value.trim()) ? Number(value) : NaN;
function point(value) {
  const lat = number(value?.lat),
    lng = number(value?.lng);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return { lat, lng, popup: typeof value.popup === 'string' ? value.popup : '' };
}
export function parseMap(content, explicit = false) {
  const body = content.replace(label, '').trim();
  if (!body.startsWith('{') || !body.endsWith('}')) return null;
  let value;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  const query = typeof value.query === 'string' ? value.query.trim() : '';
  const zoom = number(value.zoom);
  const markers = Array.isArray(value.markers) ? value.markers.slice(0, 200).map(point).filter(Boolean) : [];
  const center = point(value) || markers[0];
  if (!explicit && (!center || (!markers.length && !(query && Number.isFinite(zoom))))) return null;
  if (!center && !query) return null;
  return {
    query,
    center,
    zoom: Number.isFinite(zoom) ? Math.max(1, Math.min(19, Math.round(zoom))) : 13,
    markers: markers.length ? markers : center ? [{ ...center, popup: query || 'Location' }] : [],
  };
}

export function streamingMap(content) {
  const body = content.replace(label, '').trimStart();
  if (!/^(?:```(?:json|map)?\s*)?\{/i.test(body)) return null;
  const json = body
    .replace(/^```(?:json|map)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trimEnd();
  return { kind: 'map', stage: json.endsWith('}') && parseMap(json, true) ? 'received' : 'building' };
}
