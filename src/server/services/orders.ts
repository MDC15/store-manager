import { and, desc, eq, gte, inArray, like, lt } from 'drizzle-orm';
import type { DbContext } from '../../db';
import {
  orderItems,
  orders,
  orderStatusLogs,
  products,
  stockMovements,
  users,
  type OrderSource,
  type OrderStatus,
} from '../../db/schema';
import { formatMoney, getOrderStatusLabel, normalizePhone } from '../../lib/format';
import { getWaybillSuggestion, validatePaymentAmounts } from '../../lib/order-money';
import { isNewOrderSource, type NewOrderSource } from '../../lib/sources';
import { getVnCompactDate, getVnDayBounds } from '../../lib/timezone';
import { AppError } from '../errors';
import type {
  AuthUser,
  OrderDetailDto,
  OrderListItemDto,
  OrderListSummary,
  OrderStatusCounts,
} from '../types';

export interface OrderItemInput {
  productId: number;
  quantity: number;
}

export const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  new: ['waybill_created', 'cancelled'],
  waybill_created: ['handed_to_carrier', 'cancelled'],
  handed_to_carrier: ['delivering', 'returned'],
  delivering: ['delivered', 'returned'],
  delivered: ['returned'],
  returned: [],
  cancelled: [],
};

export function isTransitionAllowed(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

function assertTransitionAllowed(from: OrderStatus, to: OrderStatus): void {
  if (!isTransitionAllowed(from, to)) {
    throw new AppError(
      400,
      `Không thể chuyển trạng thái đơn hàng từ "${getOrderStatusLabel(from)}" sang "${getOrderStatusLabel(to)}"`
    );
  }
}

function assertValidNewSource(source: string): asserts source is NewOrderSource {
  if (!isNewOrderSource(source)) {
    throw new AppError(400, 'Vui lòng chọn nguồn đơn hàng hợp lệ (không được để Chưa xác định)');
  }
}

function generateOrderCode(ctx: DbContext, nowMs: number): string {
  const compact = getVnCompactDate(nowMs);
  const prefix = `DH${compact}-`;
  const existing = ctx.db
    .select({ code: orders.code })
    .from(orders)
    .where(like(orders.code, `${prefix}%`))
    .all();

  let maxSeq = 0;
  for (const row of existing) {
    const suffix = row.code.slice(prefix.length);
    const num = Number.parseInt(suffix, 10);
    if (Number.isFinite(num) && num > maxSeq) {
      maxSeq = num;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

function assertNoDuplicateProducts(items: OrderItemInput[]): void {
  const seen = new Set<number>();
  for (const item of items) {
    if (seen.has(item.productId)) {
      throw new AppError(400, 'Không được chọn trùng cùng một sản phẩm trong một đơn hàng');
    }
    seen.add(item.productId);
  }
}

function assertUniqueTrackingCode(
  ctx: DbContext,
  trackingCode: string,
  excludeOrderId?: number
): void {
  const conflict = ctx.sqlite
    .prepare(
      'SELECT id, code FROM orders WHERE tracking_code IS NOT NULL AND LOWER(tracking_code) = LOWER(?) LIMIT 1'
    )
    .get(trackingCode) as { id: number; code: string } | undefined;

  if (conflict && conflict.id !== excludeOrderId) {
    throw new AppError(
      409,
      `Mã vận đơn "${trackingCode}" đã được sử dụng cho đơn hàng ${conflict.code}`
    );
  }
}

export function getOrderDetail(ctx: DbContext, orderId: number): OrderDetailDto {
  const orderRow = ctx.db
    .select({
      id: orders.id,
      code: orders.code,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerAddress: orders.customerAddress,
      source: orders.source,
      totalAmount: orders.totalAmount,
      actualShippingFee: orders.actualShippingFee,
      grandTotal: orders.grandTotal,
      codAmount: orders.codAmount,
      ckAmount: orders.ckAmount,
      trackingCode: orders.trackingCode,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      status: orders.status,
      cancelReason: orders.cancelReason,
      note: orders.note,
      waybillCreatedAt: orders.waybillCreatedAt,
      deliveredAt: orders.deliveredAt,
      returnedAt: orders.returnedAt,
      createdByName: users.name,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .innerJoin(users, eq(orders.createdBy, users.id))
    .where(eq(orders.id, orderId))
    .get();

  if (!orderRow) {
    throw new AppError(404, 'Không tìm thấy đơn hàng');
  }

  const items = ctx.db
    .select({
      id: orderItems.id,
      orderId: orderItems.orderId,
      productId: orderItems.productId,
      productSku: products.sku,
      productNameSnapshot: orderItems.productNameSnapshot,
      unitPriceSnapshot: orderItems.unitPriceSnapshot,
      quantity: orderItems.quantity,
      lineTotal: orderItems.lineTotal,
    })
    .from(orderItems)
    .innerJoin(products, eq(orderItems.productId, products.id))
    .where(eq(orderItems.orderId, orderId))
    .all();

  const statusLogs = ctx.db
    .select({
      id: orderStatusLogs.id,
      fromStatus: orderStatusLogs.fromStatus,
      toStatus: orderStatusLogs.toStatus,
      note: orderStatusLogs.note,
      createdByName: users.name,
      createdAt: orderStatusLogs.createdAt,
    })
    .from(orderStatusLogs)
    .innerJoin(users, eq(orderStatusLogs.createdBy, users.id))
    .where(eq(orderStatusLogs.orderId, orderId))
    .orderBy(desc(orderStatusLogs.createdAt), desc(orderStatusLogs.id))
    .all();

  const itemsSummary = items
    .map((i) => `${i.productNameSnapshot} × ${i.quantity}`)
    .join(', ');
  const totalQuantity = items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    ...orderRow,
    itemsSummary,
    totalQuantity,
    items,
    statusLogs,
  };
}

export interface CreateOrderInput {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  source: string;
  paymentMethod: 'COD' | 'CK';
  ckAmount?: number;
  note: string;
  idempotencyKey?: string;
  items: OrderItemInput[];
}

export function createOrder(
  ctx: DbContext,
  input: CreateOrderInput,
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  const source = input.source;
  assertValidNewSource(source);
  assertNoDuplicateProducts(input.items);
  if (input.items.length === 0) {
    throw new AppError(400, 'Đơn hàng phải có ít nhất 1 sản phẩm');
  }

  if (input.idempotencyKey) {
    const existingByKey = ctx.db
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.idempotencyKey, input.idempotencyKey))
      .get();
    if (existingByKey) {
      return getOrderDetail(ctx, existingByKey.id);
    }
  }

  const createdOrderId = ctx.sqlite.transaction(() => {
    if (input.idempotencyKey) {
      const existingByKey = ctx.db
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.idempotencyKey, input.idempotencyKey))
        .get();
      if (existingByKey) {
        return existingByKey.id;
      }
    }

    const preparedItems: Array<{
      productId: number;
      productNameSnapshot: string;
      unitPriceSnapshot: number;
      quantity: number;
      lineTotal: number;
      stockAfter: number;
    }> = [];

    for (const item of input.items) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new AppError(400, 'Số lượng sản phẩm phải lớn hơn 0');
      }
      const product = ctx.db
        .select()
        .from(products)
        .where(eq(products.id, item.productId))
        .get();

      if (!product) {
        throw new AppError(404, 'Không tìm thấy sản phẩm đã chọn');
      }
      if (!product.isActive) {
        throw new AppError(400, `${product.name} đã ngừng bán, không thể thêm vào đơn mới`);
      }
      if (product.stockQuantity < item.quantity) {
        throw new AppError(
          400,
          `${product.name} chỉ còn ${product.stockQuantity}, không đủ để bán ${item.quantity}`
        );
      }

      const lineTotal = item.quantity * product.price;
      preparedItems.push({
        productId: product.id,
        productNameSnapshot: product.name,
        unitPriceSnapshot: product.price,
        quantity: item.quantity,
        lineTotal,
        stockAfter: product.stockQuantity - item.quantity,
      });
    }

    const totalAmount = preparedItems.reduce((sum, i) => sum + i.lineTotal, 0);
    const actualShippingFee = 0;
    const grandTotal = totalAmount + actualShippingFee;
    const codAmount = input.paymentMethod === 'COD' ? totalAmount : 0;
    const ckAmount =
      input.paymentMethod === 'CK' ? (input.ckAmount ?? totalAmount) : 0;

    const amountError = validatePaymentAmounts(input.paymentMethod, codAmount, ckAmount);
    if (amountError) {
      throw new AppError(400, amountError);
    }

    const code = generateOrderCode(ctx, nowMs);
    const insertedOrder = ctx.db
      .insert(orders)
      .values({
        code,
        customerName: input.customerName.trim(),
        customerPhone: normalizePhone(input.customerPhone),
        customerAddress: input.customerAddress.trim(),
        source,
        totalAmount,
        actualShippingFee,
        grandTotal,
        codAmount,
        ckAmount,
        trackingCode: null,
        paymentMethod: input.paymentMethod,
        paymentStatus: 'unpaid',
        status: 'new',
        cancelReason: null,
        note: input.note.trim(),
        idempotencyKey: input.idempotencyKey ?? null,
        waybillCreatedAt: null,
        deliveredAt: null,
        returnedAt: null,
        createdBy: actor.id,
        createdAt: nowMs,
        updatedAt: nowMs,
      })
      .returning()
      .get();

    const decrementStmt = ctx.sqlite.prepare(
      'UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = ? WHERE id = ? AND stock_quantity >= ?'
    );

    for (const item of preparedItems) {
      const updateResult = decrementStmt.run(
        item.quantity,
        nowMs,
        item.productId,
        item.quantity
      );
      if (updateResult.changes !== 1) {
        throw new AppError(
          400,
          `${item.productNameSnapshot} không đủ tồn kho để hoàn tất đơn hàng`
        );
      }

      ctx.db
        .insert(orderItems)
        .values({
          orderId: insertedOrder.id,
          productId: item.productId,
          productNameSnapshot: item.productNameSnapshot,
          unitPriceSnapshot: item.unitPriceSnapshot,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
        })
        .run();

      ctx.db
        .insert(stockMovements)
        .values({
          productId: item.productId,
          type: 'sale',
          quantityChange: -item.quantity,
          stockAfter: item.stockAfter,
          orderId: insertedOrder.id,
          reason: `Bán theo đơn ${code}`,
          createdBy: actor.id,
          createdAt: nowMs,
        })
        .run();
    }

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId: insertedOrder.id,
        fromStatus: null,
        toStatus: 'new',
        note: 'Tạo đơn hàng mới',
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();

    return insertedOrder.id;
  })();

  return getOrderDetail(ctx, createdOrderId);
}

