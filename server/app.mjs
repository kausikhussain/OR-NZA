import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  authenticate,
  createSession,
  hasPermission,
  hashPassword,
  hashToken,
  permissionsForRole,
  revokeAllUserSessions,
  revokeSession,
  validatePassword,
  verifyPassword,
} from './auth.mjs';
import {
  calculateQuote,
  createOrder,
  handleRazorpayWebhook,
  initiateOnlinePayment,
  listMenu,
  orderSummary,
  processRefund,
  redeemLoyaltyReward,
  serializeMenu,
  transitionOrderStatus,
  verifyOnlinePayment,
} from './commerce-service.mjs';
import { audit, withTransaction } from './db.mjs';
import {
  ApiError,
  UPLOAD_LIMIT,
  allowedOrigin,
  canonicalJson,
  cleanText,
  createRateLimiter,
  detectImageFormat,
  fail,
  id,
  isIdentifier,
  minorInteger,
  now,
  parseIdempotencyKey,
  readJson,
  readRawBody,
  sendJson,
  validDate,
  validEmail,
} from './http-utils.mjs';
import {
  buildDashboardOverview,
  buildReports,
  cancelCustomerReservation,
  createRealtimeHub,
  createReservation,
  createReservationHold,
  createStaffAccount,
  exportReportsCsv,
  getAvailableTables,
  getVenueAvailability,
  recordPurchaseEntry,
  releaseReservationHold,
  updateStaffAccount,
} from './operations-service.mjs';
import {
  getEffectiveSettings,
  publicSettings,
  signQrToken,
  updateBusinessSettings,
  verifyQrToken,
} from './settings-service.mjs';

const staffRoles = ['owner', 'admin', 'manager', 'cashier', 'kitchen', 'inventory'];

function requireUser(user) {
  if (!user) fail(401, 'AUTH_REQUIRED', 'Authentication is required.');
  return user;
}

function requirePermission(user, permission) {
  const current = requireUser(user);
  if (!hasPermission(current, permission)) {
    fail(403, 'FORBIDDEN', 'You do not have permission for this action.');
  }
  return current;
}

function createAuthToken(db, userId, kind, ttlMs) {
  const rawToken = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  db.prepare('INSERT INTO auth_tokens (id, user_id, kind, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id(), userId, kind, hashToken(rawToken), expiresAt, now());
  return { token: rawToken, expiresAt };
}

export function createApiApp({ db, config }) {
  const rateLimit = createRateLimiter();
  const hub = createRealtimeHub();
  const venueHub = createRealtimeHub();
  const emitVenueAndAdmin = (event, data = {}) => {
    hub.emit(event, data);
    if (event === 'reservation.updated' || event === 'hold.updated' || event === 'table.updated') {
      venueHub.emit('venue.updated', {
        tableId: data.tableId || null,
        serviceDate: data.serviceDate || null,
        serviceTime: data.serviceTime || null,
        status: data.status || null,
      });
    }
  };

  return async function handler(req, res) {
    const origin = (() => {
      try { return allowedOrigin(req, config); } catch (error) { return error; }
    })();
    if (origin instanceof Error) {
      return sendJson(res, origin.status || 403, { error: { code: origin.code, message: origin.message } });
    }

    const baseHeaders = {
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      ...(config.production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
      ...(origin ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {}),
    };
    const send = (status, body, extraHeaders = {}) => sendJson(res, status, body, { ...baseHeaders, ...extraHeaders });

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...baseHeaders,
        'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'access-control-allow-headers': 'Content-Type, Authorization, Idempotency-Key, X-Venue-Session',
        'access-control-max-age': '600',
      });
      return res.end();
    }

    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (!url.pathname.startsWith('/api/')) return send(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });

      // Webhooks verify raw body signatures before JSON parsing and use separate rate limits.
      if (req.method === 'POST' && url.pathname === '/api/webhooks/payments/razorpay') {
        const rawBody = await readRawBody(req, 256 * 1024);
        const signature = req.headers['x-razorpay-signature'];
        const eventIdHeader = req.headers['x-razorpay-event-id'];
        const result = handleRazorpayWebhook(db, config, rawBody, signature, eventIdHeader, hub.emit);
        return send(200, { ok: true, data: result });
      }

      const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      const remote = (config.production && forwardedFor) ? forwardedFor : (req.socket?.remoteAddress || 'unknown');
      const isAuthPath = url.pathname.startsWith('/api/auth/');
      const isUploadPath = url.pathname === '/api/admin/uploads';
      rateLimit(`${remote}:${isAuthPath ? 'auth' : 'api'}`, isAuthPath ? 20 : 180, 60_000);

      const user = authenticate(db, req.headers.authorization);
      const settings = getEffectiveSettings(db, config);

      // SSE Stream for Kitchen Display and Admin Dashboard
      if (req.method === 'GET' && url.pathname === '/api/admin/events') {
        const current = requireUser(user);
        if (!hasPermission(current, 'orders.read') && !hasPermission(current, 'reservations.read')) {
          fail(403, 'FORBIDDEN', 'Staff permission is required for live events.');
        }
        res.writeHead(200, {
          ...baseHeaders,
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ role: current.role, timestamp: now() })}\n\n`);
        if (config.vercel) { res.end(); return; }
        const unsubscribe = hub.subscribe(res);
        const keepalive = setInterval(() => {
          try { res.write(': keepalive\n\n'); } catch { clearInterval(keepalive); unsubscribe(); }
        }, 25_000);
        req.on?.('close', () => { clearInterval(keepalive); unsubscribe(); });
        return;
      }

      // Public non-PII SSE Stream for live 3D Venue / Floor Plan table state
      if (req.method === 'GET' && url.pathname === '/api/venue/events') {
        res.writeHead(200, {
          ...baseHeaders,
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ timestamp: now() })}\n\n`);
        if (config.vercel) { res.end(); return; }
        const unsubscribe = venueHub.subscribe(res);
        const keepalive = setInterval(() => {
          try { res.write(': keepalive\n\n'); } catch { clearInterval(keepalive); unsubscribe(); }
        }, 25_000);
        req.on?.('close', () => { clearInterval(keepalive); unsubscribe(); });
        return;
      }

      // Uploads route handles JSON-wrapped base64 images up to 5MB
      if (req.method === 'POST' && isUploadPath) {
        const current = requirePermission(user, 'menu.write');
        const body = await readJson(req, UPLOAD_LIMIT * 1.45);
        const rawBase64 = cleanText(body.dataBase64, UPLOAD_LIMIT * 1.4);
        const stripped = rawBase64.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
        if (!stripped) fail(422, 'INVALID_IMAGE_FILE', 'Image payload is required.');
        const buffer = Buffer.from(stripped, 'base64');
        if (!buffer.length || buffer.length > UPLOAD_LIMIT) fail(413, 'PAYLOAD_TOO_LARGE', 'Image must be 5 MB or smaller.');
        const detected = detectImageFormat(buffer);
        if (!detected) fail(422, 'INVALID_IMAGE_FILE', 'Only valid PNG, JPEG, and WebP images are permitted.');

        mkdirSync(config.uploadsDir, { recursive: true });
        const filename = `img-${randomUUID()}.${detected.ext}`;
        writeFileSync(join(config.uploadsDir, filename), buffer);
        const uploadId = id();
        db.prepare('INSERT INTO media_uploads (id, filename, mime_type, byte_size, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(uploadId, filename, detected.mimeType, buffer.length, current.id, now());
        audit(db, { id: id(), actorId: current.id, action: 'media.uploaded', entityType: 'media_upload', entityId: uploadId, metadata: { filename, byteSize: buffer.length } });
        return send(201, { data: { id: uploadId, url: `/uploads/${filename}`, mimeType: detected.mimeType, byteSize: buffer.length } });
      }

      const body = await readJson(req);

      const handledPublic = await handlePublicRoutes({ req, url, body, db, config, settings, user, send, emitEvent: emitVenueAndAdmin });
      if (handledPublic) return;

      const handledAuth = await handleAuthAndAccountRoutes({ url, req, body, db, config, settings, user, send });
      if (handledAuth) return;

      const handledOrders = await handleOrderAndPaymentRoutes({ url, req, body, db, config, settings, user, send, emitEvent: hub.emit });
      if (handledOrders) return;

      const handledAdmin = await handleAdminRoutes({ url, req, res, baseHeaders, body, db, config, settings, user, send, emitEvent: emitVenueAndAdmin });
      if (handledAdmin) return;

      return send(404, { error: { code: 'NOT_FOUND', message: 'Route not found.' } });
    } catch (error) {
      if (error instanceof ApiError) {
        return send(error.status, { error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } });
      }
      console.error('API request failed', { method: req.method, path: req.url, error: error?.message });
      return send(500, { error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } });
    }
  };
}

