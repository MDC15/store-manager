import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { getDbContext, type DbContext } from '../db';
import { initializeDatabase } from '../db/setup';
import { buildCsv } from '../lib/csv';
import {
  getOrderSourceLabel,
  getOrderStatusLabel,
  getPaymentStatusLabel,
} from '../lib/format';
import { formatVnDateTime } from '../lib/timezone';
import {
  adjustStockSchema,
  cancelOrderSchema,
  createOrderSchema,
  createProductSchema,
  createUserSchema,
  dateRangeQuerySchema,
  importStockSchema,
  loginSchema,
  resetPasswordSchema,
  returnOrderSchema,
  toggleUserActiveSchema,
  updateOrderSchema,
  updateOrderStatusSchema,
  updatePaymentStatusSchema,
  updateProductSchema,
  waybillSchema,
} from '../lib/validation';
import { ORDER_SOURCE_VALUES, ORDER_STATUS_VALUES, type OrderSource, type OrderStatus } from '../db/schema';
import {
  authenticateUser,
  deleteSessionByToken,
  getUserFromSessionToken,
  getSessionTtlMs,
  SESSION_COOKIE_NAME,
} from './auth';
import { AppError } from './errors';
import {
  cancelOrder,
  createOrder,
  type CreateOrderInput,
  type UpdateOrderInput,
  getOrderDetail,
  listOrders,
  lookupCustomerByPhone,
  markWaybillCreated,
  returnOrder,
  updateOrder,
  updateOrderStatus,
  updatePaymentStatus,
  updateWaybill,
} from './services/orders';
import {
  adjustStock,
  createProduct,
  deleteOrDeactivateProduct,
  getProductById,
  getProductHistory,
  importStock,
  listProducts,
  updateProduct,
} from './services/products';
import { getDashboardData, getReport } from './services/reports';
import {
  createUser,
  listUsers,
  resetUserPassword,
  toggleUserActive,
} from './services/users';
import type { AuthUser } from './types';

let initialized = false;

export function getReadyDbContext(): DbContext {
  const ctx = getDbContext();
  if (!initialized) {
    initializeDatabase(ctx);
    initialized = true;
  }
  return ctx;
}

function parsePositiveIntId(raw: string, label: string): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, `${label} không hợp lệ`);
  }
  return num;
}

function formatZodMessage(error: ZodError): {
  message: string;
  details: Record<string, string>;
} {
  const details: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form';
    if (!details[key]) {
      details[key] = issue.message;
    }
  }
  return {
    message: error.issues[0]?.message ?? 'Dữ liệu không hợp lệ',
    details,
  };
}

function errorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message, details: error.details },
      { status: error.statusCode }
    );
  }
  if (error instanceof ZodError) {
    const formatted = formatZodMessage(error);
    return NextResponse.json(
      { error: formatted.message, details: formatted.details },
      { status: 400 }
    );
  }
  console.error('API error:', error);
  return NextResponse.json(
    { error: 'Đã xảy ra lỗi hệ thống, vui lòng thử lại' },
    { status: 500 }
  );
}

function requireUser(req: NextRequest, ctx: DbContext): AuthUser {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = getUserFromSessionToken(ctx, token);
  if (!user) {
    throw new AppError(401, 'Vui lòng đăng nhập để tiếp tục');
  }
  return user;
}

function requireAdmin(req: NextRequest, ctx: DbContext): AuthUser {
  const user = requireUser(req, ctx);
  if (user.role !== 'admin') {
    throw new AppError(403, 'Chức năng này chỉ dành cho tài khoản quản trị');
  }
  return user;
}

async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new AppError(400, 'Dữ liệu gửi lên không hợp lệ');
  }
}

function queryParam(req: NextRequest, name: string): string | undefined {
  const value = req.nextUrl.searchParams.get(name);
  return value === null || value === '' ? undefined : value;
}

function parseStatusQuery(raw: string | undefined): 'all' | OrderStatus {
  if (!raw) return 'all';
  return (ORDER_STATUS_VALUES as readonly string[]).includes(raw)
    ? (raw as OrderStatus)
    : 'all';
}

function parsePaymentMethodQuery(req: NextRequest): 'all' | 'COD' | 'CK' {
  const raw = queryParam(req, 'paymentMethod') ?? queryParam(req, 'payment_method');
  return raw === 'COD' || raw === 'CK' ? raw : 'all';
}

function parseSourceQuery(raw: string | undefined): 'all' | OrderSource {
  if (!raw) return 'all';
  return (ORDER_SOURCE_VALUES as readonly string[]).includes(raw)
    ? (raw as OrderSource)
    : 'all';
}

