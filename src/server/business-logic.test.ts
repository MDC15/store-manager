import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { openDatabase, type DbContext } from '../db';
import { initializeDatabase } from '../db/setup';
import { orderItems, orders, products, stockMovements, users } from '../db/schema';
import { formatMoney, parseMoney } from '../lib/format';
import { getWaybillSuggestion, validatePaymentAmounts } from '../lib/order-money';
import { NEW_ORDER_SOURCES } from '../lib/sources';
import type { AuthUser } from './types';
import {
  cancelOrder,
  createOrder,
  getOrderDetail,
  listOrders,
  markWaybillCreated,
  returnOrder,
  updateOrder,
  updateOrderStatus,
  updateWaybill,
} from './services/orders';
import {
  adjustStock,
  deleteOrDeactivateProduct,
  getProductHistory,
  importStock,
  updateProduct,
} from './services/products';
import { getReport } from './services/reports';

function makeTempDb(): { ctx: DbContext; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-test-'));
  const dbPath = path.join(dir, 'test.db');
  const ctx = openDatabase(dbPath);
  initializeDatabase(ctx);
  return { ctx, dir };
}

function getActor(ctx: DbContext, username: string): AuthUser {
  const row = ctx.db.select().from(users).where(eq(users.username, username)).get()!;
  return {
    id: row.id,
    name: row.name,
    username: row.username,
    role: row.role,
    isActive: row.isActive,
  };
}

function getProduct(ctx: DbContext, sku: string) {
  return ctx.db.select().from(products).where(eq(products.sku, sku)).get()!;
}

type OrderExtra = {
  source?: string;
  paymentMethod?: 'COD' | 'CK';
  ckAmount?: number;
  note?: string;
  idempotencyKey?: string;
};

function makeOrder(
  ctx: DbContext,
  actor: AuthUser,
  productId: number,
  quantity: number,
  extra: OrderExtra = {},
  nowMs?: number
) {
  return createOrder(
    ctx,
    {
      customerName: 'An',
      customerPhone: '0912 345 678',
      customerAddress: '123 Lê Lợi',
      source: extra.source ?? 'facebook',
      paymentMethod: extra.paymentMethod ?? 'COD',
      ckAmount: extra.ckAmount,
      note: extra.note ?? '',
      idempotencyKey: extra.idempotencyKey,
      items: [{ productId, quantity }],
    },
    actor,
    nowMs
  );
}

