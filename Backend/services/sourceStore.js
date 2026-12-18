import { z } from 'zod';
import { Connector, McpServer } from '../models/extensions.js';
import { configSchema, checkConfig, encryptCredentials, credentials } from './connectorRegistry.js';
import { providers } from './catalog.js';
import { databaseSecret } from './customDb.js';
import { localCatalog, localProfile } from './mcpManager.js';
import { destination } from '../utils/ssrfGuard.js';

const input = z.object({
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['builtin', 'rest', 'webhook', 'graphql', 'database', 'remote', 'stdio', 'hosted']),
  provider: z.enum(Object.keys(providers)).optional(),
  config: configSchema.default({ actions: [], resources: [], prompts: [] }),
  policy: z.enum(['ask_all', 'ask_write']).default('ask_all'),
  enabled: z.boolean().default(false),
  disabledTools: z.array(z.string().max(128)).max(120).default([]),
  credentials: z
    .object({
      value: z.string().max(4096).optional(),
      signingKey: z.string().max(500).optional(),
      headers: z.record(z.string(), z.string().max(4096)).optional(),
      clientSecret: z.string().max(4096).optional(),
    })
    .optional(),
});
export const sourceModel = (kind) => (['remote', 'hosted', 'stdio'].includes(kind) ? McpServer : Connector);
export async function getSource(id, userId) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error('Invalid ID');
  const filter = { _id: id, userId };
  const source =
    (await Connector.findOne(filter).select('+encrypted').lean()) ||
    (await McpServer.findOne(filter).select('+encrypted').lean());
  if (!source) throw new Error('Source not found');
  return source;
}
export function publicSource(s) {
  const {
    _id,
    name,
    kind,
    config,
    provider,
    enabled,
    disabledTools,
    policy,
    catalog,
    status,
    hasSecret,
    exposed,
    lastSyncedAt,
  } = s;
  return {
    _id,
    name,
    kind,
    config,
    provider,
    enabled,
    disabledTools,
    policy,
    catalog,
    status,
    hasSecret,
    exposed,
    lastSyncedAt,
  };
}
export function blueprint(s) {
  const { name, kind, provider, policy } = s;
  const config = structuredClone(s.config);
  delete config.oauth;
  delete config.profile;
  if (kind === 'webhook') delete config.url;
  return { name, kind, provider, policy, config, enabled: false };
}
export function prepareSource(body, userId, old) {
  const data = input.parse(body);
  if (JSON.stringify(data).length > 400000) throw new Error('Source too large');
  const { credentials: supplied, ...rest } = data;
  if (old && (old.kind !== rest.kind || old.provider !== rest.provider))
    throw new Error('Cannot switch provider');
  const Model = sourceModel(rest.kind);
  const source = new Model({ ...rest, userId, ...(old && { _id: old._id }) });
  const config = rest.config;
  if (
    rest.kind !== 'hosted' &&
    (config.prompts.length || config.resources.length || config.actions.some((a) => a.code))
  )
    throw new Error('Hosted actions only');
  if (rest.kind === 'builtin') {
    if (!Object.hasOwn(providers, rest.provider)) throw new Error('Unknown provider');
    source.config = { auth: providers[rest.provider].auth, actions: [], prompts: [], resources: [] };
  } else {
    if (rest.provider) throw new Error('Unexpected provider');
    if (rest.kind === 'stdio') localProfile(config.profile, userId);
    if (
      ['remote', 'rest', 'graphql'].includes(rest.kind) ||
      (rest.kind === 'hosted' && config.actions.some((a) => !a.code))
    )
      destination(config.url);
    if (rest.kind === 'webhook') delete config.url;
    source.config = checkConfig(config);
  }
  const changedTarget =
    old &&
    ['url', 'oauth', 'auth', 'keyName', 'profile'].some(
      (k) => JSON.stringify(old.config[k]) !== JSON.stringify(source.config[k]),
    );
  let secret = old && !changedTarget ? credentials(old) : {};
  if (supplied?.value && secret.accessToken) secret = {};
  if (supplied) secret = { ...secret, ...supplied };
  if (source.kind === 'database') secret = databaseSecret(config.profile, userId);
  if (source.kind === 'webhook') destination(secret.value);
  if (changedTarget && old.hasSecret && !supplied && source.kind !== 'database')
    throw new Error('Re-enter credentials after changing endpoint');
  source.hasSecret = !!Object.keys(secret).length;
  if (source.hasSecret) source.encrypted = encryptCredentials(source, secret);
  source.revision = (old?.revision || 0) + 1;
  if (['remote', 'stdio'].includes(source.kind)) {
    source.catalog = changedTarget ? null : old?.catalog;
    source.status = source.catalog ? 'ready' : 'sync required';
  } else {
    source.catalog = localCatalog(source);
    source.status = 'ready';
  }
  return source;
}

export async function storeSource(body, userId, old) {
  const source = prepareSource(body, userId, old);
  if (!old) return publicSource(await source.save());
  const data = source.toObject();
  delete data._id;
  const updated = await sourceModel(source.kind)
    .findOneAndUpdate(
      {
        _id: old._id,
        userId,
        revision: old.revision,
        // A settings edit must never restore an old, rotated refresh token.
        ...(old.encrypted && { encrypted: old.encrypted }),
        $or: [{ refreshUntil: null }, { refreshUntil: { $lte: new Date() } }],
      },
      { $set: data, $unset: { tokenHash: 1, exposed: 1 } },
      { new: true },
    )
    .lean();
  if (!updated) throw new Error('Source changed');
  return publicSource(updated);
}
