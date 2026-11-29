import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const now = () => new Date().toISOString();
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export const ROLE_PERMISSIONS = {
  owner: [
    'dashboard.read', 'orders.read', 'orders.accept', 'orders.prepare', 'orders.complete',
    'orders.cancel', 'orders.payment_cash', 'orders.refund', 'menu.read', 'menu.write',
    'inventory.read', 'inventory.write', 'reservations.read', 'reservations.write',
    'tables.read', 'tables.write', 'qr.manage', 'coupons.manage', 'loyalty.manage',
    'feedback.moderate', 'staff.read', 'staff.manage', 'settings.manage', 'reports.read', 'reports.export',
  ],
  admin: [
    'dashboard.read', 'orders.read', 'orders.accept', 'orders.prepare', 'orders.complete',
    'orders.cancel', 'orders.payment_cash', 'orders.refund', 'menu.read', 'menu.write',
    'inventory.read', 'inventory.write', 'reservations.read', 'reservations.write',
    'tables.read', 'tables.write', 'qr.manage', 'coupons.manage', 'loyalty.manage',
    'feedback.moderate', 'staff.read', 'staff.manage', 'settings.manage', 'reports.read', 'reports.export',
  ],
  manager: [
    'dashboard.read', 'orders.read', 'orders.accept', 'orders.prepare', 'orders.complete',
    'orders.cancel', 'orders.payment_cash', 'orders.refund', 'menu.read', 'menu.write',
    'inventory.read', 'inventory.write', 'reservations.read', 'reservations.write',
    'tables.read', 'tables.write', 'qr.manage', 'coupons.manage', 'loyalty.manage',
    'feedback.moderate', 'staff.read', 'reports.read', 'reports.export',
  ],
  cashier: [
    'orders.read', 'orders.accept', 'orders.complete', 'orders.cancel', 'orders.payment_cash',
    'reservations.read', 'reservations.write', 'tables.read',
  ],
  kitchen: [
    'orders.read', 'orders.prepare',
  ],
  inventory: [
    'inventory.read', 'inventory.write',
  ],
  customer: [],
};

export function permissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || [];
}

export function hasPermission(user, permission) {
  if (!user) return false;
  return permissionsForRole(user.role).includes(permission);
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, encoded) {
  const [scheme, salt, digest] = String(encoded).split('$');
  if (scheme !== 'scrypt' || !salt || !digest) return false;
  const derived = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(digest, 'hex');
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}

export async function ensureBootstrapOwner(db, config) {
  if (!config.bootstrapOwnerEmail || !config.bootstrapOwnerPassword) return;
  const email = config.bootstrapOwnerEmail.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return;
  const createdAt = now();
  db.prepare('INSERT INTO users (id, email, password_hash, role, display_name, email_verified_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), email, await hashPassword(config.bootstrapOwnerPassword), 'owner', 'Owner', createdAt, createdAt, createdAt);
}

export function createSession(db, user, config) {
  const token = randomBytes(32).toString('base64url');
  const issued = new Date();
  const expiresAt = new Date(issued.getTime() + config.sessionDays * 86_400_000).toISOString();
  db.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), user.id, hashToken(token), expiresAt, issued.toISOString(), issued.toISOString());
  return { token, expiresAt };
}

export function authenticate(db, authorization) {
  const match = /^Bearer\s+(.+)$/i.exec(authorization || '');
  if (!match) return null;
  const session = db.prepare(`SELECT sessions.id AS session_id, users.id, users.email, users.role, users.display_name, users.phone, users.email_verified_at, users.disabled_at
    FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?`)
    .get(hashToken(match[1]), now());
  if (!session || session.disabled_at) return null;
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(now(), session.session_id);
  return {
    sessionId: session.session_id,
    id: session.id,
    email: session.email,
    role: session.role,
    permissions: permissionsForRole(session.role),
    displayName: session.display_name,
    phone: session.phone || null,
    emailVerified: Boolean(session.email_verified_at),
  };
}

export function revokeSession(db, sessionId) {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function revokeAllUserSessions(db, userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function hasRole(user, allowedRoles) {
  return Boolean(user && allowedRoles.includes(user.role));
}

export function validatePassword(password) {
  return typeof password === 'string' && password.length >= 12 && password.length <= 256;
}
