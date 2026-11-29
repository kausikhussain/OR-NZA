import { createReadStream } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureBootstrapOwner } from './auth.mjs';
import { createApiApp } from './app.mjs';
import { loadConfig } from './config.mjs';
import { createDatabase } from './db.mjs';

export async function createPlatformHandler(overrides = {}) {
  const config = loadConfig(overrides);
  mkdirSync(config.uploadsDir, { recursive: true });
  const db = createDatabase(config);
  await ensureBootstrapOwner(db, config);
  const api = createApiApp({ db, config });
  const staticDirectory = resolve(overrides.staticDirectory ?? process.env.STATIC_DIRECTORY ?? 'dist');
  const serveStatic = overrides.serveStatic ?? (process.env.SERVE_STATIC === 'true' || (config.production && !config.vercel));

  const handler = async (req, res) => {
    const rawPath = (req.url || '/').split('?')[0];
    if (hasTraversalAttempt(rawPath)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      return res.end('Forbidden');
    }
    const pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
    if (pathname.startsWith('/api/') || req.method === 'OPTIONS') return api(req, res);
    if (pathname.startsWith('/uploads/')) return serveUploadAsset(req, res, config.uploadsDir, pathname.slice('/uploads'.length));
    if (pathname === '/robots.txt') return serveRobots(req, res, config);
    if (pathname === '/sitemap.xml') return serveSitemap(req, res, config);
    if (!serveStatic) {
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Static hosting is disabled for this API process.' } }));
    }
    return serveStaticAsset(req, res, staticDirectory, pathname, config);
  };

  return { handler, db, config };
}

export async function createPlatformServer(overrides = {}) {
  const { handler, db, config } = await createPlatformHandler(overrides);
  const server = createServer(handler);
  return { server, db, config };
}

function hasTraversalAttempt(rawPath) {
  let decoded = rawPath;
  try { decoded = decodeURIComponent(rawPath); } catch { return true; }
  if (decoded.includes('\0') || decoded.includes('\\')) return true;
  return decoded.split('/').some((segment) => segment === '..');
}

const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const uploadMimeTypes = {
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function securityHeaders(config, { immutable = false, isUpload = false } = {}) {
  const razorpayConfigured = Boolean(config.razorpayKeyId && config.razorpayKeySecret);
  const scriptSrc = razorpayConfigured ? "'self' https://checkout.razorpay.com" : "'self'";
  const frameSrc = razorpayConfigured ? "frame-src https://api.razorpay.com https://checkout.razorpay.com;" : "frame-src 'none';";
  const connectSrc = razorpayConfigured ? "'self' https://api.razorpay.com https://lumberjack.razorpay.com" : "'self'";
  return {
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    ...(config.production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
    'content-security-policy': isUpload
      ? "default-src 'none'; sandbox"
      : `default-src 'self'; base-uri 'self'; frame-ancestors 'none'; ${frameSrc} form-action 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src ${scriptSrc}; connect-src ${connectSrc}`,
  };
}

async function serveUploadAsset(req, res, uploadsDir, relativePath) {
  if (!['GET', 'HEAD'].includes(req.method || 'GET')) {
    res.writeHead(405, { allow: 'GET, HEAD' });
    return res.end();
  }
  const cleanName = relativePath.replace(/^\/+/, '');
  if (!/^[a-z0-9][a-z0-9._-]{4,80}\.(png|jpg|jpeg|webp)$/i.test(cleanName)) {
    res.writeHead(404); return res.end('Not found');
  }
  const dir = resolve(uploadsDir);
  const target = resolve(dir, cleanName);
  const rootPrefix = dir.endsWith(sep) ? dir : `${dir}${sep}`;
  if (!target.startsWith(rootPrefix)) {
    res.writeHead(403); return res.end('Forbidden');
  }
  try {
    const file = await stat(target);
    if (!file.isFile()) throw new Error('Not a file');
    const type = uploadMimeTypes[extname(target).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'content-type': type,
      'content-length': file.size,
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(target).pipe(res);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}

function serveRobots(req, res, config) {
  const base = config.publicBaseUrl ? `Sitemap: ${config.publicBaseUrl.replace(/\/$/, '')}/sitemap.xml\n` : '';
  const body = `User-agent: *\nAllow: /\nDisallow: /api/admin/\n${base}`;
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' });
  res.end(body);
}

function serveSitemap(req, res, config) {
  const host = config.publicBaseUrl || `http://${req.headers.host || 'localhost'}`;
  const cleanHost = host.replace(/\/$/, '');
  const urls = ['', '#menu', '#reserve'].map((suffix) => `<url><loc>${cleanHost}/${suffix}</loc></url>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
  res.writeHead(200, { 'content-type': 'application/xml; charset=utf-8', 'x-content-type-options': 'nosniff' });
  res.end(xml);
}

async function serveStaticAsset(req, res, staticDirectory, pathname, config) {
  if (!['GET', 'HEAD'].includes(req.method || 'GET')) {
    res.writeHead(405, { allow: 'GET, HEAD' });
    return res.end();
  }
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch {
    res.writeHead(400); return res.end('Bad request');
  }
  const requested = decoded === '/' ? '/index.html' : decoded;
  const filePath = resolve(staticDirectory, `.${requested}`);
  const rootPrefix = staticDirectory.endsWith(sep) ? staticDirectory : `${staticDirectory}${sep}`;
  if (filePath !== staticDirectory && !filePath.startsWith(rootPrefix)) {
    res.writeHead(403); return res.end('Forbidden');
  }
  let target = filePath;
  try { if (!(await stat(target)).isFile()) throw new Error('Not a file'); } catch {
    // SPA routes intentionally receive the verified static application shell.
    target = resolve(staticDirectory, 'index.html');
  }
  try {
    const file = await stat(target);
    const type = mimeTypes[extname(target).toLowerCase()] || 'application/octet-stream';
    const immutable = /\.[a-zA-Z0-9_-]{8,}\./.test(target);
    const headers = {
      'content-type': type,
      'content-length': file.size,
      ...securityHeaders(config || {}, { immutable }),
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    createReadStream(target).pipe(res);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found');
  }
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isEntrypoint) {
  const { server, config } = await createPlatformServer();
  server.listen(config.port, config.host, () => {
    console.log(`Café platform API listening on http://${config.host}:${config.port}`);
    if (config.seedDemoData) console.warn('Development fixtures are enabled. Do not deploy fixture data to production.');
    if (!config.businessName) console.warn('CAFE_BRAND_NAME is not configured. Configure business identity before deployment.');
  });
}
