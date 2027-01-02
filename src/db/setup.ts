import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import type { DbContext } from './index';
import { products, stockMovements, users } from './schema';

const ORDERS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_address TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'unknown' CHECK (source IN ('threads', 'facebook', 'instagram', 'zalo', 'tiktok', 'other', 'unknown')),
  total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
  actual_shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (actual_shipping_fee >= 0),
  grand_total INTEGER NOT NULL CHECK (grand_total >= 0),
  cod_amount INTEGER NOT NULL DEFAULT 0 CHECK (cod_amount >= 0),
  ck_amount INTEGER NOT NULL DEFAULT 0 CHECK (ck_amount >= 0),
  tracking_code TEXT,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('COD', 'CK')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'waybill_created', 'handed_to_carrier', 'delivering', 'delivered', 'returned', 'cancelled')),
  cancel_reason TEXT,
  note TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT UNIQUE,
  waybill_created_at INTEGER,
  delivered_at INTEGER,
  returned_at INTEGER,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`;

const ORDERS_INDEXES_SQL = `
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_customer_phone ON orders(customer_phone);
CREATE INDEX IF NOT EXISTS idx_orders_code ON orders(code);
CREATE INDEX IF NOT EXISTS idx_orders_tracking_code ON orders(tracking_code);
CREATE INDEX IF NOT EXISTS idx_orders_source ON orders(source);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_idempotency_key ON orders(idempotency_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_tracking_code_ci ON orders(LOWER(tracking_code)) WHERE tracking_code IS NOT NULL;
`;

const STOCK_MOVEMENTS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  type TEXT NOT NULL CHECK (type IN ('import', 'sale', 'cancel_return', 'order_return', 'adjust')),
  quantity_change INTEGER NOT NULL,
  stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
  order_id INTEGER REFERENCES orders(id),
  reason TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
`;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  stock_quantity INTEGER NOT NULL CHECK (stock_quantity >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  note TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

${ORDERS_TABLE_SQL}

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name_snapshot TEXT NOT NULL,
  unit_price_snapshot INTEGER NOT NULL CHECK (unit_price_snapshot >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  line_total INTEGER NOT NULL CHECK (line_total >= 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items(product_id);

${STOCK_MOVEMENTS_TABLE_SQL}
CREATE INDEX IF NOT EXISTS idx_stock_movements_product_id ON stock_movements(product_id);

CREATE TABLE IF NOT EXISTS order_status_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_order_status_logs_order_id ON order_status_logs(order_id);
`;

function getTableSql(ctx: DbContext, tableName: string): string {
  const row = ctx.sqlite
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { sql: string } | undefined;
  return row?.sql ?? '';
}

function getColumnNames(ctx: DbContext, tableName: string): Set<string> {
  const cols = ctx.sqlite.pragma(`table_info(${tableName})`) as Array<{ name: string }>;
  return new Set(cols.map((c) => c.name));
}

function rebuildOrdersForV2(ctx: DbContext, cols: Set<string>): void {
  const shippingExpr = cols.has('actual_shipping_fee')
    ? 'actual_shipping_fee'
    : cols.has('shipping_fee')
      ? 'shipping_fee'
      : '0';
  const trackingExpr = cols.has('tracking_code') ? 'tracking_code' : 'NULL';
  const ckExpr = cols.has('ck_amount') ? 'ck_amount' : '0';
  const codExpr = cols.has('cod_amount') ? 'cod_amount' : '0';
  const sourceExpr = cols.has('source') ? 'source' : "'unknown'";
  const waybillAtExpr = cols.has('waybill_created_at') ? 'waybill_created_at' : 'NULL';
  const returnedAtExpr = cols.has('returned_at') ? 'returned_at' : 'NULL';
  const deliveredAtExpr = cols.has('delivered_at')
    ? 'delivered_at'
    : "CASE WHEN status = 'completed' THEN updated_at ELSE NULL END";

  ctx.sqlite.pragma('foreign_keys = OFF');
  try {
    ctx.sqlite.transaction(() => {
      ctx.sqlite.exec('DROP TABLE IF EXISTS orders_v2_new;');
      ctx.sqlite.exec(`
        CREATE TABLE orders_v2_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT NOT NULL UNIQUE,
          customer_name TEXT NOT NULL,
          customer_phone TEXT NOT NULL,
          customer_address TEXT NOT NULL,
          source TEXT NOT NULL DEFAULT 'unknown' CHECK (source IN ('threads', 'facebook', 'instagram', 'zalo', 'tiktok', 'other', 'unknown')),
          total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
          actual_shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (actual_shipping_fee >= 0),
          grand_total INTEGER NOT NULL CHECK (grand_total >= 0),
          cod_amount INTEGER NOT NULL DEFAULT 0 CHECK (cod_amount >= 0),
          ck_amount INTEGER NOT NULL DEFAULT 0 CHECK (ck_amount >= 0),
          tracking_code TEXT,
          payment_method TEXT NOT NULL CHECK (payment_method IN ('COD', 'CK')),
          payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
          status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'waybill_created', 'handed_to_carrier', 'delivering', 'delivered', 'returned', 'cancelled')),
          cancel_reason TEXT,
          note TEXT NOT NULL DEFAULT '',
          idempotency_key TEXT UNIQUE,
          waybill_created_at INTEGER,
          delivered_at INTEGER,
          returned_at INTEGER,
          created_by INTEGER NOT NULL REFERENCES users(id),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);

      ctx.sqlite.exec(`
        INSERT INTO orders_v2_new (
          id, code, customer_name, customer_phone, customer_address, source,
          total_amount, actual_shipping_fee, grand_total, cod_amount, ck_amount, tracking_code,
          payment_method, payment_status, status, cancel_reason, note,
          idempotency_key, waybill_created_at, delivered_at, returned_at,
          created_by, created_at, updated_at
        )
        SELECT
          id, code, customer_name, customer_phone, customer_address, ${sourceExpr},
          total_amount, ${shippingExpr}, grand_total, ${codExpr}, ${ckExpr}, ${trackingExpr},
          payment_method, payment_status,
          CASE status
            WHEN 'shipping' THEN 'delivering'
            WHEN 'completed' THEN 'delivered'
            ELSE status
          END,
          cancel_reason, note, idempotency_key,
          ${waybillAtExpr}, ${deliveredAtExpr}, ${returnedAtExpr},
          created_by, created_at, updated_at
        FROM orders;
      `);

      ctx.sqlite.exec('DROP TABLE orders;');
      ctx.sqlite.exec('ALTER TABLE orders_v2_new RENAME TO orders;');
      ctx.sqlite.exec(ORDERS_INDEXES_SQL);
    })();
  } finally {
    ctx.sqlite.pragma('foreign_keys = ON');
  }

  const fkIssues = ctx.sqlite.pragma('foreign_key_check') as unknown[];
  if (fkIssues.length > 0) {
    throw new Error(`Foreign key check failed after orders migration: ${JSON.stringify(fkIssues)}`);
  }
}

