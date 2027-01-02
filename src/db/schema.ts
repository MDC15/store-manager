import {
  sqliteTable,
  integer,
  text,
  index,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const ORDER_STATUS_VALUES = [
  'new',
  'waybill_created',
  'handed_to_carrier',
  'delivering',
  'delivered',
  'returned',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUS_VALUES)[number];

export const ORDER_SOURCE_VALUES = [
  'threads',
  'facebook',
  'instagram',
  'zalo',
  'tiktok',
  'other',
  'unknown',
] as const;

export type OrderSource = (typeof ORDER_SOURCE_VALUES)[number];

export const NEW_ORDER_SOURCE_VALUES = [
  'threads',
  'facebook',
  'instagram',
  'zalo',
  'tiktok',
  'other',
] as const;

export type NewOrderSource = (typeof NEW_ORDER_SOURCE_VALUES)[number];

export const STOCK_MOVEMENT_TYPES = [
  'import',
  'sale',
  'cancel_return',
  'order_return',
  'adjust',
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['admin', 'staff'] }).notNull().default('staff'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    tokenHash: text('token_hash').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_sessions_user_id').on(table.userId)]
);

export const products = sqliteTable('products', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  price: integer('price').notNull(),
  stockQuantity: integer('stock_quantity').notNull(),
  lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
  note: text('note').notNull().default(''),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const orders = sqliteTable(
  'orders',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    code: text('code').notNull().unique(),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull(),
    customerAddress: text('customer_address').notNull(),
    source: text('source', { enum: ORDER_SOURCE_VALUES }).notNull().default('unknown'),
    totalAmount: integer('total_amount').notNull(),
    actualShippingFee: integer('actual_shipping_fee').notNull().default(0),
    grandTotal: integer('grand_total').notNull(),
    codAmount: integer('cod_amount').notNull().default(0),
    ckAmount: integer('ck_amount').notNull().default(0),
    trackingCode: text('tracking_code'),
    paymentMethod: text('payment_method', { enum: ['COD', 'CK'] }).notNull(),
    paymentStatus: text('payment_status', { enum: ['unpaid', 'paid'] })
      .notNull()
      .default('unpaid'),
    status: text('status', { enum: ORDER_STATUS_VALUES })
      .notNull()
      .default('new'),
    cancelReason: text('cancel_reason'),
    note: text('note').notNull().default(''),
    idempotencyKey: text('idempotency_key'),
    waybillCreatedAt: integer('waybill_created_at'),
    deliveredAt: integer('delivered_at'),
    returnedAt: integer('returned_at'),
    createdBy: integer('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_orders_created_at').on(table.createdAt),
    index('idx_orders_customer_phone').on(table.customerPhone),
    index('idx_orders_code').on(table.code),
    index('idx_orders_tracking_code').on(table.trackingCode),
    index('idx_orders_source').on(table.source),
    uniqueIndex('idx_orders_idempotency_key').on(table.idempotencyKey),
  ]
);

export const orderItems = sqliteTable(
  'order_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    unitPriceSnapshot: integer('unit_price_snapshot').notNull(),
    quantity: integer('quantity').notNull(),
    lineTotal: integer('line_total').notNull(),
  },
  (table) => [
    index('idx_order_items_order_id').on(table.orderId),
    index('idx_order_items_product_id').on(table.productId),
  ]
);

export const stockMovements = sqliteTable(
  'stock_movements',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    productId: integer('product_id')
      .notNull()
      .references(() => products.id),
    type: text('type', { enum: STOCK_MOVEMENT_TYPES }).notNull(),
    quantityChange: integer('quantity_change').notNull(),
    stockAfter: integer('stock_after').notNull(),
    orderId: integer('order_id').references(() => orders.id),
    reason: text('reason').notNull().default(''),
    createdBy: integer('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_stock_movements_product_id').on(table.productId)]
);

export const orderStatusLogs = sqliteTable(
  'order_status_logs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    fromStatus: text('from_status'),
    toStatus: text('to_status').notNull(),
    note: text('note').notNull().default(''),
    createdBy: integer('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('idx_order_status_logs_order_id').on(table.orderId)]
);

export type UserRow = typeof users.$inferSelect;
export type ProductRow = typeof products.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type StockMovementRow = typeof stockMovements.$inferSelect;
export type OrderStatusLogRow = typeof orderStatusLogs.$inferSelect;
