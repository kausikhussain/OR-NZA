import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { demoSeed } from './config.mjs';

const timestamp = () => new Date().toISOString();

const schema = `
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('owner','admin','manager','cashier','kitchen','inventory','customer')),
    display_name TEXT,
    phone TEXT,
    email_verified_at TEXT,
    marketing_consent_at TEXT,
    deletion_requested_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    disabled_at TEXT
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_token_idx ON sessions(token_hash);

  CREATE TABLE IF NOT EXISTS auth_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('email_verify','password_reset')),
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS auth_tokens_user_idx ON auth_tokens(user_id, kind);

  CREATE TABLE IF NOT EXISTS user_addresses (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    recipient_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    line1 TEXT NOT NULL,
    line2 TEXT,
    city TEXT NOT NULL,
    postal_code TEXT NOT NULL,
    instructions TEXT,
    is_default INTEGER NOT NULL DEFAULT 0 CHECK(is_default IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS store_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_by TEXT REFERENCES users(id),
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS menu_categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id TEXT PRIMARY KEY,
    category_id TEXT NOT NULL REFERENCES menu_categories(id),
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT,
    price_minor INTEGER NOT NULL CHECK(price_minor >= 0),
    dietary TEXT,
    ingredients TEXT,
    allergens TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    featured INTEGER NOT NULL DEFAULT 0 CHECK(featured IN (0,1)),
    available INTEGER NOT NULL DEFAULT 1 CHECK(available IN (0,1)),
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS menu_items_category_idx ON menu_items(category_id, available);

  CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT PRIMARY KEY,
    menu_item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    price_delta_minor INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
  );
  CREATE TABLE IF NOT EXISTS product_addons (
    id TEXT PRIMARY KEY,
    menu_item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    price_delta_minor INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
  );

  CREATE TABLE IF NOT EXISTS restaurant_tables (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL UNIQUE,
    zone TEXT NOT NULL DEFAULT 'Main hall',
    description TEXT NOT NULL DEFAULT '',
    seats INTEGER NOT NULL CHECK(seats > 0),
    minimum_spend_minor INTEGER NOT NULL DEFAULT 0 CHECK(minimum_spend_minor >= 0),
    map_x REAL NOT NULL DEFAULT 50,
    map_y REAL NOT NULL DEFAULT 50,
    scene_x REAL NOT NULL DEFAULT 0,
    scene_z REAL NOT NULL DEFAULT 0,
    table_type TEXT NOT NULL DEFAULT 'square4',
    qr_key_version INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reservations (
    id TEXT PRIMARY KEY,
    reference TEXT UNIQUE,
    table_id TEXT NOT NULL REFERENCES restaurant_tables(id),
    customer_id TEXT REFERENCES users(id),
    service_date TEXT NOT NULL,
    service_time TEXT NOT NULL,
    guests INTEGER NOT NULL CHECK(guests > 0),
    customer_name TEXT NOT NULL,
    customer_email TEXT,
    customer_phone TEXT NOT NULL,
    special_request TEXT,
    seat_label TEXT,
    occasion TEXT,
    status TEXT NOT NULL CHECK(status IN ('pending','confirmed','cancelled','no_show')),
    cancellation_reason TEXT,
    cancelled_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reservation_holds (
    id TEXT PRIMARY KEY,
    table_id TEXT NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
    seat_label TEXT,
    service_date TEXT NOT NULL,
    service_time TEXT NOT NULL,
    session_token TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS reservation_holds_slot_idx ON reservation_holds(table_id, service_date, service_time, expires_at);
  CREATE UNIQUE INDEX IF NOT EXISTS reservations_active_slot_idx ON reservations(table_id, service_date, service_time) WHERE status IN ('pending','confirmed');
  CREATE INDEX IF NOT EXISTS reservations_date_idx ON reservations(service_date, status);

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    reference TEXT NOT NULL UNIQUE,
    customer_id TEXT REFERENCES users(id),
    table_id TEXT REFERENCES restaurant_tables(id),
    fulfilment_method TEXT NOT NULL CHECK(fulfilment_method IN ('dine_in','takeaway','pickup','delivery')),
    status TEXT NOT NULL CHECK(status IN ('pending','accepted','preparing','ready','completed','cancelled')),
    payment_method TEXT NOT NULL CHECK(payment_method IN ('cash','online')),
    payment_status TEXT NOT NULL CHECK(payment_status IN ('unpaid','pending','paid','failed','refunded')),
    customer_name TEXT NOT NULL,
    customer_email TEXT,
    customer_phone TEXT,
    requested_time TEXT,
    delivery_address_json TEXT,
    special_instruction TEXT,
    coupon_code TEXT,
    loyalty_points_redeemed INTEGER NOT NULL DEFAULT 0,
    loyalty_discount_minor INTEGER NOT NULL DEFAULT 0,
    subtotal_minor INTEGER NOT NULL CHECK(subtotal_minor >= 0),
    discount_minor INTEGER NOT NULL DEFAULT 0 CHECK(discount_minor >= 0),
    tax_minor INTEGER NOT NULL DEFAULT 0 CHECK(tax_minor >= 0),
    fee_minor INTEGER NOT NULL DEFAULT 0 CHECK(fee_minor >= 0),
    total_minor INTEGER NOT NULL CHECK(total_minor >= 0),
    currency TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status, created_at DESC);

  CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    menu_item_id TEXT NOT NULL REFERENCES menu_items(id),
    name_snapshot TEXT NOT NULL,
    variant_snapshot TEXT,
    addons_snapshot TEXT NOT NULL DEFAULT '[]',
    unit_price_minor INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK(quantity > 0),
    line_total_minor INTEGER NOT NULL,
    special_instruction TEXT
  );

  CREATE TABLE IF NOT EXISTS order_status_history (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    from_status TEXT,
    to_status TEXT NOT NULL,
    actor_id TEXT REFERENCES users(id),
    reason TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_idempotency (
    idempotency_key TEXT PRIMARY KEY,
    request_hash TEXT NOT NULL,
    user_id TEXT REFERENCES users(id),
    order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    provider_order_id TEXT UNIQUE,
    provider_payment_id TEXT UNIQUE,
    status TEXT NOT NULL CHECK(status IN ('created','authorized','captured','failed','refunded')),
    amount_minor INTEGER NOT NULL CHECK(amount_minor >= 0),
    currency TEXT NOT NULL,
    failure_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS payments_order_idx ON payments(order_id);

  CREATE TABLE IF NOT EXISTS refunds (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    payment_id TEXT REFERENCES payments(id),
    provider TEXT NOT NULL,
    provider_refund_id TEXT UNIQUE,
    amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
    status TEXT NOT NULL CHECK(status IN ('pending','processed','failed')),
    reason TEXT NOT NULL,
    actor_id TEXT REFERENCES users(id),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    quantity_milliunits INTEGER NOT NULL DEFAULT 0 CHECK(quantity_milliunits >= 0),
    reorder_level_milliunits INTEGER NOT NULL DEFAULT 0 CHECK(reorder_level_milliunits >= 0),
    unit TEXT NOT NULL,
    preferred_supplier_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    contact_name TEXT,
    phone TEXT,
    email TEXT,
    notes TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS purchase_entries (
    id TEXT PRIMARY KEY,
    supplier_id TEXT REFERENCES suppliers(id),
    reference TEXT,
    notes TEXT,
    total_cost_minor INTEGER NOT NULL DEFAULT 0 CHECK(total_cost_minor >= 0),
    actor_id TEXT REFERENCES users(id),
    received_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS purchase_entry_items (
    id TEXT PRIMARY KEY,
    purchase_entry_id TEXT NOT NULL REFERENCES purchase_entries(id) ON DELETE CASCADE,
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    quantity_milliunits INTEGER NOT NULL CHECK(quantity_milliunits > 0),
    unit_cost_minor INTEGER NOT NULL DEFAULT 0 CHECK(unit_cost_minor >= 0)
  );

  CREATE TABLE IF NOT EXISTS recipes (
    menu_item_id TEXT NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    quantity_milliunits INTEGER NOT NULL CHECK(quantity_milliunits > 0),
    PRIMARY KEY(menu_item_id, inventory_item_id)
  );

  CREATE TABLE IF NOT EXISTS stock_movements (
    id TEXT PRIMARY KEY,
    inventory_item_id TEXT NOT NULL REFERENCES inventory_items(id),
    delta_milliunits INTEGER NOT NULL,
    reason TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'adjustment',
    reference_id TEXT,
    actor_id TEXT REFERENCES users(id),
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS order_stock_applied (
    order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
    applied_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE COLLATE NOCASE,
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL CHECK(kind IN ('fixed','percent')),
    amount INTEGER NOT NULL CHECK(amount >= 0),
    minimum_subtotal_minor INTEGER NOT NULL DEFAULT 0,
    category_id TEXT REFERENCES menu_categories(id),
    first_order_only INTEGER NOT NULL DEFAULT 0 CHECK(first_order_only IN (0,1)),
    usage_limit INTEGER,
    per_user_limit INTEGER,
    used_count INTEGER NOT NULL DEFAULT 0,
    starts_at TEXT,
    ends_at TEXT,
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    featured_public INTEGER NOT NULL DEFAULT 0 CHECK(featured_public IN (0,1)),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS coupon_redemptions (
    id TEXT PRIMARY KEY,
    coupon_id TEXT NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
    order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
    user_id TEXT REFERENCES users(id),
    discount_minor INTEGER NOT NULL,
    redeemed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS loyalty_accounts (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    points INTEGER NOT NULL DEFAULT 0 CHECK(points >= 0),
    lifetime_points INTEGER NOT NULL DEFAULT 0 CHECK(lifetime_points >= 0),
    tier TEXT NOT NULL DEFAULT 'Member',
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS loyalty_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    order_id TEXT REFERENCES orders(id),
    delta_points INTEGER NOT NULL,
    reason TEXT NOT NULL,
    expires_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(order_id, reason)
  );
  CREATE TABLE IF NOT EXISTS loyalty_rewards (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    points_cost INTEGER NOT NULL CHECK(points_cost > 0),
    discount_minor INTEGER NOT NULL CHECK(discount_minor > 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customer_feedback (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK(moderation_status IN ('pending','approved','rejected')),
    moderated_by TEXT REFERENCES users(id),
    moderated_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS media_uploads (
    id TEXT PRIMARY KEY,
    filename TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    uploaded_by TEXT REFERENCES users(id),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_webhook_events (
    id TEXT PRIMARY KEY,
    provider_event_id TEXT NOT NULL UNIQUE,
    provider TEXT NOT NULL,
    received_at TEXT NOT NULL,
    processed_at TEXT,
    status TEXT NOT NULL,
    payload_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT REFERENCES users(id),
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );
`;

