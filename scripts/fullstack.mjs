// Starts everything Heath needs in this terminal; Ctrl+C stops it all. Each line of output starts with its source.
//
//   npm run fullstack     the app's dev server, heath-backend and the engine (heath-engine, with Docker)
//   npm run web           the app's dev server and heath-backend, without the engine
//
// Extra arguments go to Vite, e.g. `npm run fullstack -- --open`.
import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const withEngine = !process.argv.includes('--without-engine');
const viteArguments = process.argv.slice(2).filter(argument => argument !== '--without-engine');

/** Print a stream line by line, each starting with its source. */
const printWithPrefix = (stream, prefix, print) => createInterface({ input: stream }).on('line', line => print(`${prefix} ${line}`));

/**
 * Start a Node program whose output is printed with a prefix; only the app reads the keyboard (Vite's shortcuts).
 * The engine gets a hidden console of its own: WSL changes the keyboard mode of the one it runs in, which disables Ctrl+C.
 */
const start = (name, args) => {
  const child = spawn(process.execPath, args, {
    cwd: root,
    windowsHide: name === 'engine',
    stdio: [name === 'app' ? 'inherit' : 'ignore', 'pipe', 'pipe'],
    env: process.stdout.isTTY ? { ...process.env, FORCE_COLOR: '1' } : process.env,
  });
  const prefix = `[${name}]`.padEnd(9);
  printWithPrefix(child.stdout, prefix, console.log);
  printWithPrefix(child.stderr, prefix, console.error);
  child.on('error', error => console.error(`${prefix} Could not start: ${error.message}`));
  return child;
};

const backend = start('backend', ['backend/main.ts']);
const app = start('app', [vite, ...viteArguments]);
let engine = null;

/** Stop everything, once. The engine's containers outlive the program that started them, so they are stopped by name. */
let stopping = false;
const stopAll = code => {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of [app, backend]) if (child.exitCode === null) child.kill();
  if (engine) {
    console.log('Stopping the engine; the prompt may return before it is done…');
    // On Windows, killing a program leaves the ones it started running (here WSL), so the whole tree is ended.
    if (process.platform === 'win32') spawnSync('taskkill', ['/T', '/F', '/PID', String(engine.pid)], { windowsHide: true });
    else engine.kill();
    const result = spawnSync(process.execPath, ['scripts/engine.mjs', 'stop'], { cwd: root, windowsHide: true, encoding: 'utf8' });
    if (result.status === 0) console.log('The engine has stopped.');
    else console.error(`Could not stop the engine; it may still be running in Docker.\n${result.stderr}`);
  }
};

// The app and the backend stop each other: half of them running would look like a bug in the app.
for (const child of [app, backend]) child.on('close', code => stopAll(code ?? 0));

/** Start the engine. Without it everything but the studies works, so the rest keeps running when it stops. */
const startEngine = () => {
  engine = start('engine', ['scripts/engine.mjs']);
  engine.on('close', () => {
    if (stopping) return;
    engine = null;
    console.warn("\nThe engine isn't running, so studies can't run; the [engine] lines above say why. The app and the backend keep running.\nTo start the engine again: npm run engine, in another terminal.\n");
  });
};
// Once the backend is up (its first output): a second `npm run fullstack` stops there, without touching the first one's engine.
if (withEngine) backend.stdout.once('data', () => { if (!stopping) startEngine(); });

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stopAll(0));