export interface UpdateOrderInput {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  source: string;
  paymentMethod: 'COD' | 'CK';
  ckAmount?: number;
  note: string;
  items: OrderItemInput[];
}

export function updateOrder(
  ctx: DbContext,
  orderId: number,
  input: UpdateOrderInput,
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  const source = input.source;
  assertValidNewSource(source);
  assertNoDuplicateProducts(input.items);

  ctx.sqlite.transaction(() => {
    const order = ctx.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!order) {
      throw new AppError(404, 'Không tìm thấy đơn hàng');
    }
    if (order.status !== 'new') {
      throw new AppError(400, 'Chỉ có thể chỉnh sửa đơn hàng ở trạng thái Mới');
    }

    const oldItems = ctx.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .all();

    const oldByProduct = new Map(oldItems.map((i) => [i.productId, i]));
    const newByProduct = new Map(input.items.map((i) => [i.productId, i]));
    const allProductIds = new Set<number>([
      ...oldByProduct.keys(),
      ...newByProduct.keys(),
    ]);

    const finalLines: Array<{
      productId: number;
      productNameSnapshot: string;
      unitPriceSnapshot: number;
      quantity: number;
      lineTotal: number;
    }> = [];

    for (const productId of allProductIds) {
      const oldLine = oldByProduct.get(productId);
      const newLine = newByProduct.get(productId);
      const product = ctx.db
        .select()
        .from(products)
        .where(eq(products.id, productId))
        .get();

      if (!product) {
        throw new AppError(404, 'Không tìm thấy sản phẩm');
      }

      const oldQty = oldLine?.quantity ?? 0;
      const newQty = newLine?.quantity ?? 0;
      const delta = newQty - oldQty;

      if (!oldLine && newLine && !product.isActive) {
        throw new AppError(400, `${product.name} đã ngừng bán, không thể thêm vào đơn`);
      }

      if (delta > 0) {
        if (product.stockQuantity < delta) {
          throw new AppError(
            400,
            `${product.name} chỉ còn ${product.stockQuantity}, không đủ để tăng thêm ${delta}`
          );
        }
        const nextStock = product.stockQuantity - delta;
        const guard = ctx.sqlite
          .prepare(
            'UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = ? WHERE id = ? AND stock_quantity >= ?'
          )
          .run(delta, nowMs, productId, delta);
        if (guard.changes !== 1) {
          throw new AppError(400, `${product.name} không đủ tồn kho`);
        }

        ctx.db
          .insert(stockMovements)
          .values({
            productId,
            type: 'sale',
            quantityChange: -delta,
            stockAfter: nextStock,
            orderId: order.id,
            reason: `Điều chỉnh tăng SL khi sửa đơn ${order.code}`,
            createdBy: actor.id,
            createdAt: nowMs,
          })
          .run();
      } else if (delta < 0) {
        const returnQty = Math.abs(delta);
        const nextStock = product.stockQuantity + returnQty;
        ctx.db
          .update(products)
          .set({ stockQuantity: nextStock, updatedAt: nowMs })
          .where(eq(products.id, productId))
          .run();

        ctx.db
          .insert(stockMovements)
          .values({
            productId,
            type: 'cancel_return',
            quantityChange: returnQty,
            stockAfter: nextStock,
            orderId: order.id,
            reason:
              newQty === 0
                ? `Hoàn kho do bỏ sản phẩm khi sửa đơn ${order.code}`
                : `Hoàn kho do giảm SL khi sửa đơn ${order.code}`,
            createdBy: actor.id,
            createdAt: nowMs,
          })
          .run();
      }

      if (newLine) {
        const unitPriceSnapshot = oldLine ? oldLine.unitPriceSnapshot : product.price;
        const productNameSnapshot = oldLine ? oldLine.productNameSnapshot : product.name;
        finalLines.push({
          productId,
          productNameSnapshot,
          unitPriceSnapshot,
          quantity: newLine.quantity,
          lineTotal: newLine.quantity * unitPriceSnapshot,
        });
      }
    }

    ctx.db.delete(orderItems).where(eq(orderItems.orderId, orderId)).run();
    for (const line of finalLines) {
      ctx.db
        .insert(orderItems)
        .values({
          orderId,
          productId: line.productId,
          productNameSnapshot: line.productNameSnapshot,
          unitPriceSnapshot: line.unitPriceSnapshot,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        })
        .run();
    }

    const totalAmount = finalLines.reduce((sum, l) => sum + l.lineTotal, 0);
    const actualShippingFee = order.actualShippingFee;
    const grandTotal = totalAmount + actualShippingFee;
    const codAmount = input.paymentMethod === 'COD' ? totalAmount : 0;
    const ckAmount =
      input.paymentMethod === 'CK' ? (input.ckAmount ?? totalAmount) : 0;

    const amountError = validatePaymentAmounts(input.paymentMethod, codAmount, ckAmount);
    if (amountError) {
      throw new AppError(400, amountError);
    }

    ctx.db
      .update(orders)
      .set({
        customerName: input.customerName.trim(),
        customerPhone: normalizePhone(input.customerPhone),
        customerAddress: input.customerAddress.trim(),
        source,
        totalAmount,
        actualShippingFee,
        grandTotal,
        codAmount,
        ckAmount,
        paymentMethod: input.paymentMethod,
        note: input.note.trim(),
        updatedAt: nowMs,
      })
      .where(eq(orders.id, orderId))
      .run();

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId,
        fromStatus: order.status,
        toStatus: order.status,
        note: 'Cập nhật thông tin và sản phẩm đơn hàng',
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();
  })();

  return getOrderDetail(ctx, orderId);
}

