import { and, gte, inArray, lt } from 'drizzle-orm';
import type { DbContext } from '../../db';
import {
  orderItems,
  orders,
  products,
  type OrderSource,
} from '../../db/schema';
import { ORDER_SOURCE_LABELS } from '../../lib/format';
import {
  enumerateDateRange,
  formatVnShortDate,
  getVnDateString,
  getVnDayBounds,
  getVnMonthBounds,
  getVnWeekBounds,
} from '../../lib/timezone';
import { AppError } from '../errors';
import type { DashboardDto, ReportDto, ReportSourceRow } from '../types';
import { listOrders } from './orders';
import { listProducts } from './products';

export interface ReportQueryInput {
  period: 'day' | 'week' | 'month' | 'custom';
  date?: string;
  from?: string;
  to?: string;
  paymentMethod?: 'all' | 'COD' | 'CK';
  source?: 'all' | OrderSource;
}

export function resolveReportBounds(query: ReportQueryInput, nowMs: number = Date.now()): {
  startDate: string;
  endDate: string;
  startMs: number;
  endMs: number;
} {
  const anchor = query.date ?? getVnDateString(nowMs);
  if (query.period === 'day') {
    const { startMs, endMs } = getVnDayBounds(anchor);
    return { startDate: anchor, endDate: anchor, startMs, endMs };
  }
  if (query.period === 'week') {
    return getVnWeekBounds(anchor);
  }
  if (query.period === 'month') {
    return getVnMonthBounds(anchor);
  }
  const from = query.from ?? anchor;
  const to = query.to ?? from;
  if (from > to) {
    throw new AppError(400, 'Ngày bắt đầu không được lớn hơn ngày kết thúc');
  }
  return {
    startDate: from,
    endDate: to,
    startMs: getVnDayBounds(from).startMs,
    endMs: getVnDayBounds(to).endMs,
  };
}

