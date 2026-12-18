import { parentPort, workerData } from 'node:worker_threads';
import { getQuickJS } from 'quickjs-emscripten';

const engine = await getQuickJS();
const runtime = engine.newRuntime();
runtime.setMemoryLimit(8 * 1024 * 1024);
runtime.setMaxStackSize(256 * 1024);
const deadline = Date.now() + 1500;
runtime.setInterruptHandler(() => Date.now() > deadline);
const context = runtime.newContext();
try {
  const { code, args } = workerData;
  const result = context.evalCode(
    `JSON.stringify(((input) => { "use strict"; ${code}\n})(${JSON.stringify(args)}))`,
  );
  if (result.error) {
    result.error.dispose();
    throw new Error('Transform failed');
  }
  const json = context.getString(result.value);
  result.value.dispose();
  if (json.length > 65536) throw new Error('Transform output too large');
  parentPort.postMessage(JSON.parse(json));
} finally {
  context.dispose();
  runtime.dispose();
}
