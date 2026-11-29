import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const checks = [
  ['index.html', /id="scene"/],
  ['index.html', /id="reservation-form"/],
  ['index.html', /id="home-editorial"/],
  ['src/main.js', /new THREE\.WebGLRenderer/],
  ['src/main.js', /window\.app/],
  ['src/main.js', /downloadCalendar/],
  ['src/platform.js', /handleQrRoute/],
  ['src/platform.js', /subscribeAdminEvents/],
  ['src/platform-api.js', /pricing\/quote/],
  ['src/platform-api.js', /Idempotency-Key/],
  ['src/style.css', /@media/],
  ['src/platform.css', /@media/],
  ['server/commerce-service.mjs', /IDEMPOTENCY_KEY_PAYLOAD_CONFLICT/],
  ['server/db.mjs', /reservations_active_slot_idx/],
  ['server/payments.mjs', /verifyRazorpayWebhookSignature/],
];

for (const [relativePath, expected] of checks) {
  const content = await readFile(resolve(root, relativePath), 'utf8');
  if (!expected.test(content)) {
    throw new Error(`Smoke test failed: ${relativePath} is missing ${expected}`);
  }
}

console.log(`Smoke test passed (${checks.length} checks).`);
