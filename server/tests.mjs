import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApiApp } from './app.mjs';
import { createSession, hashPassword } from './auth.mjs';
import { loadConfig } from './config.mjs';
import { createDatabase } from './db.mjs';

const directory = await mkdtemp(join(tmpdir(), 'cafe-platform-api-'));

// Local ephemeral mock Razorpay API to verify real HTTP integration & signature checks without external network
const mockGateway = createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const raw = Buffer.concat(chunks).toString('utf8');
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.method === 'POST' && req.url === '/v1/orders') {
      const parsed = JSON.parse(raw);
      return res.end(JSON.stringify({ id: 'order_rzp_test_001', amount: parsed.amount, currency: parsed.currency, status: 'created' }));
    }
    if (req.method === 'GET' && req.url.startsWith('/v1/payments/pay_rzp_test_001')) {
      return res.end(JSON.stringify({ id: 'pay_rzp_test_001', order_id: 'order_rzp_test_001', amount: 22000, status: 'captured' }));
    }
    if (req.method === 'POST' && req.url.includes('/refund')) {
      return res.end(JSON.stringify({ id: 'rfnd_rzp_test_001', status: 'processed' }));
    }
    res.end(JSON.stringify({}));
  });
});
await new Promise((resolve) => mockGateway.listen(0, '127.0.0.1', resolve));
const mockPort = mockGateway.address().port;

const config = loadConfig({
  dbPath: join(directory, 'test.sqlite'),
  uploadsDir: join(directory, 'uploads'),
  seedDemoData: true,
  production: false,
  customerRegistrationEnabled: true,
  guestCheckoutEnabled: true,
  cashPaymentsEnabled: true,
  fulfilmentMethods: ['dine_in', 'takeaway', 'pickup', 'delivery'],
  reservationHours: { opensAt: '08:00', closesAt: '22:00' },
  loyaltyMinorUnitsPerPoint: 100,
  loyaltyPointValueMinor: 10,
  razorpayApiBase: `http://127.0.0.1:${mockPort}/v1`,
});
const db = createDatabase(config);
const api = createApiApp({ db, config });

