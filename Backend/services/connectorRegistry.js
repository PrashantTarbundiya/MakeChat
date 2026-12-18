import { createHmac } from 'node:crypto';
import { parse } from 'graphql';
import { z } from 'zod';
import Ajv from 'ajv';
import { providers, schema } from './catalog.js';
import { cleanSchema } from './importers.js';
import { databaseTools, readDatabase } from './customDb.js';
import { request, destination } from '../utils/ssrfGuard.js';
import { scrub, seal, unseal } from '../utils/crypto.js';
import { transform } from './transform.js';

const key = z.string().regex(/^[\w-]{1,60}$/);
const action = z.object({
  name: key,
  description: z.string().max(500).default(''),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']).default('GET'),
  path: z.string().max(500).default(''),
  readOnly: z.boolean().default(false),
  queryKeys: z.array(key).max(50).default([]),
  inputSchema: z.record(z.string(), z.unknown()).default(schema({})),
  query: z.string().max(12000).optional(),
  code: z.string().max(12000).optional(),
  pick: z.string().max(200).optional(),
});
export const configSchema = z.object({
  url: z.string().max(1200).optional(),
  auth: z.enum(['none', 'bearer', 'header', 'query', 'basic', 'oauth', 'headers']).default('none'),
  keyName: key.optional(),
  profile: key.optional(),
  transport: z.enum(['http', 'sse']).default('http'),
  oauth: z
    .object({
      clientId: z.string().max(400),
      authorize: z.string().url(),
      token: z.string().url(),
      scopes: z.string().max(800),
    })
    .optional(),
  actions: z.array(action).max(80).default([]),
  resources: z
    .array(z.object({ name: key, text: z.string().max(32000) }))
    .max(30)
    .default([]),
  prompts: z
    .array(z.object({ name: key, text: z.string().max(16000) }))
    .max(30)
    .default([]),
});