function ensureColumn(db, table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function applyColumnMigrations(db) {
  ensureColumn(db, 'users', 'phone', 'TEXT');
  ensureColumn(db, 'users', 'email_verified_at', 'TEXT');
  ensureColumn(db, 'users', 'marketing_consent_at', 'TEXT');
  ensureColumn(db, 'users', 'deletion_requested_at', 'TEXT');

  ensureColumn(db, 'menu_items', 'ingredients', 'TEXT');
  ensureColumn(db, 'menu_items', 'allergens', 'TEXT');
  ensureColumn(db, 'menu_items', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'menu_items', 'archived_at', 'TEXT');

  ensureColumn(db, 'restaurant_tables', 'zone', "TEXT NOT NULL DEFAULT 'Main hall'");
  ensureColumn(db, 'restaurant_tables', 'description', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'restaurant_tables', 'minimum_spend_minor', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'restaurant_tables', 'map_x', 'REAL NOT NULL DEFAULT 50');
  ensureColumn(db, 'restaurant_tables', 'map_y', 'REAL NOT NULL DEFAULT 50');
  ensureColumn(db, 'restaurant_tables', 'scene_x', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'restaurant_tables', 'scene_z', 'REAL NOT NULL DEFAULT 0');
  ensureColumn(db, 'restaurant_tables', 'table_type', "TEXT NOT NULL DEFAULT 'square4'");
  ensureColumn(db, 'restaurant_tables', 'qr_key_version', 'INTEGER NOT NULL DEFAULT 1');

  ensureColumn(db, 'reservations', 'reference', 'TEXT');
  ensureColumn(db, 'reservations', 'customer_id', 'TEXT REFERENCES users(id)');
  ensureColumn(db, 'reservations', 'seat_label', 'TEXT');
  ensureColumn(db, 'reservations', 'occasion', 'TEXT');
  ensureColumn(db, 'reservations', 'cancellation_reason', 'TEXT');
  ensureColumn(db, 'reservations', 'cancelled_at', 'TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS reservations_reference_idx ON reservations(reference) WHERE reference IS NOT NULL');

  ensureColumn(db, 'orders', 'requested_time', 'TEXT');
  ensureColumn(db, 'orders', 'delivery_address_json', 'TEXT');
  ensureColumn(db, 'orders', 'coupon_code', 'TEXT');
  ensureColumn(db, 'orders', 'loyalty_points_redeemed', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'orders', 'loyalty_discount_minor', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn(db, 'inventory_items', 'preferred_supplier_id', 'TEXT');
  ensureColumn(db, 'stock_movements', 'kind', "TEXT NOT NULL DEFAULT 'adjustment'");

  ensureColumn(db, 'coupons', 'description', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'coupons', 'category_id', 'TEXT');
  ensureColumn(db, 'coupons', 'first_order_only', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'coupons', 'usage_limit', 'INTEGER');
  ensureColumn(db, 'coupons', 'per_user_limit', 'INTEGER');
  ensureColumn(db, 'coupons', 'used_count', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'coupons', 'featured_public', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn(db, 'loyalty_accounts', 'lifetime_points', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'loyalty_accounts', 'tier', "TEXT NOT NULL DEFAULT 'Member'");
  ensureColumn(db, 'loyalty_transactions', 'expires_at', 'TEXT');
}

function ensureArchitecturalTables(db) {
  const existingCount = db.prepare('SELECT count(*) AS count FROM restaurant_tables').get().count;
  if (existingCount === 0) {
    const createdAt = timestamp();
    const insertTable = db.prepare('INSERT OR IGNORE INTO restaurant_tables (id, label, zone, description, seats, minimum_spend_minor, map_x, map_y, scene_x, scene_z, table_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    withTransaction(db, () => {
      demoSeed.tables.forEach((value) => {
        insertTable.run(value.id, value.label, value.zone || 'Main hall', value.description || '', value.seats, value.minimumSpendMinor || 0, value.mapX ?? 50, value.mapY ?? 50, value.sceneX ?? 0, value.sceneZ ?? 0, value.tableType || 'square4', createdAt, createdAt);
      });
    });
    return;
  }
  db.prepare("UPDATE restaurant_tables SET label = 'Terrace table 1' WHERE id = 'terrace-1' AND label = 'Ocean table 1'").run();
  const syncSpatial = db.prepare('UPDATE restaurant_tables SET zone = ?, description = ?, map_x = ?, map_y = ?, scene_x = ?, scene_z = ?, table_type = ? WHERE id = ? AND scene_x = 0 AND scene_z = 0');
  demoSeed.tables.forEach((value) => {
    syncSpatial.run(value.zone || 'Main hall', value.description || '', value.mapX ?? 50, value.mapY ?? 50, value.sceneX ?? 0, value.sceneZ ?? 0, value.tableType || 'square4', value.id);
  });
}

export function createDatabase(config) {
  if (config.dbPath !== ':memory:') mkdirSync(dirname(config.dbPath), { recursive: true });
  const db = new DatabaseSync(config.dbPath);
  db.exec(schema);
  applyColumnMigrations(db);
  ensureArchitecturalTables(db);
  if (config.seedDemoData) {
    seedDevelopmentData(db);
  }
  return db;
}

export function withTransaction(db, task) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = task(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function seedDevelopmentData(db) {
  if (db.prepare('SELECT count(*) AS count FROM menu_items').get().count) return;
  const createdAt = timestamp();
  withTransaction(db, () => {
    const category = db.prepare('INSERT OR IGNORE INTO menu_categories (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)');
    const item = db.prepare('INSERT OR IGNORE INTO menu_items (id, category_id, name, description, price_minor, dietary, ingredients, allergens, featured, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const variant = db.prepare('INSERT OR IGNORE INTO product_variants (id, menu_item_id, name, price_delta_minor) VALUES (?, ?, ?, ?)');
    const addon = db.prepare('INSERT OR IGNORE INTO product_addons (id, menu_item_id, name, price_delta_minor) VALUES (?, ?, ?, ?)');
    const inv = db.prepare('INSERT OR IGNORE INTO inventory_items (id, name, quantity_milliunits, reorder_level_milliunits, unit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');

    demoSeed.categories.forEach((value) => category.run(value.id, value.name, value.sortOrder, createdAt, createdAt));
    demoSeed.items.forEach((value) => {
      item.run(value.id, value.categoryId, value.name, value.description, value.priceMinor, value.dietary, value.ingredients || null, value.allergens || null, value.featured, createdAt, createdAt);
      value.variants.forEach((entry) => variant.run(`${value.id}-${entry.id}`, value.id, entry.name, entry.priceDeltaMinor));
      value.addons.forEach((entry) => addon.run(`${value.id}-${entry.id}`, value.id, entry.name, entry.priceDeltaMinor));
    });
    demoSeed.inventory.forEach((value) => inv.run(value.id, value.name, value.quantityMilliunits, value.reorderLevelMilliunits, value.unit, createdAt, createdAt));
  });
}

export function audit(db, { id, actorId = null, action, entityType, entityId = null, metadata = {} }) {
  db.prepare('INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, actorId, action, entityType, entityId, JSON.stringify(metadata), timestamp());
}
