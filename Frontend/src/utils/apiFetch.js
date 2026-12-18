import { createReadiness } from './readiness.js';

const api = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '');
const local = import.meta.env.DEV && /^http:\/\/(localhost|127\.0\.0\.1):8000$/.test(api);
const healthUrl = local ? '/__makechat_ready' : api + '/health';
export const connection = createReadiness(async () => {
  const res = await fetch(healthUrl, { cache: 'no-store', signal: AbortSignal.timeout(local ? 5000 : 12000) });
  if (!res.ok) return;
  const health = await res.json();
  return { ...health, dbConnected: health.dbConnected ?? health.status === 'ok' };
}, { freshMs: local ? 15000 : 60000 });

const transient = new Set([502, 503, 504]);
function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function fetchWithRetry(url, options = {}, settings = {}) {
  const { signal, keepalive, method = 'GET' } = options;
  if (keepalive) return fetch(url, options);
  const safeRead = method === 'GET' || method === 'HEAD';
  const retries = settings.retries ?? (safeRead ? 2 : 0);
  for (let attempt = 0; ; attempt++) {
    await connection.wait(signal);
    signal?.throwIfAborted();
    try {
      const response = await fetch(url, options);
      if (!transient.has(response.status)) return response;
      connection.invalidate();
      // Never replay an ambiguous create. Only retry if the backend explicitly
      // rejected the request before the write handler could run.
      const beforeHandler = response.headers.get('X-MakeChat-Retry') === 'before-handler';
      const limit = beforeHandler ? Math.max(retries, 1) : retries;
      if (attempt >= limit) return response;
      response.body?.cancel().catch(() => {});
    } catch (err) {
      if (signal?.aborted || err.name === 'AbortError') throw err;
      connection.invalidate();
      if (attempt >= retries) throw new Error('Connection interrupted. Please try again.');
    }
    await delay((settings.baseDelayMs ?? 600) * 2 ** attempt, signal);
  }
}