export interface WaybillInput {
  trackingCode: string;
  actualShippingFee: number;
  codAmount?: number;
  ckAmount?: number;
}

export function markWaybillCreated(
  ctx: DbContext,
  orderId: number,
  input: WaybillInput,
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  const cleanTracking = input.trackingCode.trim();
  if (!cleanTracking) {
    throw new AppError(400, 'Vui lòng nhập mã vận đơn');
  }
  if (!Number.isInteger(input.actualShippingFee) || input.actualShippingFee < 0) {
    throw new AppError(400, 'Phí VC thực tế phải là số nguyên không âm');
  }

  ctx.sqlite.transaction(() => {
    const order = ctx.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!order) {
      throw new AppError(404, 'Không tìm thấy đơn hàng');
    }
    if (order.status !== 'new') {
      throw new AppError(
        400,
        `Chỉ đơn hàng ở trạng thái Mới mới có thể đánh dấu Đã tạo đơn (hiện tại: ${getOrderStatusLabel(order.status)})`
      );
    }

    assertUniqueTrackingCode(ctx, cleanTracking, order.id);

    const suggestion = getWaybillSuggestion({
      paymentMethod: order.paymentMethod,
      totalAmount: order.totalAmount,
      actualShippingFee: input.actualShippingFee,
      currentCodAmount: order.codAmount,
      currentCkAmount: order.ckAmount,
    });

    const codAmount =
      order.paymentMethod === 'COD'
        ? (input.codAmount ?? suggestion.suggestedCod)
        : 0;
    const ckAmount =
      order.paymentMethod === 'CK' ? (input.ckAmount ?? order.ckAmount) : 0;

    const amountError = validatePaymentAmounts(order.paymentMethod, codAmount, ckAmount);
    if (amountError) {
      throw new AppError(400, amountError);
    }

    const guard = ctx.sqlite
      .prepare(
        "UPDATE orders SET tracking_code = ?, actual_shipping_fee = ?, grand_total = ?, cod_amount = ?, ck_amount = ?, status = 'waybill_created', waybill_created_at = ?, updated_at = ? WHERE id = ? AND status = 'new'"
      )
      .run(
        cleanTracking,
        input.actualShippingFee,
        suggestion.grandTotal,
        codAmount,
        ckAmount,
        nowMs,
        nowMs,
        order.id
      );
    if (guard.changes !== 1) {
      throw new AppError(400, 'Đơn hàng đã thay đổi trạng thái, vui lòng tải lại');
    }

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId: order.id,
        fromStatus: 'new',
        toStatus: 'waybill_created',
        note: `Tạo vận đơn ${cleanTracking} · Phí VC thực tế: ${formatMoney(input.actualShippingFee)} · ${order.paymentMethod === 'COD' ? 'Tổng COD' : 'Tổng CK'}: ${formatMoney(order.paymentMethod === 'COD' ? codAmount : ckAmount)}`,
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();
  })();

  return getOrderDetail(ctx, orderId);
}

