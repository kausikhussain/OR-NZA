import { randomUUID } from 'node:crypto';

export const JSON_LIMIT = 64 * 1024;
export const UPLOAD_LIMIT = 5 * 1024 * 1024;
export const now = () => new Date().toISOString();
export const id = () => randomUUID();

export class ApiError extends Error {
  constructor(status, code, message, fields = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const fail = (status, code, message, fields = null) => {
  throw new ApiError(status, code, message, fields);
};

export const isIdentifier = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,80}$/i.test(value);
export const cleanText = (value, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value || '');
export const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || '');
export const validTime = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '');
export const minorInteger = (value) => Number.isInteger(value) && value >= 0 && value <= 100_000_000;

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function parseIdempotencyKey(value) {
  if (!value) return null;
  const key = Array.isArray(value) ? value[0] : value;
  if (typeof key !== 'string' || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    fail(422, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be 8–128 URL-safe characters.');
  }
  return key;
}

export function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

export async function readRawBody(req, limit = JSON_LIMIT) {
  if (Buffer.isBuffer(req.rawBody)) {
    if (req.rawBody.length > limit) fail(413, 'PAYLOAD_TOO_LARGE', 'Request payload is too large.');
    return req.rawBody;
  }
  if (req.readableEnded && req.body !== undefined) {
    const buf = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || ''));
    if (buf.length > limit) fail(413, 'PAYLOAD_TOO_LARGE', 'Request payload is too large.');
    return buf;
  }
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limit) fail(413, 'PAYLOAD_TOO_LARGE', 'Request payload is too large.');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

export async function readJson(req, limit = JSON_LIMIT) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return {};
  const type = req.headers['content-type'] || '';
  if (req.method === 'DELETE' && !type && !req.headers['content-length']) return {};
  if (!type.includes('application/json')) fail(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json.');
  if (req.readableEnded && req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (!req.body) return {};
      try { return JSON.parse(req.body); } catch { fail(400, 'INVALID_JSON', 'Request body must be valid JSON.'); }
    }
    if (Buffer.isBuffer(req.body)) {
      const text = req.body.toString('utf8');
      if (!text) return {};
      try { return JSON.parse(text); } catch { fail(400, 'INVALID_JSON', 'Request body must be valid JSON.'); }
    }
    if (req.body && typeof req.body === 'object') return req.body;
  }
  const raw = (await readRawBody(req, limit)).toString('utf8');
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    fail(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

export function detectImageFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47
    && buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  // JPEG signature: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // WebP signature: RIFF .... WEBP
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  return null;
}

export function createRateLimiter() {
  const buckets = new Map();
  return (key, max, windowMs) => {
    const point = Date.now();
    const found = buckets.get(key);
    const fresh = !found || found.until <= point;
    const bucket = fresh ? { count: 0, until: point + windowMs } : found;
    bucket.count += 1;
    buckets.set(key, bucket);
    if (bucket.count > max) fail(429, 'RATE_LIMITED', 'Too many requests. Please try again later.');
    if (buckets.size > 10_000) {
      for (const [candidate, value] of buckets) {
        if (value.until <= point) buckets.delete(candidate);
      }
    }
  };
}

export function allowedOrigin(req, config) {
  const origin = req.headers.origin;
  if (!origin) return null;
  if (config.allowedOrigins.includes(origin)) return origin;
  if (config.publicBaseUrl && origin === config.publicBaseUrl.replace(/\/$/, '')) return origin;
  // Permit strict same-origin requests behind TLS load balancers (Render/Railway/Fly)
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const proto = String(req.headers['x-forwarded-proto'] || (config.production ? 'https' : 'http')).split(',')[0].trim();
  if (host && (origin === `${proto}://${host}` || origin === `http://${host}` || origin === `https://${host}`)) {
    return origin;
  }
  if (!config.production && !config.allowedOrigins.length) return origin;
  fail(403, 'ORIGIN_DENIED', 'This origin is not allowed.');
}

export function escapeCsvCell(value) {
  const str = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}