function migrateOrdersTableIfNeeded(ctx: DbContext): void {
  const existingSql = getTableSql(ctx, 'orders');
  if (!existingSql) return;

  const cols = getColumnNames(ctx, 'orders');
  const hasNewStatuses =
    existingSql.includes("'waybill_created'") &&
    existingSql.includes("'handed_to_carrier'") &&
    existingSql.includes("'delivering'") &&
    existingSql.includes("'delivered'") &&
    existingSql.includes("'returned'");

  // Older databases with legacy status CHECK constraints must be rebuilt.
  if (!hasNewStatuses) {
    rebuildOrdersForV2(ctx, cols);
  } else {
    // v1.1 -> v2 in-place, additive migration preserving all data.
    if (cols.has('shipping_fee') && !cols.has('actual_shipping_fee')) {
      ctx.sqlite.exec('ALTER TABLE orders RENAME COLUMN shipping_fee TO actual_shipping_fee;');
      cols.delete('shipping_fee');
      cols.add('actual_shipping_fee');
    }
    if (!cols.has('actual_shipping_fee')) {
      ctx.sqlite.exec(
        'ALTER TABLE orders ADD COLUMN actual_shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (actual_shipping_fee >= 0);'
      );
    }
    if (!cols.has('cod_amount')) {
      ctx.sqlite.exec(
        'ALTER TABLE orders ADD COLUMN cod_amount INTEGER NOT NULL DEFAULT 0 CHECK (cod_amount >= 0);'
      );
    }
    if (!cols.has('ck_amount')) {
      ctx.sqlite.exec(
        'ALTER TABLE orders ADD COLUMN ck_amount INTEGER NOT NULL DEFAULT 0 CHECK (ck_amount >= 0);'
      );
    }
    if (!cols.has('source')) {
      ctx.sqlite.exec(
        "ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT 'unknown' CHECK (source IN ('threads', 'facebook', 'instagram', 'zalo', 'tiktok', 'other', 'unknown'));"
      );
    }
    if (!cols.has('tracking_code')) {
      ctx.sqlite.exec('ALTER TABLE orders ADD COLUMN tracking_code TEXT;');
    }
    if (!cols.has('waybill_created_at')) {
      ctx.sqlite.exec('ALTER TABLE orders ADD COLUMN waybill_created_at INTEGER;');
    }
    if (!cols.has('delivered_at')) {
      ctx.sqlite.exec('ALTER TABLE orders ADD COLUMN delivered_at INTEGER;');
    }
    if (!cols.has('returned_at')) {
      ctx.sqlite.exec('ALTER TABLE orders ADD COLUMN returned_at INTEGER;');
    }
  }

  // Idempotent data backfills (safe to run repeatedly).
  ctx.sqlite.exec(`
    UPDATE orders SET source = 'unknown' WHERE source IS NULL OR source = '';
    UPDATE orders SET status = 'delivering' WHERE status = 'shipping';
    UPDATE orders SET status = 'delivered' WHERE status = 'completed';
    UPDATE orders SET ck_amount = 0 WHERE payment_method = 'COD' AND ck_amount <> 0;
    UPDATE orders SET cod_amount = 0 WHERE payment_method = 'CK' AND cod_amount <> 0;
    UPDATE orders SET ck_amount = CASE WHEN grand_total > 0 THEN grand_total ELSE total_amount END
      WHERE payment_method = 'CK' AND (ck_amount IS NULL OR ck_amount <= 0);
    UPDATE orders SET cod_amount = CASE WHEN grand_total > 0 THEN grand_total ELSE total_amount END
      WHERE payment_method = 'COD' AND (cod_amount IS NULL OR cod_amount <= 0);
    UPDATE orders SET actual_shipping_fee = 0 WHERE actual_shipping_fee IS NULL;
    UPDATE orders SET grand_total = total_amount + actual_shipping_fee WHERE grand_total IS NULL;
  `);
  ctx.sqlite.exec(ORDERS_INDEXES_SQL);
}