export function updateWaybill(
  ctx: DbContext,
  orderId: number,
  input: WaybillInput,
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  const cleanTracking = input.trackingCode.trim();
  if (!cleanTracking) {
    throw new AppError(400, 'Vui lòng nhập mã vận đơn');
  }
  if (!Number.isInteger(input.actualShippingFee) || input.actualShippingFee < 0) {
    throw new AppError(400, 'Phí VC thực tế phải là số nguyên không âm');
  }

  ctx.sqlite.transaction(() => {
    const order = ctx.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!order) {
      throw new AppError(404, 'Không tìm thấy đơn hàng');
    }
    if (order.status === 'new') {
      throw new AppError(400, 'Đơn hàng chưa tạo vận đơn, hãy dùng nút Đánh dấu đã tạo đơn');
    }
    if (order.status === 'returned' || order.status === 'cancelled') {
      throw new AppError(400, 'Không thể sửa thông tin vận đơn của đơn đã hoàn hàng hoặc đã hủy');
    }

    const staffEditable =
      order.status === 'waybill_created' || order.status === 'handed_to_carrier';
    if (!staffEditable && actor.role !== 'admin') {
      throw new AppError(
        403,
        'Từ trạng thái Đang giao hàng trở đi, chỉ tài khoản quản trị mới được sửa thông tin vận đơn'
      );
    }

    assertUniqueTrackingCode(ctx, cleanTracking, order.id);

    const grandTotal = order.totalAmount + input.actualShippingFee;
    const codAmount =
      order.paymentMethod === 'COD' ? (input.codAmount ?? order.codAmount) : 0;
    const ckAmount =
      order.paymentMethod === 'CK' ? (input.ckAmount ?? order.ckAmount) : 0;

    const amountError = validatePaymentAmounts(order.paymentMethod, codAmount, ckAmount);
    if (amountError) {
      throw new AppError(400, amountError);
    }

    const changes: string[] = [];
    if ((order.trackingCode ?? '') !== cleanTracking) {
      changes.push(`Mã vận đơn: ${order.trackingCode ?? 'trống'} → ${cleanTracking}`);
    }
    if (order.actualShippingFee !== input.actualShippingFee) {
      changes.push(
        `Phí VC thực tế: ${formatMoney(order.actualShippingFee)} → ${formatMoney(input.actualShippingFee)}`
      );
    }
    if (order.codAmount !== codAmount) {
      changes.push(`Tổng COD: ${formatMoney(order.codAmount)} → ${formatMoney(codAmount)}`);
    }
    if (order.ckAmount !== ckAmount) {
      changes.push(`Tổng CK: ${formatMoney(order.ckAmount)} → ${formatMoney(ckAmount)}`);
    }

    if (changes.length === 0) {
      return;
    }

    ctx.db
      .update(orders)
      .set({
        trackingCode: cleanTracking,
        actualShippingFee: input.actualShippingFee,
        grandTotal,
        codAmount,
        ckAmount,
        updatedAt: nowMs,
      })
      .where(eq(orders.id, orderId))
      .run();

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        note: `Sửa vận đơn (${changes.join('; ')})`,
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();
  })();

  return getOrderDetail(ctx, orderId);
}

