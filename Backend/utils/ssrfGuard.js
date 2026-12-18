import dns from 'node:dns';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';

export function publicAddress(ip) {
  try {
    const addr = ipaddr.process(ip);
    if (addr.range() !== 'unicast') return false;
    return addr.kind() === 'ipv4' || addr.match(ipaddr.parse('2000::'), 3);
  } catch {
    return false;
  }
}
function localAllowed() {
  return process.env.NODE_ENV === 'development' && process.env.ALLOW_PRIVATE_MCP_URLS === 'true';
}
export function destination(input) {
  const url = new URL(input);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (
    url.username ||
    url.password ||
    url.hash ||
    !(url.protocol === 'https:' || (localAllowed() && url.protocol === 'http:'))
  )
    throw new Error('HTTPS required');
  if (
    !localAllowed() &&
    (host === 'localhost' || host.endsWith('.localhost') || (ipaddr.isValid(host) && !publicAddress(host)))
  )
    throw new Error('Blocked destination');
  return url;
}
// Resolve in the socket lookup callback so validation and connection use the same addresses.
const dispatcher = new Agent({
  connections: 4,
  keepAliveTimeout: 5000,
  connect: {
    timeout: 8000,
    lookup(host, options, done) {
      dns.lookup(host, { all: true, family: options.family || 0 }, (error, answers) => {
        if (error) return done(error);
        if (!answers.length || (!localAllowed() && answers.some((a) => !publicAddress(a.address)))) {
          return done(new Error('Blocked address'));
        }
        if (options.all) return done(null, answers);
        done(null, answers[0].address, answers[0].family);
      });
    },
  },
});

export async function guardedFetch(input, options = {}, maxBytes = 1024 * 1024, timeoutMs = 15000) {
  const url = destination(input);
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const res = await fetch(url, { ...options, dispatcher, signal, redirect: 'error' });
  if (!res.body) return res;
  let size = 0;
  const body = res.body.pipeThrough(
    new TransformStream({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > maxBytes) throw new Error('Response too large');
        controller.enqueue(chunk);
      },
    }),
  );
  return new Response(body, { status: res.status, headers: res.headers, statusText: res.statusText });
}

export async function request(url, options, timeoutMs) {
  const response = await guardedFetch(url, options, undefined, timeoutMs);
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(new Error(`Remote service returned HTTP ${response.status}`), { status: response.status });
  }
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
