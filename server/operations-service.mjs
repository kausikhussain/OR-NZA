import { randomBytes } from 'node:crypto';
import { hashPassword, revokeAllUserSessions, validatePassword } from './auth.mjs';
import { demoSeed } from './config.mjs';
import { audit, withTransaction } from './db.mjs';
import { cleanText, escapeCsvCell, fail, id, isIdentifier, minorInteger, now, validDate, validEmail, validTime } from './http-utils.mjs';

export function createRealtimeHub() {
  const clients = new Set();
  function subscribe(res) {
    clients.add(res);
    return () => clients.delete(res);
  }
  function emit(event, data = {}) {
    const payload = `event: ${event}\ndata: ${JSON.stringify({ ...data, timestamp: now() })}\n\n`;
    for (const client of clients) {
      try {
        client.write(payload);
      } catch {
        clients.delete(client);
      }
    }
  }
  return { subscribe, emit };
}

export function getReservationHours(settings, config) {
  return settings.reservationHours || (config.seedDemoData ? demoSeed.reservationHours : null);
}

function validateReservationSlot(settings, config, input) {
  const guests = Number(input.guests);
  if (!validDate(input.date) || !validTime(input.time) || !Number.isInteger(guests) || guests < 1) {
    fail(422, 'INVALID_RESERVATION', 'A valid date, time, and guest count are required.');
  }
  const hours = getReservationHours(settings, config);
  if (!hours) fail(503, 'RESERVATIONS_NOT_CONFIGURED', 'Reservation capacity and hours have not been configured.');
  if (input.time < hours.opensAt || input.time >= hours.closesAt) {
    fail(422, 'OUTSIDE_SERVICE_HOURS', 'Selected time is outside configured service hours.');
  }
  return { date: input.date, time: input.time, guests, hours };
}

export function getVenueAvailability(db, settings, config, input, sessionToken = null) {
  const slot = validateReservationSlot(settings, config, input);
  const currentIso = now();
  db.prepare('DELETE FROM reservation_holds WHERE expires_at <= ?').run(currentIso);

  const tables = db.prepare(`SELECT id, label, zone, description, seats, minimum_spend_minor AS minimumSpendMinor,
      map_x AS mapX, map_y AS mapY, scene_x AS sceneX, scene_z AS sceneZ, table_type AS tableType
    FROM restaurant_tables WHERE active = 1 ORDER BY seats ASC, label ASC`).all();

  const reservedRows = db.prepare(`SELECT table_id AS tableId FROM reservations
    WHERE service_date = ? AND service_time = ? AND status IN ('pending','confirmed')`).all(slot.date, slot.time);
  const reservedSet = new Set(reservedRows.map((row) => row.tableId));

  const holdRows = db.prepare(`SELECT id, table_id AS tableId, seat_label AS seatLabel, session_token AS sessionToken, expires_at AS expiresAt
    FROM reservation_holds WHERE service_date = ? AND service_time = ? AND expires_at > ?`).all(slot.date, slot.time, currentIso);
  const holdByTable = new Map(holdRows.map((row) => [row.tableId, row]));

  return tables.map((table) => {
    const hold = holdByTable.get(table.id);
    let status = 'available';
    if (reservedSet.has(table.id)) status = 'reserved';
    else if (hold) status = sessionToken && hold.sessionToken === sessionToken ? 'held_by_you' : 'held';
    else if (table.seats < slot.guests) status = 'too_small';
    return {
      ...table,
      status,
      holdId: hold && sessionToken && hold.sessionToken === sessionToken ? hold.id : null,
      holdExpiresAt: hold ? hold.expiresAt : null,
      heldSeatLabel: hold ? hold.seatLabel : null,
    };
  });
}

export function getAvailableTables(db, settings, config, input, sessionToken = null) {
  return getVenueAvailability(db, settings, config, input, sessionToken)
    .filter((table) => table.status === 'available' || table.status === 'held_by_you');
}