export function cancelOrder(
  ctx: DbContext,
  orderId: number,
  reason: string,
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new AppError(400, 'Vui lòng nhập lý do hủy đơn');
  }

  ctx.sqlite.transaction(() => {
    const order = ctx.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!order) {
      throw new AppError(404, 'Không tìm thấy đơn hàng');
    }
    assertTransitionAllowed(order.status, 'cancelled');

    const updateGuard = ctx.sqlite
      .prepare(
        "UPDATE orders SET status = 'cancelled', cancel_reason = ?, updated_at = ? WHERE id = ? AND status IN ('new', 'waybill_created')"
      )
      .run(cleanReason, nowMs, orderId);
    if (updateGuard.changes !== 1) {
      throw new AppError(400, 'Đơn hàng không thể hủy ở trạng thái hiện tại');
    }

    const items = ctx.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .all();

    for (const item of items) {
      const product = ctx.db
        .select()
        .from(products)
        .where(eq(products.id, item.productId))
        .get();
      if (!product) continue;

      const nextStock = product.stockQuantity + item.quantity;
      ctx.db
        .update(products)
        .set({ stockQuantity: nextStock, updatedAt: nowMs })
        .where(eq(products.id, item.productId))
        .run();

      ctx.db
        .insert(stockMovements)
        .values({
          productId: item.productId,
          type: 'cancel_return',
          quantityChange: item.quantity,
          stockAfter: nextStock,
          orderId: order.id,
          reason: `Hoàn kho hủy đơn ${order.code}: ${cleanReason}`,
          createdBy: actor.id,
          createdAt: nowMs,
        })
        .run();
    }

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'cancelled',
        note: `Hủy đơn: ${cleanReason}`,
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();
  })();

  return getOrderDetail(ctx, orderId);
}