async function request(path, { method = 'GET', body, rawBody, token, idempotencyKey, headers = {} } = {}) {
  const chunks = rawBody !== undefined ? [Buffer.from(rawBody)] : body !== undefined ? [Buffer.from(JSON.stringify(body))] : [];
  const req = {
    method,
    url: `/api${path}`,
    socket: { remoteAddress: 'test-client' },
    headers: {
      host: 'localhost',
      ...((body !== undefined || rawBody !== undefined) ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    },
    async *[Symbol.asyncIterator]() { yield* chunks; },
  };
  let status = 200;
  let resHeaders = {};
  let raw = '';
  const res = {
    writeHead(code, hdrs = {}) { status = code; resHeaders = hdrs; },
    write(chunk) { raw += chunk; },
    end(value = '') { raw += value; },
  };
  await api(req, res);
  const isJson = (resHeaders['content-type'] || '').includes('application/json');
  return { status, headers: resHeaders, body: isJson ? JSON.parse(raw) : raw };
}

try {
  // 1. Health, settings & menu filtering
  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);

  const settings = await request('/settings');
  assert.equal(settings.status, 200);
  assert.equal(settings.body.data.businessName, null);
  assert.equal(settings.body.data.features.onlinePayments, false);

  const menu = await request('/menu/items?featured=true');
  assert.equal(menu.status, 200);
  assert.ok(menu.body.data.length > 0);

  // 2. Price manipulation resistance in server quote
  const quote = await request('/pricing/quote', {
    method: 'POST',
    body: {
      fulfilmentMethod: 'takeaway',
      items: [{ menuItemId: 'demo-espresso', variantId: 'demo-espresso-double', addonIds: ['demo-espresso-extra-shot'], quantity: 2, priceMinor: 1 }],
    },
  });
  assert.equal(quote.status, 200);
  assert.equal(quote.body.data.subtotalMinor, 58000);

  // 3. Reservations availability, conflict prevention, temporary holds & customer lookup/cancel
  const availability = await request('/reservations/availability', { method: 'POST', body: { date: '2030-01-01', time: '10:00', guests: 2 } });
  assert.equal(availability.status, 200);
  assert.equal(availability.body.data.length, 7);

  const venueAvailability = await request('/venue/availability?date=2030-01-01&time=10:00&guests=3', {
    headers: { 'X-Venue-Session': 'sess-a' },
  });
  assert.equal(venueAvailability.status, 200);
  assert.equal(venueAvailability.body.data.length, 7);
  const twoTop = venueAvailability.body.data.find((entry) => entry.id === 'hall-4');
  assert.equal(twoTop.status, 'too_small');
  assert.equal(twoTop.tableType, 'round2');

  const holdA = await request('/reservations/hold', {
    method: 'POST',
    headers: { 'X-Venue-Session': 'sess-a' },
    body: { tableId: 'hall-2', seatLabel: 'Seat 2', date: '2030-01-01', time: '10:00', guests: 2 },
  });
  assert.equal(holdA.status, 201);

  const holdConflict = await request('/reservations/hold', {
    method: 'POST',
    headers: { 'X-Venue-Session': 'sess-b' },
    body: { tableId: 'hall-2', seatLabel: 'Seat 1', date: '2030-01-01', time: '10:00', guests: 2 },
  });
  assert.equal(holdConflict.status, 409);
  assert.equal(holdConflict.body.error.code, 'TABLE_HELD');

  const releaseHoldA = await request(`/reservations/hold/${holdA.body.data.id}`, {
    method: 'DELETE',
    headers: { 'X-Venue-Session': 'sess-a' },
  });
  assert.equal(releaseHoldA.status, 200);
  assert.equal(releaseHoldA.body.data.released, true);

  const outsideHours = await request('/reservations/availability', { method: 'POST', body: { date: '2030-01-01', time: '23:00', guests: 2 } });
  assert.equal(outsideHours.status, 422);

  const reservation = await request('/reservations', {
    method: 'POST',
    headers: { 'X-Venue-Session': 'sess-a' },
    body: { tableId: 'hall-1', seatLabel: 'Seat 1', occasion: 'Coffee tasting', date: '2030-01-01', time: '10:00', guests: 2, customerName: 'Test Customer', customerEmail: 'guest@example.test', customerPhone: '+910000000000' },
  });
  assert.equal(reservation.status, 201);
  assert.equal(reservation.body.data.status, 'pending');
  assert.equal(reservation.body.data.seatLabel, 'Seat 1');
  assert.equal(reservation.body.data.occasion, 'Coffee tasting');
  assert.ok(reservation.body.data.reference.startsWith('RES-'));

  const conflict = await request('/reservations', {
    method: 'POST',
    body: { tableId: 'hall-1', date: '2030-01-01', time: '10:00', guests: 2, customerName: 'Other Customer', customerPhone: '+910000000001' },
  });
  assert.equal(conflict.status, 409);

  // Lookup reservation requires matching phone or user
  const deniedLookup = await request(`/reservations/${reservation.body.data.reference}`);
  assert.equal(deniedLookup.status, 403);
  const okLookup = await request(`/reservations/${reservation.body.data.reference}?phone=%2B910000000000`);
  assert.equal(okLookup.status, 200);
  assert.equal(okLookup.body.data.seatLabel, 'Seat 1');

  // 4. Customer Auth, Email Verification, Password Reset & Privilege Escalation Protection
  const register = await request('/auth/register', {
    method: 'POST',
    body: { email: 'guest@example.test', password: 'correct horse battery staple', displayName: 'Guest' },
  });
  assert.equal(register.status, 201);
  assert.ok(register.body.data.token);
  assert.ok(register.body.meta.devVerificationToken);

  const verified = await request('/auth/verify-email', { method: 'POST', body: { token: register.body.meta.devVerificationToken } });
  assert.equal(verified.status, 200);

  const me = await request('/auth/me', { token: register.body.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.role, 'customer');
  assert.equal(me.body.data.emailVerified, true);

  const deniedAdmin = await request('/admin/dashboard');
  assert.equal(deniedAdmin.status, 401);
  const forbiddenAdmin = await request('/admin/dashboard', { token: register.body.data.token });
  assert.equal(forbiddenAdmin.status, 403);

  // 5. Order creation, idempotency, unconfigured online payment fail-closed
  const authenticatedOrderPayload = {
    fulfilmentMethod: 'takeaway',
    paymentMethod: 'cash',
    customerName: 'Guest',
    customerEmail: 'guest@example.test',
    customerPhone: '+910000000000',
    items: [{ menuItemId: 'demo-cardamom-bun', quantity: 1 }],
  };
  const order = await request('/orders', { method: 'POST', token: register.body.data.token, idempotencyKey: 'test-order-key-0001', body: authenticatedOrderPayload });
  assert.equal(order.status, 201);
  assert.equal(order.body.data.status, 'pending');

  const replay = await request('/orders', { method: 'POST', token: register.body.data.token, idempotencyKey: 'test-order-key-0001', body: authenticatedOrderPayload });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.meta.idempotentReplay, true);
  assert.equal(replay.body.data.id, order.body.data.id);

  const changedReplay = await request('/orders', { method: 'POST', token: register.body.data.token, idempotencyKey: 'test-order-key-0001', body: { ...authenticatedOrderPayload, items: [{ menuItemId: 'demo-cardamom-bun', quantity: 2 }] } });
  assert.equal(changedReplay.status, 409);
  assert.equal(changedReplay.body.error.code, 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT');

  const unconfiguredOnline = await request('/orders', {
    method: 'POST',
    body: { fulfilmentMethod: 'takeaway', paymentMethod: 'online', customerName: 'Guest', customerPhone: '+910000000000', items: [{ menuItemId: 'demo-cardamom-bun', quantity: 1 }] },
  });
  assert.equal(unconfiguredOnline.status, 503);
  assert.equal(unconfiguredOnline.body.error.code, 'PAYMENT_PROVIDER_NOT_CONFIGURED');

  // 6. Staff RBAC, Kitchen Concurrency, Cash Confirmation, Loyalty & Feedback Moderation
  const createdAt = new Date().toISOString();
  const manager = { id: 'test-manager', email: 'manager@example.test', role: 'manager', displayName: 'Manager' };
  const kitchen = { id: 'test-kitchen', email: 'kitchen@example.test', role: 'kitchen', displayName: 'Chef' };
  db.prepare('INSERT INTO users (id, email, password_hash, role, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(manager.id, manager.email, await hashPassword('correct horse battery staple'), manager.role, manager.displayName, createdAt, createdAt);
  db.prepare('INSERT INTO users (id, email, password_hash, role, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(kitchen.id, kitchen.email, await hashPassword('correct horse battery staple'), kitchen.role, kitchen.displayName, createdAt, createdAt);

  const managerSession = createSession(db, manager, config);
  const kitchenSession = createSession(db, kitchen, config);

  // Kitchen cannot confirm cash payment or manage staff
  const kitchenCashDenied = await request(`/admin/orders/${order.body.data.id}/payment`, { method: 'POST', token: kitchenSession.token, body: { status: 'paid' } });
  assert.equal(kitchenCashDenied.status, 403);
  const kitchenStaffDenied = await request('/admin/staff', { method: 'POST', token: kitchenSession.token, body: { email: 'x@y.com', password: 'correct horse battery staple', role: 'owner' } });
  assert.equal(kitchenStaffDenied.status, 403);

  const tables = await request('/admin/tables', { token: managerSession.token });
  assert.equal(tables.status, 200);
  assert.equal(tables.body.data.length, 7);

  // Cannot complete unpaid order
  const acceptRes = await request(`/admin/orders/${order.body.data.id}/status`, { method: 'POST', token: managerSession.token, body: { status: 'accepted' } });
  assert.equal(acceptRes.status, 200);
  // Stale expectedStatus rejected
  const conflictStatus = await request(`/admin/orders/${order.body.data.id}/status`, { method: 'POST', token: kitchenSession.token, body: { status: 'preparing', expectedStatus: 'pending' } });
  assert.equal(conflictStatus.status, 409);
  assert.equal(conflictStatus.body.error.code, 'CONCURRENT_STATUS_CONFLICT');

  const prepRes = await request(`/admin/orders/${order.body.data.id}/status`, { method: 'POST', token: kitchenSession.token, body: { status: 'preparing', expectedStatus: 'accepted' } });
  assert.equal(prepRes.status, 200);
  const readyRes = await request(`/admin/orders/${order.body.data.id}/status`, { method: 'POST', token: kitchenSession.token, body: { status: 'ready', expectedStatus: 'preparing' } });
  assert.equal(readyRes.status, 200);

  const unpaidComplete = await request(`/admin/orders/${order.body.data.id}/status`, { method: 'POST', token: managerSession.token, body: { status: 'completed' } });
  assert.equal(unpaidComplete.status, 409);

  const payment = await request(`/admin/orders/${order.body.data.id}/payment`, { method: 'POST', token: managerSession.token, body: { status: 'paid' } });
  assert.equal(payment.status, 200);
  assert.equal(payment.body.data.payment_status, 'paid');

  const completedOrder = await request(`/admin/orders/${order.body.data.id}/status`, { method: 'POST', token: managerSession.token, body: { status: 'completed' } });
  assert.equal(completedOrder.status, 200);

  // Feedback workflow: pending until moderated
  const feedbackCreate = await request('/feedback', { method: 'POST', token: register.body.data.token, body: { orderId: order.body.data.id, rating: 5, comment: 'Excellent bun!' } });
  assert.equal(feedbackCreate.status, 201);
  assert.equal((await request('/feedback')).body.data.length, 0);
  const modApprove = await request(`/admin/feedback/${feedbackCreate.body.data.id}/moderate`, { method: 'POST', token: managerSession.token, body: { status: 'approved' } });
  assert.equal(modApprove.status, 200);
  assert.equal((await request('/feedback')).body.data.length, 1);

  // 7. QR Token Verification, Menu-Only Mode, and Token Revocation
  const qrIssue = await request('/admin/tables/hall-1/qr-token', { method: 'POST', token: managerSession.token, body: { ttlSeconds: 3600 } });
  assert.equal(qrIssue.status, 201);
  const qrMenu = await request(`/qr/menu?token=${encodeURIComponent(qrIssue.body.data.token)}`);
  assert.equal(qrMenu.status, 200);
  assert.equal(qrMenu.body.data.orderingEnabled, false);

  const qrOrderDenied = await request('/orders', {
    method: 'POST',
    body: { fulfilmentMethod: 'dine_in', paymentMethod: 'cash', tableToken: qrIssue.body.data.token, customerName: 'Guest', customerPhone: '+910000000000', items: [{ menuItemId: 'demo-cardamom-bun', quantity: 1 }] },
  });
  assert.equal(qrOrderDenied.status, 403);
  assert.equal(qrOrderDenied.body.error.code, 'QR_ORDERING_DISABLED');

  const qrRevoke = await request('/admin/tables/hall-1/qr-revoke', { method: 'POST', token: managerSession.token, body: {} });
  assert.equal(qrRevoke.status, 200);
  const revokedMenu = await request(`/qr/menu?token=${encodeURIComponent(qrIssue.body.data.token)}`);
  assert.equal(revokedMenu.status, 401);

  // 8. Secure File Upload Validation
  const badUpload = await request('/admin/uploads', {
    method: 'POST',
    token: managerSession.token,
    body: { dataBase64: Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64') },
  });
  assert.equal(badUpload.status, 422);

  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
  const goodUpload = await request('/admin/uploads', {
    method: 'POST',
    token: managerSession.token,
    body: { dataBase64: validPng.toString('base64') },
  });
  assert.equal(goodUpload.status, 201);
  assert.match(goodUpload.body.data.url, /^\/uploads\/img-.*\.png$/);

  // 9. Online Payment Gateway + Signature Verification + Idempotent Webhook + Refund
  config.razorpayKeyId = 'rzp_test_key';
  config.razorpayKeySecret = 'rzp_test_secret_12345';
  config.razorpayWebhookSecret = 'whsec_test_12345';

  const onlineOrder = await request('/orders', {
    method: 'POST',
    token: register.body.data.token,
    body: { fulfilmentMethod: 'takeaway', paymentMethod: 'online', customerName: 'Guest', customerPhone: '+910000000000', items: [{ menuItemId: 'demo-cardamom-bun', quantity: 1 }] },
  });
  assert.equal(onlineOrder.status, 201);
  assert.equal(onlineOrder.body.data.payment_status, 'pending');

  const intent = await request(`/orders/${onlineOrder.body.data.id}/payment-intent`, { method: 'POST', token: register.body.data.token, body: {} });
  assert.equal(intent.status, 201);
  assert.equal(intent.body.data.providerOrderId, 'order_rzp_test_001');

  const forgedSig = await request(`/orders/${onlineOrder.body.data.id}/payment-verify`, {
    method: 'POST',
    token: register.body.data.token,
    body: { razorpay_order_id: 'order_rzp_test_001', razorpay_payment_id: 'pay_rzp_test_001', razorpay_signature: 'forged' },
  });
  assert.equal(forgedSig.status, 400);

  const webhookPayload = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_rzp_test_001', order_id: 'order_rzp_test_001', amount: 22000, status: 'captured' } } },
  });
  const forgedWebhook = await request('/webhooks/payments/razorpay', {
    method: 'POST',
    rawBody: webhookPayload,
    headers: { 'x-razorpay-signature': 'invalid', 'x-razorpay-event-id': 'evt_001' },
  });
  assert.equal(forgedWebhook.status, 401);

  const validWhSig = createHmac('sha256', config.razorpayWebhookSecret).update(webhookPayload).digest('hex');
  const webhookOk = await request('/webhooks/payments/razorpay', {
    method: 'POST',
    rawBody: webhookPayload,
    headers: { 'x-razorpay-signature': validWhSig, 'x-razorpay-event-id': 'evt_001' },
  });
  assert.equal(webhookOk.status, 200);
  assert.equal(webhookOk.body.data.duplicate, false);

  const webhookReplay = await request('/webhooks/payments/razorpay', {
    method: 'POST',
    rawBody: webhookPayload,
    headers: { 'x-razorpay-signature': validWhSig, 'x-razorpay-event-id': 'evt_001' },
  });
  assert.equal(webhookReplay.status, 200);
  assert.equal(webhookReplay.body.data.duplicate, true);

  const paidOrderAfterWh = await request(`/orders/${onlineOrder.body.data.id}`, { token: register.body.data.token });
  assert.equal(paidOrderAfterWh.body.data.payment_status, 'paid');

  const refundRes = await request(`/admin/orders/${onlineOrder.body.data.id}/refund`, {
    method: 'POST',
    token: managerSession.token,
    body: { amountMinor: 22000, reason: 'Customer test refund' },
  });
  assert.equal(refundRes.status, 201);
  assert.equal(refundRes.body.data.status, 'processed');

  // 10. Reports & CSV Export
  const csvExport = await request('/admin/reports/export?format=csv', { token: managerSession.token });
  assert.equal(csvExport.status, 200);
  assert.match(csvExport.body, /"Section","Label"/);

  // 11. Reservation transitions + customer account summary
  const reservationChange = await request(`/admin/reservations/${reservation.body.data.id}/status`, { method: 'POST', token: managerSession.token, body: { status: 'confirmed' } });
  assert.equal(reservationChange.status, 200);
  assert.equal(reservationChange.body.data.status, 'confirmed');

  const invalidReservationChange = await request(`/admin/reservations/${reservation.body.data.id}/status`, { method: 'POST', token: managerSession.token, body: { status: 'pending' } });
  assert.equal(invalidReservationChange.status, 422);

  const account = await request('/account/summary', { token: register.body.data.token });
  assert.equal(account.status, 200);
  assert.equal(account.body.data.orders.length, 2);
  assert.equal(account.body.data.reservations.length, 1);
  assert.ok(account.body.data.loyalty.points > 0);

  // 12. Production CORS origin validation (rejects third-party origin, allows matching reverse-proxy same-origin)
  const { allowedOrigin } = await import('./http-utils.mjs');
  const prodConfig = { ...config, production: true, allowedOrigins: ['https://cafe.example.com'] };
  assert.equal(allowedOrigin({ headers: { origin: 'https://cafe.example.com', host: 'cafe.example.com' } }, prodConfig), 'https://cafe.example.com');
  assert.equal(allowedOrigin({ headers: { origin: 'https://or-nza.onrender.com', host: 'or-nza.onrender.com', 'x-forwarded-proto': 'https' } }, prodConfig), 'https://or-nza.onrender.com');
  assert.throws(() => allowedOrigin({ headers: { origin: 'https://evil.example', host: 'or-nza.onrender.com' } }, prodConfig), { code: 'ORIGIN_DENIED' });

  console.log('API integration & security tests passed.');
} finally {
  db.close();
  mockGateway.close();
  await rm(directory, { recursive: true, force: true });
}
