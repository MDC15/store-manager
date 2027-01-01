import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { openDatabase, type DbContext } from '../db';
import { initializeDatabase } from '../db/setup';
import { orders, products, stockMovements, users } from '../db/schema';
import { formatMoney, parseMoney } from '../lib/format';
import type { AuthUser } from './types';
import {
  cancelOrder,
  createOrder,
  getOrderDetail,
  listOrders,
  lookupCustomerByPhone,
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

describe('Core inventory, orders, and reports business rules', () => {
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

  it('1. An example: A=10, B=20, order 1xA COD -> A=9, B=20, total=100000, report +1', () => {
    const prodA = getProduct(ctx, 'A');
    const prodB = getProduct(ctx, 'B');
    expect(prodA.stockQuantity).toBe(10);
    expect(prodB.stockQuantity).toBe(20);

    const fixedNow = Date.parse('2026-12-31T10:00:00.000+07:00');
    const order = createOrder(
      ctx,
      {
        customerName: 'An',
        customerPhone: '0912 345 678',
        customerAddress: '123 Lê Lợi',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff,
      fixedNow
    );

    expect(order.code).toBe('DH20261231-001');
    expect(order.customerPhone).toBe('0912345678');
    expect(order.totalAmount).toBe(prodA.price);
    expect(order.grandTotal).toBe(100000);
    expect(order.codAmount).toBe(100000);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(9);
    expect(getProduct(ctx, 'B').stockQuantity).toBe(20);

    const report = getReport(ctx, { period: 'day', date: '2026-12-31' }, fixedNow);
    expect(report.orderCount).toBe(1);
    expect(report.totalQuantitySold).toBe(1);
    expect(report.totalRevenue).toBe(100000);
    expect(report.byProduct[0].productId).toBe(prodA.id);
    expect(report.byProduct[0].quantitySold).toBe(1);
    expect(report.byPaymentMethod.COD).toEqual({ count: 1, amount: 100000 });
    expect(report.byPaymentMethod.CK).toEqual({ count: 0, amount: 0 });
  });

  it('2. Ordering more than stock is rejected and leaves stock & order count unchanged', () => {
    const prodA = getProduct(ctx, 'A');
    expect(() =>
      createOrder(
        ctx,
        {
          customerName: 'Bình',
          customerPhone: '0987654321',
          customerAddress: '45 Hai Bà Trưng',
          shippingFee: 0,
          paymentMethod: 'CK',
          note: '',
          items: [{ productId: prodA.id, quantity: 11 }],
        },
        staff
      )
    ).toThrow(/chỉ còn 10, không đủ để bán 11/);

    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);
    expect(listOrders(ctx).total).toBe(0);
  });

  it('3. Multi-product order 2xA + 3xB deducts both stocks and computes totals on server', () => {
    const prodA = getProduct(ctx, 'A');
    const prodB = getProduct(ctx, 'B');
    const order = createOrder(
      ctx,
      {
        customerName: 'Chi',
        customerPhone: '0901234567',
        customerAddress: '78 Nguyễn Huệ',
        shippingFee: 25000,
        paymentMethod: 'CK',
        note: 'Giao giờ hành chính',
        items: [
          { productId: prodA.id, quantity: 2 },
          { productId: prodB.id, quantity: 3 },
        ],
      },
      staff
    );

    expect(order.totalAmount).toBe(2 * 100000 + 3 * 150000);
    expect(order.grandTotal).toBe(650000 + 25000);
    expect(order.codAmount).toBe(0);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(8);
    expect(getProduct(ctx, 'B').stockQuantity).toBe(17);
  });

  it('4. Cancelling an order restores stock and excludes it from report (counts separately)', () => {
    const prodA = getProduct(ctx, 'A');
    const fixedNow = Date.parse('2026-12-31T14:00:00.000+07:00');
    const order = createOrder(
      ctx,
      {
        customerName: 'Dũng',
        customerPhone: '0911111111',
        customerAddress: '12 Trần Phú',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 4 }],
      },
      staff,
      fixedNow
    );
    expect(getProduct(ctx, 'A').stockQuantity).toBe(6);

    const cancelled = cancelOrder(ctx, order.id, 'Khách đổi ý', staff, fixedNow + 1000);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('Khách đổi ý');
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);

    const report = getReport(ctx, { period: 'day', date: '2026-12-31' }, fixedNow);
    expect(report.orderCount).toBe(0);
    expect(report.totalQuantitySold).toBe(0);
    expect(report.totalRevenue).toBe(0);
    expect(report.cancelledCount).toBe(1);

    // Cannot cancel again
    expect(() => cancelOrder(ctx, order.id, 'Hủy lần 2', staff)).toThrow();
  });

  it('5. Editing order 1xA -> 3xA deducts 2 more; exceeding stock rejects & preserves original', () => {
    const prodA = getProduct(ctx, 'A');
    const order = createOrder(
      ctx,
      {
        customerName: 'Em',
        customerPhone: '0922222222',
        customerAddress: '99 Điện Biên Phủ',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );
    expect(getProduct(ctx, 'A').stockQuantity).toBe(9);

    const edited = updateOrder(
      ctx,
      order.id,
      {
        customerName: 'Em',
        customerPhone: '0922222222',
        customerAddress: '99 Điện Biên Phủ',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: 'Tăng số lượng',
        items: [{ productId: prodA.id, quantity: 3 }],
      },
      staff
    );
    expect(edited.totalAmount).toBe(300000);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(7);

    expect(() =>
      updateOrder(
        ctx,
        order.id,
        {
          customerName: 'Em',
          customerPhone: '0922222222',
          customerAddress: '99 Điện Biên Phủ',
          shippingFee: 0,
          paymentMethod: 'COD',
          note: '',
          items: [{ productId: prodA.id, quantity: 15 }],
        },
        staff
      )
    ).toThrow(/chỉ còn 7, không đủ để tăng thêm 12/);

    expect(getProduct(ctx, 'A').stockQuantity).toBe(7);
    expect(getOrderDetail(ctx, order.id).items[0].quantity).toBe(3);
  });

  it('6. Importing stock increases quantity and writes a stock_movements row', () => {
    const prodA = getProduct(ctx, 'A');
    const updated = importStock(
      ctx,
      prodA.id,
      { quantity: 15, note: 'Nhập lô mới' },
      staff
    );
    expect(updated.stockQuantity).toBe(25);

    const history = getProductHistory(ctx, prodA.id);
    expect(history.movements[0].type).toBe('import');
    expect(history.movements[0].quantityChange).toBe(15);
    expect(history.movements[0].stockAfter).toBe(25);
    expect(history.movements[0].reason).toBe('Nhập lô mới');
  });

  it('7. Changing product price after an order never changes old order total or report revenue', () => {
    const prodA = getProduct(ctx, 'A');
    const fixedNow = Date.parse('2026-12-31T09:00:00.000+07:00');
    const order = createOrder(
      ctx,
      {
        customerName: 'Giang',
        customerPhone: '0933333333',
        customerAddress: '10 Lý Thường Kiệt',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 2 }],
      },
      staff,
      fixedNow
    );
    expect(order.totalAmount).toBe(200000);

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

    const report = getReport(ctx, { period: 'day', date: '2026-12-31' }, fixedNow);
    expect(report.totalRevenue).toBe(200000);
    expect(report.byProduct[0].productName).toBe('Sản phẩm A');
  });

  it('8. Reports for day, week (Mon-Sun), month, and custom range return exact totals & COD/CK split', () => {
    const prodA = getProduct(ctx, 'A');
    const prodB = getProduct(ctx, 'B');

    const tMon = Date.parse('2026-12-28T00:30:00.000+07:00');
    const tWed = Date.parse('2026-12-30T15:00:00.000+07:00');
    const tPrevSun = Date.parse('2026-12-27T23:30:00.000+07:00');

    createOrder(
      ctx,
      {
        customerName: 'K1',
        customerPhone: '0944444441',
        customerAddress: 'HN',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff,
      tPrevSun
    );
    createOrder(
      ctx,
      {
        customerName: 'K2',
        customerPhone: '0944444442',
        customerAddress: 'HCM',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 2 }],
      },
      staff,
      tMon
    );
    createOrder(
      ctx,
      {
        customerName: 'K3',
        customerPhone: '0944444443',
        customerAddress: 'ĐN',
        shippingFee: 30000,
        paymentMethod: 'CK',
        note: '',
        items: [{ productId: prodB.id, quantity: 1 }],
      },
      staff,
      tWed
    );

    const dayReport = getReport(ctx, { period: 'day', date: '2026-12-28' }, tWed);
    expect(dayReport.orderCount).toBe(1);
    expect(dayReport.totalQuantitySold).toBe(2);
    expect(dayReport.totalRevenue).toBe(200000);

    const weekReport = getReport(ctx, { period: 'week', date: '2026-12-30' }, tWed);
    expect(weekReport.startDate).toBe('2026-12-28');
    expect(weekReport.endDate).toBe('2027-01-03');
    expect(weekReport.orderCount).toBe(2);
    expect(weekReport.totalQuantitySold).toBe(3);
    expect(weekReport.byPaymentMethod.COD).toEqual({ count: 1, amount: 200000 });
    expect(weekReport.byPaymentMethod.CK).toEqual({ count: 1, amount: 180000 });

    const monthReport = getReport(ctx, { period: 'month', date: '2026-12-15' }, tWed);
    expect(monthReport.startDate).toBe('2026-12-01');
    expect(monthReport.endDate).toBe('2026-12-31');
    expect(monthReport.orderCount).toBe(3);
    expect(monthReport.totalQuantitySold).toBe(4);
    expect(monthReport.totalRevenue).toBe(100000 + 200000 + 180000);

    const customReport = getReport(
      ctx,
      { period: 'custom', from: '2026-12-27', to: '2026-12-28' },
      tWed
    );
    expect(customReport.orderCount).toBe(2);
    expect(customReport.totalQuantitySold).toBe(3);

    // Report paymentMethod filter
    const codOnly = getReport(
      ctx,
      { period: 'month', date: '2026-12-15', paymentMethod: 'COD' },
      tWed
    );
    expect(codOnly.orderCount).toBe(2);
    expect(codOnly.totalRevenue).toBe(300000);
  });

  it('Extra invariants: idempotency, staff RBAC, soft delete, phone lookup', () => {
    const prodA = getProduct(ctx, 'A');

    const o1 = createOrder(
      ctx,
      {
        customerName: 'Lan',
        customerPhone: '0955555555',
        customerAddress: 'Q1',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        idempotencyKey: 'dup-key-123',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );
    const o2 = createOrder(
      ctx,
      {
        customerName: 'Lan',
        customerPhone: '0955555555',
        customerAddress: 'Q1',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        idempotencyKey: 'dup-key-123',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );
    expect(o1.id).toBe(o2.id);
    expect(getProduct(ctx, 'A').stockQuantity).toBe(9);

    const found = lookupCustomerByPhone(ctx, '0955 555 555');
    expect(found?.customerName).toBe('Lan');
    expect(found?.customerAddress).toBe('Q1');

    // Staff cannot change price or adjust stock manually
    expect(() =>
      updateProduct(
        ctx,
        prodA.id,
        {
          sku: 'A',
          name: 'Sản phẩm A',
          price: 99999,
          lowStockThreshold: 5,
          note: '',
          isActive: true,
        },
        staff
      )
    ).toThrow(/quản trị/);

    expect(() =>
      adjustStock(
        ctx,
        prodA.id,
        { mode: 'set', value: 50, reason: 'Kiểm kê' },
        staff
      )
    ).toThrow(/quản trị/);

    const delResult = deleteOrDeactivateProduct(ctx, prodA.id, admin);
    expect(delResult.action).toBe('deactivated');
    expect(getProduct(ctx, 'A').isActive).toBe(false);
  });
});

