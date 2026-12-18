import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { authorizationUrl, consumeGoogleReturn } from '../src/utils/googleAuth.js';

test('Google redirects use the registered callback, state and a single-use PKCE verifier', async () => {
  const values = new Map();
  const storage = {
    getItem: (k) => values.get(k),
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
  };
  const url = new URL(await authorizationUrl('client', 'http://localhost:5173', storage));
  const params = url.searchParams;
  assert.equal(params.get('redirect_uri'), 'http://localhost:5173/auth/google/callback');
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.throws(() => consumeGoogleReturn('?code=bad&state=invalid', storage));
  const query = '?code=example&state=' + params.get('state');
  const { code, codeVerifier } = consumeGoogleReturn(query, storage);
  assert.equal(code, 'example');
  assert.equal(createHash('sha256').update(codeVerifier).digest('base64url'), params.get('code_challenge'));
  assert.throws(() => consumeGoogleReturn(query, storage));
});
