import { googleServices } from './catalog.js';
import { vaultReady } from '../utils/crypto.js';

// Only these fixed destinations can run the one-click flow. Custom URLs remain in the advanced editor.
export const apps = {
  notion: { name: 'Notion', url: 'https://mcp.notion.com/mcp', scopes: 'default' },
  linear: { name: 'Linear', url: 'https://mcp.linear.app/mcp', scopes: 'read write' },
  sentry: { name: 'Sentry', url: 'https://mcp.sentry.dev/mcp', scopes: 'org:read dashboard:read' },
  github: { name: 'GitHub' },
  ...Object.fromEntries(Object.entries(googleServices).map(([key, { name }]) => [key, { name }])),
  slack: { name: 'Slack' },
};

export function appConfig(key) {
  if (!Object.hasOwn(apps, key)) throw new Error('Unknown app');
  const { name, url } = apps[key];
  const common = { name, enabled: true, policy: 'ask_all' };
  return url
    ? { ...common, kind: 'remote', config: { url, transport: 'http', auth: 'oauth' } }
    : { ...common, kind: 'builtin', provider: key };
}

export function appKey(source) {
  if (source.kind === 'builtin' && Object.hasOwn(apps, source.provider) && !apps[source.provider].url)
    return source.provider;
  if (
    source.kind !== 'remote' ||
    source.config?.oauth ||
    source.config?.auth !== 'oauth' ||
    source.config.transport !== 'http'
  )
    return;
  return Object.keys(apps).find((key) => apps[key].url && apps[key].url === source.config.url);
}

export const tokenApps = new Set(['github', 'slack']);

export function appCredentials(key) {
  if (Object.hasOwn(googleServices, key)) key = 'google';
  const upper = key.toUpperCase();
  let prefix = 'CONNECTOR_' + upper;
  if (
    ['google', 'github', 'slack'].includes(key) &&
    !process.env[prefix + '_CLIENT_ID'] &&
    !process.env[prefix + '_CLIENT_SECRET']
  )
    prefix = upper;
  return {
    clientId: process.env[prefix + '_CLIENT_ID'],
    clientSecret: process.env[prefix + '_CLIENT_SECRET'],
  };
}

export function appAvailability(redirectUri) {
  return Object.fromEntries(
    Object.entries(apps).map(([key, app]) => {
      const { clientId, clientSecret } = appCredentials(key);
      if (key === 'slack' && redirectUri && !redirectUri.startsWith('https://')) return [key, false];
      return [key, vaultReady() && Boolean(app.url || (clientId && clientSecret))];
    }),
  );
}

export function returnOrigin(origin) {
  const production = process.env.PUBLIC_APP_URL || 'https://make-chat.vercel.app';
  const allowed = [production, ...(process.env.FRONTEND_URL || '').split(',')].map((s) =>
    s.trim().replace(/\/$/, ''),
  );
  if (process.env.NODE_ENV !== 'production')
    allowed.push('http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175');
  if (origin && !allowed.includes(origin)) throw new Error('Unknown app origin');
  return origin || new URL(production).origin;
}
