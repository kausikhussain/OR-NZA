import { createHmac, timingSafeEqual } from 'node:crypto';
import { demoSeed } from './config.mjs';
import { audit } from './db.mjs';
import { cleanText, fail, id, isIdentifier, now, validEmail, validTime } from './http-utils.mjs';
import { razorpayConfigured } from './payments.mjs';

const PERMITTED_FULFILMENT = new Set(['dine_in', 'takeaway', 'pickup', 'delivery']);

function readSettingRow(db, key) {
  const row = db.prepare('SELECT value_json FROM store_settings WHERE key = ?').get(key);
  if (!row) return undefined;
  try { return JSON.parse(row.value_json); } catch { return undefined; }
}

export function getEffectiveSettings(db, config) {
  const stored = readSettingRow(db, 'business_profile') || {};
  const reservationHours = stored.reservationHours !== undefined
    ? stored.reservationHours
    : (config.reservationHours || (config.seedDemoData ? demoSeed.reservationHours : null));

  const onlineConfigured = razorpayConfigured(config);
  const onlineWanted = stored.onlinePaymentsEnabled ?? onlineConfigured;

  return {
    businessName: stored.businessName !== undefined ? stored.businessName : config.businessName,
    tagline: stored.tagline !== undefined ? stored.tagline : config.tagline,
    brandStory: stored.brandStory !== undefined ? stored.brandStory : null,
    address: stored.address !== undefined ? stored.address : config.address,
    contactPhone: stored.contactPhone !== undefined ? stored.contactPhone : config.contactPhone,
    contactEmail: stored.contactEmail !== undefined ? stored.contactEmail : config.contactEmail,
    currency: stored.currency ?? config.currency,
    timezone: stored.timezone ?? config.timezone,
    customerRegistrationEnabled: stored.customerRegistrationEnabled ?? config.customerRegistrationEnabled,
    guestCheckoutEnabled: stored.guestCheckoutEnabled ?? config.guestCheckoutEnabled,
    cashPaymentsEnabled: stored.cashPaymentsEnabled ?? config.cashPaymentsEnabled,
    onlinePaymentsEnabled: Boolean(onlineConfigured && onlineWanted),
    onlinePaymentsConfigured: onlineConfigured,
    fulfilmentMethods: Array.isArray(stored.fulfilmentMethods)
      ? stored.fulfilmentMethods.filter((method) => PERMITTED_FULFILMENT.has(method))
      : config.fulfilmentMethods,
    taxBasisPoints: Number.isInteger(stored.taxBasisPoints) ? stored.taxBasisPoints : config.taxBasisPoints,
    pickupFeeMinor: Number.isInteger(stored.pickupFeeMinor) ? stored.pickupFeeMinor : config.pickupFeeMinor,
    deliveryFeeMinor: Number.isInteger(stored.deliveryFeeMinor) ? stored.deliveryFeeMinor : config.deliveryFeeMinor,
    loyaltyMinorUnitsPerPoint: Number.isInteger(stored.loyaltyMinorUnitsPerPoint) ? stored.loyaltyMinorUnitsPerPoint : config.loyaltyMinorUnitsPerPoint,
    loyaltyPointValueMinor: Number.isInteger(stored.loyaltyPointValueMinor) ? stored.loyaltyPointValueMinor : config.loyaltyPointValueMinor,
    loyaltyTierThresholds: stored.loyaltyTierThresholds || { Member: 0, Regular: 500, Reserve: 1500 },
    reservationHours,
    reservationSlotMinutes: Number.isInteger(stored.reservationSlotMinutes) ? stored.reservationSlotMinutes : 60,
    reservationAutoConfirm: stored.reservationAutoConfirm ?? config.reservationAutoConfirm,
    qrOrderingEnabled: stored.qrOrderingEnabled ?? config.qrOrderingEnabled,
    updatedAt: stored.updatedAt || null,
  };
}

export function publicSettings(db, config) {
  const settings = getEffectiveSettings(db, config);
  return {
    businessName: settings.businessName,
    tagline: settings.tagline,
    brandStory: settings.brandStory,
    address: settings.address,
    contactPhone: settings.contactPhone,
    contactEmail: settings.contactEmail,
    currency: settings.currency,
    timezone: settings.timezone,
    configurationRequired: !settings.businessName,
    demoData: config.seedDemoData,
    reservationHours: settings.reservationHours,
    reservationSlotMinutes: settings.reservationSlotMinutes,
    taxBasisPoints: settings.taxBasisPoints,
    pickupFeeMinor: settings.pickupFeeMinor,
    deliveryFeeMinor: settings.deliveryFeeMinor,
    loyaltyMinorUnitsPerPoint: settings.loyaltyMinorUnitsPerPoint,
    loyaltyPointValueMinor: settings.loyaltyPointValueMinor,
    loyaltyTierThresholds: settings.loyaltyTierThresholds,
    razorpayKeyId: settings.onlinePaymentsEnabled ? config.razorpayKeyId : null,
    features: {
      customerRegistration: settings.customerRegistrationEnabled,
      guestCheckout: settings.guestCheckoutEnabled,
      cashPayments: settings.cashPaymentsEnabled,
      onlinePayments: settings.onlinePaymentsEnabled,
      qrOrdering: settings.qrOrderingEnabled,
      reservations: Boolean(settings.reservationHours),
      reservationAutoConfirm: settings.reservationAutoConfirm,
      loyaltyRedemption: settings.loyaltyPointValueMinor > 0,
    },
    fulfilmentMethods: settings.fulfilmentMethods,
  };
}