export function getReport(
  ctx: DbContext,
  query: ReportQueryInput,
  nowMs: number = Date.now()
): ReportDto {
  const { startDate, endDate, startMs, endMs } = resolveReportBounds(query, nowMs);
  const paymentFilter = query.paymentMethod ?? 'all';
  const sourceFilter = query.source ?? 'all';

  let periodOrders = ctx.db
    .select()
    .from(orders)
    .where(and(gte(orders.createdAt, startMs), lt(orders.createdAt, endMs)))
    .all();

  if (paymentFilter !== 'all') {
    periodOrders = periodOrders.filter((o) => o.paymentMethod === paymentFilter);
  }
  if (sourceFilter !== 'all') {
    periodOrders = periodOrders.filter((o) => o.source === sourceFilter);
  }

  const cancelledCount = periodOrders.filter((o) => o.status === 'cancelled').length;
  const returnedCount = periodOrders.filter((o) => o.status === 'returned').length;
  const validOrders = periodOrders.filter(
    (o) => o.status !== 'cancelled' && o.status !== 'returned'
  );
  const validIds = validOrders.map((o) => o.id);

  const allProducts = ctx.db.select({ id: products.id, sku: products.sku }).from(products).all();
  const skuByProductId = new Map(allProducts.map((p) => [p.id, p.sku]));

  const validItems =
    validIds.length > 0
      ? ctx.db
          .select()
          .from(orderItems)
          .where(inArray(orderItems.orderId, validIds))
          .all()
      : [];

  const orderDateById = new Map<number, string>();
  const byDayMap = new Map<
    string,
    {
      date: string;
      label: string;
      orderCount: number;
      quantitySold: number;
      goodsRevenue: number;
      shippingFee: number;
      codTotal: number;
      ckTotal: number;
    }
  >();

  for (const dateStr of enumerateDateRange(startDate, endDate)) {
    byDayMap.set(dateStr, {
      date: dateStr,
      label: formatVnShortDate(dateStr),
      orderCount: 0,
      quantitySold: 0,
      goodsRevenue: 0,
      shippingFee: 0,
      codTotal: 0,
      ckTotal: 0,
    });
  }

  let goodsRevenue = 0;
  let shippingTotal = 0;
  let totalCod = 0;
  let totalCk = 0;
  const byPaymentMethod = {
    COD: { count: 0, amount: 0 },
    CK: { count: 0, amount: 0 },
  };
  const sourceMap = new Map<OrderSource, ReportSourceRow>();

  for (const o of validOrders) {
    goodsRevenue += o.totalAmount;
    shippingTotal += o.actualShippingFee;
    totalCod += o.codAmount;
    totalCk += o.ckAmount;
    byPaymentMethod[o.paymentMethod].count += 1;
    byPaymentMethod[o.paymentMethod].amount +=
      o.paymentMethod === 'COD' ? o.codAmount : o.ckAmount;

    const sourceRow = sourceMap.get(o.source) ?? {
      source: o.source,
      label: ORDER_SOURCE_LABELS[o.source] ?? o.source,
      orderCount: 0,
      quantitySold: 0,
      goodsRevenue: 0,
      codTotal: 0,
      ckTotal: 0,
    };
    sourceRow.orderCount += 1;
    sourceRow.goodsRevenue += o.totalAmount;
    sourceRow.codTotal += o.codAmount;
    sourceRow.ckTotal += o.ckAmount;
    sourceMap.set(o.source, sourceRow);

    const dayStr = getVnDateString(o.createdAt);
    orderDateById.set(o.id, dayStr);
    const bucket = byDayMap.get(dayStr);
    if (bucket) {
      bucket.orderCount += 1;
      bucket.goodsRevenue += o.totalAmount;
      bucket.shippingFee += o.actualShippingFee;
      bucket.codTotal += o.codAmount;
      bucket.ckTotal += o.ckAmount;
    }
  }

  const productAgg = new Map<
    number,
    {
      productId: number;
      sku: string;
      productName: string;
      quantitySold: number;
      revenue: number;
    }
  >();

  let totalQuantitySold = 0;
  for (const item of validItems) {
    totalQuantitySold += item.quantity;
    const dayStr = orderDateById.get(item.orderId);
    if (dayStr) {
      const bucket = byDayMap.get(dayStr);
      if (bucket) {
        bucket.quantitySold += item.quantity;
      }
    }
    const sourceRow =
      dayStr !== undefined
        ? sourceMap.get(validOrders.find((o) => o.id === item.orderId)!.source)
        : undefined;
    if (sourceRow) {
      sourceRow.quantitySold += item.quantity;
    }

    const existing = productAgg.get(item.productId) ?? {
      productId: item.productId,
      sku: skuByProductId.get(item.productId) ?? '-',
      productName: item.productNameSnapshot,
      quantitySold: 0,
      revenue: 0,
    };
    existing.quantitySold += item.quantity;
    existing.revenue += item.lineTotal;
    existing.productName = item.productNameSnapshot;
    productAgg.set(item.productId, existing);
  }

  const byProduct = Array.from(productAgg.values())
    .sort(
      (a, b) =>
        b.quantitySold - a.quantitySold || a.productName.localeCompare(b.productName, 'vi')
    )
    .map((p) => ({
      ...p,
      sharePercent:
        totalQuantitySold > 0
          ? Math.round((p.quantitySold / totalQuantitySold) * 1000) / 10
          : 0,
    }));

  const bySource = Array.from(sourceMap.values()).sort(
    (a, b) => b.orderCount - a.orderCount || a.label.localeCompare(b.label, 'vi')
  );

  return {
    period: query.period,
    startDate,
    endDate,
    paymentMethod: paymentFilter,
    source: sourceFilter,
    orderCount: validOrders.length,
    totalQuantitySold,
    productRevenue: goodsRevenue,
    goodsRevenue,
    shippingTotal,
    totalCod,
    totalCk,
    totalRevenue: goodsRevenue + shippingTotal,
    returnedCount,
    cancelledCount,
    byProduct,
    bySource,
    byPaymentMethod,
    byDay: Array.from(byDayMap.values()),
  };
}

export function getDashboardData(ctx: DbContext, nowMs: number = Date.now()): DashboardDto {
  const todayDate = getVnDateString(nowMs);
  const todayReport = getReport(ctx, { period: 'day', date: todayDate }, nowMs);
  const { items: activeProducts } = listProducts(ctx, { activeOnly: true, sort: 'stock_asc' });
  const outOfStockProducts = activeProducts.filter((p) => p.stockQuantity <= 0);
  const lowStockProducts = activeProducts.filter(
    (p) => p.stockQuantity > 0 && p.stockQuantity <= p.lowStockThreshold
  );
  const recentOrders = listOrders(ctx, { page: 1, pageSize: 5 }).items;

  return {
    todayDate,
    todayOrderCount: todayReport.orderCount,
    todayTotalQuantity: todayReport.totalQuantitySold,
    todayRevenue: todayReport.goodsRevenue,
    todayCod: todayReport.totalCod,
    todayCk: todayReport.totalCk,
    todayReturnedCount: todayReport.returnedCount,
    todayCancelledCount: todayReport.cancelledCount,
    lowStockProducts,
    outOfStockProducts,
    recentOrders,
  };
}
