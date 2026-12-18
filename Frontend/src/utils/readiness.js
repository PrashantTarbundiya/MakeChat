// One shared probe per API, even when StrictMode restarts a subscribing effect.
// Cancelling a single subscriber never cancels another chat's connection.
export function createReadiness(
  probe,
  { pause = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 9, freshMs = 15000 } = {},
) {
  let state = 'idle',
    readyUntil = 0,
    flight;
  const listeners = new Set();
  function notify(next) {
    if (next === state) return;
    state = next;
    listeners.forEach((fn) => fn());
  }
  async function poll() {
    for (let n = 0; n < attempts; n++) {
      let health;
      try {
        health = await probe();
      } catch {
        /* The API may still be starting. */
      }
      if (health?.dbConnected === true) {
        readyUntil = Date.now() + freshMs;
        notify('ready');
        return;
      }
      notify(health?.status === 'connecting' ? 'database' : 'offline');
      if (n + 1 < attempts) await pause(Math.min(500 * 2 ** n, 5000));
    }
    notify('failed');
    throw new Error('MakeChat could not connect. Check the server and try again.');
  }
  return {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    snapshot: () => state,
    invalidate() {
      readyUntil = 0;
    },
    async wait(signal) {
      signal?.throwIfAborted();
      if (Date.now() < readyUntil) return;
      flight ??= poll().finally(() => {
        flight = undefined;
      });
      if (!signal) return flight;
      let abort;
      const cancelled = new Promise((_, reject) => {
        abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
      });
      try {
        await Promise.race([flight, cancelled]);
      } finally {
        signal.removeEventListener('abort', abort);
      }
    },
  };
}
