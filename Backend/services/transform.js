import { Worker } from 'node:worker_threads';

let active = 0;
export async function transform(code, args) {
  if (active >= 4) throw new Error('Transform capacity reached');
  active++;
  try {
    return await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./transformWorker.js', import.meta.url), {
        workerData: { code, args },
        env: {},
        execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: 32, stackSizeMb: 2 },
      });
      const timer = setTimeout(() => finish(null, true), 2000);
      function finish(value, failed) {
        clearTimeout(timer);
        worker.terminate();
        if (failed) reject(new Error('Transform failed or exceeded its limits'));
        else resolve(value);
      }
      worker.once('message', (value) => finish(value, false));
      worker.once('error', () => finish(null, true));
    });
  } finally {
    active--;
  }
}
