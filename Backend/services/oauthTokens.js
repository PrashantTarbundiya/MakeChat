import { setTimeout as delay } from 'node:timers/promises';
import { Connector, McpServer } from '../models/extensions.js';
import { credentials, encryptCredentials } from './connectorRegistry.js';
import { request } from '../utils/ssrfGuard.js';

export async function exchange(settings, params) {
  const body = { client_id: settings.clientId, ...params };
  const headers = { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' };
  if (settings.clientSecret) body.client_secret = settings.clientSecret;
  if (settings.resource) body.resource = settings.resource;
  if (settings.provider === 'notion') {
    headers.authorization =
      'Basic ' + Buffer.from(settings.clientId + ':' + settings.clientSecret).toString('base64');
    headers['content-type'] = 'application/json';
    delete body.client_id;
    delete body.client_secret;
  }
  const result = await request(settings.token, {
    method: 'POST',
    headers,
    body: settings.provider === 'notion' ? JSON.stringify(body) : new URLSearchParams(body),
  });
  if (result?.error || result?.ok === false) {
    throw new Error(String(result.error_description || result.error || 'OAuth exchange failed'));
  }
  const data = result.authed_user || result;
  if (!data.access_token) throw new Error('No access token');
  const lifetime = Number(data.expires_in) * 1000;
  const expiresAt = Number.isFinite(lifetime) && data.expires_in != null ? Date.now() + lifetime : null;
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || params.refresh_token,
    expiresAt,
    refreshAt: expiresAt && expiresAt - Math.min(30000, lifetime / 10),
  };
}

// A refresh token may be single-use. Claim its encrypted snapshot before
// contacting the issuer, including when two MakeChat workers race.
export async function renewSecret(source) {
  const Model = source.kind === 'remote' ? McpServer : Connector;
  const key = { _id: source._id, userId: source.userId, revision: source.revision };
  const snapshot = { ...key, encrypted: source.encrypted };
  const secret = credentials(source);
  if (!secret.refreshToken || !secret.settings) throw new Error('Reconnect account');

  // The HTTP timeout is 15s. A crashed worker must not block future refreshes.
  const deadline = Date.now() + 21000;
  for (let wait = 80; Date.now() < deadline; wait = Math.min(750, wait * 2)) {
    const refreshUntil = new Date(Date.now() + 20000);
    const claim = await Model.updateOne(
      { ...snapshot, $or: [{ refreshUntil: null }, { refreshUntil: { $lte: new Date() } }] },
      { $set: { refreshUntil } },
    );
    if (!claim.matchedCount) {
      const latest = await Model.findOne(key).select('+encrypted').lean();
      if (!latest) throw new Error('Source changed');
      if (latest.encrypted !== snapshot.encrypted) return credentials(latest);
      await delay(wait);
      continue;
    }
    const owned = { ...snapshot, refreshUntil };
    try {
      const fresh = {
        settings: secret.settings,
        ...(await exchange(secret.settings, {
          grant_type: 'refresh_token',
          refresh_token: secret.refreshToken,
        })),
      };
      const result = await Model.updateOne(owned, {
        $set: { encrypted: encryptCredentials(source, fresh) },
        $unset: { refreshUntil: 1 },
      });
      if (!result.matchedCount) throw new Error('Source changed');
      return fresh;
    } catch (error) {
      await Model.updateOne(owned, { $unset: { refreshUntil: 1 } }).catch(() => {});
      throw error;
    }
  }
  throw new Error('Token refresh timed out');
}

export async function currentSecret(source) {
  const secret = credentials(source);
  if (!secret.expiresAt) return secret;
  // Use the full lifetime of a non-renewable token. Older records have no refreshAt.
  const renewAt = secret.refreshToken ? (secret.refreshAt ?? secret.expiresAt - 30000) : secret.expiresAt;
  if (Date.now() < renewAt) return secret;
  return renewSecret(source);
}
