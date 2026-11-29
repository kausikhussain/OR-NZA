import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { Readable, PassThrough } from 'node:stream';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPlatformServer } from './server.mjs';

const directory = await mkdtemp(join(tmpdir(), 'cafe-platform-static-'));
const staticDirectory = join(directory, 'dist');
await (await import('node:fs/promises')).mkdir(staticDirectory);
await writeFile(join(staticDirectory, 'index.html'), '<!doctype html><title>Fixture café</title><main>Fixture café</main>');
await writeFile(join(staticDirectory, 'asset.12345678.js'), 'export default 1;');

const { server, db } = await createPlatformServer({
  dbPath: join(directory, 'data.sqlite'),
  staticDirectory,
  serveStatic: true,
  seedDemoData: false,
  production: false,
});
const handler = server.listeners('request')[0];

async function request(url) {
  const input = Readable.from([]);
  input.method = 'GET';
  input.url = url;
  input.headers = { host: 'localhost' };
  const output = new PassThrough();
  output.statusCode = 200;
  output.headers = {};
  output.writeHead = (status, headers) => { output.statusCode = status; output.headers = headers; return output; };
  const chunks = [];
  output.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
  const ended = once(output, 'end');
  await handler(input, output);
  await ended;
  return { status: output.statusCode, headers: output.headers, body: Buffer.concat(chunks).toString('utf8') };
}

try {
  const home = await request('/');
  assert.equal(home.status, 200); assert.match(home.body, /Fixture café/);
  const clientRoute = await request('/menu');
  assert.equal(clientRoute.status, 200); assert.match(clientRoute.body, /Fixture café/);
  const asset = await request('/asset.12345678.js');
  assert.equal(asset.status, 200); assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable');
  const traversal = await request('/%2e%2e/package.json');
  assert.equal(traversal.status, 403);
  console.log('Static server tests passed.');
} finally {
  db.close();
  server.close();
  await rm(directory, { recursive: true, force: true });
}
