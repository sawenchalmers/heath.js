// Starts the local engine (heath-engine, with Docker) for development and keeps it in this terminal; Ctrl+C stops it.
// The engine's folder is HEATH_ENGINE_DIR (default ~/heath-engine). On Windows, Docker runs in WSL: the commands run
// there, and keeping the engine attached to this terminal also keeps WSL (and the engine) from stopping.
//
//   npm run engine                 warns if the engine's copy is behind GitHub's main, then starts it
//   npm run engine:update          brings the copy up to date with main (fast-forward only), then rebuilds and starts it
//   node scripts/engine.mjs stop   stops the engine's containers (used by `npm run fullstack`)
//
// Extra arguments go to `docker compose up`, e.g. `npm run engine -- --build`.
import { spawn, spawnSync } from 'node:child_process';

const folder = process.env.HEATH_ENGINE_DIR || '~/heath-engine';
const updateRequested = process.argv[2] === 'update';
const composeArguments = process.argv.slice(updateRequested ? 3 : 2);

/** The command and arguments that run a bash command where Docker runs: in WSL on Windows, else here. */
const engineShellCommand = command => process.platform === 'win32' ? ['wsl', ['-e', 'bash', '-c', command]] : ['bash', ['-c', command]];

/** Run a bash command in the engine's folder and wait for it; output shown unless `quiet`. */
const runInEngineFolder = (command, { quiet = false } = {}) => {
  const [program, args] = engineShellCommand(`cd ${folder} && ${command}`);
  return spawnSync(program, args, { stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8', timeout: quiet ? 20_000 : 0 });
};

/**
 * Warn when the engine's copy is not on main or is behind GitHub's main: an old engine ignores request fields it
 * doesn't know, so new features fail quietly. The engine still starts; offline, the check is skipped with a note.
 */
const warnIfOutOfDate = () => {
  const check = runInEngineFolder('git fetch -q origin main && git rev-parse --abbrev-ref HEAD && git rev-list --count HEAD..origin/main', { quiet: true });
  if (check.status !== 0) {
    const reason = check.stderr?.trim() || check.error?.message || 'no answer';
    console.warn(`Couldn't check whether the engine in ${folder} is up to date (${reason}); starting it anyway.`);
    return;
  }
  const [branch, behind] = check.stdout.trim().split('\n');
  const problems = [
    ...(branch !== 'main' ? [`is on ${branch === 'HEAD' ? 'a fixed version' : `the branch ${branch}`}, not main`] : []),
    ...(Number(behind) > 0 ? [`is ${behind} commit${behind === '1' ? '' : 's'} behind GitHub's main`] : []),
  ];
  if (problems.length > 0) {
    console.warn(`\nThe engine in ${folder} ${problems.join(', and ')}. To update it: npm run engine:update\n`);
  }
};

/** Bring the engine's copy to the latest main, only by fast-forward, so local changes are never overwritten. */
const updateEngine = () => {
  console.log(`Updating the engine in ${folder} to GitHub's main…`);
  const result = runInEngineFolder('git checkout main && git pull --ff-only origin main');
  if (result.status !== 0) {
    console.error(`Could not update the engine in ${folder}; see git's message above. Nothing was started.`);
    process.exit(result.status ?? 1);
  }
};

if (process.argv[2] === 'stop') {
  process.exit(runInEngineFolder('docker compose stop').status ?? 1);
}

if (updateRequested) {
  updateEngine();
} else {
  warnIfOutOfDate();
}

const upArguments = updateRequested && !composeArguments.includes('--build') ? ['--build', ...composeArguments] : composeArguments;
const [program, args] = engineShellCommand(['cd', folder, '&&', 'docker', 'compose', 'up', ...upArguments].join(' '));
const engine = spawn(program, args, { stdio: 'inherit' });
// Ctrl+C also reaches Docker. Outside Windows it would end this program at once, before the 'exit' below stops the containers.
if (process.platform !== 'win32') process.on('SIGINT', () => {});

engine.on('error', error => {
  console.error(`Could not start the engine: ${error.message}`);
  process.exit(1);
});
// `docker compose up` can end with the containers still running, so they are stopped explicitly.
engine.on('exit', code => {
  runInEngineFolder('docker compose stop', { quiet: true });
  process.exit(code ?? 0);
});
