import { spawn } from 'node:child_process';

const environment = { ...process.env, NODE_ENV: process.env.NODE_ENV || 'production', SERVE_STATIC: process.env.SERVE_STATIC || 'true' };
const server = spawn(process.execPath, ['--experimental-sqlite', 'server/server.mjs'], { stdio: 'inherit', env: environment });
server.once('exit', (code) => process.exit(code ?? 0));