export function createReservationHold(db, settings, config, body, sessionToken, emitEvent) {
  const token = cleanText(sessionToken || body.sessionToken, 120);
  if (!token || !isIdentifier(body.tableId)) {
    fail(422, 'INVALID_HOLD', 'A valid session token and table ID are required to hold a seat.');
  }
  const slot = validateReservationSlot(settings, config, body);
  const seatLabel = cleanText(body.seatLabel, 80) || null;
  const hold = withTransaction(db, () => {
    const currentIso = now();
    db.prepare('DELETE FROM reservation_holds WHERE expires_at <= ?').run(currentIso);
    const table = db.prepare('SELECT id, seats, active FROM restaurant_tables WHERE id = ? AND active = 1').get(body.tableId);
    if (!table) fail(404, 'TABLE_NOT_FOUND', 'Selected table was not found.');
    if (table.seats < slot.guests) fail(422, 'INSUFFICIENT_SEATS', `This table seats ${table.seats} guests.`);

    const reserved = db.prepare(`SELECT id FROM reservations WHERE table_id = ? AND service_date = ? AND service_time = ? AND status IN ('pending','confirmed')`)
      .get(table.id, slot.date, slot.time);
    if (reserved) fail(409, 'TABLE_UNAVAILABLE', 'Selected table is already booked for this time.');

    const existingHold = db.prepare(`SELECT id, session_token AS sessionToken FROM reservation_holds WHERE table_id = ? AND service_date = ? AND service_time = ? AND expires_at > ?`)
      .get(table.id, slot.date, slot.time, currentIso);
    if (existingHold && existingHold.sessionToken !== token) {
      fail(409, 'TABLE_HELD', 'Another guest is currently completing a reservation for this table.');
    }

    db.prepare('DELETE FROM reservation_holds WHERE session_token = ?').run(token);
    const createdAt = currentIso;
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const holdId = id();
    db.prepare(`INSERT INTO reservation_holds (id, table_id, seat_label, service_date, service_time, session_token, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(holdId, table.id, seatLabel, slot.date, slot.time, token, expiresAt, createdAt);
    return { id: holdId, tableId: table.id, seatLabel, serviceDate: slot.date, serviceTime: slot.time, expiresAt };
  });
  emitEvent?.('hold.updated', { tableId: hold.tableId, serviceDate: hold.serviceDate, serviceTime: hold.serviceTime });
  return hold;
}

export function releaseReservationHold(db, holdId, sessionToken, emitEvent) {
  const token = cleanText(sessionToken, 120);
  if (!holdId || !token) return { released: false };
  const existing = db.prepare('SELECT id, table_id AS tableId, service_date AS serviceDate, service_time AS serviceTime, session_token AS sessionToken FROM reservation_holds WHERE id = ?').get(holdId);
  if (!existing || existing.sessionToken !== token) return { released: false };
  db.prepare('DELETE FROM reservation_holds WHERE id = ?').run(holdId);
  emitEvent?.('hold.updated', { tableId: existing.tableId, serviceDate: existing.serviceDate, serviceTime: existing.serviceTime });
  return { released: true };
}

export function createReservation(db, settings, config, user, body, emitEvent) {
  const name = cleanText(body.customerName, 100);
  const phone = cleanText(body.customerPhone, 32);
  const email = cleanText(body.customerEmail, 254).toLowerCase();
  const holdSessionToken = cleanText(body.holdSessionToken || body.sessionToken, 120) || null;
  const seatLabel = cleanText(body.seatLabel, 80) || null;
  const occasion = cleanText(body.occasion, 80) || null;
  if (!name || !phone || (email && !validEmail(email)) || !isIdentifier(body.tableId)) {
    fail(422, 'INVALID_RESERVATION', 'Provide valid contact details and table selection.');
  }
  const reservation = withTransaction(db, () => {
    const available = getAvailableTables(db, settings, config, body, holdSessionToken);
    if (!available.some((table) => table.id === body.tableId)) {
      fail(409, 'TABLE_UNAVAILABLE', 'Selected table is no longer available.');
    }
    const createdAt = now();
    const initialStatus = settings.reservationAutoConfirm ? 'confirmed' : 'pending';
    const reference = `RES-${randomBytes(3).toString('hex').toUpperCase()}`;
    const record = {
      id: id(),
      reference,
      tableId: body.tableId,
      customerId: user?.id || null,
      serviceDate: body.date,
      serviceTime: body.time,
      guests: Number(body.guests),
      customerName: name,
      customerEmail: email || null,
      customerPhone: phone,
      specialRequest: cleanText(body.specialRequest, 500) || null,
      seatLabel,
      occasion,
      status: initialStatus,
      createdAt,
    };
    db.prepare(`INSERT INTO reservations (id, reference, table_id, customer_id, service_date, service_time, guests, customer_name, customer_email, customer_phone, special_request, seat_label, occasion, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      record.id, record.reference, record.tableId, record.customerId, record.serviceDate, record.serviceTime,
      record.guests, record.customerName, record.customerEmail, record.customerPhone, record.specialRequest,
      record.seatLabel, record.occasion, record.status, record.createdAt, record.createdAt,
    );
    if (holdSessionToken) {
      db.prepare('DELETE FROM reservation_holds WHERE table_id = ? AND service_date = ? AND service_time = ? AND session_token = ?')
        .run(record.tableId, record.serviceDate, record.serviceTime, holdSessionToken);
    }
    audit(db, { id: id(), actorId: user?.id || null, action: 'reservation.created', entityType: 'reservation', entityId: record.id, metadata: { status: initialStatus, date: record.serviceDate, seatLabel, occasion } });
    return record;
  });
  emitEvent?.('reservation.updated', {
    reservationId: reservation.id,
    tableId: reservation.tableId,
    serviceDate: reservation.serviceDate,
    serviceTime: reservation.serviceTime,
    status: reservation.status,
  });
  return reservation;
}

export function cancelCustomerReservation(db, user, referenceOrId, body, emitEvent) {
  const row = db.prepare('SELECT * FROM reservations WHERE reference = ? OR id = ?').get(referenceOrId, referenceOrId);
  if (!row) fail(404, 'RESERVATION_NOT_FOUND', 'Reservation was not found.');
  const phone = cleanText(body.customerPhone, 32);
  const authorizedByUser = user && ((row.customer_id && row.customer_id === user.id) || (row.customer_email && row.customer_email.toLowerCase() === user.email.toLowerCase()));
  const authorizedByPhone = phone && row.customer_phone && row.customer_phone.replace(/\s+/g, '') === phone.replace(/\s+/g, '');
  if (!authorizedByUser && !authorizedByPhone) {
    fail(403, 'FORBIDDEN', 'Provide matching reservation phone or sign in with the booking account.');
  }
  if (!['pending', 'confirmed'].includes(row.status)) {
    fail(409, 'INVALID_RESERVATION_TRANSITION', 'This reservation can no longer be cancelled.');
  }
  const ts = now();
  const reason = cleanText(body.reason, 240) || 'Customer requested cancellation';
  db.prepare("UPDATE reservations SET status = 'cancelled', cancellation_reason = ?, cancelled_at = ?, updated_at = ? WHERE id = ?")
    .run(reason, ts, ts, row.id);
  audit(db, { id: id(), actorId: user?.id || null, action: 'reservation.customer_cancelled', entityType: 'reservation', entityId: row.id, metadata: { reason } });
  emitEvent?.('reservation.updated', { reservationId: row.id, status: 'cancelled' });
  return { ...row, status: 'cancelled', cancellation_reason: reason, cancelled_at: ts };
}

export function buildDashboardOverview(db, query) {
  const from = validDate(query.get('from')) ? `${query.get('from')}T00:00:00.000Z` : null;
  const to = validDate(query.get('to')) ? `${query.get('to')}T23:59:59.999Z` : null;
  const dateClause = [];
  const params = [];
  if (from) { dateClause.push('created_at >= ?'); params.push(from); }
  if (to) { dateClause.push('created_at <= ?'); params.push(to); }
  const where = dateClause.length ? `WHERE ${dateClause.join(' AND ')}` : '';
  const todayPrefix = `${new Date().toISOString().slice(0, 10)}%`;

  const metrics = db.prepare(`SELECT
    count(*) AS totalOrders,
    coalesce(sum(CASE WHEN status = 'completed' THEN total_minor ELSE 0 END), 0) AS completedRevenue,
    coalesce(avg(CASE WHEN status = 'completed' THEN total_minor END), 0) AS averageOrderValue,
    coalesce(sum(CASE WHEN status = 'completed' AND created_at LIKE ? THEN total_minor ELSE 0 END), 0) AS todayRevenue,
    sum(CASE WHEN created_at LIKE ? THEN 1 ELSE 0 END) AS ordersToday,
    sum(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingOrders,
    sum(CASE WHEN status IN ('accepted','preparing','ready') THEN 1 ELSE 0 END) AS activeOrders,
    sum(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedOrders,
    sum(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelledOrders
    FROM orders ${where}`).get(todayPrefix, todayPrefix, ...params);

  const reservations = db.prepare("SELECT count(*) AS activeReservations FROM reservations WHERE status IN ('pending','confirmed')").get();
  const lowStock = db.prepare('SELECT id, name, quantity_milliunits AS quantityMilliunits, reorder_level_milliunits AS reorderLevelMilliunits, unit FROM inventory_items WHERE quantity_milliunits <= reorder_level_milliunits ORDER BY quantity_milliunits ASC LIMIT 20').all();
  const popularItems = db.prepare(`SELECT oi.menu_item_id AS menuItemId, oi.name_snapshot AS name, sum(oi.quantity) AS quantity, sum(oi.line_total_minor) AS revenueMinor
    FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status = 'completed' ${from ? 'AND o.created_at >= ?' : ''} ${to ? 'AND o.created_at <= ?' : ''}
    GROUP BY oi.menu_item_id ORDER BY quantity DESC LIMIT 10`).all(...params);
  const salesTrend = db.prepare(`SELECT substr(created_at, 1, 10) AS date,
    count(*) AS orders,
    coalesce(sum(CASE WHEN status = 'completed' THEN total_minor ELSE 0 END), 0) AS revenueMinor
    FROM orders ${where}
    GROUP BY substr(created_at, 1, 10)
    ORDER BY date DESC LIMIT 30`).all(...params).reverse();
  const pendingFeedback = db.prepare("SELECT count(*) AS count FROM customer_feedback WHERE moderation_status = 'pending'").get().count;

  return { metrics, ...reservations, lowStock, popularItems, salesTrend, pendingFeedback, generatedAt: now() };
}

export function buildReports(db, query) {
  const from = validDate(query.get('from')) ? `${query.get('from')}T00:00:00.000Z` : null;
  const to = validDate(query.get('to')) ? `${query.get('to')}T23:59:59.999Z` : null;
  const dateFilter = [];
  const params = [];
  if (from) { dateFilter.push('o.created_at >= ?'); params.push(from); }
  if (to) { dateFilter.push('o.created_at <= ?'); params.push(to); }
  const where = dateFilter.length ? `WHERE ${dateFilter.join(' AND ')}` : '';

  const dailySales = db.prepare(`SELECT substr(o.created_at, 1, 10) AS period, count(*) AS orders,
    sum(CASE WHEN o.status = 'completed' THEN 1 ELSE 0 END) AS completedOrders,
    sum(CASE WHEN o.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelledOrders,
    coalesce(sum(CASE WHEN o.status = 'completed' THEN o.total_minor ELSE 0 END), 0) AS revenueMinor
    FROM orders o ${where} GROUP BY substr(o.created_at, 1, 10) ORDER BY period DESC LIMIT 90`).all(...params);

  const productPerformance = db.prepare(`SELECT oi.menu_item_id AS menuItemId, oi.name_snapshot AS name,
    sum(oi.quantity) AS unitsSold, sum(oi.line_total_minor) AS revenueMinor
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.status = 'completed' ${from ? 'AND o.created_at >= ?' : ''} ${to ? 'AND o.created_at <= ?' : ''}
    GROUP BY oi.menu_item_id ORDER BY revenueMinor DESC LIMIT 50`).all(...params);

  const categoryPerformance = db.prepare(`SELECT c.id AS categoryId, c.name AS categoryName,
    sum(oi.quantity) AS unitsSold, sum(oi.line_total_minor) AS revenueMinor
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    JOIN menu_items m ON m.id = oi.menu_item_id
    JOIN menu_categories c ON c.id = m.category_id
    WHERE o.status = 'completed' ${from ? 'AND o.created_at >= ?' : ''} ${to ? 'AND o.created_at <= ?' : ''}
    GROUP BY c.id ORDER BY revenueMinor DESC`).all(...params);

  const paymentMethods = db.prepare(`SELECT o.payment_method AS paymentMethod, o.payment_status AS paymentStatus,
    count(*) AS count, coalesce(sum(o.total_minor), 0) AS totalMinor
    FROM orders o ${where} GROUP BY o.payment_method, o.payment_status`).all(...params);

  const completionTiming = db.prepare(`SELECT count(*) AS completedCount,
    round(avg((julianday(o.updated_at) - julianday(o.created_at)) * 1440.0), 1) AS averageCompletionMinutes
    FROM orders o WHERE o.status = 'completed' ${from ? 'AND o.created_at >= ?' : ''} ${to ? 'AND o.created_at <= ?' : ''}`).get(...params);

  const reservationTrends = db.prepare(`SELECT service_date AS date, status, count(*) AS count, sum(guests) AS guests
    FROM reservations GROUP BY service_date, status ORDER BY service_date DESC LIMIT 60`).all();

  const inventoryMovementSummary = db.prepare(`SELECT i.id, i.name, i.unit, sm.kind, sum(sm.delta_milliunits) AS totalDeltaMilliunits
    FROM stock_movements sm JOIN inventory_items i ON i.id = sm.inventory_item_id
    GROUP BY i.id, sm.kind ORDER BY i.name`).all();

  return {
    dailySales,
    productPerformance,
    categoryPerformance,
    paymentMethods,
    completionTiming,
    reservationTrends,
    inventoryMovementSummary,
    generatedAt: now(),
  };
}

export function exportReportsCsv(reports) {
  const lines = [['Section', 'Label', 'MetricA', 'MetricB', 'MetricC'].map(escapeCsvCell).join(',')];
  for (const row of reports.dailySales) {
    lines.push(['DailySales', row.period, row.orders, row.completedOrders, row.revenueMinor].map(escapeCsvCell).join(','));
  }
  for (const row of reports.productPerformance) {
    lines.push(['ProductPerformance', row.name, row.unitsSold, row.revenueMinor, ''].map(escapeCsvCell).join(','));
  }
  for (const row of reports.categoryPerformance) {
    lines.push(['CategoryPerformance', row.categoryName, row.unitsSold, row.revenueMinor, ''].map(escapeCsvCell).join(','));
  }
  for (const row of reports.paymentMethods) {
    lines.push(['PaymentMethods', `${row.paymentMethod}:${row.paymentStatus}`, row.count, row.totalMinor, ''].map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

export async function createStaffAccount(db, actor, body) {
  const email = cleanText(body.email, 254).toLowerCase();
  const displayName = cleanText(body.displayName, 80);
  const role = cleanText(body.role, 32).toLowerCase();
  const password = body.password;
  const allowedRoles = ['admin', 'manager', 'cashier', 'kitchen', 'inventory'];
  if (actor.role === 'owner') allowedRoles.push('owner');
  if (!validEmail(email) || !validatePassword(password) || !allowedRoles.includes(role)) {
    fail(422, 'INVALID_STAFF_INPUT', 'Provide valid email, permitted staff role, and password (12+ chars).');
  }
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    fail(409, 'EMAIL_EXISTS', 'An account already exists with this email.');
  }
  const ts = now();
  const staffId = id();
  db.prepare('INSERT INTO users (id, email, password_hash, role, display_name, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(staffId, email, await hashPassword(password), role, displayName || role, ts, ts, ts);
  audit(db, { id: id(), actorId: actor.id, action: 'staff.created', entityType: 'user', entityId: staffId, metadata: { role } });
  return { id: staffId, email, role, displayName: displayName || role, disabled: false, createdAt: ts };
}

export function updateStaffAccount(db, actor, targetUserId, body) {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId);
  if (!target) fail(404, 'USER_NOT_FOUND', 'User was not found.');
  if (target.id === actor.id) fail(409, 'SELF_MODIFICATION_DENIED', 'Use a separate owner session to change your own role or disable status.');
  if (target.role === 'owner' && actor.role !== 'owner') fail(403, 'FORBIDDEN', 'Only an owner can modify another owner account.');

  const allowedRoles = ['admin', 'manager', 'cashier', 'kitchen', 'inventory', 'customer'];
  if (actor.role === 'owner') allowedRoles.push('owner');

  const nextRole = body.role !== undefined ? cleanText(body.role, 32).toLowerCase() : target.role;
  if (!allowedRoles.includes(nextRole)) fail(422, 'INVALID_ROLE', 'Selected role is not permitted.');

  const ts = now();
  const disabledAt = body.disabled !== undefined ? (body.disabled ? ts : null) : target.disabled_at;
  const displayName = body.displayName !== undefined ? (cleanText(body.displayName, 80) || null) : target.display_name;

  db.prepare('UPDATE users SET role = ?, display_name = ?, disabled_at = ?, updated_at = ? WHERE id = ?')
    .run(nextRole, displayName, disabledAt, ts, target.id);
  if (disabledAt || nextRole !== target.role) revokeAllUserSessions(db, target.id);
  audit(db, { id: id(), actorId: actor.id, action: 'staff.updated', entityType: 'user', entityId: target.id, metadata: { role: nextRole, disabled: Boolean(disabledAt) } });
  return { id: target.id, email: target.email, role: nextRole, displayName, disabled: Boolean(disabledAt) };
}

export function recordPurchaseEntry(db, actor, body) {
  const lines = Array.isArray(body.items) ? body.items : [];
  if (!lines.length) fail(422, 'INVALID_PURCHASE', 'At least one inventory item is required.');
  const supplierId = body.supplierId ? cleanText(body.supplierId, 80) : null;
  if (supplierId && !db.prepare('SELECT id FROM suppliers WHERE id = ?').get(supplierId)) {
    fail(404, 'SUPPLIER_NOT_FOUND', 'Supplier was not found.');
  }
  return withTransaction(db, () => {
    const ts = now();
    const purchaseId = id();
    let totalCostMinor = 0;
    const processed = [];
    for (const line of lines) {
      const invId = line.inventoryItemId;
      const qty = Number(line.quantityMilliunits);
      const unitCost = Number(line.unitCostMinor || 0);
      if (!isIdentifier(invId) || !Number.isInteger(qty) || qty <= 0 || !minorInteger(unitCost)) {
        fail(422, 'INVALID_PURCHASE_LINE', 'Each purchase line requires valid ingredient, positive integer quantity, and minor-unit cost.');
      }
      const inv = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(invId);
      if (!inv) fail(404, 'INVENTORY_NOT_FOUND', `Inventory item ${invId} not found.`);
      totalCostMinor += unitCost;
      processed.push({ invId, qty, unitCost });
    }
    db.prepare('INSERT INTO purchase_entries (id, supplier_id, reference, notes, total_cost_minor, actor_id, received_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(purchaseId, supplierId, cleanText(body.reference, 80) || null, cleanText(body.notes, 240) || null, totalCostMinor, actor.id, ts, ts);
    for (const line of processed) {
      db.prepare('INSERT INTO purchase_entry_items (id, purchase_entry_id, inventory_item_id, quantity_milliunits, unit_cost_minor) VALUES (?, ?, ?, ?, ?)')
        .run(id(), purchaseId, line.invId, line.qty, line.unitCost);
      db.prepare('UPDATE inventory_items SET quantity_milliunits = quantity_milliunits + ?, updated_at = ? WHERE id = ?')
        .run(line.qty, ts, line.invId);
      db.prepare('INSERT INTO stock_movements (id, inventory_item_id, delta_milliunits, reason, kind, reference_id, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id(), line.invId, line.qty, cleanText(body.reference, 80) || 'Purchase receipt', 'purchase', purchaseId, actor.id, ts);
    }
    audit(db, { id: id(), actorId: actor.id, action: 'inventory.purchase_recorded', entityType: 'purchase_entry', entityId: purchaseId, metadata: { totalCostMinor, lines: processed.length } });
    return { id: purchaseId, totalCostMinor, receivedAt: ts };
  });
}
