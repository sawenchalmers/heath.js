// Starts heath-backend (`npm run backend`) and the app's dev server (`npm run dev`) together in this terminal, so the
// app can look up and save projects; Ctrl+C stops both. Extra arguments go to Vite, e.g. `npm run fullstack -- --open`.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const children = [
  spawn(process.execPath, ['backend/main.ts'], { cwd: root, stdio: 'inherit' }),
  spawn(process.execPath, [vite, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' }),
];

/** Stop both, once. */
let stopping = false;
const stopAll = code => {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exitCode = code;
};
for (const child of children) {
  child.on('error', error => {
    console.error(`Could not start: ${error.message}`);
    stopAll(1);
  });
  // One stopping stops the other: half the stack running would look like a bug in the app.
  child.on('exit', code => stopAll(code ?? 0));
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
