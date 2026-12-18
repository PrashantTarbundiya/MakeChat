import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createConnection } from 'node:net';

const children = new Set();
let stopping = false;
function listening(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: 'localhost', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}
function start(name, args) {
  const cwd = fileURLToPath(new URL(name + '/', import.meta.url));
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit' });
  children.add(child);
  child.once('exit', (code) => {
    children.delete(child);
    if (!stopping) {
      process.exitCode = code ?? 1;
      stop();
    }
  });
}
function stop() {
  stopping = true;
  for (const child of children) child.kill();
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
if (!(await listening(8000))) start('Backend', ['server.js']);
else console.log('Using existing server on port 8000.');
if (!(await listening(5173)) && !stopping) start('Frontend', ['node_modules/vite/bin/vite.js']);
else if (!stopping) console.log('Using existing frontend on port 5173.');