export function returnOrder(
  ctx: DbContext,
  orderId: number,
  reason: string,
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new AppError(400, 'Vui lòng nhập lý do hoàn hàng');
  }

  ctx.sqlite.transaction(() => {
    const order = ctx.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!order) {
      throw new AppError(404, 'Không tìm thấy đơn hàng');
    }
    assertTransitionAllowed(order.status, 'returned');

    const updateGuard = ctx.sqlite
      .prepare(
        "UPDATE orders SET status = 'returned', cancel_reason = ?, returned_at = ?, updated_at = ? WHERE id = ? AND status IN ('handed_to_carrier', 'delivering', 'delivered')"
      )
      .run(cleanReason, nowMs, nowMs, orderId);
    if (updateGuard.changes !== 1) {
      throw new AppError(400, 'Đơn hàng này không thể đánh dấu Hoàn hàng ở trạng thái hiện tại');
    }

    const items = ctx.db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .all();

    for (const item of items) {
      const product = ctx.db
        .select()
        .from(products)
        .where(eq(products.id, item.productId))
        .get();
      if (!product) continue;

      const nextStock = product.stockQuantity + item.quantity;
      ctx.db
        .update(products)
        .set({ stockQuantity: nextStock, updatedAt: nowMs })
        .where(eq(products.id, item.productId))
        .run();

      ctx.db
        .insert(stockMovements)
        .values({
          productId: item.productId,
          type: 'order_return',
          quantityChange: item.quantity,
          stockAfter: nextStock,
          orderId: order.id,
          reason: `Hoàn hàng đơn ${order.code}: ${cleanReason}`,
          createdBy: actor.id,
          createdAt: nowMs,
        })
        .run();
    }

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId: order.id,
        fromStatus: order.status,
        toStatus: 'returned',
        note: `Hoàn hàng: ${cleanReason}`,
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();
  })();

  return getOrderDetail(ctx, orderId);
}

