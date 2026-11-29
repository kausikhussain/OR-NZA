import { spawn } from 'node:child_process';

const run = (command, args, options = {}) => spawn(command, args, { stdio: 'inherit', shell: false, ...options });
const api = run(process.execPath, ['--experimental-sqlite', 'server/server.mjs']);
const web = run(process.execPath, ['node_modules/vite/bin/vite.js', ...process.argv.slice(2)]);
const children = [api, web];

function stop(code = 0) {
  children.forEach((child) => { if (!child.killed) child.kill('SIGTERM'); });
  process.exit(code);
}

api.once('exit', (code) => { if (code && !web.killed) stop(code); });
web.once('exit', (code) => { if (code && !api.killed) stop(code); });
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