export function checkConfig(config) {
  if (config.url) {
    const url = destination(config.url);
    if (url.search) throw new Error('Use credential fields for query keys');
  }
  if (config.oauth) {
    destination(config.oauth.authorize);
    destination(config.oauth.token);
  }
  for (const group of [config.actions, config.prompts, config.resources]) {
    if (new Set(group.map((x) => x.name)).size !== group.length) throw new Error('Duplicate name');
  }
  for (const a of config.actions) {
    if (/[?#\\]/.test(a.path) || a.path.includes('..') || a.path.includes('://'))
      throw new Error('Invalid path');
    a.inputSchema = cleanSchema({ ...a.inputSchema, type: 'object' });
    if (a.code) a.readOnly = true;
    else if (a.query) {
      const doc = parse(a.query, { maxTokens: 1500 });
      if (doc.definitions.length !== 1 || doc.definitions[0].kind !== 'OperationDefinition')
        throw new Error('Single operation required');
      a.readOnly = a.readOnly && doc.definitions[0].operation === 'query';
      a.method = 'POST';
    } else a.readOnly = a.readOnly && a.method === 'GET';
  }
  return config;
}

export function actionsFor(source) {
  if (source.kind === 'builtin') return providers[source.provider].actions;
  if (source.kind === 'database') return databaseTools;
  if (source.kind === 'webhook')
    return [
      {
        name: 'send_webhook',
        description: 'Send a JSON payload',
        method: 'POST',
        path: '',
        readOnly: false,
        inputSchema: schema({ payload: 'object' }),
      },
    ];
  return source.config.actions;
}

export const contextKey = (source) => `source:${source.userId}:${source._id}`;
export const credentials = (source) => (source.encrypted ? unseal(source.encrypted, contextKey(source)) : {});
export const encryptCredentials = (source, secret) => seal(secret, contextKey(source));

export function authHeaders(config, secret) {
  const headers = new Headers();
  const set = (name, value) => {
    if (
      !/^[\w-]+$/.test(name) ||
      /^(host|connection|cookie|content-length|transfer-encoding|proxy-.*|upgrade|forwarded|x-forwarded-.*|origin)$/i.test(
        name,
      )
    )
      throw new Error('Invalid header');
    headers.set(name, value);
  };
  if (!secret.accessToken && ['bearer', 'header', 'basic', 'query'].includes(config.auth) && !secret.value)
    throw new Error('Missing credential');
  if (secret.accessToken) set('Authorization', 'Bearer ' + secret.accessToken);
  else if (config.auth === 'oauth') throw new Error('Connect with OAuth first');
  else if (config.auth === 'headers') {
    for (const [name, value] of Object.entries(secret.headers || {})) set(name, value);
  } else if (config.auth === 'basic')
    set('Authorization', 'Basic ' + Buffer.from(secret.value).toString('base64'));
  else if (config.auth === 'header') set(config.keyName || 'X-API-Key', secret.value);
  else if (config.auth === 'bearer') set('Authorization', 'Bearer ' + secret.value);
  return Object.fromEntries(headers);
}

export function validateArgs(tool, args) {
  if (!args || typeof args !== 'object' || Array.isArray(args) || JSON.stringify(args).length > 24000)
    throw new Error('Invalid arguments');
  const validator = new Ajv({ strict: false, ownProperties: true, validateFormats: false });
  if (!validator.validate(cleanSchema({ ...tool.inputSchema, type: 'object' }), args))
    throw new Error('Arguments do not match tool');
}

export async function executeAction(source, tool, args, secret, signal) {
  validateArgs(tool, args);
  if (tool.code) return scrub(await transform(tool.code, args));
  if (source.kind === 'database') return scrub(await readDatabase(secret, tool.name, args), secret);
  const config = source.kind === 'builtin' ? providers[source.provider] : source.config;
  const base = destination(source.kind === 'webhook' ? secret.value : config.url);
  const body = { ...args };
  const path = tool.path.replace(/\{\{?([\w-]+)\}\}?/g, (_, name) => {
    if (!Object.hasOwn(args, name) || !['number', 'string'].includes(typeof args[name]))
      throw new Error('Missing parameter');
    delete body[name];
    const parts =
      name === 'path' && source.provider === 'github' ? args[name].split('/') : [String(args[name])];
    if (parts.some((part) => !part || part === '.' || part === '..')) throw new Error('Invalid parameter');
    return parts.map(encodeURIComponent).join('/');
  });
  const url = destination(base.href.replace(/\/$/, '') + (path && '/' + path.replace(/^\/+/, '')));
  if (url.origin !== base.origin) throw new Error('Origin changed');
  const headers = { accept: tool.accept || 'application/json', ...authHeaders(config, secret) };
  if (source.provider === 'github') {
    headers['User-Agent'] = 'MakeChat/1.0';
    headers['X-GitHub-Api-Version'] = '2022-11-28';
  }
  if (source.provider === 'notion') headers['Notion-Version'] = '2022-06-28';
  for (const field of tool.method === 'GET' ? Object.keys(body) : tool.queryKeys || []) {
    if (Object.hasOwn(body, field)) {
      url.searchParams.set(field, body[field]);
      delete body[field];
    }
  }
  if (config.auth === 'query') url.searchParams.set(config.keyName || 'api_key', secret.value);
  if (['google', 'drive'].includes(source.provider) && tool.name === 'read_doc')
    url.searchParams.set('mimeType', 'text/plain');
  if (source.provider === 'docs') url.searchParams.set('includeTabsContent', 'true');
  if (source.provider === 'slides')
    url.searchParams.set('fields', 'title,slides(pageElements(shape(text(textElements(textRun(content))))))');
  const options = { method: tool.method, headers, signal };
  if (tool.method !== 'GET') {
    headers['content-type'] = 'application/json';
    let payload = tool.query ? { query: tool.query, variables: args } : body;
    if (['google', 'gmail'].includes(source.provider) && ['draft_email', 'send_email'].includes(tool.name)) {
      if (/[\r\n]/.test(args.to + args.subject)) throw new Error('Invalid recipient');
      const raw = Buffer.from(
        `To: ${args.to}\r\nSubject: ${args.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${args.body}`,
      ).toString('base64url');
      payload = tool.name === 'draft_email' ? { message: { raw } } : { raw };
    }
    if (source.kind === 'webhook') payload = args.payload;
    options.body = JSON.stringify(payload);
    if (source.kind === 'webhook' && secret.signingKey) {
      headers['X-MakeChat-Signature'] = createHmac('sha256', secret.signingKey)
        .update(options.body)
        .digest('hex');
    }
  }
  let result = await request(url, options);
  if (['google', 'gmail'].includes(source.provider) && tool.name === 'read_mail' && result?.payload)
    result = readableMail(result);
  if (source.provider === 'docs') result = { title: result.title, text: documentText(result.tabs) };
  if (source.provider === 'slides')
    result = { title: result.title, slides: result.slides?.map(documentText) };
  if (source.provider === 'slack' && result?.ok === false)
    throw new Error(`Slack rejected action${result.error ? ': ' + String(result.error) : ''}`);
  if (tool.query && result.errors) throw new Error('GraphQL failed');
  if (tool.pick)
    result = tool.pick.split('.').reduce((v, k) => (v && Object.hasOwn(v, k) ? v[k] : null), result);
  return scrub(result, { ...secret, headers: authHeaders(config, secret) });
}

// Keep formatting metadata and encoded attachments out of the model context.
function documentText(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.textRun?.content) return node.textRun.content;
  return Object.values(node).map(documentText).join('');
}

function readableMail({ id, threadId, snippet, payload }) {
  const headers = (payload.headers || []).filter((h) => /^(subject|from|to|date)$/i.test(h.name));
  function plainText(part) {
    if (part.filename) return '';
    if (part.mimeType === 'text/plain' && part.body?.data)
      return Buffer.from(part.body.data, 'base64url').toString('utf8');
    return (part.parts || []).map(plainText).filter(Boolean).join('\n');
  }
  return { id, threadId, headers, body: plainText(payload) || snippet };
}