function parseReportQuery(req: NextRequest) {
  return dateRangeQuerySchema.parse({
    period: queryParam(req, 'period') ?? 'day',
    date: queryParam(req, 'date'),
    from: queryParam(req, 'from'),
    to: queryParam(req, 'to'),
    paymentMethod: parsePaymentMethodQuery(req),
    source: parseSourceQuery(queryParam(req, 'source')),
  });
}

function setSessionCookie(response: NextResponse, req: NextRequest, token: string): void {
  const secure =
    req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    path: '/',
    maxAge: Math.floor(getSessionTtlMs() / 1000),
  });
}

async function dispatch(
  req: NextRequest,
  segments: string[]
): Promise<Response> {
  const ctx = getReadyDbContext();
  const method = req.method.toUpperCase();
  const path = segments.join('/');

  // ---------- Auth ----------
  if (path === 'auth/login' && method === 'POST') {
    const data = loginSchema.parse(await readJson(req));
    const { user, token } = authenticateUser(ctx, data.username, data.password);
    const res = NextResponse.json({ user });
    setSessionCookie(res, req, token);
    return res;
  }
  if (path === 'auth/logout' && method === 'POST') {
    const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    deleteSessionByToken(ctx, token);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, '', { path: '/', maxAge: 0 });
    return res;
  }
  if (path === 'auth/me' && method === 'GET') {
    const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    return NextResponse.json({ user: getUserFromSessionToken(ctx, token) });
  }

  // ---------- Dashboard ----------
  if (path === 'dashboard' && method === 'GET') {
    requireUser(req, ctx);
    return NextResponse.json(getDashboardData(ctx));
  }

  // ---------- Products ----------
  if (path === 'products' && method === 'GET') {
    requireUser(req, ctx);
    const filterRaw = queryParam(req, 'filter') ?? 'all';
    const filter =
      filterRaw === 'low_stock' || filterRaw === 'out_of_stock' ? filterRaw : 'all';
    const sortRaw = queryParam(req, 'sort') ?? 'name';
    const sort =
      sortRaw === 'stock_asc' || sortRaw === 'stock_desc' || sortRaw === 'newest'
        ? sortRaw
        : 'name';
    const activeOnly = queryParam(req, 'activeOnly') === 'true';
    return NextResponse.json(
      listProducts(ctx, {
        search: queryParam(req, 'search') ?? '',
        filter,
        sort,
        activeOnly,
      })
    );
  }
  if (path === 'products' && method === 'POST') {
    const actor = requireAdmin(req, ctx);
    const data = createProductSchema.parse(await readJson(req));
    return NextResponse.json(createProduct(ctx, data, actor), { status: 201 });
  }
  const productMatch = segments[0] === 'products' && segments[1] ? segments : null;
  if (productMatch && !productMatch[2] && method === 'GET') {
    requireUser(req, ctx);
    const id = parsePositiveIntId(productMatch[1], 'Mã sản phẩm');
    return NextResponse.json(getProductById(ctx, id));
  }
  if (productMatch && !productMatch[2] && method === 'PUT') {
    const actor = requireAdmin(req, ctx);
    const id = parsePositiveIntId(productMatch[1], 'Mã sản phẩm');
    const data = updateProductSchema.parse(await readJson(req));
    return NextResponse.json(updateProduct(ctx, id, data, actor));
  }
  if (productMatch && !productMatch[2] && method === 'DELETE') {
    const actor = requireAdmin(req, ctx);
    const id = parsePositiveIntId(productMatch[1], 'Mã sản phẩm');
    return NextResponse.json(deleteOrDeactivateProduct(ctx, id, actor));
  }
  if (productMatch && productMatch[2] === 'import' && method === 'POST') {
    const actor = requireAdmin(req, ctx);
    const id = parsePositiveIntId(productMatch[1], 'Mã sản phẩm');
    const data = importStockSchema.parse(await readJson(req));
    return NextResponse.json(importStock(ctx, id, data, actor));
  }
  if (productMatch && productMatch[2] === 'adjust' && method === 'POST') {
    const actor = requireAdmin(req, ctx);
    const id = parsePositiveIntId(productMatch[1], 'Mã sản phẩm');
    const data = adjustStockSchema.parse(await readJson(req));
    return NextResponse.json(adjustStock(ctx, id, data, actor));
  }
  if (productMatch && productMatch[2] === 'history' && method === 'GET') {
    requireUser(req, ctx);
    const id = parsePositiveIntId(productMatch[1], 'Mã sản phẩm');
    return NextResponse.json(getProductHistory(ctx, id));
  }

  // ---------- Customer lookup ----------
  if (path === 'customers/lookup' && method === 'GET') {
    requireUser(req, ctx);
    const phone = queryParam(req, 'phone') ?? '';
    return NextResponse.json({ customer: lookupCustomerByPhone(ctx, phone) });
  }

  // ---------- Orders ----------
  if (path === 'orders' && method === 'GET') {
    requireUser(req, ctx);
    const page = Number(queryParam(req, 'page') ?? 1) || 1;
    const pageSize = Number(queryParam(req, 'pageSize') ?? 20) || 20;
    const psRaw = queryParam(req, 'paymentStatus') ?? 'all';
    const paymentStatus = psRaw === 'paid' || psRaw === 'unpaid' ? psRaw : 'all';
    return NextResponse.json(
      listOrders(ctx, {
        search: queryParam(req, 'search') ?? '',
        from: queryParam(req, 'from'),
        to: queryParam(req, 'to'),
        paymentMethod: parsePaymentMethodQuery(req),
        paymentStatus,
        source: parseSourceQuery(queryParam(req, 'source')),
        status: parseStatusQuery(queryParam(req, 'status')),
        page,
        pageSize,
      })
    );
  }
  if (path === 'orders/export' && method === 'GET') {
    requireUser(req, ctx);
    const psRaw = queryParam(req, 'paymentStatus') ?? 'all';
    const paymentStatus = psRaw === 'paid' || psRaw === 'unpaid' ? psRaw : 'all';
    const result = listOrders(ctx, {
      search: queryParam(req, 'search') ?? '',
      from: queryParam(req, 'from'),
      to: queryParam(req, 'to'),
      paymentMethod: parsePaymentMethodQuery(req),
      paymentStatus,
      source: parseSourceQuery(queryParam(req, 'source')),
      status: parseStatusQuery(queryParam(req, 'status')),
      page: 1,
      pageSize: 200,
    });
    const headers = [
      'Mã đơn',
      'Mã vận đơn',
      'Ngày tạo',
      'Khách hàng',
      'Số điện thoại',
      'Địa chỉ',
      'Nguồn',
      'Sản phẩm',
      'Tổng SL',
      'Tiền hàng (VND)',
      'Phí VC thực tế (VND)',
      'Tổng COD (VND)',
      'Tổng CK (VND)',
      'Hình thức TT',
      'Trạng thái TT',
      'Trạng thái đơn',
      'Lý do hủy/hoàn',
      'Ghi chú',
    ];
    const rows = result.items.map((o) => [
      o.code,
      o.trackingCode ?? '',
      formatVnDateTime(o.createdAt),
      o.customerName,
      o.customerPhone,
      o.customerAddress,
      getOrderSourceLabel(o.source),
      o.itemsSummary,
      o.totalQuantity,
      o.totalAmount,
      o.actualShippingFee,
      o.codAmount,
      o.ckAmount,
      o.paymentMethod,
      getPaymentStatusLabel(o.paymentStatus),
      getOrderStatusLabel(o.status),
      o.cancelReason ?? '',
      o.note,
    ]);
    return new NextResponse(buildCsv(headers, rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="danh-sach-don-hang.csv"',
      },
    });
  }
  if (path === 'orders' && method === 'POST') {
    const actor = requireUser(req, ctx);
    const data = createOrderSchema.parse(await readJson(req));
    return NextResponse.json(createOrder(ctx, data as CreateOrderInput, actor), { status: 201 });
  }
  const orderMatch = segments[0] === 'orders' && segments[1] ? segments : null;
  if (orderMatch && !orderMatch[2] && method === 'GET') {
    requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    return NextResponse.json(getOrderDetail(ctx, id));
  }
  if (orderMatch && !orderMatch[2] && method === 'PUT') {
    const actor = requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    const data = updateOrderSchema.parse(await readJson(req));
    return NextResponse.json(updateOrder(ctx, id, data as UpdateOrderInput, actor));
  }
  if (orderMatch && orderMatch[2] === 'waybill' && method === 'POST') {
    const actor = requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    const data = waybillSchema.parse(await readJson(req));
    return NextResponse.json(markWaybillCreated(ctx, id, data, actor));
  }
  if (orderMatch && orderMatch[2] === 'waybill' && method === 'PUT') {
    const actor = requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    const data = waybillSchema.parse(await readJson(req));
    return NextResponse.json(updateWaybill(ctx, id, data, actor));
  }
  if (orderMatch && orderMatch[2] === 'cancel' && method === 'POST') {
    const actor = requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    const data = cancelOrderSchema.parse(await readJson(req));
    return NextResponse.json(cancelOrder(ctx, id, data.reason, actor));
  }
  if (orderMatch && orderMatch[2] === 'return' && method === 'POST') {
    const actor = requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    const data = returnOrderSchema.parse(await readJson(req));
    return NextResponse.json(returnOrder(ctx, id, data.reason, actor));
  }
  if (orderMatch && orderMatch[2] === 'status' && method === 'POST') {
    const actor = requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    const data = updateOrderStatusSchema.parse(await readJson(req));
    return NextResponse.json(updateOrderStatus(ctx, id, data.status, data.note, actor));
  }
  if (orderMatch && orderMatch[2] === 'payment' && method === 'POST') {
    const actor = requireUser(req, ctx);
    const id = parsePositiveIntId(orderMatch[1], 'Mã đơn hàng');
    const data = updatePaymentStatusSchema.parse(await readJson(req));
    return NextResponse.json(updatePaymentStatus(ctx, id, data.paymentStatus, actor));
  }

  // ---------- Reports ----------
  if (path === 'reports' && method === 'GET') {
    requireUser(req, ctx);
    const parsed = parseReportQuery(req);
    return NextResponse.json(getReport(ctx, parsed));
  }
  if (path === 'reports/export' && method === 'GET') {
    requireUser(req, ctx);
    const parsed = parseReportQuery(req);
    const report = getReport(ctx, parsed);
    const headers = ['Mục', 'Chi tiết', 'Số lượng / Số đơn', 'Tỷ trọng (%)', 'Giá trị (VND)'];
    const rows: Array<Array<unknown>> = [
      ['Kỳ báo cáo', `${report.startDate} đến ${report.endDate}`, '', '', ''],
      ['Số đơn hợp lệ', '', report.orderCount, '', ''],
      ['Tổng số lượng bán (Σ)', '', report.totalQuantitySold, '100', ''],
      ['Doanh thu tiền hàng', '', '', '', report.goodsRevenue],
      ['Tổng phí VC thực tế', '', '', '', report.shippingTotal],
      ['Tổng COD', '', '', '', report.totalCod],
      ['Tổng CK', '', '', '', report.totalCk],
      ['Số đơn hoàn hàng', '', report.returnedCount, '', ''],
      ['Số đơn đã hủy', '', report.cancelledCount, '', ''],
      ['Thanh toán COD', 'COD', report.byPaymentMethod.COD.count, '', report.byPaymentMethod.COD.amount],
      ['Thanh toán CK', 'CK', report.byPaymentMethod.CK.count, '', report.byPaymentMethod.CK.amount],
      ...report.bySource.map((s) => [
        'Nguồn đơn',
        `${s.label} (${s.source})`,
        s.orderCount,
        '',
        s.goodsRevenue,
      ]),
      ...report.byProduct.map((p) => [
        'Sản phẩm',
        `${p.sku} - ${p.productName}`,
        p.quantitySold,
        p.sharePercent,
        p.revenue,
      ]),
    ];
    return new NextResponse(buildCsv(headers, rows), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="bao-cao-${report.startDate}-${report.endDate}.csv"`,
      },
    });
  }

  // ---------- Users (admin only) ----------
  if (path === 'users' && method === 'GET') {
    requireAdmin(req, ctx);
    return NextResponse.json({ items: listUsers(ctx) });
  }
  if (path === 'users' && method === 'POST') {
    const actor = requireAdmin(req, ctx);
    const data = createUserSchema.parse(await readJson(req));
    return NextResponse.json(createUser(ctx, data, actor), { status: 201 });
  }
  const userMatch = segments[0] === 'users' && segments[1] ? segments : null;
  if (userMatch && userMatch[2] === 'active' && method === 'PATCH') {
    const actor = requireAdmin(req, ctx);
    const id = parsePositiveIntId(userMatch[1], 'Mã người dùng');
    const data = toggleUserActiveSchema.parse(await readJson(req));
    return NextResponse.json(toggleUserActive(ctx, id, data.isActive, actor));
  }
  if (userMatch && userMatch[2] === 'reset-password' && method === 'POST') {
    const actor = requireAdmin(req, ctx);
    const id = parsePositiveIntId(userMatch[1], 'Mã người dùng');
    const data = resetPasswordSchema.parse(await readJson(req));
    return NextResponse.json(resetUserPassword(ctx, id, data.password, actor));
  }

  throw new AppError(404, 'Không tìm thấy đường dẫn API');
}

async function handle(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  try {
    const { path } = await context.params;
    return await dispatch(req, path ?? []);
  } catch (error) {
    return errorResponse(error);
  }
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
