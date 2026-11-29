import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { hasPermission } from './auth.mjs';
import { audit, withTransaction } from './db.mjs';
import { cleanText, fail, id, isIdentifier, now, validEmail } from './http-utils.mjs';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  razorpayConfigured,
  refundRazorpayPayment,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from './payments.mjs';
import { verifyQrToken } from './settings-service.mjs';

export const orderTransitions = {
  pending: ['accepted', 'cancelled'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function serializeMenu(db, item, includeRecipe = false) {
  const base = {
    id: item.id,
    categoryId: item.category_id,
    category: item.category_name,
    name: item.name,
    description: item.description,
    imageUrl: item.image_url,
    priceMinor: item.price_minor,
    dietary: item.dietary,
    ingredients: item.ingredients || null,
    allergens: item.allergens || null,
    sortOrder: item.sort_order ?? 0,
    featured: Boolean(item.featured),
    available: Boolean(item.available),
    variants: db.prepare('SELECT id, name, price_delta_minor AS priceDeltaMinor FROM product_variants WHERE menu_item_id = ? AND active = 1').all(item.id),
    addons: db.prepare('SELECT id, name, price_delta_minor AS priceDeltaMinor FROM product_addons WHERE menu_item_id = ? AND active = 1').all(item.id),
  };
  if (includeRecipe) {
    base.recipe = db.prepare(`SELECT r.inventory_item_id AS inventoryItemId, i.name AS ingredientName, i.unit, r.quantity_milliunits AS quantityMilliunits
      FROM recipes r JOIN inventory_items i ON i.id = r.inventory_item_id WHERE r.menu_item_id = ?`).all(item.id);
  }
  return base;
}

export function listMenu(db, query) {
  const includeUnavailable = query.get('includeUnavailable') === 'true';
  const conditions = ['i.archived_at IS NULL', 'c.active = 1'];
  if (!includeUnavailable) conditions.push('i.available = 1');
  const values = [];

  if (query.get('category')) {
    conditions.push('i.category_id = ?');
    values.push(query.get('category'));
  }
  const dietary = cleanText(query.get('dietary'), 40).toLowerCase();
  if (dietary === 'vegetarian') {
    conditions.push("lower(coalesce(i.dietary, '')) IN ('vegetarian','vegan')");
  } else if (dietary) {
    conditions.push("lower(coalesce(i.dietary, '')) = ?");
    values.push(dietary);
  }
  if (query.get('featured') === 'true') conditions.push('i.featured = 1');
  if (query.get('q')) {
    conditions.push('(i.name LIKE ? OR i.description LIKE ? OR coalesce(i.ingredients, "") LIKE ?)');
    const match = `%${query.get('q').slice(0, 80)}%`;
    values.push(match, match, match);
  }

  if (query.get('bestSellers') === 'true') {
    const rows = db.prepare(`SELECT i.*, c.name AS category_name, sum(oi.quantity) AS sold_quantity
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
      JOIN menu_items i ON i.id = oi.menu_item_id
      JOIN menu_categories c ON c.id = i.category_id
      WHERE o.status = 'completed' AND ${conditions.join(' AND ')}
      GROUP BY i.id
      HAVING sold_quantity > 0
      ORDER BY sold_quantity DESC, i.name COLLATE NOCASE ASC
      LIMIT 8`).all(...values);
    return rows.map((row) => ({ ...serializeMenu(db, row), soldQuantity: row.sold_quantity }));
  }

  const sortParam = query.get('sort');
  const sort = sortParam === 'price_asc'
    ? 'i.price_minor ASC, i.name COLLATE NOCASE ASC'
    : sortParam === 'price_desc'
      ? 'i.price_minor DESC, i.name COLLATE NOCASE ASC'
      : sortParam === 'name'
        ? 'i.name COLLATE NOCASE ASC'
        : 'i.featured DESC, c.sort_order ASC, i.sort_order ASC, i.name COLLATE NOCASE ASC';

  const rows = db.prepare(`SELECT i.*, c.name AS category_name FROM menu_items i JOIN menu_categories c ON c.id = i.category_id WHERE ${conditions.join(' AND ')} ORDER BY ${sort}`).all(...values);
  return rows.map((item) => serializeMenu(db, item));
}

export function calculateQuote(db, settings, draft, user = null) {
  const lines = Array.isArray(draft.items) ? draft.items : [];
  if (!lines.length || lines.length > 30) fail(422, 'INVALID_CART', 'Cart must contain between 1 and 30 line items.');

  const items = [];
  let subtotalMinor = 0;
  for (const line of lines) {
    const menuItemId = line?.menuItemId;
    const quantity = Number(line?.quantity);
    if (!isIdentifier(menuItemId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      fail(422, 'INVALID_CART_ITEM', 'Each line needs a valid item and quantity.');
    }
    const menuItem = db.prepare(`SELECT i.*, c.name AS category_name FROM menu_items i JOIN menu_categories c ON c.id = i.category_id
      WHERE i.id = ? AND i.available = 1 AND i.archived_at IS NULL AND c.active = 1`).get(menuItemId);
    if (!menuItem) fail(409, 'ITEM_UNAVAILABLE', 'One or more selected items are unavailable.');

    let unitPriceMinor = menuItem.price_minor;
    let variant = null;
    if (line.variantId !== undefined && line.variantId !== null && line.variantId !== '') {
      if (!isIdentifier(line.variantId)) fail(422, 'INVALID_VARIANT', 'Invalid item variant.');
      variant = db.prepare('SELECT id, name, price_delta_minor FROM product_variants WHERE id = ? AND menu_item_id = ? AND active = 1').get(line.variantId, menuItem.id);
      if (!variant) fail(409, 'VARIANT_UNAVAILABLE', 'Selected variant is unavailable.');
      unitPriceMinor += variant.price_delta_minor;
    }

    const addonIds = Array.isArray(line.addonIds) ? [...new Set(line.addonIds)] : [];
    if (addonIds.length > 8 || addonIds.some((entry) => !isIdentifier(entry))) fail(422, 'INVALID_ADDONS', 'Invalid add-ons.');
    const addons = addonIds.length
      ? db.prepare(`SELECT id, name, price_delta_minor FROM product_addons WHERE menu_item_id = ? AND active = 1 AND id IN (${addonIds.map(() => '?').join(',')})`).all(menuItem.id, ...addonIds)
      : [];
    if (addons.length !== addonIds.length) fail(409, 'ADDON_UNAVAILABLE', 'One or more add-ons are unavailable.');
    unitPriceMinor += addons.reduce((sum, addon) => sum + addon.price_delta_minor, 0);

    const lineTotalMinor = unitPriceMinor * quantity;
    subtotalMinor += lineTotalMinor;
    items.push({
      menuItemId: menuItem.id,
      categoryId: menuItem.category_id,
      name: menuItem.name,
      quantity,
      variant,
      addons,
      unitPriceMinor,
      lineTotalMinor,
      specialInstruction: cleanText(line.specialInstruction, 240) || null,
    });
  }

  let discountMinor = 0;
  let coupon = null;
  const couponCode = cleanText(draft.couponCode, 32).toUpperCase();
  if (couponCode) {
    const currentNow = now();
    coupon = db.prepare(`SELECT * FROM coupons WHERE code = ? AND active = 1 AND (starts_at IS NULL OR starts_at <= ?) AND (ends_at IS NULL OR ends_at >= ?)`).get(couponCode, currentNow, currentNow);
    if (!coupon || subtotalMinor < coupon.minimum_subtotal_minor) {
      fail(409, 'COUPON_INVALID', 'Coupon is invalid, expired, or minimum order amount is not met.');
    }
    if (coupon.usage_limit != null && coupon.used_count >= coupon.usage_limit) {
      fail(409, 'COUPON_EXHAUSTED', 'This coupon has reached its redemption limit.');
    }
    if (coupon.first_order_only) {
      if (!user) fail(401, 'AUTH_REQUIRED', 'Sign in to verify eligibility for a first-order offer.');
      const priorOrder = db.prepare("SELECT id FROM orders WHERE customer_id = ? AND status != 'cancelled' LIMIT 1").get(user.id);
      if (priorOrder) fail(409, 'COUPON_FIRST_ORDER_ONLY', 'This offer applies to first orders only.');
    }
    if (coupon.per_user_limit != null) {
      if (!user) fail(401, 'AUTH_REQUIRED', 'Sign in to use a user-limited coupon.');
      const redemptions = db.prepare('SELECT count(*) AS count FROM coupon_redemptions WHERE coupon_id = ? AND user_id = ?').get(coupon.id, user.id).count;
      if (redemptions >= coupon.per_user_limit) fail(409, 'COUPON_USER_LIMIT', 'You have already used this coupon the maximum number of times.');
    }

    const eligibleSubtotal = coupon.category_id
      ? items.filter((entry) => entry.categoryId === coupon.category_id).reduce((sum, entry) => sum + entry.lineTotalMinor, 0)
      : subtotalMinor;
    if (coupon.category_id && eligibleSubtotal <= 0) {
      fail(409, 'COUPON_CATEGORY_MISMATCH', 'This coupon applies only to items in its designated category.');
    }
    discountMinor = coupon.kind === 'percent' ? Math.floor(eligibleSubtotal * coupon.amount / 100) : coupon.amount;
    discountMinor = Math.min(discountMinor, eligibleSubtotal);
  }

  let loyaltyPointsRequested = Number(draft.redeemPoints || 0);
  let loyaltyPointsUsed = 0;
  let loyaltyDiscountMinor = 0;
  if (loyaltyPointsRequested > 0) {
    if (!user) fail(401, 'AUTH_REQUIRED', 'Sign in to redeem loyalty points.');
    if (!settings.loyaltyPointValueMinor) fail(422, 'LOYALTY_REDEMPTION_DISABLED', 'Loyalty point redemption is not configured.');
    if (!Number.isInteger(loyaltyPointsRequested) || loyaltyPointsRequested < 1) {
      fail(422, 'INVALID_LOYALTY_POINTS', 'Loyalty points must be a positive whole number.');
    }
    const account = db.prepare('SELECT points FROM loyalty_accounts WHERE user_id = ?').get(user.id);
    if (!account || account.points < loyaltyPointsRequested) {
      fail(409, 'INSUFFICIENT_LOYALTY_POINTS', 'You do not have enough loyalty points.');
    }
    const remaining = Math.max(0, subtotalMinor - discountMinor);
    const maxRedeemablePoints = Math.floor(remaining / settings.loyaltyPointValueMinor);
    loyaltyPointsUsed = Math.min(loyaltyPointsRequested, maxRedeemablePoints);
    loyaltyDiscountMinor = loyaltyPointsUsed * settings.loyaltyPointValueMinor;
  }

  const taxableMinor = Math.max(0, subtotalMinor - discountMinor - loyaltyDiscountMinor);
  const taxMinor = Math.floor(taxableMinor * settings.taxBasisPoints / 10_000);
  const feeMinor = draft.fulfilmentMethod === 'pickup'
    ? settings.pickupFeeMinor
    : draft.fulfilmentMethod === 'delivery'
      ? settings.deliveryFeeMinor
      : 0;

  return {
    currency: settings.currency,
    items,
    coupon: coupon ? { id: coupon.id, code: coupon.code, kind: coupon.kind, amount: coupon.amount } : null,
    subtotalMinor,
    discountMinor,
    loyaltyPointsUsed,
    loyaltyDiscountMinor,
    taxMinor,
    feeMinor,
    totalMinor: taxableMinor + taxMinor + feeMinor,
  };
}

export function orderSummary(db, order) {
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id).map((item) => ({
    id: item.id,
    menuItemId: item.menu_item_id,
    name: item.name_snapshot,
    variant: item.variant_snapshot,
    addons: JSON.parse(item.addons_snapshot || '[]'),
    unitPriceMinor: item.unit_price_minor,
    quantity: item.quantity,
    lineTotalMinor: item.line_total_minor,
    specialInstruction: item.special_instruction,
  }));
  const history = db.prepare('SELECT from_status AS fromStatus, to_status AS toStatus, reason, created_at AS createdAt FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC').all(order.id);
  const table = order.table_id ? db.prepare('SELECT id, label, zone FROM restaurant_tables WHERE id = ?').get(order.table_id) : null;
  const payment = db.prepare('SELECT id, provider, provider_order_id AS providerOrderId, provider_payment_id AS providerPaymentId, status, amount_minor AS amountMinor, failure_reason AS failureReason, updated_at AS updatedAt FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1').get(order.id) || null;
  const refunds = db.prepare('SELECT id, amount_minor AS amountMinor, status, reason, created_at AS createdAt FROM refunds WHERE order_id = ? ORDER BY created_at DESC').all(order.id);
  return {
    ...order,
    deliveryAddress: order.delivery_address_json ? JSON.parse(order.delivery_address_json) : null,
    table,
    payment,
    refunds,
    items,
    history,
  };
}

export function computeLoyaltyTier(lifetimePoints, thresholds = { Member: 0, Regular: 500, Reserve: 1500 }) {
  const entries = Object.entries(thresholds).sort((a, b) => Number(b[1]) - Number(a[1]));
  for (const [tier, threshold] of entries) {
    if (lifetimePoints >= Number(threshold)) return tier;
  }
  return 'Member';
}

export function applyInventoryForCompletedOrder(db, orderId, actorId) {
  if (db.prepare('SELECT order_id FROM order_stock_applied WHERE order_id = ?').get(orderId)) return;
  const required = db.prepare(`SELECT r.inventory_item_id, sum(r.quantity_milliunits * oi.quantity) AS required_milliunits
    FROM order_items oi JOIN recipes r ON r.menu_item_id = oi.menu_item_id WHERE oi.order_id = ? GROUP BY r.inventory_item_id`).all(orderId);
  const ts = now();
  for (const row of required) {
    const result = db.prepare('UPDATE inventory_items SET quantity_milliunits = quantity_milliunits - ?, updated_at = ? WHERE id = ? AND quantity_milliunits >= ?')
      .run(row.required_milliunits, ts, row.inventory_item_id, row.required_milliunits);
    if (result.changes !== 1) fail(409, 'INSUFFICIENT_INVENTORY', 'Order cannot be completed because configured stock is insufficient.');
    db.prepare('INSERT INTO stock_movements (id, inventory_item_id, delta_milliunits, reason, kind, reference_id, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id(), row.inventory_item_id, -row.required_milliunits, 'completed_order', 'order_deduction', orderId, actorId, ts);
  }
  db.prepare('INSERT INTO order_stock_applied (order_id, applied_at) VALUES (?, ?)').run(orderId, ts);
}

export function awardLoyalty(db, settings, order) {
  if (!order.customer_id || !settings.loyaltyMinorUnitsPerPoint) return;
  const points = Math.floor(order.total_minor / settings.loyaltyMinorUnitsPerPoint);
  if (points <= 0) return;
  const ts = now();
  try {
    db.prepare('INSERT INTO loyalty_transactions (id, user_id, order_id, delta_points, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id(), order.customer_id, order.id, points, 'completed_order', ts);
    db.prepare(`INSERT INTO loyalty_accounts (user_id, points, lifetime_points, tier, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET points = points + excluded.points, lifetime_points = lifetime_points + excluded.lifetime_points, updated_at = excluded.updated_at`)
      .run(order.customer_id, points, points, 'Member', ts);
    const updated = db.prepare('SELECT lifetime_points FROM loyalty_accounts WHERE user_id = ?').get(order.customer_id);
    const tier = computeLoyaltyTier(updated?.lifetime_points || 0, settings.loyaltyTierThresholds);
    db.prepare('UPDATE loyalty_accounts SET tier = ? WHERE user_id = ?').run(tier, order.customer_id);
  } catch (error) {
    if (!String(error.message).includes('UNIQUE')) throw error;
  }
}

export function createOrder(db, config, settings, user, body, idempotencyKey, canonicalBody, emitEvent) {
  const requestHash = idempotencyKey ? createHash('sha256').update(canonicalBody).digest('hex') : null;
  if (idempotencyKey) {
    const prior = db.prepare(`SELECT oi.request_hash, oi.user_id, o.* FROM order_idempotency oi JOIN orders o ON o.id = oi.order_id WHERE oi.idempotency_key = ?`).get(idempotencyKey);
    if (prior) {
      if (prior.user_id !== (user?.id ?? null)) fail(409, 'IDEMPOTENCY_KEY_OWNERSHIP_CONFLICT', 'This idempotency key belongs to a different customer.');
      if (prior.request_hash !== requestHash) fail(409, 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT', 'This idempotency key was already used with a different order request.');
      return { order: orderSummary(db, prior), replay: true };
    }
  }

  const fulfilmentMethod = body.fulfilmentMethod;
  if (!settings.fulfilmentMethods.includes(fulfilmentMethod)) fail(422, 'INVALID_FULFILMENT', 'Select a configured fulfilment method.');
  const paymentMethod = body.paymentMethod;
  if (paymentMethod === 'online') {
    if (!razorpayConfigured(config) || !settings.onlinePaymentsEnabled) {
      fail(503, 'PAYMENT_PROVIDER_NOT_CONFIGURED', 'Online payment is not configured. No order was created.');
    }
  } else if (paymentMethod !== 'cash' || !settings.cashPaymentsEnabled) {
    fail(503, 'PAYMENT_METHOD_NOT_CONFIGURED', 'Selected payment method is not configured.');
  }

  if (!user && !settings.guestCheckoutEnabled) fail(401, 'AUTH_REQUIRED', 'Guest checkout is not enabled.');

  const customerName = cleanText(body.customerName, 100);
  const customerPhone = cleanText(body.customerPhone, 32);
  const customerEmail = cleanText(body.customerEmail, 254).toLowerCase();
  if (!customerName || !customerPhone || (customerEmail && !validEmail(customerEmail))) {
    fail(422, 'INVALID_CUSTOMER', 'Provide valid customer contact details.');
  }

  let deliveryAddressJson = null;
  if (fulfilmentMethod === 'delivery') {
    let addr = null;
    if (body.savedAddressId && user) {
      const saved = db.prepare('SELECT recipient_name, phone, line1, line2, city, postal_code, instructions FROM user_addresses WHERE id = ? AND user_id = ?').get(body.savedAddressId, user.id);
      if (!saved) fail(422, 'INVALID_ADDRESS', 'Saved delivery address was not found.');
      addr = { recipientName: saved.recipient_name, phone: saved.phone, line1: saved.line1, line2: saved.line2, city: saved.city, postalCode: saved.postal_code, instructions: saved.instructions };
    } else if (body.deliveryAddress && typeof body.deliveryAddress === 'object') {
      const line1 = cleanText(body.deliveryAddress.line1, 160);
      const city = cleanText(body.deliveryAddress.city, 80);
      const postalCode = cleanText(body.deliveryAddress.postalCode, 20);
      if (!line1 || !city || !postalCode) fail(422, 'INVALID_ADDRESS', 'Provide street address, city, and postal code for delivery.');
      addr = {
        recipientName: cleanText(body.deliveryAddress.recipientName, 100) || customerName,
        phone: cleanText(body.deliveryAddress.phone, 32) || customerPhone,
        line1,
        line2: cleanText(body.deliveryAddress.line2, 160) || null,
        city,
        postalCode,
        instructions: cleanText(body.deliveryAddress.instructions, 240) || null,
      };
    } else {
      fail(422, 'INVALID_ADDRESS', 'Delivery address is required for delivery orders.');
    }
    deliveryAddressJson = JSON.stringify(addr);
  }

  let tableId = null;
  if (body.tableToken) {
    const qrClaims = verifyQrToken(db, config, body.tableToken);
    if (!qrClaims) fail(401, 'INVALID_QR_TOKEN', 'Table QR token is invalid, expired, or revoked.');
    if (!settings.qrOrderingEnabled) fail(403, 'QR_ORDERING_DISABLED', 'QR ordering from the table is currently disabled (menu-only mode).');
    tableId = qrClaims.table.id;
  } else if (fulfilmentMethod === 'dine_in') {
    if (!isIdentifier(body.tableId) || !db.prepare('SELECT id FROM restaurant_tables WHERE id = ? AND active = 1').get(body.tableId)) {
      fail(422, 'INVALID_TABLE', 'A valid table is required for dine-in orders.');
    }
    tableId = body.tableId;
  }

  const created = withTransaction(db, () => {
    if (idempotencyKey) {
      const prior = db.prepare(`SELECT oi.request_hash, oi.user_id, o.* FROM order_idempotency oi JOIN orders o ON o.id = oi.order_id WHERE oi.idempotency_key = ?`).get(idempotencyKey);
      if (prior) {
        if (prior.user_id !== (user?.id ?? null)) fail(409, 'IDEMPOTENCY_KEY_OWNERSHIP_CONFLICT', 'This idempotency key belongs to a different customer.');
        if (prior.request_hash !== requestHash) fail(409, 'IDEMPOTENCY_KEY_PAYLOAD_CONFLICT', 'This idempotency key was already used with a different order request.');
        return { order: orderSummary(db, prior), replay: true };
      }
    }

    const quote = calculateQuote(db, settings, body, user);
    const createdAt = now();
    const recordId = id();
    const reference = `CAF-${randomBytes(3).toString('hex').toUpperCase()}`;
    const paymentStatus = paymentMethod === 'online' ? 'pending' : 'unpaid';

    if (quote.loyaltyPointsUsed > 0 && user) {
      const dec = db.prepare('UPDATE loyalty_accounts SET points = points - ?, updated_at = ? WHERE user_id = ? AND points >= ?')
        .run(quote.loyaltyPointsUsed, createdAt, user.id, quote.loyaltyPointsUsed);
      if (dec.changes !== 1) fail(409, 'INSUFFICIENT_LOYALTY_POINTS', 'Loyalty balance changed. Please try again.');
      db.prepare('INSERT INTO loyalty_transactions (id, user_id, order_id, delta_points, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id(), user.id, recordId, -quote.loyaltyPointsUsed, 'order_redemption', createdAt);
    }

    if (quote.coupon) {
      const couponUpdate = db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE id = ? AND active = 1 AND (usage_limit IS NULL OR used_count < usage_limit)')
        .run(quote.coupon.id);
      if (couponUpdate.changes !== 1) fail(409, 'COUPON_EXHAUSTED', 'This coupon can no longer be applied.');
    }

    db.prepare(`INSERT INTO orders (id, reference, customer_id, table_id, fulfilment_method, status, payment_method, payment_status,
      customer_name, customer_email, customer_phone, requested_time, delivery_address_json, special_instruction,
      coupon_code, loyalty_points_redeemed, loyalty_discount_minor, subtotal_minor, discount_minor, tax_minor, fee_minor, total_minor, currency, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        recordId, reference, user?.id || null, tableId, fulfilmentMethod, 'pending', paymentMethod, paymentStatus,
        customerName, customerEmail || null, customerPhone, cleanText(body.requestedTime, 40) || null, deliveryAddressJson,
        cleanText(body.specialInstruction, 500) || null, quote.coupon?.code || null, quote.loyaltyPointsUsed, quote.loyaltyDiscountMinor,
        quote.subtotalMinor, quote.discountMinor, quote.taxMinor, quote.feeMinor, quote.totalMinor, quote.currency, createdAt, createdAt,
      );

    if (quote.coupon) {
      db.prepare('INSERT INTO coupon_redemptions (id, coupon_id, order_id, user_id, discount_minor, redeemed_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id(), quote.coupon.id, recordId, user?.id || null, quote.discountMinor, createdAt);
    }

    const insertItem = db.prepare('INSERT INTO order_items (id, order_id, menu_item_id, name_snapshot, variant_snapshot, addons_snapshot, unit_price_minor, quantity, line_total_minor, special_instruction) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    quote.items.forEach((line) => insertItem.run(
      id(), recordId, line.menuItemId, line.name, line.variant?.name || null,
      JSON.stringify(line.addons.map((addon) => addon.name)), line.unitPriceMinor, line.quantity, line.lineTotalMinor, line.specialInstruction,
    ));

    db.prepare('INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id(), recordId, null, 'pending', user?.id || null, 'created', createdAt);
    if (idempotencyKey) {
      db.prepare('INSERT INTO order_idempotency (idempotency_key, request_hash, user_id, order_id, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(idempotencyKey, requestHash, user?.id || null, recordId, createdAt);
    }
    audit(db, { id: id(), actorId: user?.id, action: 'order.created', entityType: 'order', entityId: recordId, metadata: { paymentMethod, fulfilmentMethod } });

    const createdRow = db.prepare('SELECT * FROM orders WHERE id = ?').get(recordId);
    return { order: orderSummary(db, createdRow), replay: false };
  });

  if (!created.replay) {
    emitEvent?.('order.created', { orderId: created.order.id, reference: created.order.reference, status: created.order.status });
  }
  return created;
}

export function transitionOrderStatus(db, settings, actor, orderId, body, emitEvent) {
  const nextStatus = body.status;
  const result = withTransaction(db, () => {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) fail(404, 'ORDER_NOT_FOUND', 'Order was not found.');
    if (body.expectedStatus && order.status !== body.expectedStatus) {
      fail(409, 'CONCURRENT_STATUS_CONFLICT', `Order was already moved to '${order.status}'. Refresh and review before changing again.`);
    }
    if (!orderTransitions[order.status]?.includes(nextStatus)) {
      fail(409, 'INVALID_ORDER_TRANSITION', 'This order transition is not permitted.');
    }

    if (nextStatus === 'accepted' && !hasPermission(actor, 'orders.accept')) fail(403, 'FORBIDDEN', 'Accepting orders requires cashier/manager permission.');
    if (['preparing', 'ready'].includes(nextStatus) && !hasPermission(actor, 'orders.prepare')) fail(403, 'FORBIDDEN', 'Kitchen workflow requires kitchen permission.');
    if (nextStatus === 'completed' && !hasPermission(actor, 'orders.complete')) fail(403, 'FORBIDDEN', 'Completing orders requires staff permission.');
    if (nextStatus === 'cancelled' && !hasPermission(actor, 'orders.cancel')) fail(403, 'FORBIDDEN', 'Cancelling orders requires cancel permission.');

    if (nextStatus === 'completed' && order.payment_status !== 'paid') {
      fail(409, 'PAYMENT_NOT_CONFIRMED', 'Payment must be confirmed before completing this order.');
    }
    if (nextStatus === 'completed') {
      applyInventoryForCompletedOrder(db, order.id, actor.id);
      awardLoyalty(db, settings, order);
    }
    if (nextStatus === 'cancelled' && order.loyalty_points_redeemed > 0) {
      const ts = now();
      try {
        db.prepare('INSERT INTO loyalty_transactions (id, user_id, order_id, delta_points, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id(), order.customer_id, order.id, order.loyalty_points_redeemed, 'order_cancelled_restore', ts);
        db.prepare('UPDATE loyalty_accounts SET points = points + ?, updated_at = ? WHERE user_id = ?')
          .run(order.loyalty_points_redeemed, ts, order.customer_id);
      } catch (error) {
        if (!String(error.message).includes('UNIQUE')) throw error;
      }
    }

    const ts = now();
    const reason = cleanText(body.reason, 300) || null;
    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, ts, order.id);
    db.prepare('INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id(), order.id, order.status, nextStatus, actor.id, reason, ts);
    audit(db, { id: id(), actorId: actor.id, action: 'order.status_changed', entityType: 'order', entityId: order.id, metadata: { from: order.status, to: nextStatus, reason } });
    return orderSummary(db, db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id));
  });
  emitEvent?.('order.updated', { orderId: result.id, status: result.status, reference: result.reference });
  return result;
}

export async function initiateOnlinePayment(db, config, settings, user, orderId) {
  if (!razorpayConfigured(config) || !settings.onlinePaymentsEnabled) {
    fail(503, 'PAYMENT_PROVIDER_NOT_CONFIGURED', 'Online payment provider is not configured.');
  }
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) fail(404, 'ORDER_NOT_FOUND', 'Order was not found.');
  if (order.customer_id && (!user || (user.role === 'customer' && user.id !== order.customer_id))) {
    fail(403, 'FORBIDDEN', 'You do not have access to pay for this order.');
  }
  if (order.payment_method !== 'online') fail(409, 'INVALID_PAYMENT_METHOD', 'Order was not created for online payment.');
  if (order.payment_status === 'paid') fail(409, 'ALREADY_PAID', 'This order has already been paid.');
  if (order.status === 'cancelled') fail(409, 'ORDER_CANCELLED', 'Cancelled orders cannot be paid.');

  const existing = db.prepare("SELECT * FROM payments WHERE order_id = ? AND status = 'created' ORDER BY created_at DESC LIMIT 1").get(order.id);
  if (existing && existing.amount_minor === order.total_minor) {
    return {
      provider: 'razorpay',
      keyId: config.razorpayKeyId,
      providerOrderId: existing.provider_order_id,
      amountMinor: existing.amount_minor,
      currency: existing.currency,
      orderId: order.id,
      reference: order.reference,
    };
  }

  const providerOrder = await createRazorpayOrder(config, {
    amountMinor: order.total_minor,
    currency: order.currency,
    receipt: order.reference,
    notes: { orderId: order.id },
  });

  const ts = now();
  db.prepare(`INSERT INTO payments (id, order_id, provider, provider_order_id, status, amount_minor, currency, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id(), order.id, 'razorpay', providerOrder.id, 'created', order.total_minor, order.currency, ts, ts);

  audit(db, { id: id(), actorId: user?.id || null, action: 'payment.initiated', entityType: 'order', entityId: order.id, metadata: { provider: 'razorpay', providerOrderId: providerOrder.id } });

  return {
    provider: 'razorpay',
    keyId: config.razorpayKeyId,
    providerOrderId: providerOrder.id,
    amountMinor: order.total_minor,
    currency: order.currency,
    orderId: order.id,
    reference: order.reference,
  };
}

export async function verifyOnlinePayment(db, config, user, orderId, body, emitEvent) {
  if (!razorpayConfigured(config)) fail(503, 'PAYMENT_PROVIDER_NOT_CONFIGURED', 'Online payment provider is not configured.');
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) fail(404, 'ORDER_NOT_FOUND', 'Order was not found.');
  if (order.customer_id && (!user || (user.role === 'customer' && user.id !== order.customer_id))) {
    fail(403, 'FORBIDDEN', 'You do not have access to this order.');
  }
  const { razorpay_order_id: providerOrderId, razorpay_payment_id: providerPaymentId, razorpay_signature: signature } = body || {};
  const validSig = verifyRazorpayCheckoutSignature({
    orderId: providerOrderId,
    paymentId: providerPaymentId,
    signature,
    secret: config.razorpayKeySecret,
  });
  if (!validSig) fail(400, 'INVALID_PAYMENT_SIGNATURE', 'Payment signature verification failed.');

  const paymentRow = db.prepare('SELECT * FROM payments WHERE order_id = ? AND provider_order_id = ?').get(order.id, providerOrderId);
  if (!paymentRow) fail(404, 'PAYMENT_INTENT_NOT_FOUND', 'Payment order record was not found.');

  // Cross-check payment directly with Razorpay server API when available
  const providerPayment = await fetchRazorpayPayment(config, providerPaymentId);
  if (providerPayment.order_id !== providerOrderId || Number(providerPayment.amount) !== order.total_minor || !['captured', 'authorized'].includes(providerPayment.status)) {
    fail(409, 'PAYMENT_NOT_CAPTURED', 'Provider did not confirm a matching captured payment.');
  }

  const updated = withTransaction(db, () => {
    const freshOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
    if (freshOrder.payment_status === 'paid') return orderSummary(db, freshOrder);
    const ts = now();
    const nextPaymentState = providerPayment.status === 'captured' ? 'captured' : 'authorized';
    db.prepare('UPDATE payments SET provider_payment_id = ?, status = ?, updated_at = ? WHERE id = ?').run(providerPaymentId, nextPaymentState, ts, paymentRow.id);
    db.prepare('UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?').run('paid', ts, order.id);
    audit(db, { id: id(), actorId: user?.id || null, action: 'payment.verified', entityType: 'order', entityId: order.id, metadata: { providerPaymentId } });
    return orderSummary(db, db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id));
  });
  emitEvent?.('order.updated', { orderId: updated.id, paymentStatus: updated.payment_status, reference: updated.reference });
  return updated;
}

export function handleRazorpayWebhook(db, config, rawBodyBuffer, signature, eventIdHeader, emitEvent) {
  if (!config.razorpayWebhookSecret) fail(503, 'WEBHOOK_NOT_CONFIGURED', 'Payment webhook verification is not configured.');
  if (!verifyRazorpayWebhookSignature({ rawBody: rawBodyBuffer, signature, webhookSecret: config.razorpayWebhookSecret })) {
    fail(401, 'INVALID_WEBHOOK_SIGNATURE', 'Webhook signature verification failed.');
  }

  let payload;
  try { payload = JSON.parse(rawBodyBuffer.toString('utf8')); } catch { fail(400, 'INVALID_JSON', 'Invalid JSON body.'); }

  const payloadHash = createHash('sha256').update(rawBodyBuffer).digest('hex');
  const providerEventId = cleanText(eventIdHeader, 128) || payloadHash;

  const result = withTransaction(db, () => {
    const existingEvent = db.prepare('SELECT * FROM payment_webhook_events WHERE provider_event_id = ?').get(providerEventId);
    if (existingEvent) return { duplicate: true, eventId: providerEventId };

    const receivedAt = now();
    db.prepare('INSERT INTO payment_webhook_events (id, provider_event_id, provider, received_at, status, payload_hash) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id(), providerEventId, 'razorpay', receivedAt, 'processing', payloadHash);

    const eventType = payload.event;
    const paymentEntity = payload.payload?.payment?.entity;
    const refundEntity = payload.payload?.refund?.entity;

    if (eventType === 'payment.captured' && paymentEntity?.order_id) {
      const paymentRow = db.prepare('SELECT * FROM payments WHERE provider_order_id = ?').get(paymentEntity.order_id);
      if (paymentRow) {
        db.prepare('UPDATE payments SET provider_payment_id = ?, status = ?, updated_at = ? WHERE id = ?')
          .run(paymentEntity.id, 'captured', receivedAt, paymentRow.id);
        db.prepare("UPDATE orders SET payment_status = 'paid', updated_at = ? WHERE id = ? AND payment_status != 'refunded'")
          .run(receivedAt, paymentRow.order_id);
        audit(db, { id: id(), action: 'webhook.payment_captured', entityType: 'order', entityId: paymentRow.order_id, metadata: { providerEventId } });
      }
    } else if (eventType === 'payment.failed' && paymentEntity?.order_id) {
      const paymentRow = db.prepare('SELECT * FROM payments WHERE provider_order_id = ?').get(paymentEntity.order_id);
      if (paymentRow) {
        const failureReason = cleanText(paymentEntity.error_description || paymentEntity.error_reason, 240) || 'Payment failed';
        db.prepare('UPDATE payments SET provider_payment_id = coalesce(provider_payment_id, ?), status = ?, failure_reason = ?, updated_at = ? WHERE id = ?')
          .run(paymentEntity.id || null, 'failed', failureReason, receivedAt, paymentRow.id);
        db.prepare("UPDATE orders SET payment_status = 'failed', updated_at = ? WHERE id = ? AND payment_status NOT IN ('paid','refunded')")
          .run(receivedAt, paymentRow.order_id);
        audit(db, { id: id(), action: 'webhook.payment_failed', entityType: 'order', entityId: paymentRow.order_id, metadata: { providerEventId } });
      }
    } else if (eventType === 'refund.processed' && refundEntity?.payment_id) {
      const paymentRow = db.prepare('SELECT * FROM payments WHERE provider_payment_id = ?').get(refundEntity.payment_id);
      if (paymentRow) {
        db.prepare('UPDATE payments SET status = ?, updated_at = ? WHERE id = ?').run('refunded', receivedAt, paymentRow.id);
        db.prepare("UPDATE orders SET payment_status = 'refunded', updated_at = ? WHERE id = ?").run(receivedAt, paymentRow.order_id);
        db.prepare("UPDATE refunds SET status = 'processed' WHERE provider_refund_id = ?").run(refundEntity.id);
        audit(db, { id: id(), action: 'webhook.refund_processed', entityType: 'order', entityId: paymentRow.order_id, metadata: { providerEventId } });
      }
    }

    db.prepare('UPDATE payment_webhook_events SET status = ?, processed_at = ? WHERE provider_event_id = ?')
      .run('processed', now(), providerEventId);
    return { duplicate: false, eventId: providerEventId, eventType };
  });

  if (!result.duplicate) emitEvent?.('order.updated', { webhookEvent: result.eventType });
  return result;
}

export async function processRefund(db, config, actor, orderId, body, emitEvent) {
  const reason = cleanText(body.reason, 240);
  if (!reason) fail(422, 'REFUND_REASON_REQUIRED', 'A refund reason is required.');

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) fail(404, 'ORDER_NOT_FOUND', 'Order was not found.');
  if (order.payment_status !== 'paid') fail(409, 'ORDER_NOT_PAID', 'Only paid orders can be refunded.');

  const amountMinor = body.amountMinor !== undefined ? Number(body.amountMinor) : order.total_minor;
  const alreadyRefunded = db.prepare("SELECT coalesce(sum(amount_minor), 0) AS total FROM refunds WHERE order_id = ? AND status = 'processed'").get(order.id).total;
  if (!Number.isInteger(amountMinor) || amountMinor <= 0 || alreadyRefunded + amountMinor > order.total_minor) {
    fail(422, 'INVALID_REFUND_AMOUNT', 'Refund amount exceeds remaining paid total.');
  }

  let providerRefundId = null;
  let paymentRow = null;
  if (order.payment_method === 'online') {
    paymentRow = db.prepare("SELECT * FROM payments WHERE order_id = ? AND status IN ('captured','authorized') ORDER BY created_at DESC LIMIT 1").get(order.id);
    if (!paymentRow?.provider_payment_id) fail(409, 'PAYMENT_REFERENCE_MISSING', 'Provider payment reference was not found.');
    const providerRefund = await refundRazorpayPayment(config, paymentRow.provider_payment_id, { amountMinor, notes: { orderId: order.id, reason } });
    providerRefundId = providerRefund.id;
  }

  const ts = now();
  const refundRecord = withTransaction(db, () => {
    const rec = { id: id(), orderId: order.id, paymentId: paymentRow?.id || null, provider: order.payment_method === 'online' ? 'razorpay' : 'cash', providerRefundId, amountMinor, status: 'processed', reason, actorId: actor.id, createdAt: ts };
    db.prepare('INSERT INTO refunds (id, order_id, payment_id, provider, provider_refund_id, amount_minor, status, reason, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(rec.id, rec.orderId, rec.paymentId, rec.provider, rec.providerRefundId, rec.amountMinor, rec.status, rec.reason, rec.actorId, rec.createdAt);
    if (alreadyRefunded + amountMinor >= order.total_minor) {
      db.prepare("UPDATE orders SET payment_status = 'refunded', updated_at = ? WHERE id = ?").run(ts, order.id);
      if (paymentRow) db.prepare("UPDATE payments SET status = 'refunded', updated_at = ? WHERE id = ?").run(ts, paymentRow.id);
    }
    audit(db, { id: id(), actorId: actor.id, action: 'order.refunded', entityType: 'order', entityId: order.id, metadata: { amountMinor, reason, provider: rec.provider } });
    return rec;
  });

  emitEvent?.('order.updated', { orderId: order.id, paymentStatus: 'refunded' });
  return refundRecord;
}

export function redeemLoyaltyReward(db, user, rewardId) {
  if (!isIdentifier(rewardId)) fail(422, 'INVALID_REWARD', 'Invalid reward ID.');
  return withTransaction(db, () => {
    const reward = db.prepare('SELECT * FROM loyalty_rewards WHERE id = ? AND active = 1').get(rewardId);
    if (!reward) fail(404, 'REWARD_NOT_FOUND', 'Reward is unavailable.');
    const ts = now();
    const updated = db.prepare('UPDATE loyalty_accounts SET points = points - ?, updated_at = ? WHERE user_id = ? AND points >= ?')
      .run(reward.points_cost, ts, user.id, reward.points_cost);
    if (updated.changes !== 1) fail(409, 'INSUFFICIENT_LOYALTY_POINTS', 'Not enough loyalty points to redeem this reward.');

    const voucherCode = `RWD-${randomBytes(3).toString('hex').toUpperCase()}`;
    const couponId = id();
    db.prepare(`INSERT INTO coupons (id, code, description, kind, amount, minimum_subtotal_minor, usage_limit, per_user_limit, active, created_at)
      VALUES (?, ?, ?, 'fixed', ?, 0, 1, 1, 1, ?)`).run(couponId, voucherCode, `Loyalty reward: ${reward.title}`, reward.discount_minor, ts);
    db.prepare('INSERT INTO loyalty_transactions (id, user_id, delta_points, reason, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id(), user.id, -reward.points_cost, `reward_redeemed:${voucherCode}`, ts);
    audit(db, { id: id(), actorId: user.id, action: 'loyalty.reward_redeemed', entityType: 'loyalty_reward', entityId: reward.id, metadata: { voucherCode, points: reward.points_cost } });
    return { voucherCode, discountMinor: reward.discount_minor, pointsSpent: reward.points_cost, title: reward.title };
  });
}
