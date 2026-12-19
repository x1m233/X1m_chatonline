import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const target = resolve(root, 'data', 'e2e');
if (!target.startsWith(resolve(root, 'data'))) {
  throw new Error(`Refusing to remove unexpected path: ${target}`);
}
rmSync(target, { recursive: true, force: true });

let serverLog = '';
const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  cwd: root,
  env: { ...process.env, NODE_ENV: 'production', PORT: '3210', DATA_DIR: './data/e2e' },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
server.stdout?.on('data', (chunk) => {
  serverLog += chunk.toString();
});
server.stderr?.on('data', (chunk) => {
  serverLog += chunk.toString();
});

async function waitForHealth() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:3210/api/health');
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 250));
  }
  throw new Error(`E2E server did not become ready. Logs:\n${serverLog}`);
}

async function stopServer() {
  if (server.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    server.kill('SIGTERM');
  }
  await new Promise((resolveWait) => setTimeout(resolveWait, 350));
}

let exitCode = 1;
try {
  await waitForHealth();
  const cli = resolve(root, 'node_modules', '@playwright', 'test', 'cli.js');
  const runnerEnv = { ...process.env, PLAYWRIGHT_HTML_OPEN: 'never' };
  delete runnerEnv.NO_COLOR;
  const runner = spawn(process.execPath, [cli, 'test', ...process.argv.slice(2)], {
    cwd: root,
    stdio: 'inherit',
    env: runnerEnv,
  });
  exitCode = await new Promise((resolveExit, reject) => {
    runner.once('error', reject);
    runner.once('exit', (code, signal) => resolveExit(signal ? 1 : (code ?? 1)));
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  exitCode = 1;
} finally {
  await stopServer();
}

process.exit(exitCode);