export function updateOrderStatus(
  ctx: DbContext,
  orderId: number,
  toStatus: 'waybill_created' | 'handed_to_carrier' | 'delivering' | 'delivered',
  note: string,
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  if (toStatus === 'waybill_created') {
    throw new AppError(
      400,
      'Vui lòng dùng chức năng Đánh dấu đã tạo đơn để nhập mã vận đơn, phí VC thực tế và tổng tiền'
    );
  }

  ctx.sqlite.transaction(() => {
    const order = ctx.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!order) {
      throw new AppError(404, 'Không tìm thấy đơn hàng');
    }

    assertTransitionAllowed(order.status, toStatus);

    const setDeliveredAt = toStatus === 'delivered' ? nowMs : order.deliveredAt;

    const guard = ctx.sqlite
      .prepare(
        'UPDATE orders SET status = ?, delivered_at = ?, updated_at = ? WHERE id = ? AND status = ?'
      )
      .run(toStatus, setDeliveredAt, nowMs, order.id, order.status);
    if (guard.changes !== 1) {
      throw new AppError(400, 'Đơn hàng đã thay đổi trạng thái, vui lòng tải lại');
    }

    const defaultNote =
      toStatus === 'handed_to_carrier'
        ? 'Đã giao đơn vị vận chuyển'
        : toStatus === 'delivering'
          ? 'Đang giao hàng tới khách'
          : 'Đã giao hàng thành công';

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId: order.id,
        fromStatus: order.status,
        toStatus,
        note: note.trim() || defaultNote,
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();
  })();

  return getOrderDetail(ctx, orderId);
}

export function updatePaymentStatus(
  ctx: DbContext,
  orderId: number,
  paymentStatus: 'unpaid' | 'paid',
  actor: AuthUser,
  nowMs: number = Date.now()
): OrderDetailDto {
  ctx.sqlite.transaction(() => {
    const order = ctx.db.select().from(orders).where(eq(orders.id, orderId)).get();
    if (!order) {
      throw new AppError(404, 'Không tìm thấy đơn hàng');
    }
    if (order.status === 'cancelled') {
      throw new AppError(400, 'Không thể cập nhật thanh toán cho đơn hàng đã hủy');
    }

    ctx.db
      .update(orders)
      .set({ paymentStatus, updatedAt: nowMs })
      .where(eq(orders.id, orderId))
      .run();

    ctx.db
      .insert(orderStatusLogs)
      .values({
        orderId: order.id,
        fromStatus: order.status,
        toStatus: order.status,
        note:
          paymentStatus === 'paid'
            ? 'Đánh dấu đã thanh toán'
            : 'Đánh dấu chưa thanh toán',
        createdBy: actor.id,
        createdAt: nowMs,
      })
      .run();
  })();

  return getOrderDetail(ctx, orderId);
}

export interface ListOrdersOptions {
  search?: string;
  from?: string;
  to?: string;
  paymentMethod?: 'all' | 'COD' | 'CK';
  paymentStatus?: 'all' | 'unpaid' | 'paid';
  source?: 'all' | OrderSource;
  status?: 'all' | OrderStatus;
  page?: number;
  pageSize?: number;
}