function migrateStockMovementsTableIfNeeded(ctx: DbContext): void {
  const existingSql = getTableSql(ctx, 'stock_movements');
  if (!existingSql) return;
  const hasNewTypes =
    existingSql.includes("'order_return'") &&
    existingSql.includes("'import'") &&
    existingSql.includes("'sale'") &&
    existingSql.includes("'adjust'");
  if (hasNewTypes) return;

  ctx.sqlite.pragma('foreign_keys = OFF');
  try {
    ctx.sqlite.transaction(() => {
      ctx.sqlite.exec('DROP TABLE IF EXISTS stock_movements_v2_new;');
      ctx.sqlite.exec(`
        CREATE TABLE stock_movements_v2_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id INTEGER NOT NULL REFERENCES products(id),
          type TEXT NOT NULL CHECK (type IN ('import', 'sale', 'cancel_return', 'order_return', 'adjust')),
          quantity_change INTEGER NOT NULL,
          stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
          order_id INTEGER REFERENCES orders(id),
          reason TEXT NOT NULL DEFAULT '',
          created_by INTEGER NOT NULL REFERENCES users(id),
          created_at INTEGER NOT NULL
        );
      `);

      ctx.sqlite.exec(`
        INSERT INTO stock_movements_v2_new (
          id, product_id, type, quantity_change, stock_after,
          order_id, reason, created_by, created_at
        )
        SELECT
          id, product_id,
          CASE type
            WHEN 'initial' THEN 'import'
            WHEN 'order_sale' THEN 'sale'
            WHEN 'order_edit' THEN 'sale'
            WHEN 'adjustment' THEN 'adjust'
            WHEN 'adjust' THEN 'adjust'
            WHEN 'import' THEN 'import'
            WHEN 'sale' THEN 'sale'
            WHEN 'cancel_return' THEN 'cancel_return'
            WHEN 'order_return' THEN 'order_return'
            ELSE 'adjust'
          END,
          quantity_change, stock_after,
          order_id, reason, created_by, created_at
        FROM stock_movements;
      `);

      ctx.sqlite.exec('DROP TABLE stock_movements;');
      ctx.sqlite.exec('ALTER TABLE stock_movements_v2_new RENAME TO stock_movements;');
      ctx.sqlite.exec(
        'CREATE INDEX IF NOT EXISTS idx_stock_movements_product_id ON stock_movements(product_id);'
      );
    })();
  } finally {
    ctx.sqlite.pragma('foreign_keys = ON');
  }

  const fkIssues = ctx.sqlite.pragma('foreign_key_check') as unknown[];
  if (fkIssues.length > 0) {
    throw new Error(
      `Foreign key check failed after stock_movements migration: ${JSON.stringify(fkIssues)}`
    );
  }
}

