const pendingKey = 'makechat.google.pending';

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function authorizationUrl(clientId, origin, storage) {
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: origin + '/auth/google/callback',
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge_method: 'S256',
    code_challenge: base64url(new Uint8Array(digest)),
  });
  storage.setItem(pendingKey, JSON.stringify({ state, verifier, expires: Date.now() + 600000 }));
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + params;
}

export function consumeGoogleReturn(query, storage) {
  const params = new URLSearchParams(query);
  const pending = JSON.parse(storage.getItem(pendingKey) || 'null');
  if (!pending?.state || pending.state !== params.get('state') || Date.now() >= pending.expires)
    throw new Error('This sign-in link is invalid or expired. Please start again.');
  storage.removeItem(pendingKey);
  if (params.has('error') || !params.get('code'))
    throw new Error('Google sign-in was cancelled. Please try again.');
  return { code: params.get('code'), codeVerifier: pending.verifier };
}

// Authorization codes may only be exchanged once. Never replay them on a network retry.
export async function exchangeGoogleCode(request) {
  let response;
  try {
    response = await fetch(import.meta.env.VITE_API_URL + '/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XmlHttpRequest' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new Error('Could not reach the MakeChat server. Check your connection and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Google sign-in is temporarily unavailable.');
  return data;
}
