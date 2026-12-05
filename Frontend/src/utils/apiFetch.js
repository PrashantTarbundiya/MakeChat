const API_URL = import.meta.env.VITE_API_URL;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let warmupPromise = null;

/**
 * Quietly pings /health once per page load to wake up sleeping backend instances (e.g., Render free tier).
 */
export const warmUpBackend = () => {
  if (!API_URL || warmupPromise) return warmupPromise;
  warmupPromise = fetch(`${API_URL}/health`, { method: 'GET', mode: 'cors' })
    .catch(() => null);
  return warmupPromise;
};

/**
 * Fetch wrapper that retries transient 502/503/504 responses and proxy-level network failures
 * (which browsers surface as TypeError: Failed to fetch when an upstream 503 lacks CORS headers).
 */
export async function fetchWithRetry(url, options = {}, { retries = 3, baseDelayMs = 1500 } = {}) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    try {
      const response = await fetch(url, options);
      if (!RETRYABLE_STATUSES.has(response.status) || attempt === retries) {
        return response;
      }
      lastError = new Error(`Server temporarily unavailable (${response.status})`);
    } catch (err) {
      if (err.name === 'AbortError' || attempt === retries) {
        throw err;
      }
      lastError = err;
    }

    await sleep(baseDelayMs * Math.pow(1.5, attempt));
  }

  throw lastError;
}