export function listOrders(
  ctx: DbContext,
  options: ListOrdersOptions = {}
): {
  items: OrderListItemDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  statusCounts: OrderStatusCounts;
  summary: OrderListSummary;
} {
  const baseConditions = [];

  if (options.from && /^\d{4}-\d{2}-\d{2}$/.test(options.from)) {
    baseConditions.push(gte(orders.createdAt, getVnDayBounds(options.from).startMs));
  }
  if (options.to && /^\d{4}-\d{2}-\d{2}$/.test(options.to)) {
    baseConditions.push(lt(orders.createdAt, getVnDayBounds(options.to).endMs));
  }
  if (options.paymentMethod && options.paymentMethod !== 'all') {
    baseConditions.push(eq(orders.paymentMethod, options.paymentMethod));
  }
  if (options.paymentStatus && options.paymentStatus !== 'all') {
    baseConditions.push(eq(orders.paymentStatus, options.paymentStatus));
  }
  if (options.source && options.source !== 'all') {
    baseConditions.push(eq(orders.source, options.source));
  }

  let baseRows = ctx.db
    .select({
      id: orders.id,
      code: orders.code,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerAddress: orders.customerAddress,
      source: orders.source,
      totalAmount: orders.totalAmount,
      actualShippingFee: orders.actualShippingFee,
      grandTotal: orders.grandTotal,
      codAmount: orders.codAmount,
      ckAmount: orders.ckAmount,
      trackingCode: orders.trackingCode,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      status: orders.status,
      cancelReason: orders.cancelReason,
      note: orders.note,
      waybillCreatedAt: orders.waybillCreatedAt,
      deliveredAt: orders.deliveredAt,
      returnedAt: orders.returnedAt,
      createdByName: users.name,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .innerJoin(users, eq(orders.createdBy, users.id))
    .where(baseConditions.length > 0 ? and(...baseConditions) : undefined)
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .all();

  const search = options.search?.trim().toLowerCase();
  if (search) {
    const normalizedDigits = normalizePhone(search);
    baseRows = baseRows.filter(
      (r) =>
        r.code.toLowerCase().includes(search) ||
        (r.trackingCode?.toLowerCase().includes(search) ?? false) ||
        r.customerName.toLowerCase().includes(search) ||
        r.customerPhone.toLowerCase().includes(normalizedDigits)
    );
  }

  const statusCounts: OrderStatusCounts = {
    all: baseRows.length,
    new: 0,
    waybill_created: 0,
    handed_to_carrier: 0,
    delivering: 0,
    delivered: 0,
    returned: 0,
    cancelled: 0,
  };
  for (const r of baseRows) {
    statusCounts[r.status] += 1;
  }

  const rows =
    options.status && options.status !== 'all'
      ? baseRows.filter((r) => r.status === options.status)
      : baseRows;

  const summary: OrderListSummary = rows.reduce<OrderListSummary>(
    (acc, r) => ({
      totalAmount: acc.totalAmount + r.totalAmount,
      actualShippingFee: acc.actualShippingFee + r.actualShippingFee,
      codAmount: acc.codAmount + r.codAmount,
      ckAmount: acc.ckAmount + r.ckAmount,
      totalQuantity: acc.totalQuantity,
    }),
    { totalAmount: 0, actualShippingFee: 0, codAmount: 0, ckAmount: 0, totalQuantity: 0 }
  );

  const total = rows.length;
  const pageSize = Math.max(1, Math.min(200, options.pageSize ?? 20));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(totalPages, options.page ?? 1));
  const sliced = rows.slice((page - 1) * pageSize, page * pageSize);

  const ids = sliced.map((r) => r.id);
  const itemRows =
    ids.length > 0
      ? ctx.db
          .select({
            orderId: orderItems.orderId,
            productNameSnapshot: orderItems.productNameSnapshot,
            quantity: orderItems.quantity,
          })
          .from(orderItems)
          .where(inArray(orderItems.orderId, ids))
          .all()
      : [];

  const summaryByOrder = new Map<number, { parts: string[]; totalQty: number }>();
  for (const it of itemRows) {
    const curr = summaryByOrder.get(it.orderId) ?? { parts: [], totalQty: 0 };
    curr.parts.push(`${it.productNameSnapshot} × ${it.quantity}`);
    curr.totalQty += it.quantity;
    summaryByOrder.set(it.orderId, curr);
  }

  const items: OrderListItemDto[] = sliced.map((r) => {
    const info = summaryByOrder.get(r.id);
    return {
      ...r,
      itemsSummary: info?.parts.join(', ') ?? '',
      totalQuantity: info?.totalQty ?? 0,
    };
  });

  return { items, total, page, pageSize, totalPages, statusCounts, summary };
}

export function lookupCustomerByPhone(
  ctx: DbContext,
  phoneRaw: string
): { customerName: string; customerPhone: string; customerAddress: string } | null {
  const phone = normalizePhone(phoneRaw);
  if (!phone) return null;
  const row = ctx.db
    .select({
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerAddress: orders.customerAddress,
    })
    .from(orders)
    .where(eq(orders.customerPhone, phone))
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .get();
  return row ?? null;
}