export function updateBusinessSettings(db, config, actorId, input) {
  const current = readSettingRow(db, 'business_profile') || {};
  const next = { ...current };

  if (input.businessName !== undefined) next.businessName = cleanText(input.businessName, 120) || null;
  if (input.tagline !== undefined) next.tagline = cleanText(input.tagline, 180) || null;
  if (input.brandStory !== undefined) next.brandStory = cleanText(input.brandStory, 1600) || null;
  if (input.address !== undefined) next.address = cleanText(input.address, 300) || null;
  if (input.contactPhone !== undefined) next.contactPhone = cleanText(input.contactPhone, 40) || null;
  if (input.contactEmail !== undefined) {
    const email = cleanText(input.contactEmail, 254).toLowerCase();
    if (email && !validEmail(email)) fail(422, 'INVALID_EMAIL', 'Contact email is invalid.');
    next.contactEmail = email || null;
  }
  if (input.currency !== undefined) {
    const code = cleanText(input.currency, 3).toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) fail(422, 'INVALID_CURRENCY', 'Use a 3-letter ISO currency code.');
    next.currency = code;
  }
  if (input.timezone !== undefined) next.timezone = cleanText(input.timezone, 64) || config.timezone;
  if (input.fulfilmentMethods !== undefined) {
    if (!Array.isArray(input.fulfilmentMethods)) fail(422, 'INVALID_FULFILMENT', 'Fulfilment methods must be an array.');
    next.fulfilmentMethods = [...new Set(input.fulfilmentMethods.filter((method) => PERMITTED_FULFILMENT.has(method)))];
  }
  for (const flag of ['customerRegistrationEnabled', 'guestCheckoutEnabled', 'cashPaymentsEnabled', 'onlinePaymentsEnabled', 'qrOrderingEnabled', 'reservationAutoConfirm']) {
    if (input[flag] !== undefined) next[flag] = Boolean(input[flag]);
  }
  for (const field of [
    ['taxBasisPoints', 0, 5000],
    ['pickupFeeMinor', 0, 10_000_000],
    ['deliveryFeeMinor', 0, 10_000_000],
    ['loyaltyMinorUnitsPerPoint', 0, 10_000_000],
    ['loyaltyPointValueMinor', 0, 10_000_000],
    ['reservationSlotMinutes', 15, 240],
  ]) {
    const [key, min, max] = field;
    if (input[key] !== undefined) {
      const value = Number(input[key]);
      if (!Number.isInteger(value) || value < min || value > max) {
        fail(422, 'INVALID_SETTING_NUMBER', `${key} must be an integer between ${min} and ${max}.`);
      }
      next[key] = value;
    }
  }
  if (input.reservationHours !== undefined) {
    if (input.reservationHours === null) {
      next.reservationHours = null;
    } else {
      const opensAt = cleanText(input.reservationHours.opensAt, 5);
      const closesAt = cleanText(input.reservationHours.closesAt, 5);
      if (!validTime(opensAt) || !validTime(closesAt) || opensAt >= closesAt) {
        fail(422, 'INVALID_RESERVATION_HOURS', 'Opening time must be earlier than closing time in HH:MM format.');
      }
      next.reservationHours = { opensAt, closesAt };
    }
  }
  next.updatedAt = now();

  db.prepare(`INSERT INTO store_settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
    .run('business_profile', JSON.stringify(next), actorId, next.updatedAt);

  audit(db, {
    id: id(),
    actorId,
    action: 'settings.updated',
    entityType: 'store_settings',
    entityId: 'business_profile',
    metadata: { keys: Object.keys(input) },
  });

  return getEffectiveSettings(db, config);
}

export function signQrToken(config, table, ttlSeconds = 86_400) {
  if (!config.qrSigningSecret) fail(503, 'QR_NOT_CONFIGURED', 'QR signing is not configured.');
  const payload = Buffer.from(JSON.stringify({
    tableId: table.id,
    v: table.qr_key_version ?? 1,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  })).toString('base64url');
  const signature = createHmac('sha256', config.qrSigningSecret).update(payload).digest('base64url');
  return `v1.${payload}.${signature}`;
}

export function verifyQrToken(db, config, token) {
  if (!config.qrSigningSecret || typeof token !== 'string') return null;
  const [version, payload, signature] = token.split('.');
  if (version !== 'v1' || !payload || !signature) return null;
  const expected = createHmac('sha256', config.qrSigningSecret).update(payload).digest('base64url');
  const expectedBuffer = Buffer.from(expected);
  const incoming = Buffer.from(signature);
  if (expectedBuffer.length !== incoming.length || !timingSafeEqual(expectedBuffer, incoming)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.exp <= Math.floor(Date.now() / 1000) || !isIdentifier(data.tableId)) return null;
    const table = db.prepare('SELECT id, label, zone, seats, qr_key_version, active FROM restaurant_tables WHERE id = ? AND active = 1').get(data.tableId);
    if (!table) return null;
    if ((data.v ?? 1) !== (table.qr_key_version ?? 1)) return null;
    return { ...data, table };
  } catch {
    return null;
  }
}