export function migrateSchema(ctx: DbContext): void {
  ctx.sqlite.pragma('foreign_keys = ON');
  ctx.sqlite.pragma('journal_mode = WAL');
  ctx.sqlite.exec(SCHEMA_SQL);
  migrateOrdersTableIfNeeded(ctx);
  ctx.sqlite.exec(ORDERS_INDEXES_SQL);
  migrateStockMovementsTableIfNeeded(ctx);
}

export function seedInitialData(ctx: DbContext): void {
  const now = Date.now();

  ctx.sqlite.transaction(() => {
    let adminUser = ctx.db
      .select()
      .from(users)
      .where(eq(users.username, 'admin'))
      .get();

    if (!adminUser) {
      const adminHash = bcrypt.hashSync('admin123', 10);
      adminUser = ctx.db
        .insert(users)
        .values({
          name: 'Quản trị viên',
          username: 'admin',
          passwordHash: adminHash,
          role: 'admin',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
    }

    const staffUser = ctx.db
      .select()
      .from(users)
      .where(eq(users.username, 'staff'))
      .get();

    if (!staffUser) {
      const staffHash = bcrypt.hashSync('staff123', 10);
      ctx.db
        .insert(users)
        .values({
          name: 'Nhân viên bán hàng',
          username: 'staff',
          passwordHash: staffHash,
          role: 'staff',
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    const existingProductCount = ctx.sqlite
      .prepare('SELECT COUNT(*) as c FROM products')
      .get() as { c: number };

    if (existingProductCount.c === 0) {
      const seedProducts = [
        {
          sku: 'A',
          name: 'Sản phẩm A',
          price: 100000,
          stockQuantity: 10,
          lowStockThreshold: 5,
          note: 'Sản phẩm mẫu ban đầu',
        },
        {
          sku: 'B',
          name: 'Sản phẩm B',
          price: 150000,
          stockQuantity: 20,
          lowStockThreshold: 5,
          note: 'Sản phẩm mẫu ban đầu',
        },
      ];

      for (const item of seedProducts) {
        const created = ctx.db
          .insert(products)
          .values({
            sku: item.sku,
            name: item.name,
            price: item.price,
            stockQuantity: item.stockQuantity,
            lowStockThreshold: item.lowStockThreshold,
            note: item.note,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
          .get();

        ctx.db
          .insert(stockMovements)
          .values({
            productId: created.id,
            type: 'import',
            quantityChange: item.stockQuantity,
            stockAfter: item.stockQuantity,
            orderId: null,
            reason: 'Tồn kho khởi tạo',
            createdBy: adminUser.id,
            createdAt: now,
          })
          .run();
      }
    }
  })();
}

export function initializeDatabase(ctx: DbContext): void {
  migrateSchema(ctx);
  seedInitialData(ctx);
}
