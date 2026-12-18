import { googleServices } from './catalog.js';
import { exchange } from './oauthTokens.js';
export { currentSecret } from './oauthTokens.js';
import { appConfig, apps, appKey, appCredentials } from './appDirectory.js';
import { prepareSource, publicSource } from './sourceStore.js';
import { discover } from './mcpManager.js';
import { createHash } from 'node:crypto';
import { Connector, McpServer, OAuthAttempt } from '../models/extensions.js';
import { credentials, encryptCredentials } from './connectorRegistry.js';
import { destination, request } from '../utils/ssrfGuard.js';
import { nonce, seal, unseal } from '../utils/crypto.js';

const definitions = {
  github: ['https://github.com/login/oauth/authorize', 'https://github.com/login/oauth/access_token', 'repo'],
  ...Object.fromEntries(
    Object.entries(googleServices).map(([key, { scopes }]) => [
      key,
      [
        'https://accounts.google.com/o/oauth2/v2/auth',
        'https://oauth2.googleapis.com/token',
        scopes
          .split(' ')
          .map((scope) => 'https://www.googleapis.com/auth/' + scope)
          .join(' '),
      ],
    ]),
  ),
  slack: [
    'https://slack.com/oauth/v2/authorize',
    'https://slack.com/api/oauth.v2.access',
    'channels:read,channels:history,chat:write,search:read',
  ],
  linear: ['https://linear.app/oauth/authorize', 'https://api.linear.app/oauth/token', 'read,write'],
  notion: ['https://api.notion.com/v1/oauth/authorize', 'https://api.notion.com/v1/oauth/token', ''],
};
export function callback(origin) {
  const local = process.env.NODE_ENV !== 'production' && /^http:\/\/localhost:517[345]$/.test(origin);
  const host =
    process.env.PUBLIC_API_URL ||
    (local ? 'http://localhost:' + (process.env.PORT || 8000) : 'https://makechat-uf23.onrender.com');
  return host.replace(/\/$/, '') + '/api/extensions/oauth/callback';
}
const scope = (userId, state) => `oauth:${userId}:${state}`;

async function oauthSettings(source, secret, app, redirectUri) {
  if (source.kind === 'builtin') {
    const [authorize, token, scopes] = definitions[source.provider];
    const { clientId, clientSecret } = appCredentials(source.provider);
    if (!clientId || !clientSecret) throw new Error('OAuth application not configured');
    return { authorize, token, scopes, clientId, clientSecret, provider: source.provider };
  }
  if (source.config.oauth) return { ...source.config.oauth, clientSecret: secret.clientSecret };
  if (source.kind !== 'remote') throw new Error('Missing OAuth endpoints');
  const endpoint = destination(source.config.url);
  const wellKnown = endpoint.origin + '/.well-known/oauth-protected-resource';
  const resource = await request(wellKnown + endpoint.pathname).catch(() => request(wellKnown));
  if (resource.resource?.replace(/\/$/, '') !== endpoint.href.replace(/\/$/, ''))
    throw new Error('Resource mismatch');
  const issuer = destination(resource.authorization_servers[0]);
  const metadata = await request(
    issuer.origin + '/.well-known/oauth-authorization-server' + issuer.pathname.replace(/\/$/, ''),
  );
  if (
    metadata.issuer?.replace(/\/$/, '') !== issuer.href.replace(/\/$/, '') ||
    !metadata.code_challenge_methods_supported?.includes('S256')
  )
    throw new Error('Unknown issuer');
  if (app) {
    const origin = endpoint.origin;
    if (
      [issuer, metadata.authorization_endpoint, metadata.registration_endpoint, metadata.token_endpoint].some(
        (url) => destination(url).origin !== origin,
      )
    )
      throw new Error('Unexpected app issuer');
  }
  const registration = await request(destination(metadata.registration_endpoint), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'MakeChat',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });
  return {
    authorize: metadata.authorization_endpoint,
    token: metadata.token_endpoint,
    resource: endpoint.href,
    clientId: registration.client_id,
    scopes: apps[app]?.scopes || (resource.scopes_supported || []).join(' '),
  };
}

