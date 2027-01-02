import { desc, eq, sql } from 'drizzle-orm';
import type { DbContext } from '../../db';
import { orderItems, orders, products, stockMovements, users } from '../../db/schema';
import { AppError, isUniqueConstraintError } from '../errors';
import type { AuthUser, ProductDto, StockMovementDto } from '../types';

function mapProduct(row: typeof products.$inferSelect, hasOrders: boolean): ProductDto {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    price: row.price,
    stockQuantity: row.stockQuantity,
    lowStockThreshold: row.lowStockThreshold,
    note: row.note,
    isActive: row.isActive,
    hasOrders,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listProducts(
  ctx: DbContext,
  options?: {
    search?: string;
    filter?: 'all' | 'low_stock' | 'out_of_stock';
    sort?: 'name' | 'stock_asc' | 'stock_desc' | 'newest';
    activeOnly?: boolean;
  }
): {
  items: ProductDto[];
  summary: { totalTypes: number; totalUnits: number; lowStockCount: number; outOfStockCount: number };
} {
  const rows = ctx.db.select().from(products).all();
  const usedIdsRows = ctx.db
    .select({ productId: orderItems.productId })
    .from(orderItems)
    .groupBy(orderItems.productId)
    .all();
  const usedIds = new Set(usedIdsRows.map((r) => r.productId));

  const allMapped = rows.map((r) => mapProduct(r, usedIds.has(r.id)));
  const activeProducts = allMapped.filter((p) => p.isActive);

  const summary = {
    totalTypes: activeProducts.length,
    totalUnits: activeProducts.reduce((sum, p) => sum + p.stockQuantity, 0),
    lowStockCount: activeProducts.filter(
      (p) => p.stockQuantity > 0 && p.stockQuantity <= p.lowStockThreshold
    ).length,
    outOfStockCount: activeProducts.filter((p) => p.stockQuantity <= 0).length,
  };

  let filtered = allMapped;
  if (options?.activeOnly) {
    filtered = filtered.filter((p) => p.isActive);
  }

  const search = options?.search?.trim().toLowerCase();
  if (search) {
    filtered = filtered.filter(
      (p) => p.name.toLowerCase().includes(search) || p.sku.toLowerCase().includes(search)
    );
  }

  if (options?.filter === 'low_stock') {
    filtered = filtered.filter(
      (p) => p.stockQuantity > 0 && p.stockQuantity <= p.lowStockThreshold
    );
  } else if (options?.filter === 'out_of_stock') {
    filtered = filtered.filter((p) => p.stockQuantity <= 0);
  }

  switch (options?.sort) {
    case 'stock_asc':
      filtered.sort((a, b) => a.stockQuantity - b.stockQuantity || a.name.localeCompare(b.name, 'vi'));
      break;
    case 'stock_desc':
      filtered.sort((a, b) => b.stockQuantity - a.stockQuantity || a.name.localeCompare(b.name, 'vi'));
      break;
    case 'newest':
      filtered.sort((a, b) => b.createdAt - a.createdAt);
      break;
    default:
      filtered.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
      break;
  }

  return { items: filtered, summary };
}

export function getProductById(ctx: DbContext, id: number): ProductDto {
  const row = ctx.db.select().from(products).where(eq(products.id, id)).get();
  if (!row) {
    throw new AppError(404, 'Không tìm thấy sản phẩm');
  }
  const usage = ctx.db
    .select({ count: sql<number>`count(*)` })
    .from(orderItems)
    .where(eq(orderItems.productId, id))
    .get();
  return mapProduct(row, (usage?.count ?? 0) > 0);
}

export function createProduct(
  ctx: DbContext,
  input: {
    sku: string;
    name: string;
    price: number;
    stockQuantity: number;
    lowStockThreshold: number;
    note: string;
    isActive: boolean;
  },
  actor: AuthUser
): ProductDto {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được tạo sản phẩm mới');
  }
  const now = Date.now();
  try {
    return ctx.sqlite.transaction(() => {
      const created = ctx.db
        .insert(products)
        .values({
          sku: input.sku.trim(),
          name: input.name.trim(),
          price: input.price,
          stockQuantity: input.stockQuantity,
          lowStockThreshold: input.lowStockThreshold,
          note: input.note.trim(),
          isActive: input.isActive,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();

      if (input.stockQuantity > 0) {
        ctx.db
          .insert(stockMovements)
          .values({
            productId: created.id,
            type: 'import',
            quantityChange: input.stockQuantity,
            stockAfter: input.stockQuantity,
            orderId: null,
            reason: 'Tồn kho ban đầu khi tạo sản phẩm',
            createdBy: actor.id,
            createdAt: now,
          })
          .run();
      }

      return mapProduct(created, false);
    })();
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, `Mã SKU "${input.sku}" đã tồn tại`);
    }
    throw err;
  }
}

