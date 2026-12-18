import { fetchWithRetry } from './apiFetch.js';
export const endpoint = import.meta.env.VITE_API_URL + '/api/extensions';
export async function extensionApi(path = '', body, method, signal) {
  const upload = body instanceof FormData;
  const response = await fetchWithRetry(endpoint + path, {
    method: method || (body ? 'POST' : 'GET'),
    signal,
    headers: {
      Authorization: 'Bearer ' + localStorage.getItem('token'),
      ...(!upload && body && { 'Content-Type': 'application/json' }),
    },
    body: body ? (upload ? body : JSON.stringify(body)) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}
export const defaults = { tools: false, skills: [], mcp: [], connectors: [], values: {} };
export function preferences(chat) {
  return {
    ...defaults,
    tools: !!chat?.toolsEnabled,
    skills: chat?.activeSkills || [],
    mcp: chat?.enabledMcpIds || [],
    connectors: chat?.enabledConnectorIds || [],
  };
}
export function toggle(items, value) {
  return items.includes(value) ? items.filter((item) => item !== value) : [...items, value];
}
export const shortName = (source, name) => (source.name + '-' + name).replace(/[^\w-]/g, '_');

export function suggestions(input, catalog) {
  const match = input.match(/(?:^|\s)([/@])([\w-]*)$/);
  if (!match) return [];
  const slash = match[1] === '/';
  const choices = slash ? catalog.skills.map((item) => ({ command: '/' + item.slug, label: item.name })) : [];
  for (const source of catalog.sources) {
    for (const item of source.catalog?.[slash ? 'prompts' : 'resources'] || []) {
      choices.push({
        command: match[1] + shortName(source, item.name),
        label: source.name + ' · ' + item.name,
        source,
      });
    }
    if (!slash && (source.app || !['remote', 'hosted', 'stdio'].includes(source.kind))) {
      choices.push({
        command: '@' + source.name.replace(/[^\w-]/g, '_'),
        label: 'Use ' + source.name,
        source,
        connector: true,
      });
    }
  }
  return choices
    .filter((c) => c.command.toLowerCase().startsWith(match[1] + match[2].toLowerCase()))
    .sort((a, b) => Number(Boolean(b.connector)) - Number(Boolean(a.connector)))
    .slice(0, 8);
}
