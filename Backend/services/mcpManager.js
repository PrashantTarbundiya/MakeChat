import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { destination, guardedFetch } from '../utils/ssrfGuard.js';
import { renewSecret } from './oauthTokens.js';
import { authHeaders, actionsFor, credentials, validateArgs } from './connectorRegistry.js';
import { cleanSchema } from './importers.js';
import { scrub } from '../utils/crypto.js';
import { substitute } from './skillResolver.js';

export function localProfile(name, userId) {
  if (process.env.ENABLE_LOCAL_STDIO_MCP !== 'true' || process.env.NODE_ENV === 'production')
    throw new Error('Stdio disabled');
  const profiles = JSON.parse(process.env.MAKECHAT_STDIO_PROFILES || '{}');
  const profile = Object.hasOwn(profiles, name) && profiles[name];
  if (!profile || profile.owner !== String(userId)) throw new Error('Unknown profile');
  return profile;
}
export function parseMcpConfig(data, userId) {
  return Object.entries(data.mcpServers || {})
    .slice(0, 15)
    .map(([name, entry]) => {
      if (entry.command) {
        const profile = localProfile(name, userId);
        if (
          entry.command !== profile.command ||
          JSON.stringify(entry.args || []) !== JSON.stringify(profile.args || [])
        )
          throw new Error('Profile mismatch');
        return { name, kind: 'stdio', config: { profile: name } };
      }
      return {
        name,
        kind: 'remote',
        config: {
          url: entry.url || entry.serverUrl,
          transport: entry.type === 'sse' ? 'sse' : 'http',
          auth: entry.headers ? 'headers' : 'none',
        },
        credentials: entry.headers ? { headers: entry.headers } : undefined,
      };
    });
}
export async function withClient(source, secret, fn, signal) {
  const client = new Client({ name: 'makechat', version: '1.0.0' });
  const secrets = [secret];
  let transport;
  if (source.kind === 'stdio') {
    const { command, args, env } = localProfile(source.config.profile, source.userId);
    transport = new StdioClientTransport({ command, args, env: env || {}, stderr: 'ignore' });
  } else {
    const url = destination(source.config.url);
    let headers = authHeaders(source.config, secret);
    const authAtStart = headers;
    let renewal;
    const safeFetch = async (input, options = {}) => {
      const target = destination(input);
      if (target.origin !== url.origin) throw new Error('Cross-origin MCP endpoint');
      if (source.config.auth === 'query') {
        if (!secret.value) throw new Error('Missing API key');
        target.searchParams.set(source.config.keyName || 'api_key', secret.value);
      }
      const send = () => {
        const all = new Headers(options.headers);
        for (const [key, value] of Object.entries(headers)) all.set(key, value);
        return guardedFetch(target, { ...options, headers: all });
      };
      const sent = headers;
      const response = await send();
      // Issuers can invalidate access before expires_in or omit it altogether.
      // Retry only the rejected HTTP request, never an entire tool sequence.
      if (
        response.status !== 401 ||
        !secret.refreshToken ||
        !source.encrypted ||
        credentials(source).accessToken !== secret.accessToken ||
        (options.body != null && typeof options.body !== 'string') ||
        (renewal && sent !== authAtStart)
      )
        return response;
      await response.body?.cancel();
      renewal ??= renewSecret(source).then((fresh) => {
        secrets.push(fresh);
        headers = authHeaders(source.config, fresh);
      });
      await renewal;
      signal?.throwIfAborted();
      options.signal?.throwIfAborted();
      return send();
    };
    const options = {
      fetch: safeFetch,
      eventSourceInit: { fetch: safeFetch },
      requestInit: { redirect: 'error' },
    };
    transport =
      source.config.transport === 'sse'
        ? new SSEClientTransport(url, options)
        : new StreamableHTTPClientTransport(url, options);
  }
  const close = () => client.close().catch(() => {});
  const timer = setTimeout(close, 20000);
  signal?.addEventListener('abort', close, { once: true });
  try {
    signal?.throwIfAborted();
    await client.connect(transport, { timeout: 12000 });
    return await fn(client, secrets);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', close);
    await close();
  }
}

export function localCatalog(source) {
  const { resources = [], prompts = [] } = source.config;
  return {
    tools: actionsFor(source).map(({ name, description, inputSchema, readOnly }) => ({
      name,
      description,
      inputSchema,
      readOnly,
    })),
    resources: resources.map((r) => ({
      name: r.name,
      uri: `makechat://custom/${source._id}/${r.name}`,
      mimeType: 'text/plain',
    })),
    prompts: prompts.map((p) => ({
      name: p.name,
      arguments: [...new Set([...p.text.matchAll(/\{\{([\w-]+)\}\}/g)].map((m) => m[1]))].map((name) => ({
        name,
        required: true,
      })),
    })),
  };
}

export async function discover(source, secret) {
  return withClient(source, secret, async (client, secrets) => {
    const cap = client.getServerCapabilities();
    const result = { tools: [], resources: [], prompts: [] };
    for (const key of Object.keys(result)) {
      if (!cap?.[key]) continue;
      const method = { tools: 'listTools', prompts: 'listPrompts', resources: 'listResources' }[key];
      let cursor;
      for (let i = 0; i < 4 && result[key].length < 100; i++) {
        const page = await client[method]({ cursor });
        for (const item of page[key]) {
          const name = item.name;
          if (!name || name.length > 128) continue;
          const entry = { name, description: scrub(item.description || '', secrets).slice(0, 350) };
          if (key === 'tools') {
            entry.inputSchema = cleanSchema({ ...item.inputSchema, type: 'object' });
            // Remote annotations are hints. Never infer read access from an untrusted server.
            entry.readOnly = false;
          }
          if (key === 'resources') entry.uri = item.uri;
          if (key === 'prompts')
            entry.arguments = (item.arguments || []).map(({ name, required }) => ({ name, required }));
          result[key].push(entry);
          if (result[key].length >= 100) break;
        }
        cursor = page.nextCursor;
        if (!cursor) break;
      }
    }
    const serialized = JSON.stringify(result);
    if (
      serialized.length > 256000 ||
      secrets.some((s) =>
        Object.values(s.headers || {})
          .concat(s.value, s.accessToken, s.refreshToken)
          .some((v) => v && serialized.includes(v)),
      )
    )
      throw new Error('Invalid metadata');
    return result;
  });
}

export function localContext(source, type, name, variables = {}) {
  const item = source.config[type].find((t) => t.name === name);
  if (!item) throw new Error('Unknown resource');
  return type === 'prompts' ? substitute(item.text, variables) : item.text;
}

export async function remoteCall(source, tool, args, secret, signal) {
  validateArgs(tool, args);
  return withClient(
    source,
    secret,
    async (client, secrets) => {
      const data = tool.resource
        ? await client.readResource({ uri: tool.resource })
        : tool.prompt
          ? await client.getPrompt({ name: tool.prompt, arguments: args })
          : await client.callTool({ name: tool.name, arguments: args });
      if (data?.isError) throw new Error('Remote tool error');
      return scrub(data, secrets);
    },
    signal,
  );
}