describe('Core inventory, orders, and reports business rules (v2.0)', () => {
  let ctx: DbContext;
  let dir: string;
  let admin: AuthUser;
  let staff: AuthUser;

  beforeEach(() => {
    const tmp = makeTempDb();
    ctx = tmp.ctx;
    dir = tmp.dir;
    admin = getActor(ctx, 'admin');
    staff = getActor(ctx, 'staff');
  });

  afterEach(() => {
    ctx.sqlite.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('1. Core An example: A=10, B=20; 1xA Facebook COD -> A=9, B=20, report +1 order/qty/A/Facebook', () => {
    const prodA = getProduct(ctx, 'A');
    const prodB = getProduct(ctx, 'B');
    expect(prodA.stockQuantity).toBe(10);
    expect(prodB.stockQuantity).toBe(20);

    const fixedNow = Date.parse('2026-12-31T10:00:00.000+07:00');
    const order = makeOrder(ctx, staff, prodA.id, 1, { source: 'facebook' }, fixedNow);

    expect(order.code).toBe('DH20261231-001');
    expect(order.source).toBe('facebook');
    expect(order.customerPhone).toBe('0912345678');
    expect(order.totalAmount).toBe(100000);
    expect(order.actualShippingFee).toBe(0);
    expect(order.codAmount).toBe(100000);
    expect(order.ckAmount).toBe(0);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(9);
    expect(getProduct(ctx, 'B').stockQuantity).toBe(20);

    const report = getReport(ctx, { period: 'day', date: '2026-12-31' }, fixedNow);
    expect(report.orderCount).toBe(1);
    expect(report.totalQuantitySold).toBe(1);
    expect(report.goodsRevenue).toBe(100000);
    expect(report.totalCod).toBe(100000);
    expect(report.totalCk).toBe(0);
    expect(report.byProduct.find((p) => p.productId === prodA.id)?.quantitySold).toBe(1);
    const fb = report.bySource.find((s) => s.source === 'facebook');
    expect(fb?.orderCount).toBe(1);
    expect(fb?.quantitySold).toBe(1);
    expect(fb?.goodsRevenue).toBe(100000);
    expect(report.byPaymentMethod.COD).toEqual({ count: 1, amount: 100000 });
    expect(report.byPaymentMethod.CK).toEqual({ count: 0, amount: 0 });
  });

  it('2. Overselling is rejected and leaves stock & order count unchanged', () => {
    const prodA = getProduct(ctx, 'A');
    expect(() => makeOrder(ctx, staff, prodA.id, 11)).toThrow(/chỉ còn 10, không đủ để bán 11/);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);
    expect(listOrders(ctx).total).toBe(0);
    expect(ctx.db.select().from(stockMovements).all()).toHaveLength(2); // seed imports only
  });

  it('3. Order source is required and only accepts the 6 valid sources for new orders', () => {
    const prodA = getProduct(ctx, 'A');
    expect(() => makeOrder(ctx, staff, prodA.id, 1, { source: '' })).toThrow(/nguồn đơn/);
    expect(() => makeOrder(ctx, staff, prodA.id, 1, { source: 'unknown' })).toThrow(/nguồn đơn/);
    expect(() => makeOrder(ctx, staff, prodA.id, 1, { source: 'invalid' })).toThrow(/nguồn đơn/);

    for (const source of NEW_ORDER_SOURCES) {
      ctx.db.update(products).set({ stockQuantity: 10 }).where(eq(products.id, prodA.id)).run();
      const order = makeOrder(ctx, staff, prodA.id, 1, { source });
      expect(order.source).toBe(source);
    }
  });

  it('4. COD/CK money rules: exactly one matching amount non-zero, CK editable, COD starts at goods total', () => {
    const prodA = getProduct(ctx, 'A');

    const cod = makeOrder(ctx, staff, prodA.id, 1, { paymentMethod: 'COD' });
    expect(cod.codAmount).toBe(100000);
    expect(cod.ckAmount).toBe(0);

    const ckDefault = makeOrder(ctx, staff, prodA.id, 1, { paymentMethod: 'CK' });
    expect(ckDefault.ckAmount).toBe(100000);
    expect(ckDefault.codAmount).toBe(0);

    const ckCustom = makeOrder(ctx, staff, prodA.id, 1, {
      paymentMethod: 'CK',
      ckAmount: 90000,
    });
    expect(ckCustom.ckAmount).toBe(90000);
    expect(ckCustom.codAmount).toBe(0);

    expect(validatePaymentAmounts('COD', 100000, 0)).toBeNull();
    expect(validatePaymentAmounts('CK', 0, 100000)).toBeNull();
    expect(validatePaymentAmounts('COD', 0, 100000)).not.toBeNull();
    expect(validatePaymentAmounts('COD', 100000, 100000)).not.toBeNull();
    expect(validatePaymentAmounts('CK', 100000, 0)).not.toBeNull();
    expect(validatePaymentAmounts('CK', 0, 0)).not.toBeNull();
  });

  it('5. Actual shipping fee suggestion: COD defaults to goods+fee until edited; CK keeps current CK and shows suggestion', () => {
    const prodA = getProduct(ctx, 'A');
    const suggestion = getWaybillSuggestion({
      paymentMethod: 'COD',
      totalAmount: 100000,
      actualShippingFee: 25000,
    });
    expect(suggestion.grandTotal).toBe(125000);
    expect(suggestion.suggestedCod).toBe(125000);

    const cod = makeOrder(ctx, staff, prodA.id, 1, { paymentMethod: 'COD' });
    const wb = markWaybillCreated(
      ctx,
      cod.id,
      { trackingCode: 'GHN-001', actualShippingFee: 25000 },
      staff
    );
    expect(wb.actualShippingFee).toBe(25000);
    expect(wb.grandTotal).toBe(125000);
    expect(wb.codAmount).toBe(125000);
    expect(wb.ckAmount).toBe(0);
    expect(wb.status).toBe('waybill_created');

    const cod2 = makeOrder(ctx, staff, prodA.id, 1, { paymentMethod: 'COD' });
    const wbManual = markWaybillCreated(
      ctx,
      cod2.id,
      { trackingCode: 'GHN-002', actualShippingFee: 25000, codAmount: 100000 },
      staff
    );
    expect(wbManual.codAmount).toBe(100000);
    expect(wbManual.grandTotal).toBe(125000);
    expect(wbManual.ckAmount).toBe(0);

    const ck = makeOrder(ctx, staff, prodA.id, 1, {
      paymentMethod: 'CK',
      ckAmount: 100000,
    });
    const ckSuggestion = getWaybillSuggestion({
      paymentMethod: 'CK',
      totalAmount: ck.totalAmount,
      actualShippingFee: 25000,
      currentCkAmount: ck.ckAmount,
    });
    expect(ckSuggestion.currentCk).toBe(100000);
    expect(ckSuggestion.suggestedCk).toBe(125000);

    // Never auto-overwrite what the customer transferred: server keeps current CK when not provided.
    const ckWb = markWaybillCreated(
      ctx,
      ck.id,
      { trackingCode: 'GHN-003', actualShippingFee: 25000 },
      staff
    );
    expect(ckWb.ckAmount).toBe(100000);
    expect(ckWb.codAmount).toBe(0);
    expect(ckWb.grandTotal).toBe(125000);
    expect(ckWb.actualShippingFee).toBe(25000);

    // Editing shipping fee later still leaves CK untouched unless explicitly supplied.
    const edited = updateWaybill(
      ctx,
      ck.id,
      { trackingCode: 'GHN-003', actualShippingFee: 30000 },
      staff
    );
    expect(edited.ckAmount).toBe(100000);
    expect(edited.actualShippingFee).toBe(30000);
  });

  it('6. Legal and illegal status transitions enforced on server, every transition logged', () => {
    const prodA = getProduct(ctx, 'A');
    const order = makeOrder(ctx, staff, prodA.id, 1);
    expect(order.status).toBe('new');

    expect(() => updateOrderStatus(ctx, order.id, 'delivering', '', staff)).toThrow();
    expect(() => updateOrderStatus(ctx, order.id, 'waybill_created', '', staff)).toThrow();
    expect(() => updateOrderStatus(ctx, order.id, 'delivered', '', staff)).toThrow();

    markWaybillCreated(
      ctx,
      order.id,
      { trackingCode: 'SPX-100', actualShippingFee: 20000 },
      staff
    );
    updateOrderStatus(ctx, order.id, 'handed_to_carrier', '', staff);
    expect(() => cancelOrder(ctx, order.id, 'Hủy trễ', staff)).toThrow();

    updateOrderStatus(ctx, order.id, 'delivering', '', staff);
    updateOrderStatus(ctx, order.id, 'delivered', '', staff);
    const delivered = getOrderDetail(ctx, order.id);
    expect(delivered.status).toBe('delivered');
    expect(delivered.deliveredAt).not.toBeNull();
    expect(delivered.paymentStatus).toBe('unpaid');
    expect(delivered.statusLogs.map((l) => l.toStatus)).toEqual([
      'delivered',
      'delivering',
      'handed_to_carrier',
      'waybill_created',
      'new',
    ]);

    expect(() => updateOrderStatus(ctx, order.id, 'delivering', '', staff)).toThrow();
    returnOrder(ctx, order.id, 'Khách đổi trả', staff);
    expect(() => updateOrderStatus(ctx, order.id, 'delivered', '', staff)).toThrow();
    expect(() => cancelOrder(ctx, order.id, 'Hủy sau hoàn', staff)).toThrow();
    expect(() => returnOrder(ctx, order.id, 'Hoàn lần 2', staff)).toThrow();
  });

  it('7. Returned and cancelled restore stock exactly once with logs and are excluded from sales', () => {
    const prodA = getProduct(ctx, 'A');
    const fixedNow = Date.parse('2026-12-31T12:00:00.000+07:00');

    const cancelled = makeOrder(ctx, staff, prodA.id, 4, {}, fixedNow);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(6);
    cancelOrder(ctx, cancelled.id, 'Khách đổi ý', staff, fixedNow + 1000);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);
    expect(() => cancelOrder(ctx, cancelled.id, 'Hủy lần 2', staff)).toThrow();
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);

    const order = makeOrder(ctx, staff, prodA.id, 3, {}, fixedNow);
    markWaybillCreated(
      ctx,
      order.id,
      { trackingCode: 'VTP-555', actualShippingFee: 20000 },
      staff,
      fixedNow + 100
    );
    updateOrderStatus(ctx, order.id, 'handed_to_carrier', '', staff, fixedNow + 200);
    updateOrderStatus(ctx, order.id, 'delivering', '', staff, fixedNow + 300);
    const returned = returnOrder(ctx, order.id, 'Khách boom hàng', staff, fixedNow + 400);
    expect(returned.status).toBe('returned');
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);
    const movements = ctx.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.orderId, order.id))
      .all();
    expect(movements.some((m) => m.type === 'order_return' && m.quantityChange === 3)).toBe(true);
    expect(() => returnOrder(ctx, order.id, 'Hoàn lần 2', staff)).toThrow();
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);

    const report = getReport(ctx, { period: 'day', date: '2026-12-31' }, fixedNow);
    expect(report.orderCount).toBe(0);
    expect(report.totalQuantitySold).toBe(0);
    expect(report.goodsRevenue).toBe(0);
    expect(report.returnedCount).toBe(1);
    expect(report.cancelledCount).toBe(1);
  });

  it('8. Filters combine status + payment method + source + search, with footer totals', () => {
    const prodA = getProduct(ctx, 'A');
    const o1 = makeOrder(ctx, staff, prodA.id, 1, {
      paymentMethod: 'COD',
      source: 'facebook',
    });
    const o2 = makeOrder(ctx, staff, prodA.id, 1, {
      paymentMethod: 'COD',
      source: 'zalo',
    });
    const o3 = makeOrder(ctx, staff, prodA.id, 1, {
      paymentMethod: 'CK',
      source: 'facebook',
    });

    markWaybillCreated(
      ctx,
      o2.id,
      { trackingCode: 'TRACK-COD-99', actualShippingFee: 20000 },
      staff
    );
    updateOrderStatus(ctx, o2.id, 'handed_to_carrier', '', staff);
    updateOrderStatus(ctx, o2.id, 'delivering', '', staff);

    markWaybillCreated(
      ctx,
      o3.id,
      { trackingCode: 'TRACK-CK-88', actualShippingFee: 20000 },
      staff
    );
    updateOrderStatus(ctx, o3.id, 'handed_to_carrier', '', staff);
    updateOrderStatus(ctx, o3.id, 'delivering', '', staff);

    const combined = listOrders(ctx, {
      status: 'delivering',
      paymentMethod: 'COD',
      source: 'zalo',
    });
    expect(combined.total).toBe(1);
    expect(combined.items[0].id).toBe(o2.id);
    expect(combined.summary.actualShippingFee).toBe(20000);
    expect(combined.summary.codAmount).toBe(120000);
    expect(combined.summary.ckAmount).toBe(0);
    expect(combined.statusCounts.all).toBe(1);

    // Source filter only: facebook has o1 (new COD) and o3 (delivering CK)
    const fbOnly = listOrders(ctx, { source: 'facebook' });
    expect(fbOnly.total).toBe(2);
    expect(fbOnly.summary.totalAmount).toBe(200000);
    expect(fbOnly.summary.codAmount).toBe(100000);
    expect(fbOnly.summary.ckAmount).toBe(100000);

    const searchByTracking = listOrders(ctx, { search: 'track-ck-88' });
    expect(searchByTracking.total).toBe(1);
    expect(searchByTracking.items[0].id).toBe(o3.id);

    // Pagination and status counts respect active filters
    const codOnly = listOrders(ctx, { paymentMethod: 'COD' });
    expect(codOnly.total).toBe(2);
    expect(codOnly.statusCounts.all).toBe(2);
    expect(codOnly.statusCounts.new).toBe(1);
    expect(codOnly.statusCounts.delivering).toBe(1);
    expect(codOnly.statusCounts.cancelled).toBe(0);

    void o1;
  });

  it('9. Reports by source and COD/CK split, day/week/month/custom, Asia/Ho_Chi_Minh', () => {
    const prodA = getProduct(ctx, 'A');
    const prodB = getProduct(ctx, 'B');
    const tPrevSun = Date.parse('2026-12-27T23:30:00.000+07:00');
    const tMon = Date.parse('2026-12-28T00:30:00.000+07:00');
    const tWed = Date.parse('2026-12-30T15:00:00.000+07:00');

    const prev = createOrder(
      ctx,
      {
        customerName: 'K1',
        customerPhone: '0944444441',
        customerAddress: 'HN',
        source: 'threads',
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff,
      tPrevSun
    );
    const mon = createOrder(
      ctx,
      {
        customerName: 'K2',
        customerPhone: '0944444442',
        customerAddress: 'HCM',
        source: 'facebook',
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 2 }],
      },
      staff,
      tMon
    );
    const wed = createOrder(
      ctx,
      {
        customerName: 'K3',
        customerPhone: '0944444443',
        customerAddress: 'ĐN',
        source: 'facebook',
        paymentMethod: 'CK',
        ckAmount: 150000,
        note: '',
        items: [{ productId: prodB.id, quantity: 1 }],
      },
      staff,
      tWed
    );
    markWaybillCreated(
      ctx,
      wed.id,
      { trackingCode: 'CK-WED-1', actualShippingFee: 30000 },
      staff,
      tWed + 1000
    );

    const dayReport = getReport(ctx, { period: 'day', date: '2026-12-28' }, tWed);
    expect(dayReport.orderCount).toBe(1);
    expect(dayReport.totalQuantitySold).toBe(2);
    expect(dayReport.goodsRevenue).toBe(200000);
    expect(dayReport.totalCod).toBe(200000);

    const weekReport = getReport(ctx, { period: 'week', date: '2026-12-30' }, tWed);
    expect(weekReport.startDate).toBe('2026-12-28');
    expect(weekReport.endDate).toBe('2027-01-03');
    expect(weekReport.orderCount).toBe(2);
    expect(weekReport.totalQuantitySold).toBe(3);
    expect(weekReport.goodsRevenue).toBe(350000);
    expect(weekReport.shippingTotal).toBe(30000);
    expect(weekReport.totalCod).toBe(200000);
    expect(weekReport.totalCk).toBe(150000);
    expect(weekReport.byPaymentMethod.COD).toEqual({ count: 1, amount: 200000 });
    expect(weekReport.byPaymentMethod.CK).toEqual({ count: 1, amount: 150000 });
    expect(weekReport.bySource.find((s) => s.source === 'facebook')?.orderCount).toBe(2);
    expect(weekReport.bySource.find((s) => s.source === 'facebook')?.quantitySold).toBe(3);
    expect(weekReport.bySource.find((s) => s.source === 'threads')).toBeUndefined();

    const monthReport = getReport(ctx, { period: 'month', date: '2026-12-15' }, tWed);
    expect(monthReport.startDate).toBe('2026-12-01');
    expect(monthReport.endDate).toBe('2026-12-31');
    expect(monthReport.orderCount).toBe(3);
    expect(monthReport.totalQuantitySold).toBe(4);
    expect(monthReport.goodsRevenue).toBe(450000);
    expect(monthReport.bySource.find((s) => s.source === 'threads')?.orderCount).toBe(1);
    expect(monthReport.bySource.find((s) => s.source === 'facebook')?.orderCount).toBe(2);

    const customReport = getReport(
      ctx,
      { period: 'custom', from: '2026-12-27', to: '2026-12-28' },
      tWed
    );
    expect(customReport.orderCount).toBe(2);
    expect(customReport.totalQuantitySold).toBe(3);

    const sourceFiltered = getReport(
      ctx,
      { period: 'month', date: '2026-12-15', source: 'threads' },
      tWed
    );
    expect(sourceFiltered.orderCount).toBe(1);
    expect(sourceFiltered.totalCod).toBe(100000);
    expect(sourceFiltered.totalCk).toBe(0);

    const ckOnly = getReport(
      ctx,
      { period: 'month', date: '2026-12-15', paymentMethod: 'CK' },
      tWed
    );
    expect(ckOnly.orderCount).toBe(1);
    expect(ckOnly.totalCk).toBe(150000);
    expect(ckOnly.totalCod).toBe(0);
    void prev;
    void mon;
  });

  it('10. Price changes never affect old orders; editing only allowed in new; RBAC; idempotency', () => {
    const prodA = getProduct(ctx, 'A');
    const fixedNow = Date.parse('2026-12-31T09:00:00.000+07:00');
    const order = makeOrder(ctx, staff, prodA.id, 1, { idempotencyKey: 'dup-key-123' }, fixedNow);
    const duplicate = makeOrder(
      ctx,
      staff,
      prodA.id,
      1,
      { idempotencyKey: 'dup-key-123' },
      fixedNow
    );
    expect(duplicate.id).toBe(order.id);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(9);

    const edited = updateOrder(
      ctx,
      order.id,
      {
        customerName: 'An',
        customerPhone: '0912345678',
        customerAddress: '123 Lê Lợi',
        source: 'facebook',
        paymentMethod: 'CK',
        ckAmount: 95000,
        note: 'Đổi sang CK',
        items: [{ productId: prodA.id, quantity: 2 }],
      },
      staff
    );
    expect(edited.totalAmount).toBe(200000);
    expect(edited.ckAmount).toBe(95000);
    expect(edited.codAmount).toBe(0);

    updateProduct(
      ctx,
      prodA.id,
      {
        sku: 'A',
        name: 'Sản phẩm A mới',
        price: 250000,
        lowStockThreshold: 5,
        note: '',
        isActive: true,
      },
      admin
    );
    const reloaded = getOrderDetail(ctx, order.id);
    expect(reloaded.totalAmount).toBe(200000);
    expect(reloaded.items[0].unitPriceSnapshot).toBe(100000);
    expect(reloaded.items[0].productNameSnapshot).toBe('Sản phẩm A');

    // Staff cannot change prices, adjust/import stock, or manage products/users
    expect(() =>
      updateProduct(
        ctx,
        prodA.id,
        {
          sku: 'A',
          name: 'X',
          price: 1,
          lowStockThreshold: 5,
          note: '',
          isActive: true,
        },
        staff
      )
    ).toThrow(/quản trị/);
    expect(() =>
      adjustStock(ctx, prodA.id, { mode: 'set', value: 50, reason: 'Kiểm kê' }, staff)
    ).toThrow(/quản trị/);
    expect(() =>
      importStock(ctx, prodA.id, { quantity: 5, note: 'Nhập' }, staff)
    ).toThrow(/quản trị/);
    const imported = importStock(ctx, prodA.id, { quantity: 5, note: 'Nhập lô mới' }, admin);
    expect(imported.stockQuantity).toBe(13);
    const history = getProductHistory(ctx, prodA.id);
    expect(history.movements[0].type).toBe('import');
    expect(history.movements[0].quantityChange).toBe(5);

    // Editing locked once waybill created
    const lockedOrder = makeOrder(ctx, staff, prodA.id, 1);
    markWaybillCreated(
      ctx,
      lockedOrder.id,
      { trackingCode: 'LOCK-1', actualShippingFee: 20000 },
      staff
    );
    expect(() =>
      updateOrder(
        ctx,
        lockedOrder.id,
        {
          customerName: 'An',
          customerPhone: '0912345678',
          customerAddress: '123 Lê Lợi',
          source: 'facebook',
          paymentMethod: 'COD',
          note: '',
          items: [{ productId: prodA.id, quantity: 2 }],
        },
        staff
      )
    ).toThrow(/trạng thái Mới/);

    const delResult = deleteOrDeactivateProduct(ctx, prodA.id, admin);
    expect(delResult.action).toBe('deactivated');
    expect(getProduct(ctx, 'A').isActive).toBe(false);
  });
});