async function handlePublicRoutes({ req, url, body, db, config, settings, user, send, emitEvent }) {
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return send(200, { ok: true, service: 'cafe-platform-api', timestamp: now(), demoData: config.seedDemoData }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/settings') {
    return send(200, { data: publicSettings(db, config) }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/menu/categories') {
    const categories = db.prepare('SELECT id, name, sort_order AS sortOrder FROM menu_categories WHERE active = 1 ORDER BY sort_order, name').all();
    return send(200, { data: categories, meta: { demoData: config.seedDemoData } }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/menu/items') {
    return send(200, { data: listMenu(db, url.searchParams), meta: { demoData: config.seedDemoData, currency: settings.currency } }), true;
  }
  const publicMenuMatch = /^\/api\/menu\/items\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'GET' && publicMenuMatch) {
    const item = db.prepare('SELECT i.*, c.name AS category_name FROM menu_items i JOIN menu_categories c ON c.id = i.category_id WHERE i.id = ? AND i.archived_at IS NULL AND c.active = 1').get(publicMenuMatch[1]);
    if (!item) fail(404, 'ITEM_NOT_FOUND', 'Menu item was not found.');
    return send(200, { data: serializeMenu(db, item), meta: { currency: settings.currency } }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/coupons/public') {
    const ts = now();
    const coupons = db.prepare(`SELECT code, description, kind, amount, minimum_subtotal_minor AS minimumSubtotalMinor, ends_at AS endsAt
      FROM coupons WHERE active = 1 AND featured_public = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)
      AND (usage_limit IS NULL OR used_count < usage_limit) ORDER BY created_at DESC LIMIT 6`).all(ts, ts);
    return send(200, { data: coupons }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/feedback') {
    const reviews = db.prepare(`SELECT id, author_name AS authorName, rating, comment, created_at AS createdAt
      FROM customer_feedback WHERE moderation_status = 'approved' ORDER BY created_at DESC LIMIT 12`).all();
    const stats = db.prepare("SELECT count(*) AS count, round(avg(rating), 1) AS average FROM customer_feedback WHERE moderation_status = 'approved'").get();
    return send(200, { data: reviews, meta: { count: stats.count, average: stats.count > 0 ? stats.average : null } }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/loyalty/rewards') {
    const rewards = db.prepare('SELECT id, title, description, points_cost AS pointsCost, discount_minor AS discountMinor FROM loyalty_rewards WHERE active = 1 ORDER BY points_cost ASC').all();
    return send(200, { data: rewards }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/pricing/quote') {
    return send(200, { data: calculateQuote(db, settings, body, user) }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/venue/availability') {
    const input = {
      date: url.searchParams.get('date'),
      time: url.searchParams.get('time'),
      guests: url.searchParams.get('guests') || '2',
    };
    const sessionToken = req.headers['x-venue-session'] || url.searchParams.get('sessionToken');
    const tables = getVenueAvailability(db, settings, config, input, sessionToken);
    return send(200, { data: tables, meta: { approvalRequired: !settings.reservationAutoConfirm } }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/reservations/availability') {
    const tables = getAvailableTables(db, settings, config, body, req.headers['x-venue-session'] || body.sessionToken);
    return send(200, { data: tables, meta: { approvalRequired: !settings.reservationAutoConfirm } }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/reservations/hold') {
    const hold = createReservationHold(db, settings, config, body, req.headers['x-venue-session'] || body.sessionToken, emitEvent);
    return send(201, { data: hold }), true;
  }
  const holdReleaseMatch = /^\/api\/reservations\/hold\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'DELETE' && holdReleaseMatch) {
    const result = releaseReservationHold(db, holdReleaseMatch[1], req.headers['x-venue-session'] || url.searchParams.get('sessionToken'), emitEvent);
    return send(200, { data: result }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/reservations') {
    const reservation = createReservation(db, settings, config, user, { ...body, holdSessionToken: body.holdSessionToken || req.headers['x-venue-session'] || body.sessionToken }, emitEvent);
    return send(201, {
      data: reservation,
      meta: {
        confirmed: reservation.status === 'confirmed',
        message: reservation.status === 'confirmed'
          ? 'Reservation is confirmed and stored.'
          : 'Reservation request is stored pending café confirmation.',
      },
    }), true;
  }
  const resLookupMatch = /^\/api\/reservations\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'GET' && resLookupMatch) {
    const row = db.prepare(`SELECT r.id, r.reference, r.service_date AS serviceDate, r.service_time AS serviceTime, r.guests,
      r.customer_name AS customerName, r.customer_phone AS customerPhone, r.customer_id AS customerId, r.customer_email AS customerEmail,
      r.special_request AS specialRequest, r.seat_label AS seatLabel, r.occasion, r.status, t.label AS tableLabel, t.zone
      FROM reservations r JOIN restaurant_tables t ON t.id = r.table_id WHERE r.reference = ? OR r.id = ?`).get(resLookupMatch[1], resLookupMatch[1]);
    if (!row) fail(404, 'RESERVATION_NOT_FOUND', 'Reservation was not found.');
    const phoneQuery = cleanText(url.searchParams.get('phone'), 32);
    const byUser = user && ((row.customerId && row.customerId === user.id) || (row.customerEmail && row.customerEmail.toLowerCase() === user.email.toLowerCase()) || staffRoles.includes(user.role));
    const byPhone = phoneQuery && row.customerPhone.replace(/\s+/g, '') === phoneQuery.replace(/\s+/g, '');
    if (!byUser && !byPhone) fail(403, 'FORBIDDEN', 'Provide the booking phone number or sign in to view this reservation.');
    return send(200, {
      data: {
        id: row.id, reference: row.reference, serviceDate: row.serviceDate, serviceTime: row.serviceTime,
        guests: row.guests, customerName: row.customerName, specialRequest: row.specialRequest,
        seatLabel: row.seatLabel, occasion: row.occasion,
        status: row.status, tableLabel: row.tableLabel, zone: row.zone,
      },
    }), true;
  }
  const resCancelMatch = /^\/api\/reservations\/([^/]+)\/cancel$/.exec(url.pathname);
  if (req.method === 'POST' && resCancelMatch) {
    const updated = cancelCustomerReservation(db, user, resCancelMatch[1], body, emitEvent);
    return send(200, { data: updated }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/qr/menu') {
    const claims = verifyQrToken(db, config, url.searchParams.get('token'));
    if (!claims) fail(401, 'INVALID_QR_TOKEN', 'QR token is invalid, expired, or revoked.');
    return send(200, {
      data: {
        table: { id: claims.table.id, label: claims.table.label, zone: claims.table.zone, seats: claims.table.seats },
        menu: listMenu(db, url.searchParams),
        orderingEnabled: settings.qrOrderingEnabled,
      },
    }), true;
  }
  return false;
}

async function handleAuthAndAccountRoutes({ url, req, body, db, config, settings, user, send }) {
  if (req.method === 'POST' && url.pathname === '/api/auth/register') {
    if (!settings.customerRegistrationEnabled) fail(503, 'REGISTRATION_DISABLED', 'Customer registration is not configured.');
    const email = cleanText(body.email, 254).toLowerCase();
    const password = body.password;
    const displayName = cleanText(body.displayName, 80);
    if (!validEmail(email) || !validatePassword(password)) {
      fail(422, 'INVALID_CREDENTIALS', 'Provide a valid email and a password with at least 12 characters.');
    }
    if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
      fail(409, 'EMAIL_EXISTS', 'An account already exists for this email.');
    }
    const created = now();
    const account = { id: id(), email, role: 'customer', permissions: [], displayName, emailVerified: false };
    db.prepare('INSERT INTO users (id, email, password_hash, role, display_name, phone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(account.id, account.email, await hashPassword(password), account.role, account.displayName || null, cleanText(body.phone, 32) || null, created, created);
    const verifyToken = createAuthToken(db, account.id, 'email_verify', 86_400_000);
    const session = createSession(db, account, config);
    return send(201, {
      data: { user: account, ...session },
      meta: {
        emailVerificationRequired: true,
        ...(!config.production ? { devVerificationToken: verifyToken.token } : {}),
      },
    }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/login') {
    const email = cleanText(body.email, 254).toLowerCase();
    const password = body.password;
    const account = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!account || account.disabled_at || !await verifyPassword(password || '', account.password_hash)) {
      fail(401, 'INVALID_LOGIN', 'Email or password is incorrect.');
    }
    const userResponse = {
      id: account.id,
      email: account.email,
      role: account.role,
      permissions: permissionsForRole(account.role),
      displayName: account.display_name,
      phone: account.phone || null,
      emailVerified: Boolean(account.email_verified_at),
    };
    return send(200, { data: { user: userResponse, ...createSession(db, userResponse, config) } }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
    const current = requireUser(user);
    revokeSession(db, current.sessionId);
    return send(200, { data: { loggedOut: true } }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/auth/logout-all') {
    const current = requireUser(user);
    revokeAllUserSessions(db, current.id);
    return send(200, { data: { loggedOutAll: true } }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/auth/me') {
    return send(200, { data: requireUser(user) }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/resend-verification') {
    const current = requireUser(user);
    if (current.emailVerified) return send(200, { data: { alreadyVerified: true } }), true;
    const tokenObj = createAuthToken(db, current.id, 'email_verify', 86_400_000);
    return send(200, {
      data: { requested: true },
      meta: {
        message: 'Verification token generated. Configure an email delivery provider before sending live emails.',
        ...(!config.production ? { devVerificationToken: tokenObj.token } : {}),
      },
    }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/verify-email') {
    const token = cleanText(body.token, 128);
    if (!token) fail(422, 'INVALID_TOKEN', 'Verification token is required.');
    const record = db.prepare("SELECT * FROM auth_tokens WHERE token_hash = ? AND kind = 'email_verify' AND used_at IS NULL AND expires_at > ?")
      .get(hashToken(token), now());
    if (!record) fail(400, 'INVALID_OR_EXPIRED_TOKEN', 'Verification token is invalid or expired.');
    const ts = now();
    withTransaction(db, () => {
      db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').run(ts, record.id);
      db.prepare('UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?').run(ts, ts, record.user_id);
      audit(db, { id: id(), actorId: record.user_id, action: 'account.email_verified', entityType: 'user', entityId: record.user_id });
    });
    return send(200, { data: { verified: true } }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/forgot-password') {
    const email = cleanText(body.email, 254).toLowerCase();
    let devToken = null;
    if (validEmail(email)) {
      const account = db.prepare('SELECT id, disabled_at FROM users WHERE email = ?').get(email);
      if (account && !account.disabled_at) {
        const created = createAuthToken(db, account.id, 'password_reset', 3_600_000);
        if (!config.production) devToken = created.token;
      }
    }
    return send(200, {
      data: { requested: true },
      meta: {
        message: 'If an active account matches that email, a password reset instruction has been issued.',
        ...(devToken ? { devResetToken: devToken } : {}),
      },
    }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/auth/reset-password') {
    const token = cleanText(body.token, 128);
    const password = body.password;
    if (!token || !validatePassword(password)) fail(422, 'INVALID_RESET_REQUEST', 'Provide a valid reset token and password (12+ chars).');
    const record = db.prepare("SELECT * FROM auth_tokens WHERE token_hash = ? AND kind = 'password_reset' AND used_at IS NULL AND expires_at > ?")
      .get(hashToken(token), now());
    if (!record) fail(400, 'INVALID_OR_EXPIRED_TOKEN', 'Reset token is invalid or expired.');
    const passwordHash = await hashPassword(password);
    const ts = now();
    withTransaction(db, () => {
      db.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').run(ts, record.id);
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(passwordHash, ts, record.user_id);
      revokeAllUserSessions(db, record.user_id);
      audit(db, { id: id(), actorId: record.user_id, action: 'account.password_reset', entityType: 'user', entityId: record.user_id });
    });
    return send(200, { data: { reset: true } }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/account/summary') {
    const current = requireUser(user);
    const orders = db.prepare(`SELECT * FROM orders
      WHERE customer_id = ? OR (customer_id IS NULL AND lower(customer_email) = lower(?))
      ORDER BY created_at DESC LIMIT 100`).all(current.id, current.email).map((order) => orderSummary(db, order));
    const reservations = db.prepare(`SELECT r.id, r.reference, r.service_date AS serviceDate, r.service_time AS serviceTime, r.guests,
      r.special_request AS specialRequest, r.status, r.created_at AS createdAt, r.updated_at AS updatedAt,
      t.id AS tableId, t.label AS tableLabel, t.zone
      FROM reservations r JOIN restaurant_tables t ON t.id = r.table_id
      WHERE r.customer_id = ? OR lower(r.customer_email) = lower(?)
      ORDER BY r.service_date DESC, r.service_time DESC LIMIT 100`).all(current.id, current.email);
    const loyaltyAccount = db.prepare('SELECT points, lifetime_points AS lifetimePoints, tier, updated_at AS updatedAt FROM loyalty_accounts WHERE user_id = ?')
      .get(current.id) || { points: 0, lifetimePoints: 0, tier: 'Member', updatedAt: null };
    const loyaltyTransactions = db.prepare(`SELECT id, order_id AS orderId, delta_points AS deltaPoints, reason, created_at AS createdAt
      FROM loyalty_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`).all(current.id);
    const addresses = db.prepare(`SELECT id, label, recipient_name AS recipientName, phone, line1, line2, city, postal_code AS postalCode, instructions, is_default AS isDefault
      FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC`).all(current.id);
    const reviewedOrderIds = new Set(db.prepare('SELECT order_id FROM customer_feedback WHERE user_id = ?').all(current.id).map((r) => r.order_id));
    const rewards = db.prepare('SELECT id, title, description, points_cost AS pointsCost, discount_minor AS discountMinor FROM loyalty_rewards WHERE active = 1 ORDER BY points_cost ASC').all();
    return send(200, {
      data: {
        user: current,
        orders: orders.map((order) => ({ ...order, reviewed: reviewedOrderIds.has(order.id) })),
        reservations,
        addresses,
        loyalty: { ...loyaltyAccount, transactions: loyaltyTransactions, rewards },
      },
    }), true;
  }

  if (req.method === 'PATCH' && url.pathname === '/api/account/profile') {
    const current = requireUser(user);
    const displayName = body.displayName !== undefined ? cleanText(body.displayName, 80) : current.displayName;
    const phone = body.phone !== undefined ? cleanText(body.phone, 32) : current.phone;
    const ts = now();
    db.prepare('UPDATE users SET display_name = ?, phone = ?, updated_at = ? WHERE id = ?')
      .run(displayName || null, phone || null, ts, current.id);
    return send(200, { data: { ...current, displayName: displayName || null, phone: phone || null } }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/account/addresses') {
    const current = requireUser(user);
    const rows = db.prepare(`SELECT id, label, recipient_name AS recipientName, phone, line1, line2, city, postal_code AS postalCode, instructions, is_default AS isDefault
      FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, created_at DESC`).all(current.id);
    return send(200, { data: rows }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/addresses') {
    const current = requireUser(user);
    const label = cleanText(body.label, 40) || 'Address';
    const recipientName = cleanText(body.recipientName, 100);
    const phone = cleanText(body.phone, 32);
    const line1 = cleanText(body.line1, 160);
    const city = cleanText(body.city, 80);
    const postalCode = cleanText(body.postalCode, 20);
    if (!recipientName || !phone || !line1 || !city || !postalCode) fail(422, 'INVALID_ADDRESS', 'Complete address fields are required.');
    const ts = now();
    const addrId = id();
    withTransaction(db, () => {
      if (body.isDefault) db.prepare('UPDATE user_addresses SET is_default = 0 WHERE user_id = ?').run(current.id);
      db.prepare(`INSERT INTO user_addresses (id, user_id, label, recipient_name, phone, line1, line2, city, postal_code, instructions, is_default, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(addrId, current.id, label, recipientName, phone, line1, cleanText(body.line2, 160) || null, city, postalCode, cleanText(body.instructions, 200) || null, body.isDefault ? 1 : 0, ts, ts);
    });
    return send(201, { data: { id: addrId, label, recipientName, phone, line1, city, postalCode } }), true;
  }

  const addrDeleteMatch = /^\/api\/account\/addresses\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'DELETE' && addrDeleteMatch) {
    const current = requireUser(user);
    const resDel = db.prepare('DELETE FROM user_addresses WHERE id = ? AND user_id = ?').run(addrDeleteMatch[1], current.id);
    if (resDel.changes === 0) fail(404, 'ADDRESS_NOT_FOUND', 'Address was not found.');
    return send(200, { data: { deleted: true } }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/account/delete-request') {
    const current = requireUser(user);
    const account = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(current.id);
    if (!await verifyPassword(body.password || '', account.password_hash)) {
      fail(401, 'INVALID_PASSWORD', 'Current password confirmation is required.');
    }
    const ts = now();
    withTransaction(db, () => {
      db.prepare('UPDATE users SET deletion_requested_at = ?, disabled_at = ?, updated_at = ? WHERE id = ?').run(ts, ts, ts, current.id);
      revokeAllUserSessions(db, current.id);
      audit(db, { id: id(), actorId: current.id, action: 'account.deletion_requested', entityType: 'user', entityId: current.id });
    });
    return send(200, { data: { deletionRequested: true, requestedAt: ts } }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/loyalty/redeem') {
    const current = requireUser(user);
    const voucher = redeemLoyaltyReward(db, current, body.rewardId);
    return send(201, { data: voucher }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/feedback') {
    const current = requireUser(user);
    const orderId = cleanText(body.orderId, 80);
    const rating = Number(body.rating);
    const comment = cleanText(body.comment, 600);
    if (!isIdentifier(orderId) || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      fail(422, 'INVALID_FEEDBACK', 'Provide a completed order and an integer rating from 1 to 5.');
    }
    const order = db.prepare("SELECT id, customer_id, status FROM orders WHERE id = ?").get(orderId);
    if (!order || order.customer_id !== current.id || order.status !== 'completed') {
      fail(403, 'ORDER_NOT_ELIGIBLE', 'Feedback can only be submitted for your completed orders.');
    }
    if (db.prepare('SELECT id FROM customer_feedback WHERE order_id = ?').get(order.id)) {
      fail(409, 'FEEDBACK_ALREADY_EXISTS', 'Feedback has already been recorded for this order.');
    }
    const feedbackId = id();
    const authorName = cleanText(current.displayName, 80) || 'Verified Guest';
    db.prepare('INSERT INTO customer_feedback (id, order_id, user_id, author_name, rating, comment, moderation_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(feedbackId, order.id, current.id, authorName, rating, comment, 'pending', now());
    return send(201, { data: { id: feedbackId, moderationStatus: 'pending' } }), true;
  }

  return false;
}

async function handleOrderAndPaymentRoutes({ url, req, body, db, config, settings, user, send, emitEvent }) {
  if (req.method === 'POST' && url.pathname === '/api/orders') {
    const idempotencyKey = parseIdempotencyKey(req.headers['idempotency-key']);
    const result = createOrder(db, config, settings, user, body, idempotencyKey, canonicalJson(body), emitEvent);
    if (result.replay) {
      return send(200, { data: result.order, meta: { idempotentReplay: true, payment: 'No new payment or order was created.' } }), true;
    }
    return send(201, {
      data: result.order,
      meta: {
        payment: result.order.payment_method === 'online'
          ? 'Complete online checkout via payment-intent; payment status is finalized server-side.'
          : 'Cash payment must be confirmed by authorised staff; no payment was simulated.',
      },
    }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/orders') {
    const current = requireUser(user);
    const rows = current.role === 'customer'
      ? db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 100').all(current.id)
      : (requirePermission(current, 'orders.read'), db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 250').all());
    return send(200, { data: rows.map((order) => orderSummary(db, order)) }), true;
  }

  const orderMatch = /^\/api\/orders\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'GET' && orderMatch) {
    const current = requireUser(user);
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderMatch[1]);
    if (!order) fail(404, 'ORDER_NOT_FOUND', 'Order was not found.');
    if (current.role === 'customer' && order.customer_id !== current.id) fail(403, 'FORBIDDEN', 'You do not have access to this order.');
    if (current.role !== 'customer' && order.customer_id !== current.id) requirePermission(current, 'orders.read');
    return send(200, { data: orderSummary(db, order) }), true;
  }

  const customerCancelMatch = /^\/api\/orders\/([^/]+)\/cancel$/.exec(url.pathname);
  if (req.method === 'POST' && customerCancelMatch) {
    const current = requireUser(user);
    const updated = withTransaction(db, () => {
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(customerCancelMatch[1]);
      if (!order) fail(404, 'ORDER_NOT_FOUND', 'Order was not found.');
      if (order.customer_id !== current.id && !hasPermission(current, 'orders.cancel')) fail(403, 'FORBIDDEN', 'You cannot cancel this order.');
      if (order.status !== 'pending') fail(409, 'CANNOT_CANCEL_ORDER', 'Only pending orders can be cancelled by customers.');
      const ts = now();
      const reason = cleanText(body.reason, 240) || 'Customer cancelled while pending';
      if (order.loyalty_points_redeemed > 0 && order.customer_id) {
        db.prepare('UPDATE loyalty_accounts SET points = points + ?, updated_at = ? WHERE user_id = ?')
          .run(order.loyalty_points_redeemed, ts, order.customer_id);
      }
      db.prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?").run(ts, order.id);
      db.prepare('INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id(), order.id, order.status, 'cancelled', current.id, reason, ts);
      audit(db, { id: id(), actorId: current.id, action: 'order.customer_cancelled', entityType: 'order', entityId: order.id });
      return orderSummary(db, db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id));
    });
    emitEvent?.('order.updated', { orderId: updated.id, status: updated.status });
    return send(200, { data: updated }), true;
  }

  const intentMatch = /^\/api\/orders\/([^/]+)\/payment-intent$/.exec(url.pathname);
  if (req.method === 'POST' && intentMatch) {
    const intent = await initiateOnlinePayment(db, config, settings, user, intentMatch[1]);
    return send(201, { data: intent }), true;
  }

  const verifyMatch = /^\/api\/orders\/([^/]+)\/payment-verify$/.exec(url.pathname);
  if (req.method === 'POST' && verifyMatch) {
    const updated = await verifyOnlinePayment(db, config, user, verifyMatch[1], body, emitEvent);
    return send(200, { data: updated }), true;
  }

  return false;
}

async function handleAdminRoutes({ url, req, res, baseHeaders, body, db, config, settings, user, send, emitEvent }) {
  if (!url.pathname.startsWith('/api/admin/')) return false;

  if (req.method === 'GET' && url.pathname === '/api/admin/dashboard') {
    requirePermission(user, 'dashboard.read');
    return send(200, { data: buildDashboardOverview(db, url.searchParams) }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/orders') {
    requirePermission(user, 'orders.read');
    const status = url.searchParams.get('status');
    const q = cleanText(url.searchParams.get('q'), 80);
    const clauses = [];
    const params = [];
    if (status && status !== 'all') { clauses.push('status = ?'); params.push(status); }
    if (q) { clauses.push('(reference LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)'); const m = `%${q}%`; params.push(m, m, m); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db.prepare(`SELECT * FROM orders ${where} ORDER BY created_at DESC LIMIT 250`).all(...params);
    return send(200, { data: rows.map((order) => orderSummary(db, order)) }), true;
  }

  const statusMatch = /^\/api\/admin\/orders\/([^/]+)\/status$/.exec(url.pathname);
  if (req.method === 'POST' && statusMatch) {
    const current = requireUser(user);
    const updated = transitionOrderStatus(db, settings, current, statusMatch[1], body, emitEvent);
    return send(200, { data: updated }), true;
  }

  const paymentMatch = /^\/api\/admin\/orders\/([^/]+)\/payment$/.exec(url.pathname);
  if (req.method === 'POST' && paymentMatch) {
    const current = requirePermission(user, 'orders.payment_cash');
    if (body.status !== 'paid') fail(422, 'INVALID_PAYMENT_STATUS', 'Only a confirmed cash payment can be recorded here.');
    const result = withTransaction(db, () => {
      const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(paymentMatch[1]);
      if (!order) fail(404, 'ORDER_NOT_FOUND', 'Order was not found.');
      if (order.payment_method !== 'cash') fail(409, 'PAYMENT_PROVIDER_REQUIRED', 'Online payment status must be updated through a verified provider webhook.');
      if (order.payment_status === 'paid') return orderSummary(db, order);
      db.prepare('UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?').run('paid', now(), order.id);
      audit(db, { id: id(), actorId: current.id, action: 'cash_payment.confirmed', entityType: 'order', entityId: order.id });
      return orderSummary(db, db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id));
    });
    emitEvent?.('order.updated', { orderId: result.id, paymentStatus: result.payment_status });
    return send(200, { data: result }), true;
  }

  const refundMatch = /^\/api\/admin\/orders\/([^/]+)\/refund$/.exec(url.pathname);
  if (req.method === 'POST' && refundMatch) {
    const current = requirePermission(user, 'orders.refund');
    const refund = await processRefund(db, config, current, refundMatch[1], body, emitEvent);
    return send(201, { data: refund }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/reservations') {
    requirePermission(user, 'reservations.read');
    const date = url.searchParams.get('date');
    const status = url.searchParams.get('status');
    const clauses = [];
    const params = [];
    if (date && validDate(date)) { clauses.push('r.service_date = ?'); params.push(date); }
    if (status && status !== 'all') { clauses.push('r.status = ?'); params.push(status); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db.prepare(`SELECT r.*, t.label AS table_label, t.zone, t.seats AS table_seats
      FROM reservations r JOIN restaurant_tables t ON t.id = r.table_id ${where}
      ORDER BY r.service_date DESC, r.service_time ASC LIMIT 250`).all(...params);
    return send(200, { data: rows }), true;
  }

  const reservationStatusMatch = /^\/api\/admin\/reservations\/([^/]+)\/status$/.exec(url.pathname);
  if (req.method === 'POST' && reservationStatusMatch) {
    const current = requirePermission(user, 'reservations.write');
    const nextStatus = body.status;
    const transitions = { pending: ['confirmed', 'cancelled'], confirmed: ['cancelled', 'no_show'], cancelled: [], no_show: [] };
    if (!['confirmed', 'cancelled', 'no_show'].includes(nextStatus)) {
      fail(422, 'INVALID_RESERVATION_STATUS', 'Reservation status must be confirmed, cancelled, or no_show.');
    }
    const reservation = withTransaction(db, () => {
      const record = db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservationStatusMatch[1]);
      if (!record) fail(404, 'RESERVATION_NOT_FOUND', 'Reservation was not found.');
      if (!transitions[record.status].includes(nextStatus)) fail(409, 'INVALID_RESERVATION_TRANSITION', 'This reservation transition is not permitted.');
      const ts = now();
      db.prepare('UPDATE reservations SET status = ?, cancellation_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?')
        .run(nextStatus, nextStatus === 'cancelled' ? (cleanText(body.reason, 240) || null) : record.cancellation_reason, nextStatus === 'cancelled' ? ts : record.cancelled_at, ts, record.id);
      audit(db, { id: id(), actorId: current.id, action: 'reservation.status_changed', entityType: 'reservation', entityId: record.id, metadata: { from: record.status, to: nextStatus } });
      return { ...record, status: nextStatus, updated_at: ts };
    });
    emitEvent?.('reservation.updated', { reservationId: reservation.id, status: reservation.status });
    return send(200, { data: reservation }), true;
  }

  const reservationAssignMatch = /^\/api\/admin\/reservations\/([^/]+)\/assign-table$/.exec(url.pathname);
  if (req.method === 'POST' && reservationAssignMatch) {
    const current = requirePermission(user, 'reservations.write');
    if (!isIdentifier(body.tableId)) fail(422, 'INVALID_TABLE', 'Provide a valid table ID.');
    const updated = withTransaction(db, () => {
      const record = db.prepare('SELECT * FROM reservations WHERE id = ?').get(reservationAssignMatch[1]);
      if (!record) fail(404, 'RESERVATION_NOT_FOUND', 'Reservation was not found.');
      if (!['pending', 'confirmed'].includes(record.status)) fail(409, 'RESERVATION_CLOSED', 'Closed reservations cannot be reassigned.');
      const table = db.prepare('SELECT * FROM restaurant_tables WHERE id = ? AND active = 1').get(body.tableId);
      if (!table) fail(404, 'TABLE_NOT_FOUND', 'Target table was not found or inactive.');
      if (table.seats < record.guests) fail(422, 'INSUFFICIENT_SEATS', `Target table has ${table.seats} seats for ${record.guests} guests.`);
      const conflict = db.prepare("SELECT id FROM reservations WHERE table_id = ? AND service_date = ? AND service_time = ? AND status IN ('pending','confirmed') AND id != ?")
        .get(table.id, record.service_date, record.service_time, record.id);
      if (conflict) fail(409, 'TABLE_CONFLICT', 'Target table already has an active reservation at this slot.');
      const ts = now();
      db.prepare('UPDATE reservations SET table_id = ?, updated_at = ? WHERE id = ?').run(table.id, ts, record.id);
      audit(db, { id: id(), actorId: current.id, action: 'reservation.table_assigned', entityType: 'reservation', entityId: record.id, metadata: { fromTable: record.table_id, toTable: table.id } });
      return { ...record, table_id: table.id, table_label: table.label, updated_at: ts };
    });
    emitEvent?.('reservation.updated', { reservationId: updated.id, tableId: updated.table_id });
    return send(200, { data: updated }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/tables') {
    requirePermission(user, 'tables.read');
    return send(200, { data: db.prepare('SELECT id, label, zone, description, seats, minimum_spend_minor AS minimumSpendMinor, map_x AS mapX, map_y AS mapY, scene_x AS sceneX, scene_z AS sceneZ, table_type AS tableType, qr_key_version AS qrKeyVersion, active FROM restaurant_tables ORDER BY zone, label').all() }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/tables') {
    const current = requirePermission(user, 'tables.write');
    const tableId = body.id || `tbl-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const label = cleanText(body.label, 80);
    const seats = Number(body.seats);
    if (!isIdentifier(tableId) || !label || !Number.isInteger(seats) || seats < 1 || seats > 40) {
      fail(422, 'INVALID_TABLE', 'Provide valid table label and seat count (1–40).');
    }
    const ts = now();
    const mapX = Number.isFinite(Number(body.mapX)) ? Number(body.mapX) : 50;
    const mapY = Number.isFinite(Number(body.mapY)) ? Number(body.mapY) : 50;
    const sceneX = Number.isFinite(Number(body.sceneX)) ? Number(body.sceneX) : 0;
    const sceneZ = Number.isFinite(Number(body.sceneZ)) ? Number(body.sceneZ) : 0;
    const tableType = cleanText(body.tableType, 32) || 'square4';
    db.prepare(`INSERT INTO restaurant_tables (id, label, zone, description, seats, minimum_spend_minor, map_x, map_y, scene_x, scene_z, table_type, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET label = excluded.label, zone = excluded.zone, description = excluded.description, seats = excluded.seats, minimum_spend_minor = excluded.minimum_spend_minor, map_x = excluded.map_x, map_y = excluded.map_y, scene_x = excluded.scene_x, scene_z = excluded.scene_z, table_type = excluded.table_type, active = excluded.active, updated_at = excluded.updated_at`)
      .run(tableId, label, cleanText(body.zone, 60) || 'Main hall', cleanText(body.description, 200), seats, minorInteger(body.minimumSpendMinor) ? body.minimumSpendMinor : 0, mapX, mapY, sceneX, sceneZ, tableType, body.active === false ? 0 : 1, ts, ts);
    audit(db, { id: id(), actorId: current.id, action: 'table.upserted', entityType: 'restaurant_table', entityId: tableId });
    emitEvent?.('table.updated', { tableId });
    return send(201, { data: db.prepare('SELECT id, label, zone, description, seats, minimum_spend_minor AS minimumSpendMinor, map_x AS mapX, map_y AS mapY, scene_x AS sceneX, scene_z AS sceneZ, table_type AS tableType, qr_key_version AS qrKeyVersion, active FROM restaurant_tables WHERE id = ?').get(tableId) }), true;
  }

  const qrMatch = /^\/api\/admin\/tables\/([^/]+)\/qr-token$/.exec(url.pathname);
  if (req.method === 'POST' && qrMatch) {
    const current = requirePermission(user, 'qr.manage');
    const table = db.prepare('SELECT id, label, zone, seats, qr_key_version FROM restaurant_tables WHERE id = ? AND active = 1').get(qrMatch[1]);
    if (!table) fail(404, 'TABLE_NOT_FOUND', 'Table was not found.');
    const ttlSeconds = Number(body.ttlSeconds ?? 2_592_000);
    if (!Number.isInteger(ttlSeconds) || ttlSeconds < 300 || ttlSeconds > 31_536_000) {
      fail(422, 'INVALID_QR_TTL', 'QR expiry must be between 5 minutes and one year.');
    }
    const token = signQrToken(config, table, ttlSeconds);
    audit(db, { id: id(), actorId: current.id, action: 'table.qr_token_issued', entityType: 'restaurant_table', entityId: table.id, metadata: { ttlSeconds, keyVersion: table.qr_key_version } });
    return send(201, { data: { table, token, expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString() } }), true;
  }

  const qrRevokeMatch = /^\/api\/admin\/tables\/([^/]+)\/qr-revoke$/.exec(url.pathname);
  if (req.method === 'POST' && qrRevokeMatch) {
    const current = requirePermission(user, 'qr.manage');
    const result = db.prepare('UPDATE restaurant_tables SET qr_key_version = qr_key_version + 1, updated_at = ? WHERE id = ?').run(now(), qrRevokeMatch[1]);
    if (result.changes === 0) fail(404, 'TABLE_NOT_FOUND', 'Table was not found.');
    const table = db.prepare('SELECT id, label, qr_key_version AS qrKeyVersion FROM restaurant_tables WHERE id = ?').get(qrRevokeMatch[1]);
    audit(db, { id: id(), actorId: current.id, action: 'table.qr_revoked', entityType: 'restaurant_table', entityId: table.id, metadata: { newKeyVersion: table.qrKeyVersion } });
    return send(200, { data: table }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/menu') {
    requirePermission(user, 'menu.read');
    const categories = db.prepare('SELECT id, name, sort_order AS sortOrder, active FROM menu_categories ORDER BY sort_order, name').all();
    const items = db.prepare('SELECT i.*, c.name AS category_name FROM menu_items i JOIN menu_categories c ON c.id = i.category_id WHERE i.archived_at IS NULL ORDER BY c.sort_order, i.sort_order, i.name').all();
    return send(200, { data: { categories, items: items.map((row) => serializeMenu(db, row, true)) } }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/menu/categories') {
    const current = requirePermission(user, 'menu.write');
    const catId = body.id || cleanText(body.name, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `cat-${randomBytes(4).toString('hex')}`;
    const name = cleanText(body.name, 80);
    if (!isIdentifier(catId) || !name) fail(422, 'INVALID_CATEGORY', 'Provide a valid category name.');
    const ts = now();
    db.prepare(`INSERT INTO menu_categories (id, name, sort_order, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, sort_order = excluded.sort_order, active = excluded.active, updated_at = excluded.updated_at`)
      .run(catId, name, Number.isInteger(Number(body.sortOrder)) ? Number(body.sortOrder) : 0, body.active === false ? 0 : 1, ts, ts);
    audit(db, { id: id(), actorId: current.id, action: 'menu_category.upserted', entityType: 'menu_category', entityId: catId });
    return send(201, { data: db.prepare('SELECT id, name, sort_order AS sortOrder, active FROM menu_categories WHERE id = ?').get(catId) }), true;
  }

  const catDelMatch = /^\/api\/admin\/menu\/categories\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'DELETE' && catDelMatch) {
    const current = requirePermission(user, 'menu.write');
    db.prepare('UPDATE menu_categories SET active = 0, updated_at = ? WHERE id = ?').run(now(), catDelMatch[1]);
    audit(db, { id: id(), actorId: current.id, action: 'menu_category.deactivated', entityType: 'menu_category', entityId: catDelMatch[1] });
    return send(200, { data: { deactivated: true } }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/menu/items') {
    const current = requirePermission(user, 'menu.write');
    const itemId = body.id || `item-${randomUUID().replaceAll('-', '').slice(0, 16)}`;
    if (!isIdentifier(itemId) || !isIdentifier(body.categoryId) || !cleanText(body.name, 120) || !minorInteger(body.priceMinor)) {
      fail(422, 'INVALID_MENU_ITEM', 'Provide valid category, name, and integer minor-unit price.');
    }
    if (!db.prepare('SELECT id FROM menu_categories WHERE id = ? AND active = 1').get(body.categoryId)) {
      fail(422, 'INVALID_CATEGORY', 'Category is not available.');
    }
    const currentTime = now();
    withTransaction(db, () => {
      db.prepare(`INSERT INTO menu_items (id, category_id, name, description, image_url, price_minor, dietary, ingredients, allergens, sort_order, featured, available, archived_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
        ON CONFLICT(id) DO UPDATE SET category_id = excluded.category_id, name = excluded.name, description = excluded.description, image_url = excluded.image_url, price_minor = excluded.price_minor, dietary = excluded.dietary, ingredients = excluded.ingredients, allergens = excluded.allergens, sort_order = excluded.sort_order, featured = excluded.featured, available = excluded.available, archived_at = NULL, updated_at = excluded.updated_at`)
        .run(
          itemId, body.categoryId, cleanText(body.name, 120), cleanText(body.description, 1000),
          cleanText(body.imageUrl, 1000) || null, body.priceMinor, cleanText(body.dietary, 40) || null,
          cleanText(body.ingredients, 500) || null, cleanText(body.allergens, 240) || null,
          Number.isInteger(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
          body.featured ? 1 : 0, body.available === false ? 0 : 1, currentTime, currentTime,
        );

      if (Array.isArray(body.variants)) {
        db.prepare('UPDATE product_variants SET active = 0 WHERE menu_item_id = ?').run(itemId);
        const upsertVariant = db.prepare(`INSERT INTO product_variants (id, menu_item_id, name, price_delta_minor, active) VALUES (?, ?, ?, ?, 1)
          ON CONFLICT(id) DO UPDATE SET name = excluded.name, price_delta_minor = excluded.price_delta_minor, active = 1`);
        for (const variant of body.variants.slice(0, 12)) {
          const vName = cleanText(variant?.name, 80);
          const vDelta = Number(variant?.priceDeltaMinor ?? 0);
          if (!vName || !Number.isInteger(vDelta)) fail(422, 'INVALID_VARIANT', 'Variant requires name and integer minor price delta.');
          const vId = isIdentifier(variant?.id) ? variant.id : `${itemId}-v-${randomBytes(3).toString('hex')}`;
          upsertVariant.run(vId, itemId, vName, vDelta);
        }
      }
      if (Array.isArray(body.addons)) {
        db.prepare('UPDATE product_addons SET active = 0 WHERE menu_item_id = ?').run(itemId);
        const upsertAddon = db.prepare(`INSERT INTO product_addons (id, menu_item_id, name, price_delta_minor, active) VALUES (?, ?, ?, ?, 1)
          ON CONFLICT(id) DO UPDATE SET name = excluded.name, price_delta_minor = excluded.price_delta_minor, active = 1`);
        for (const addon of body.addons.slice(0, 16)) {
          const aName = cleanText(addon?.name, 80);
          const aDelta = Number(addon?.priceDeltaMinor ?? 0);
          if (!aName || !Number.isInteger(aDelta)) fail(422, 'INVALID_ADDON', 'Add-on requires name and integer minor price delta.');
          const aId = isIdentifier(addon?.id) ? addon.id : `${itemId}-a-${randomBytes(3).toString('hex')}`;
          upsertAddon.run(aId, itemId, aName, aDelta);
        }
      }
      audit(db, { id: id(), actorId: current.id, action: 'menu_item.upserted', entityType: 'menu_item', entityId: itemId });
    });
    const row = db.prepare('SELECT i.*, c.name AS category_name FROM menu_items i JOIN menu_categories c ON c.id = i.category_id WHERE i.id = ?').get(itemId);
    return send(201, { data: serializeMenu(db, row, true) }), true;
  }

  const itemDelMatch = /^\/api\/admin\/menu\/items\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'DELETE' && itemDelMatch) {
    const current = requirePermission(user, 'menu.write');
    const ts = now();
    const resDel = db.prepare('UPDATE menu_items SET archived_at = ?, available = 0, updated_at = ? WHERE id = ?').run(ts, ts, itemDelMatch[1]);
    if (resDel.changes === 0) fail(404, 'ITEM_NOT_FOUND', 'Menu item was not found.');
    audit(db, { id: id(), actorId: current.id, action: 'menu_item.archived', entityType: 'menu_item', entityId: itemDelMatch[1] });
    return send(200, { data: { archived: true } }), true;
  }

  const recipeMatch = /^\/api\/admin\/menu\/items\/([^/]+)\/recipe$/.exec(url.pathname);
  if (req.method === 'PUT' && recipeMatch) {
    const current = requirePermission(user, 'menu.write');
    const item = db.prepare('SELECT id FROM menu_items WHERE id = ?').get(recipeMatch[1]);
    if (!item) fail(404, 'ITEM_NOT_FOUND', 'Menu item was not found.');
    const lines = Array.isArray(body.ingredients) ? body.ingredients : [];
    withTransaction(db, () => {
      db.prepare('DELETE FROM recipes WHERE menu_item_id = ?').run(item.id);
      for (const line of lines) {
        const invId = line.inventoryItemId;
        const qty = Number(line.quantityMilliunits);
        if (!isIdentifier(invId) || !Number.isInteger(qty) || qty <= 0) {
          fail(422, 'INVALID_RECIPE', 'Each recipe line needs a valid ingredient and positive integer quantity.');
        }
        if (!db.prepare('SELECT id FROM inventory_items WHERE id = ?').get(invId)) {
          fail(404, 'INVENTORY_NOT_FOUND', `Ingredient ${invId} not found.`);
        }
        db.prepare('INSERT INTO recipes (menu_item_id, inventory_item_id, quantity_milliunits) VALUES (?, ?, ?)').run(item.id, invId, qty);
      }
      audit(db, { id: id(), actorId: current.id, action: 'recipe.updated', entityType: 'menu_item', entityId: item.id, metadata: { count: lines.length } });
    });
    return send(200, { data: { updated: true } }), true;
  }

  // Inventory, suppliers, purchases & waste
  if (req.method === 'GET' && url.pathname === '/api/admin/inventory') {
    requirePermission(user, 'inventory.read');
    const items = db.prepare(`SELECT i.id, i.name, i.quantity_milliunits AS quantityMilliunits, i.reorder_level_milliunits AS reorderLevelMilliunits,
      i.unit, i.preferred_supplier_id AS preferredSupplierId, s.name AS supplierName, i.updated_at AS updatedAt
      FROM inventory_items i LEFT JOIN suppliers s ON s.id = i.preferred_supplier_id ORDER BY i.name`).all();
    return send(200, { data: items }), true;
  }

  if (req.method === 'POST' && url.pathname === '/api/admin/inventory') {
    const current = requirePermission(user, 'inventory.write');
    const invId = body.id || `ing-${randomBytes(5).toString('hex')}`;
    const name = cleanText(body.name, 120);
    const unit = cleanText(body.unit, 20);
    const reorder = Number(body.reorderLevelMilliunits ?? 0);
    if (!isIdentifier(invId) || !name || !unit || !Number.isInteger(reorder) || reorder < 0) {
      fail(422, 'INVALID_INVENTORY_ITEM', 'Provide ingredient name, unit, and non-negative integer reorder level.');
    }
    const ts = now();
    const initialQty = Number(body.quantityMilliunits ?? 0);
    if (!Number.isInteger(initialQty) || initialQty < 0) fail(422, 'INVALID_QUANTITY', 'Initial quantity must be a non-negative integer.');
    db.prepare(`INSERT INTO inventory_items (id, name, quantity_milliunits, reorder_level_milliunits, unit, preferred_supplier_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, reorder_level_milliunits = excluded.reorder_level_milliunits, unit = excluded.unit, preferred_supplier_id = excluded.preferred_supplier_id, updated_at = excluded.updated_at`)
      .run(invId, name, initialQty, reorder, unit, cleanText(body.preferredSupplierId, 80) || null, ts, ts);
    audit(db, { id: id(), actorId: current.id, action: 'inventory.item_upserted', entityType: 'inventory_item', entityId: invId });
    return send(201, { data: db.prepare('SELECT id, name, quantity_milliunits AS quantityMilliunits, reorder_level_milliunits AS reorderLevelMilliunits, unit FROM inventory_items WHERE id = ?').get(invId) }), true;
  }

  const inventoryMatch = /^\/api\/admin\/inventory\/([^/]+)\/(adjust|waste)$/.exec(url.pathname);
  if (req.method === 'POST' && inventoryMatch) {
    const current = requirePermission(user, 'inventory.write');
    const mode = inventoryMatch[2];
    const rawDelta = Number(body.deltaMilliunits ?? body.quantityMilliunits);
    const delta = mode === 'waste' ? -Math.abs(rawDelta) : rawDelta;
    const reason = cleanText(body.reason, 160) || (mode === 'waste' ? 'Waste / spoilage' : '');
    if (!Number.isInteger(delta) || !delta || !reason) {
      fail(422, 'INVALID_STOCK_ADJUSTMENT', 'A non-zero integer adjustment and reason are required.');
    }
    const adjusted = withTransaction(db, () => {
      const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(inventoryMatch[1]);
      if (!item) fail(404, 'INVENTORY_NOT_FOUND', 'Inventory item was not found.');
      const resUpd = db.prepare('UPDATE inventory_items SET quantity_milliunits = quantity_milliunits + ?, updated_at = ? WHERE id = ? AND quantity_milliunits + ? >= 0')
        .run(delta, now(), item.id, delta);
      if (resUpd.changes !== 1) fail(409, 'NEGATIVE_STOCK_DENIED', 'Stock cannot be adjusted below zero.');
      db.prepare('INSERT INTO stock_movements (id, inventory_item_id, delta_milliunits, reason, kind, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id(), item.id, delta, reason, mode === 'waste' ? 'waste' : 'adjustment', current.id, now());
      audit(db, { id: id(), actorId: current.id, action: `inventory.${mode}`, entityType: 'inventory_item', entityId: item.id, metadata: { delta, reason } });
      return { ...item, quantityMilliunits: item.quantity_milliunits + delta };
    });
    return send(200, { data: adjusted }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/inventory/movements') {
    requirePermission(user, 'inventory.read');
    const rows = db.prepare(`SELECT sm.id, sm.inventory_item_id AS inventoryItemId, i.name AS ingredientName, i.unit,
      sm.delta_milliunits AS deltaMilliunits, sm.reason, sm.kind, sm.reference_id AS referenceId, sm.created_at AS createdAt
      FROM stock_movements sm JOIN inventory_items i ON i.id = sm.inventory_item_id
      ORDER BY sm.created_at DESC LIMIT 120`).all();
    return send(200, { data: rows }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/suppliers') {
    requirePermission(user, 'inventory.read');
    return send(200, { data: db.prepare('SELECT id, name, contact_name AS contactName, phone, email, notes, active FROM suppliers ORDER BY name').all() }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/suppliers') {
    const current = requirePermission(user, 'inventory.write');
    const name = cleanText(body.name, 120);
    if (!name) fail(422, 'INVALID_SUPPLIER', 'Supplier name is required.');
    const supId = body.id || `sup-${randomBytes(5).toString('hex')}`;
    const ts = now();
    db.prepare(`INSERT INTO suppliers (id, name, contact_name, phone, email, notes, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, contact_name = excluded.contact_name, phone = excluded.phone, email = excluded.email, notes = excluded.notes, active = excluded.active, updated_at = excluded.updated_at`)
      .run(supId, name, cleanText(body.contactName, 100) || null, cleanText(body.phone, 40) || null, cleanText(body.email, 254) || null, cleanText(body.notes, 300) || null, body.active === false ? 0 : 1, ts, ts);
    audit(db, { id: id(), actorId: current.id, action: 'supplier.upserted', entityType: 'supplier', entityId: supId });
    return send(201, { data: db.prepare('SELECT id, name, contact_name AS contactName, phone, email, notes, active FROM suppliers WHERE id = ?').get(supId) }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/purchases') {
    requirePermission(user, 'inventory.read');
    const rows = db.prepare(`SELECT p.id, p.reference, p.notes, p.total_cost_minor AS totalCostMinor, p.received_at AS receivedAt, s.name AS supplierName
      FROM purchase_entries p LEFT JOIN suppliers s ON s.id = p.supplier_id ORDER BY p.received_at DESC LIMIT 80`).all();
    return send(200, { data: rows }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/purchases') {
    const current = requirePermission(user, 'inventory.write');
    const entry = recordPurchaseEntry(db, current, body);
    return send(201, { data: entry }), true;
  }

  // Coupons & Loyalty admin
  if (req.method === 'GET' && url.pathname === '/api/admin/coupons') {
    requirePermission(user, 'coupons.manage');
    return send(200, { data: db.prepare(`SELECT id, code, description, kind, amount, minimum_subtotal_minor AS minimumSubtotalMinor, category_id AS categoryId, first_order_only AS firstOrderOnly, usage_limit AS usageLimit, per_user_limit AS perUserLimit, used_count AS usedCount, starts_at AS startsAt, ends_at AS endsAt, active, featured_public AS featuredPublic, created_at AS createdAt FROM coupons ORDER BY created_at DESC`).all() }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/coupons') {
    const current = requirePermission(user, 'coupons.manage');
    const code = cleanText(body.code, 32).toUpperCase();
    const kind = body.kind;
    const amount = Number(body.amount);
    if (!/^[A-Z0-9_-]{3,32}$/.test(code) || !['fixed', 'percent'].includes(kind) || !Number.isInteger(amount) || amount <= 0 || (kind === 'percent' && amount > 100)) {
      fail(422, 'INVALID_COUPON', 'Provide valid coupon code, type (fixed/percent), and positive integer value.');
    }
    const couponId = body.id || `cpn-${randomBytes(5).toString('hex')}`;
    db.prepare(`INSERT INTO coupons (id, code, description, kind, amount, minimum_subtotal_minor, category_id, first_order_only, usage_limit, per_user_limit, starts_at, ends_at, active, featured_public, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET description = excluded.description, kind = excluded.kind, amount = excluded.amount, minimum_subtotal_minor = excluded.minimum_subtotal_minor, category_id = excluded.category_id, first_order_only = excluded.first_order_only, usage_limit = excluded.usage_limit, per_user_limit = excluded.per_user_limit, starts_at = excluded.starts_at, ends_at = excluded.ends_at, active = excluded.active, featured_public = excluded.featured_public`)
      .run(
        couponId, code, cleanText(body.description, 240), kind, amount,
        minorInteger(body.minimumSubtotalMinor) ? body.minimumSubtotalMinor : 0,
        cleanText(body.categoryId, 80) || null, body.firstOrderOnly ? 1 : 0,
        body.usageLimit ? Number(body.usageLimit) : null, body.perUserLimit ? Number(body.perUserLimit) : null,
        cleanText(body.startsAt, 40) || null, cleanText(body.endsAt, 40) || null,
        body.active === false ? 0 : 1, body.featuredPublic ? 1 : 0, now(),
      );
    audit(db, { id: id(), actorId: current.id, action: 'coupon.upserted', entityType: 'coupon', entityId: couponId, metadata: { code } });
    return send(201, { data: db.prepare('SELECT * FROM coupons WHERE code = ?').get(code) }), true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/loyalty/rewards') {
    requirePermission(user, 'loyalty.manage');
    return send(200, { data: db.prepare('SELECT id, title, description, points_cost AS pointsCost, discount_minor AS discountMinor, active FROM loyalty_rewards ORDER BY points_cost ASC').all() }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/loyalty/rewards') {
    const current = requirePermission(user, 'loyalty.manage');
    const title = cleanText(body.title, 100);
    const pointsCost = Number(body.pointsCost);
    const discountMinor = Number(body.discountMinor);
    if (!title || !Number.isInteger(pointsCost) || pointsCost < 1 || !Number.isInteger(discountMinor) || discountMinor < 1) {
      fail(422, 'INVALID_REWARD', 'Provide title, positive integer pointsCost, and positive integer discountMinor.');
    }
    const rewardId = body.id || `rwd-${randomBytes(5).toString('hex')}`;
    db.prepare(`INSERT INTO loyalty_rewards (id, title, description, points_cost, discount_minor, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, description = excluded.description, points_cost = excluded.points_cost, discount_minor = excluded.discount_minor, active = excluded.active`)
      .run(rewardId, title, cleanText(body.description, 240), pointsCost, discountMinor, body.active === false ? 0 : 1, now());
    audit(db, { id: id(), actorId: current.id, action: 'loyalty_reward.upserted', entityType: 'loyalty_reward', entityId: rewardId });
    return send(201, { data: db.prepare('SELECT id, title, description, points_cost AS pointsCost, discount_minor AS discountMinor, active FROM loyalty_rewards WHERE id = ?').get(rewardId) }), true;
  }

  // Feedback moderation
  if (req.method === 'GET' && url.pathname === '/api/admin/feedback') {
    requirePermission(user, 'feedback.moderate');
    const rows = db.prepare(`SELECT f.id, f.order_id AS orderId, o.reference AS orderReference, f.author_name AS authorName,
      f.rating, f.comment, f.moderation_status AS moderationStatus, f.created_at AS createdAt
      FROM customer_feedback f JOIN orders o ON o.id = f.order_id ORDER BY f.created_at DESC LIMIT 120`).all();
    return send(200, { data: rows }), true;
  }
  const feedbackModMatch = /^\/api\/admin\/feedback\/([^/]+)\/moderate$/.exec(url.pathname);
  if (req.method === 'POST' && feedbackModMatch) {
    const current = requirePermission(user, 'feedback.moderate');
    if (!['approved', 'rejected'].includes(body.status)) fail(422, 'INVALID_MODERATION_STATUS', 'Status must be approved or rejected.');
    const resMod = db.prepare('UPDATE customer_feedback SET moderation_status = ?, moderated_by = ?, moderated_at = ? WHERE id = ?')
      .run(body.status, current.id, now(), feedbackModMatch[1]);
    if (resMod.changes === 0) fail(404, 'FEEDBACK_NOT_FOUND', 'Feedback record was not found.');
    audit(db, { id: id(), actorId: current.id, action: 'feedback.moderated', entityType: 'customer_feedback', entityId: feedbackModMatch[1], metadata: { status: body.status } });
    return send(200, { data: { id: feedbackModMatch[1], moderationStatus: body.status } }), true;
  }

  // Staff management
  if (req.method === 'GET' && url.pathname === '/api/admin/staff') {
    requirePermission(user, 'staff.read');
    const rows = db.prepare("SELECT id, email, role, display_name AS displayName, disabled_at AS disabledAt, created_at AS createdAt FROM users WHERE role != 'customer' ORDER BY created_at ASC").all();
    return send(200, { data: rows.map((row) => ({ ...row, disabled: Boolean(row.disabledAt), permissions: permissionsForRole(row.role) })) }), true;
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/staff') {
    const current = requirePermission(user, 'staff.manage');
    const created = await createStaffAccount(db, current, body);
    return send(201, { data: created }), true;
  }
  const staffMatch = /^\/api\/admin\/staff\/([^/]+)$/.exec(url.pathname);
  if (req.method === 'PATCH' && staffMatch) {
    const current = requirePermission(user, 'staff.manage');
    const updated = updateStaffAccount(db, current, staffMatch[1], body);
    return send(200, { data: updated }), true;
  }

  // Settings
  if (req.method === 'GET' && url.pathname === '/api/admin/settings') {
    requirePermission(user, 'settings.manage');
    return send(200, { data: getEffectiveSettings(db, config) }), true;
  }
  if (req.method === 'PATCH' && url.pathname === '/api/admin/settings') {
    const current = requirePermission(user, 'settings.manage');
    const updated = updateBusinessSettings(db, config, current.id, body);
    return send(200, { data: updated }), true;
  }

  // Reports & Export
  if (req.method === 'GET' && url.pathname === '/api/admin/reports') {
    requirePermission(user, 'reports.read');
    return send(200, { data: buildReports(db, url.searchParams) }), true;
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/reports/export') {
    requirePermission(user, 'reports.export');
    const format = url.searchParams.get('format') || 'csv';
    const reports = buildReports(db, url.searchParams);
    if (format === 'json') {
      return send(200, { data: reports }, { 'content-disposition': 'attachment; filename="cafe-reports.json"' }), true;
    }
    res.writeHead(200, {
      ...baseHeaders,
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="cafe-reports.csv"',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    res.end(exportReportsCsv(reports));
    return true;
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/audit-logs') {
    requirePermission(user, 'dashboard.read');
    const rows = db.prepare('SELECT id, actor_id AS actorId, action, entity_type AS entityType, entity_id AS entityId, metadata_json AS metadataJson, created_at AS createdAt FROM audit_logs ORDER BY created_at DESC LIMIT 100').all();
    return send(200, { data: rows }), true;
  }

  return false;
}