describe('v1.1 Updates: formatting, statuses, waybill, returns, filters, migration', () => {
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

  it('v1.1-1: formatMoney and parseMoney format VND integers accurately', () => {
    expect(formatMoney(0)).toBe('0đ');
    expect(formatMoney(1000)).toBe('1.000đ');
    expect(formatMoney(150000)).toBe('150.000đ');
    expect(formatMoney(1000000)).toBe('1.000.000đ');
    expect(parseMoney('1.000.000đ')).toBe(1000000);
    expect(parseMoney('150.000 đ')).toBe(150000);
    expect(parseMoney('')).toBe(0);
    expect(parseMoney('-5000')).toBe(5000);
    expect(parseMoney('abc')).toBe(0);
  });

  it('v1.1-2: Full happy-path flow new -> waybill_created -> handed_to_carrier -> delivering -> delivered does NOT auto-mark COD paid', () => {
    const prodA = getProduct(ctx, 'A');
    const created = createOrder(
      ctx,
      {
        customerName: 'Mai',
        customerPhone: '0966666661',
        customerAddress: 'Hà Nội',
        shippingFee: 20000,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );
    expect(created.status).toBe('new');
    expect(created.paymentStatus).toBe('unpaid');

    const withWaybill = markWaybillCreated(
      ctx,
      created.id,
      { trackingCode: 'GHN-001', shippingFee: 30000, codAmount: 130000 },
      staff
    );
    expect(withWaybill.status).toBe('waybill_created');
    expect(withWaybill.trackingCode).toBe('GHN-001');
    expect(withWaybill.shippingFee).toBe(30000);
    expect(withWaybill.grandTotal).toBe(130000);
    expect(withWaybill.codAmount).toBe(130000);
    expect(withWaybill.waybillCreatedAt).not.toBeNull();

    const handed = updateOrderStatus(ctx, created.id, 'handed_to_carrier', '', staff);
    expect(handed.status).toBe('handed_to_carrier');

    const delivering = updateOrderStatus(ctx, created.id, 'delivering', '', staff);
    expect(delivering.status).toBe('delivering');

    const delivered = updateOrderStatus(ctx, created.id, 'delivered', '', staff);
    expect(delivered.status).toBe('delivered');
    expect(delivered.deliveredAt).not.toBeNull();
    // Crucial v1.1 rule: delivered must NOT auto-mark COD as paid
    expect(delivered.paymentStatus).toBe('unpaid');

    // Logs contain every transition (newest first)
    const toStatuses = delivered.statusLogs.map((l) => l.toStatus);
    expect(toStatuses).toEqual([
      'delivered',
      'delivering',
      'handed_to_carrier',
      'waybill_created',
      'new',
    ]);
  });

  it('v1.1-3: Illegal status transitions are rejected on the server', () => {
    const prodA = getProduct(ctx, 'A');
    const order = createOrder(
      ctx,
      {
        customerName: 'Nam',
        customerPhone: '0966666662',
        customerAddress: 'HCM',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );

    // Cannot jump new -> delivering directly
    expect(() => updateOrderStatus(ctx, order.id, 'delivering', '', staff)).toThrow();
    // Cannot bypass waybill form via updateOrderStatus
    expect(() => updateOrderStatus(ctx, order.id, 'waybill_created', '', staff)).toThrow();

    markWaybillCreated(
      ctx,
      order.id,
      { trackingCode: 'SPX-100', shippingFee: 25000, codAmount: 125000 },
      staff
    );
    updateOrderStatus(ctx, order.id, 'handed_to_carrier', '', staff);
    updateOrderStatus(ctx, order.id, 'delivering', '', staff);

    // Cannot cancel once delivering
    expect(() => cancelOrder(ctx, order.id, 'Hủy trễ', staff)).toThrow();

    updateOrderStatus(ctx, order.id, 'delivered', '', staff);
    // Cannot go backwards delivered -> delivering
    expect(() => updateOrderStatus(ctx, order.id, 'delivering', '', staff)).toThrow();

    // Return is allowed from delivered
    returnOrder(ctx, order.id, 'Khách đổi trả', staff);
    // Terminal state returned -> anything rejected
    expect(() => updateOrderStatus(ctx, order.id, 'delivered', '', staff)).toThrow();
    expect(() => cancelOrder(ctx, order.id, 'Hủy sau hoàn', staff)).toThrow();
    expect(() => returnOrder(ctx, order.id, 'Hoàn lần 2', staff)).toThrow();
  });

  it('v1.1-4: Waybill validation, case-insensitive uniqueness, COD manual override, CK forces 0, RBAC on edit', () => {
    const prodA = getProduct(ctx, 'A');
    const codOrder = createOrder(
      ctx,
      {
        customerName: 'Oanh',
        customerPhone: '0966666663',
        customerAddress: 'ĐN',
        shippingFee: 20000,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );
    const ckOrder = createOrder(
      ctx,
      {
        customerName: 'Phát',
        customerPhone: '0966666664',
        customerAddress: 'Huế',
        shippingFee: 25000,
        paymentMethod: 'CK',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );

    // Missing tracking code rejected & order stays new
    expect(() =>
      markWaybillCreated(
        ctx,
        codOrder.id,
        { trackingCode: '   ', shippingFee: 20000, codAmount: 120000 },
        staff
      )
    ).toThrow(/mã vận đơn/);
    expect(getOrderDetail(ctx, codOrder.id).status).toBe('new');

    // Valid COD waybill with custom manual COD value (e.g. partial deposit)
    const wb1 = markWaybillCreated(
      ctx,
      codOrder.id,
      { trackingCode: 'GHN-ABC123', shippingFee: 30000, codAmount: 100000 },
      staff
    );
    expect(wb1.grandTotal).toBe(130000);
    expect(wb1.codAmount).toBe(100000);

    // Case-insensitive duplicate rejected naming conflicting order code
    expect(() =>
      markWaybillCreated(
        ctx,
        ckOrder.id,
        { trackingCode: 'ghn-abc123', shippingFee: 25000, codAmount: 0 },
        staff
      )
    ).toThrow(new RegExp(codOrder.code));

    // CK forces cod_amount = 0 even if client passes nonzero
    const wb2 = markWaybillCreated(
      ctx,
      ckOrder.id,
      { trackingCode: 'GHTK-999', shippingFee: 35000, codAmount: 999999 },
      staff
    );
    expect(wb2.codAmount).toBe(0);
    expect(wb2.grandTotal).toBe(135000);

    // Editing waybill shipping fee keeps manual COD value
    const editedWb = updateWaybill(
      ctx,
      codOrder.id,
      { trackingCode: 'GHN-ABC123', shippingFee: 40000, codAmount: 100000 },
      staff
    );
    expect(editedWb.grandTotal).toBe(140000);
    expect(editedWb.codAmount).toBe(100000);
    expect(editedWb.statusLogs.some((l) => l.note.includes('Sửa vận đơn'))).toBe(true);

    // Once delivering, staff cannot edit waybill; admin can
    updateOrderStatus(ctx, codOrder.id, 'handed_to_carrier', '', staff);
    updateOrderStatus(ctx, codOrder.id, 'delivering', '', staff);
    expect(() =>
      updateWaybill(
        ctx,
        codOrder.id,
        { trackingCode: 'GHN-NEW', shippingFee: 40000, codAmount: 100000 },
        staff
      )
    ).toThrow(/quản trị/);
    const adminEdited = updateWaybill(
      ctx,
      codOrder.id,
      { trackingCode: 'GHN-NEW', shippingFee: 40000, codAmount: 100000 },
      admin
    );
    expect(adminEdited.trackingCode).toBe('GHN-NEW');
  });

  it('v1.1-5: Returning an order restores stock once with order_return movement and excludes from report KPIs', () => {
    const prodA = getProduct(ctx, 'A');
    const fixedNow = Date.parse('2026-12-31T12:00:00.000+07:00');
    const order = createOrder(
      ctx,
      {
        customerName: 'Quân',
        customerPhone: '0966666665',
        customerAddress: 'Cần Thơ',
        shippingFee: 20000,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 3 }],
      },
      staff,
      fixedNow
    );
    expect(getProduct(ctx, 'A').stockQuantity).toBe(7);

    markWaybillCreated(
      ctx,
      order.id,
      { trackingCode: 'VTP-555', shippingFee: 20000, codAmount: 320000 },
      staff,
      fixedNow + 100
    );
    updateOrderStatus(ctx, order.id, 'handed_to_carrier', '', staff, fixedNow + 200);
    updateOrderStatus(ctx, order.id, 'delivering', '', staff, fixedNow + 300);

    const returned = returnOrder(ctx, order.id, 'Khách boom hàng', staff, fixedNow + 400);
    expect(returned.status).toBe('returned');
    expect(returned.returnedAt).not.toBeNull();
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);

    const movements = ctx.db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.orderId, order.id))
      .all();
    expect(movements.some((m) => m.type === 'order_return' && m.quantityChange === 3)).toBe(true);

    // Double return must fail and NOT restore stock twice
    expect(() => returnOrder(ctx, order.id, 'Hoàn lần 2', staff)).toThrow();
    expect(getProduct(ctx, 'A').stockQuantity).toBe(10);

    const report = getReport(ctx, { period: 'day', date: '2026-12-31' }, fixedNow);
    expect(report.orderCount).toBe(0);
    expect(report.totalQuantitySold).toBe(0);
    expect(report.totalRevenue).toBe(0);
    expect(report.returnedCount).toBe(1);
    expect(report.cancelledCount).toBe(0);
  });

  it('v1.1-6 & v1.1-8: Status & payment_method filters (AND), statusCounts, and tracking code search', () => {
    const prodA = getProduct(ctx, 'A');
    const o1 = createOrder(
      ctx,
      {
        customerName: 'Khách COD mới',
        customerPhone: '0977777771',
        customerAddress: 'A',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );
    const o2 = createOrder(
      ctx,
      {
        customerName: 'Khách COD đang giao',
        customerPhone: '0977777772',
        customerAddress: 'B',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );
    const o3 = createOrder(
      ctx,
      {
        customerName: 'Khách CK đang giao',
        customerPhone: '0977777773',
        customerAddress: 'C',
        shippingFee: 0,
        paymentMethod: 'CK',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );

    markWaybillCreated(
      ctx,
      o2.id,
      { trackingCode: 'TRACK-COD-99', shippingFee: 20000, codAmount: 120000 },
      staff
    );
    updateOrderStatus(ctx, o2.id, 'handed_to_carrier', '', staff);
    updateOrderStatus(ctx, o2.id, 'delivering', '', staff);

    markWaybillCreated(
      ctx,
      o3.id,
      { trackingCode: 'TRACK-CK-88', shippingFee: 20000, codAmount: 0 },
      staff
    );
    updateOrderStatus(ctx, o3.id, 'handed_to_carrier', '', staff);
    updateOrderStatus(ctx, o3.id, 'delivering', '', staff);

    const combined = listOrders(ctx, { status: 'delivering', paymentMethod: 'COD' });
    expect(combined.total).toBe(1);
    expect(combined.items[0].id).toBe(o2.id);
    // statusCounts respect paymentMethod filter ('COD') while breaking down all statuses
    expect(combined.statusCounts.all).toBe(2);
    expect(combined.statusCounts.new).toBe(1);
    expect(combined.statusCounts.delivering).toBe(1);

    const searchByTracking = listOrders(ctx, { search: 'track-ck-88' });
    expect(searchByTracking.total).toBe(1);
    expect(searchByTracking.items[0].id).toBe(o3.id);
  });

  it('v1.1-7: Safe idempotent migration converts old schema statuses (shipping->delivering, completed->delivered) and backfills cod_amount', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-mig-'));
    const dbPath = path.join(tmpDir, 'old.db');
    const oldCtx = openDatabase(dbPath);
    try {
      // Seed legacy v1.0 schema manually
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
          ('DH-OLD-3', 'Chi', '0900000003', 'ĐN', 100000, 0, 100000, 'COD', 'unpaid', 'new', '', 1, 3000, 3000);
      `);

      // Run migration twice to verify idempotency
      initializeDatabase(oldCtx);
      initializeDatabase(oldCtx);

      const migrated = oldCtx.db.select().from(orders).all();
      expect(migrated).toHaveLength(3);

      const r1 = migrated.find((r) => r.code === 'DH-OLD-1')!;
      expect(r1.status).toBe('delivering');
      expect(r1.codAmount).toBe(119000);

      const r2 = migrated.find((r) => r.code === 'DH-OLD-2')!;
      expect(r2.status).toBe('delivered');
      expect(r2.codAmount).toBe(0);

      const r3 = migrated.find((r) => r.code === 'DH-OLD-3')!;
      expect(r3.status).toBe('new');
      expect(r3.codAmount).toBe(100000);

      // Foreign key integrity check must be clean
      const fkIssues = oldCtx.sqlite.pragma('foreign_key_check') as unknown[];
      expect(fkIssues).toHaveLength(0);
    } finally {
      oldCtx.sqlite.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('v1.1-9: Editing order items is rejected once status moves to waybill_created', () => {
    const prodA = getProduct(ctx, 'A');
    const order = createOrder(
      ctx,
      {
        customerName: 'Tâm',
        customerPhone: '0988888881',
        customerAddress: 'Vũng Tàu',
        shippingFee: 0,
        paymentMethod: 'COD',
        note: '',
        items: [{ productId: prodA.id, quantity: 1 }],
      },
      staff
    );

    markWaybillCreated(
      ctx,
      order.id,
      { trackingCode: 'GHN-LOCKED', shippingFee: 20000, codAmount: 120000 },
      staff
    );

    expect(() =>
      updateOrder(
        ctx,
        order.id,
        {
          customerName: 'Tâm',
          customerPhone: '0988888881',
          customerAddress: 'Vũng Tàu',
          shippingFee: 20000,
          paymentMethod: 'COD',
          note: '',
          items: [{ productId: prodA.id, quantity: 2 }],
        },
        staff
      )
    ).toThrow(/trạng thái Mới/);
  });
});