describe('v2.0 formatting and migration', () => {
  it('Money formatting and parsing are consistent', () => {
    expect(formatMoney(0)).toBe('0đ');
    expect(formatMoney(1000)).toBe('1.000đ');
    expect(formatMoney(150000)).toBe('150.000đ');
    expect(formatMoney(1000000)).toBe('1.000.000đ');
    expect(parseMoney('1.000.000đ')).toBe(1000000);
    expect(parseMoney('150.000 đ')).toBe(150000);
    expect(parseMoney('')).toBe(0);
    expect(parseMoney('abc')).toBe(0);
    expect(parseMoney('1.000.000')).toBe(1000000);
  });

  it('Migrates legacy v1 database safely, preserves data, backs up before migration, and is idempotent', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-mig-'));
    try {
      const sourceDbPath = path.join(tmpDir, 'old.db');
      const backupPath = path.join(tmpDir, 'old.backup.db');
      const oldCtx = openDatabase(sourceDbPath);

      oldCtx.sqlite.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE products (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          sku TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          price INTEGER NOT NULL CHECK (price >= 0),
          stock_quantity INTEGER NOT NULL CHECK (stock_quantity >= 0),
          low_stock_threshold INTEGER NOT NULL DEFAULT 5,
          note TEXT NOT NULL DEFAULT '',
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT NOT NULL UNIQUE,
          customer_name TEXT NOT NULL,
          customer_phone TEXT NOT NULL,
          customer_address TEXT NOT NULL,
          total_amount INTEGER NOT NULL CHECK (total_amount >= 0),
          shipping_fee INTEGER NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
          grand_total INTEGER NOT NULL CHECK (grand_total >= 0),
          payment_method TEXT NOT NULL CHECK (payment_method IN ('COD', 'CK')),
          payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
          status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'shipping', 'completed', 'cancelled')),
          cancel_reason TEXT,
          note TEXT NOT NULL DEFAULT '',
          idempotency_key TEXT UNIQUE,
          created_by INTEGER NOT NULL REFERENCES users(id),
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE order_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
          product_id INTEGER NOT NULL REFERENCES products(id),
          product_name_snapshot TEXT NOT NULL,
          unit_price_snapshot INTEGER NOT NULL,
          quantity INTEGER NOT NULL,
          line_total INTEGER NOT NULL
        );
        CREATE TABLE stock_movements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id INTEGER NOT NULL REFERENCES products(id),
          type TEXT NOT NULL CHECK (type IN ('initial', 'import', 'order_sale', 'order_edit', 'cancel_return', 'adjustment')),
          quantity_change INTEGER NOT NULL,
          stock_after INTEGER NOT NULL,
          order_id INTEGER REFERENCES orders(id),
          reason TEXT NOT NULL DEFAULT '',
          created_by INTEGER NOT NULL REFERENCES users(id),
          created_at INTEGER NOT NULL
        );
        INSERT INTO users (name, username, password_hash, role, is_active, created_at, updated_at)
        VALUES ('Admin', 'admin', 'hash', 'admin', 1, 1000, 1000);
        INSERT INTO products (sku, name, price, stock_quantity, created_at, updated_at)
        VALUES ('A', 'SP A', 100000, 10, 1000, 1000);
        INSERT INTO orders (code, customer_name, customer_phone, customer_address, total_amount, shipping_fee, grand_total, payment_method, payment_status, status, note, created_by, created_at, updated_at)
        VALUES
          ('DH-OLD-1', 'An', '0900000001', 'HN', 100000, 19000, 119000, 'COD', 'unpaid', 'shipping', '', 1, 1000, 1000),
          ('DH-OLD-2', 'Bình', '0900000002', 'HCM', 200000, 0, 200000, 'CK', 'paid', 'completed', '', 1, 2000, 2000),
          ('DH-OLD-3', 'Chi', '0900000003', 'ĐN', 100000, 0, 100000, 'COD', 'unpaid', 'new', '', 1, 3000, 3000),
          ('DH-OLD-4', 'Dũng', '0900000004', 'HU', 300000, 10000, 310000, 'CK', 'paid', 'shipping', '', 1, 4000, 4000);
        INSERT INTO order_items (order_id, product_id, product_name_snapshot, unit_price_snapshot, quantity, line_total)
        VALUES (1, 1, 'SP A', 100000, 1, 100000);
        INSERT INTO stock_movements (product_id, type, quantity_change, stock_after, reason, created_by, created_at)
        VALUES (1, 'initial', 10, 10, 'init', 1, 1000), (1, 'order_sale', -1, 9, 'sale', 1, 1000);
      `);
      oldCtx.sqlite.close();

      fs.copyFileSync(sourceDbPath, backupPath);
      const backupBefore = fs.readFileSync(backupPath);

      const ctx = openDatabase(sourceDbPath);
      try {
        initializeDatabase(ctx);
        initializeDatabase(ctx); // idempotency

        const migrated = ctx.db.select().from(orders).all();
        expect(migrated).toHaveLength(4);

        const r1 = migrated.find((r) => r.code === 'DH-OLD-1')!;
        expect(r1.status).toBe('delivering');
        expect(r1.actualShippingFee).toBe(19000);
        expect(r1.codAmount).toBe(119000);
        expect(r1.ckAmount).toBe(0);
        expect(r1.source).toBe('unknown');

        const r2 = migrated.find((r) => r.code === 'DH-OLD-2')!;
        expect(r2.status).toBe('delivered');
        expect(r2.codAmount).toBe(0);
        expect(r2.ckAmount).toBe(200000);
        expect(r2.source).toBe('unknown');

        const r3 = migrated.find((r) => r.code === 'DH-OLD-3')!;
        expect(r3.status).toBe('new');
        expect(r3.codAmount).toBe(100000);
        expect(r3.ckAmount).toBe(0);

        const r4 = migrated.find((r) => r.code === 'DH-OLD-4')!;
        expect(r4.status).toBe('delivering');
        expect(r4.ckAmount).toBe(310000);
        expect(r4.actualShippingFee).toBe(10000);
        expect(r4.source).toBe('unknown');

        // Old order items preserved
        const items = ctx.db.select().from(orderItems).all();
        expect(items).toHaveLength(1);

        // Legacy stock movement type normalized
        const mv = ctx.db.select().from(stockMovements).all();
        expect(mv.map((m) => m.type).sort()).toEqual(['import', 'sale']);

        // Foreign key integrity clean
        expect(ctx.sqlite.pragma('foreign_key_check')).toHaveLength(0);

        // Migration of a v1.1 database (shipping_fee, cod_amount, new statuses, no source/ck_amount)
        const v11Path = path.join(tmpDir, 'v11.db');
        const v11 = openDatabase(v11Path);
        v11.sqlite.exec(`
          CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'staff', is_active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
          CREATE TABLE products (id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, price INTEGER NOT NULL, stock_quantity INTEGER NOT NULL, low_stock_threshold INTEGER NOT NULL DEFAULT 5, note TEXT NOT NULL DEFAULT '', is_active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
          CREATE TABLE orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, customer_name TEXT NOT NULL, customer_phone TEXT NOT NULL, customer_address TEXT NOT NULL,
            total_amount INTEGER NOT NULL, shipping_fee INTEGER NOT NULL DEFAULT 0, grand_total INTEGER NOT NULL, cod_amount INTEGER NOT NULL DEFAULT 0, tracking_code TEXT,
            payment_method TEXT NOT NULL, payment_status TEXT NOT NULL DEFAULT 'unpaid',
            status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','waybill_created','handed_to_carrier','delivering','delivered','returned','cancelled')),
            cancel_reason TEXT, note TEXT NOT NULL DEFAULT '', idempotency_key TEXT UNIQUE, waybill_created_at INTEGER, delivered_at INTEGER, returned_at INTEGER,
            created_by INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
          );
          CREATE TABLE stock_movements (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL, type TEXT NOT NULL CHECK (type IN ('import','sale','cancel_return','order_return','adjust')), quantity_change INTEGER NOT NULL, stock_after INTEGER NOT NULL, order_id INTEGER, reason TEXT NOT NULL DEFAULT '', created_by INTEGER NOT NULL, created_at INTEGER NOT NULL);
          INSERT INTO users (name, username, password_hash, role, is_active, created_at, updated_at) VALUES ('Admin','admin','hash','admin',1,1,1);
          INSERT INTO orders (code, customer_name, customer_phone, customer_address, total_amount, shipping_fee, grand_total, cod_amount, payment_method, payment_status, status, created_by, created_at, updated_at)
          VALUES ('V11-COD','C1','0900000010','A',100000,25000,125000,125000,'COD','unpaid','delivering',1,100,100),
                 ('V11-CK','C2','0900000011','B',200000,15000,215000,0,'CK','paid','delivered',1,200,200);
        `);
        initializeDatabase(v11);
        initializeDatabase(v11);
        const v11Rows = v11.db.select().from(orders).all();
        const codRow = v11Rows.find((r) => r.code === 'V11-COD')!;
        expect(codRow.actualShippingFee).toBe(25000);
        expect(codRow.codAmount).toBe(125000);
        expect(codRow.ckAmount).toBe(0);
        expect(codRow.source).toBe('unknown');
        const ckRow = v11Rows.find((r) => r.code === 'V11-CK')!;
        expect(ckRow.actualShippingFee).toBe(15000);
        expect(ckRow.codAmount).toBe(0);
        expect(ckRow.ckAmount).toBe(215000);
        expect(ckRow.source).toBe('unknown');
        expect(v11.sqlite.pragma('foreign_key_check')).toHaveLength(0);
        v11.sqlite.close();

        // Backup file remains untouched
        expect(fs.readFileSync(backupPath).equals(backupBefore)).toBe(true);
      } finally {
        ctx.sqlite.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