export async function startOAuth(source, direct, origin = direct?.origin) {
  // The local shared web client already registers the Vite sign-in URL. A separate
  // state namespace routes connector returns to the API before the SPA starts.
  const localGoogle =
    process.env.NODE_ENV !== 'production' &&
    !process.env.PUBLIC_API_URL &&
    origin === 'http://localhost:5173' &&
    source.kind === 'builtin' &&
    Object.hasOwn(googleServices, source.provider) &&
    appCredentials(source.provider).clientId === process.env.GOOGLE_CLIENT_ID;
  const redirectUri = localGoogle ? origin + '/auth/google/callback' : callback(origin);
  const settings = await oauthSettings(source, credentials(source), direct?.key, redirectUri);
  if (settings.provider === 'slack' && !redirectUri.startsWith('https://'))
    throw new Error('Slack requires an HTTPS callback');
  const state = (localGoogle ? 'mcx.' : '') + nonce(),
    verifier = nonce();
  const url = destination(settings.authorize);
  destination(settings.token);
  if (!settings.clientId) throw new Error('Missing OAuth client ID');
  const params = { response_type: 'code', client_id: settings.clientId, redirect_uri: redirectUri, state };
  if (settings.scopes) params[settings.provider === 'slack' ? 'user_scope' : 'scope'] = settings.scopes;
  if (settings.resource) params.resource = settings.resource;
  if (settings.provider === 'notion') params.owner = 'user';
  if (Object.hasOwn(googleServices, settings.provider))
    Object.assign(params, { access_type: 'offline', prompt: 'consent' });
  if (!['notion', 'slack'].includes(settings.provider)) {
    params.code_challenge = createHash('sha256').update(verifier).digest('base64url');
    params.code_challenge_method = 'S256';
    settings.verifier = verifier;
  }
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const payload = seal(
    {
      settings,
      id: source._id,
      revision: source.revision,
      remote: source.kind === 'remote',
      direct,
      redirectUri,
    },
    scope(source.userId, state),
  );
  await OAuthAttempt.create({
    state,
    userId: source.userId,
    payload,
    expiresAt: new Date(Date.now() + 600000),
  });
  return url.href;
}

// Return a sealed, short-lived receipt. Only the originating, signed-in MakeChat tab
// can redeem it. No provider code or access token is exposed to the page.
export async function appReturn({ state, code }) {
  if (typeof state !== 'string') throw new Error('Invalid state');
  const attempt = await OAuthAttempt.findOne({ state, expiresAt: { $gt: new Date() } }).lean();
  if (!attempt) throw new Error('Expired callback');
  const { direct } = unseal(attempt.payload, scope(attempt.userId, state));
  if (!direct) return null;
  const result = typeof code === 'string' && code ? seal({ state, code }, 'return:' + attempt.userId) : '';
  if (!result) await OAuthAttempt.deleteOne({ _id: attempt._id, userId: attempt.userId });
  const url = new URL('/connection.html', direct.origin);
  url.hash = new URLSearchParams({ state, result }).toString();
  return url.href;
}

export async function completeApp(userId, receipt) {
  const { state, code } = unseal(receipt, 'return:' + userId);
  return finishOAuth(state, code, userId);
}

export async function finishOAuth(state, code, userId) {
  if (typeof state !== 'string' || typeof code !== 'string') throw new Error('Invalid callback');
  const attempt = await OAuthAttempt.findOneAndDelete({
    state,
    ...(userId && { userId }),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!attempt) throw new Error('Expired callback');
  const { settings, id, revision, remote, direct, redirectUri } = unseal(
    attempt.payload,
    scope(attempt.userId, state),
  );
  const Model = remote ? McpServer : Connector;
  const filter = { _id: id, userId: attempt.userId, revision };
  if (Boolean(direct) !== Boolean(userId)) throw new Error('Invalid return');
  const source = direct?.create
    ? prepareSource(appConfig(direct.key), userId)
    : await Model.findOne(filter).select('+encrypted').lean();
  if (!source || (direct && appKey(source) !== direct.key)) throw new Error('Source changed');
  const result = await exchange(settings, {
    code,
    redirect_uri: redirectUri || callback(),
    grant_type: 'authorization_code',
    ...(settings.verifier && { code_verifier: settings.verifier }),
  });
  delete settings.verifier;
  const secret = { ...result, settings };
  const changes = { encrypted: encryptCredentials(source, secret), hasSecret: true, status: 'connected' };
  if (direct && remote) {
    // Never retain the previous account's discovered tools after reconnecting.
    try {
      changes.catalog = await discover(source, secret);
      changes.lastSyncedAt = new Date();
    } catch {
      changes.catalog = null;
      changes.status = 'sync required';
    }
  }
  if (direct?.create) {
    Object.assign(source, changes);
    return publicSource(await source.save());
  }
  const updated = await Model.findOneAndUpdate(
    filter,
    {
      $set: changes,
      $unset: { refreshUntil: 1 },
      $inc: { revision: 1 },
    },
    { new: true },
  ).lean();
  if (!updated) throw new Error('Source changed');
  return publicSource(updated);
}