export function updateProduct(
  ctx: DbContext,
  id: number,
  input: {
    sku: string;
    name: string;
    price?: number;
    lowStockThreshold: number;
    note: string;
    isActive: boolean;
  },
  actor: AuthUser
): ProductDto {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được chỉnh sửa sản phẩm và đơn giá');
  }
  const existing = ctx.db.select().from(products).where(eq(products.id, id)).get();
  if (!existing) {
    throw new AppError(404, 'Không tìm thấy sản phẩm');
  }

  const nextPrice = input.price !== undefined ? input.price : existing.price;
  const now = Date.now();

  try {
    const updated = ctx.db
      .update(products)
      .set({
        sku: input.sku.trim(),
        name: input.name.trim(),
        price: nextPrice,
        lowStockThreshold: input.lowStockThreshold,
        note: input.note.trim(),
        isActive: input.isActive,
        updatedAt: now,
      })
      .where(eq(products.id, id))
      .returning()
      .get();

    const usage = ctx.db
      .select({ count: sql<number>`count(*)` })
      .from(orderItems)
      .where(eq(orderItems.productId, id))
      .get();

    return mapProduct(updated, (usage?.count ?? 0) > 0);
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw new AppError(409, `Mã SKU "${input.sku}" đã được sử dụng bởi sản phẩm khác`);
    }
    throw err;
  }
}

export function importStock(
  ctx: DbContext,
  productId: number,
  input: { quantity: number; note: string },
  actor: AuthUser,
  nowMs: number = Date.now()
): ProductDto {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được nhập kho và điều chỉnh tồn kho');
  }
  return ctx.sqlite.transaction(() => {
    const existing = ctx.db.select().from(products).where(eq(products.id, productId)).get();
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy sản phẩm');
    }

    const newStock = existing.stockQuantity + input.quantity;
    const updated = ctx.db
      .update(products)
      .set({ stockQuantity: newStock, updatedAt: nowMs })
      .where(eq(products.id, productId))
      .returning()
      .get();

    ctx.db
      .insert(stockMovements)
      .values({
        productId,
        type: 'import',
        quantityChange: input.quantity,
        stockAfter: newStock,
        orderId: null,
        reason: input.note.trim() || 'Nhập kho',
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();

    const usage = ctx.db
      .select({ count: sql<number>`count(*)` })
      .from(orderItems)
      .where(eq(orderItems.productId, productId))
      .get();

    return mapProduct(updated, (usage?.count ?? 0) > 0);
  })();
}

export function adjustStock(
  ctx: DbContext,
  productId: number,
  input: { mode: 'set' | 'delta'; value: number; reason: string },
  actor: AuthUser,
  nowMs: number = Date.now()
): ProductDto {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được điều chỉnh tồn kho thủ công');
  }

  return ctx.sqlite.transaction(() => {
    const existing = ctx.db.select().from(products).where(eq(products.id, productId)).get();
    if (!existing) {
      throw new AppError(404, 'Không tìm thấy sản phẩm');
    }

    const newStock =
      input.mode === 'set' ? input.value : existing.stockQuantity + input.value;

    if (newStock < 0) {
      throw new AppError(
        400,
        `${existing.name} chỉ còn ${existing.stockQuantity}, không thể giảm về số âm (${newStock})`
      );
    }

    const quantityChange = newStock - existing.stockQuantity;
    if (quantityChange === 0) {
      throw new AppError(400, 'Tồn kho mới trùng với tồn kho hiện tại');
    }

    const updated = ctx.db
      .update(products)
      .set({ stockQuantity: newStock, updatedAt: nowMs })
      .where(eq(products.id, productId))
      .returning()
      .get();

    ctx.db
      .insert(stockMovements)
      .values({
        productId,
        type: 'adjust',
        quantityChange,
        stockAfter: newStock,
        orderId: null,
        reason: input.reason.trim(),
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();

    const usage = ctx.db
      .select({ count: sql<number>`count(*)` })
      .from(orderItems)
      .where(eq(orderItems.productId, productId))
      .get();

    return mapProduct(updated, (usage?.count ?? 0) > 0);
  })();
}

export function getProductHistory(
  ctx: DbContext,
  productId: number
): { product: ProductDto; movements: StockMovementDto[] } {
  const product = getProductById(ctx, productId);
  const rows = ctx.db
    .select({
      id: stockMovements.id,
      productId: stockMovements.productId,
      type: stockMovements.type,
      quantityChange: stockMovements.quantityChange,
      stockAfter: stockMovements.stockAfter,
      orderId: stockMovements.orderId,
      orderCode: orders.code,
      reason: stockMovements.reason,
      createdByName: users.name,
      createdAt: stockMovements.createdAt,
    })
    .from(stockMovements)
    .innerJoin(users, eq(stockMovements.createdBy, users.id))
    .leftJoin(orders, eq(stockMovements.orderId, orders.id))
    .where(eq(stockMovements.productId, productId))
    .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
    .all();

  return { product, movements: rows };
}

export function deleteOrDeactivateProduct(
  ctx: DbContext,
  productId: number,
  actor: AuthUser
): { action: 'deleted' | 'deactivated' } {
  if (actor.role !== 'admin') {
    throw new AppError(403, 'Chỉ tài khoản quản trị mới được ngừng bán hoặc xóa sản phẩm');
  }
  const existing = ctx.db.select().from(products).where(eq(products.id, productId)).get();
  if (!existing) {
    throw new AppError(404, 'Không tìm thấy sản phẩm');
  }
  const usage = ctx.db
    .select({ count: sql<number>`count(*)` })
    .from(orderItems)
    .where(eq(orderItems.productId, productId))
    .get();

  if ((usage?.count ?? 0) > 0) {
    ctx.db
      .update(products)
      .set({ isActive: false, updatedAt: Date.now() })
      .where(eq(products.id, productId))
      .run();
    return { action: 'deactivated' };
  }

  ctx.sqlite.transaction(() => {
    ctx.db.delete(stockMovements).where(eq(stockMovements.productId, productId)).run();
    ctx.db.delete(products).where(eq(products.id, productId)).run();
  })();
  return { action: 'deleted' };
}
