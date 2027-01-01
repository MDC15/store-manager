import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ZodError } from 'zod';
import { getDbContext } from './src/db';
import { initializeDatabase } from './src/db/setup';
import { buildCsv } from './src/lib/csv';
import {
  getOrderStatusLabel,
  getPaymentStatusLabel,
} from './src/lib/format';
import { formatVnDateTime } from './src/lib/timezone';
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
} from './src/lib/validation';
import { ORDER_STATUS_VALUES, type OrderStatus } from './src/db/schema';
import {
  authenticateUser,
  clearSessionCookie,
  createAuthMiddleware,
  deleteSessionByToken,
  getUserFromSessionToken,
  parseCookies,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyCsrfOrigin,
  type AuthedRequest,
} from './src/server/auth';
import { AppError } from './src/server/errors';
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
  updatePaymentStatus,
  updateWaybill,
} from './src/server/services/orders';
import {
  adjustStock,
  createProduct,
  deleteOrDeactivateProduct,
  getProductById,
  getProductHistory,
  importStock,
  listProducts,
  updateProduct,
} from './src/server/services/products';
import { getDashboardData, getReport } from './src/server/services/reports';
import {
  createUser,
  listUsers,
  resetUserPassword,
  toggleUserActive,
} from './src/server/services/users';

function parsePositiveIntId(raw: string, label: string): number {
  const num = Number(raw);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, `${label} không hợp lệ`);
  }
  return num;
}

function getParamString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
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

function wrap(
  fn: (req: AuthedRequest, res: Response) => unknown | Promise<unknown>
) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

async function startServer() {
  const ctx = getDbContext();
  initializeDatabase(ctx);

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', verifyCsrfOrigin);

  const { requireAuth, requireAdmin } = createAuthMiddleware(() => ctx);

  // ---------- Auth routes ----------
  app.post(
    '/api/auth/login',
    wrap((req, res) => {
      const data = loginSchema.parse(req.body);
      const { user, token } = authenticateUser(ctx, data.username, data.password);
      setSessionCookie(req, res, token);
      res.json({ user });
    })
  );

  app.post(
    '/api/auth/logout',
    wrap((req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      deleteSessionByToken(ctx, cookies[SESSION_COOKIE_NAME]);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    })
  );

  app.get(
    '/api/auth/me',
    wrap((req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const user = getUserFromSessionToken(ctx, cookies[SESSION_COOKIE_NAME]);
      if (!user) {
        return res.json({ user: null });
      }
      res.json({ user });
    })
  );

  // ---------- Dashboard ----------
  app.get(
    '/api/dashboard',
    requireAuth,
    wrap((_req, res) => {
      res.json(getDashboardData(ctx));
    })
  );

  // ---------- Products / Inventory ----------
  app.get(
    '/api/products',
    requireAuth,
    wrap((req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const filterRaw = typeof req.query.filter === 'string' ? req.query.filter : 'all';
      const filter =
        filterRaw === 'low_stock' || filterRaw === 'out_of_stock' ? filterRaw : 'all';
      const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'name';
      const sort =
        sortRaw === 'stock_asc' || sortRaw === 'stock_desc' || sortRaw === 'newest'
          ? sortRaw
          : 'name';
      const activeOnly = req.query.activeOnly === 'true';

      res.json(listProducts(ctx, { search, filter, sort, activeOnly }));
    })
  );

  app.get(
    '/api/products/:id',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã sản phẩm');
      res.json(getProductById(ctx, id));
    })
  );

  app.post(
    '/api/products',
    requireAuth,
    requireAdmin,
    wrap((req, res) => {
      const data = createProductSchema.parse(req.body);
      const created = createProduct(ctx, data, req.user!);
      res.status(201).json(created);
    })
  );

  app.put(
    '/api/products/:id',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã sản phẩm');
      const data = updateProductSchema.parse(req.body);
      const updated = updateProduct(ctx, id, data, req.user!);
      res.json(updated);
    })
  );

  app.post(
    '/api/products/:id/import',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã sản phẩm');
      const data = importStockSchema.parse(req.body);
      const updated = importStock(ctx, id, data, req.user!);
      res.json(updated);
    })
  );

  app.post(
    '/api/products/:id/adjust',
    requireAuth,
    requireAdmin,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã sản phẩm');
      const data = adjustStockSchema.parse(req.body);
      const updated = adjustStock(ctx, id, data, req.user!);
      res.json(updated);
    })
  );

  app.get(
    '/api/products/:id/history',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã sản phẩm');
      res.json(getProductHistory(ctx, id));
    })
  );

  app.delete(
    '/api/products/:id',
    requireAuth,
    requireAdmin,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã sản phẩm');
      res.json(deleteOrDeactivateProduct(ctx, id, req.user!));
    })
  );

  // ---------- Orders ----------
  app.get(
    '/api/customers/lookup',
    requireAuth,
    wrap((req, res) => {
      const phone = typeof req.query.phone === 'string' ? req.query.phone : '';
      const found = lookupCustomerByPhone(ctx, phone);
      res.json({ customer: found });
    })
  );

  const parseStatusQuery = (raw: unknown): 'all' | OrderStatus => {
    if (typeof raw !== 'string') return 'all';
    return (ORDER_STATUS_VALUES as readonly string[]).includes(raw)
      ? (raw as OrderStatus)
      : 'all';
  };

  const parsePaymentMethodQuery = (q: Record<string, unknown>): 'all' | 'COD' | 'CK' => {
    const raw =
      typeof q.payment_method === 'string'
        ? q.payment_method
        : typeof q.paymentMethod === 'string'
          ? q.paymentMethod
          : 'all';
    return raw === 'COD' || raw === 'CK' ? raw : 'all';
  };

  app.get(
    '/api/orders',
    requireAuth,
    wrap((req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const from = typeof req.query.from === 'string' ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' ? req.query.to : undefined;
      const paymentMethod = parsePaymentMethodQuery(req.query);
      const psRaw = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : 'all';
      const paymentStatus = psRaw === 'paid' || psRaw === 'unpaid' ? psRaw : 'all';
      const status = parseStatusQuery(req.query.status);
      const page = Number(req.query.page ?? 1) || 1;
      const pageSize = Number(req.query.pageSize ?? 20) || 20;

      res.json(
        listOrders(ctx, {
          search,
          from,
          to,
          paymentMethod,
          paymentStatus,
          status,
          page,
          pageSize,
        })
      );
    })
  );

  app.get(
    '/api/orders/export',
    requireAuth,
    wrap((req, res) => {
      const search = typeof req.query.search === 'string' ? req.query.search : '';
      const from = typeof req.query.from === 'string' ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' ? req.query.to : undefined;
      const paymentMethod = parsePaymentMethodQuery(req.query);
      const psRaw = typeof req.query.paymentStatus === 'string' ? req.query.paymentStatus : 'all';
      const paymentStatus = psRaw === 'paid' || psRaw === 'unpaid' ? psRaw : 'all';
      const status = parseStatusQuery(req.query.status);

      const result = listOrders(ctx, {
        search,
        from,
        to,
        paymentMethod,
        paymentStatus,
        status,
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
        'Sản phẩm',
        'Tổng SL',
        'Tiền hàng (VND)',
        'Phí vận chuyển (VND)',
        'Tổng cộng (VND)',
        'Tổng COD (VND)',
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
        o.itemsSummary,
        o.totalQuantity,
        o.totalAmount,
        o.shippingFee,
        o.grandTotal,
        o.codAmount,
        o.paymentMethod,
        getPaymentStatusLabel(o.paymentStatus),
        getOrderStatusLabel(o.status),
        o.cancelReason ?? '',
        o.note,
      ]);

      const csv = buildCsv(headers, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="danh-sach-don-hang.csv"');
      res.send(csv);
    })
  );

  app.get(
    '/api/orders/:id',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      res.json(getOrderDetail(ctx, id));
    })
  );

  app.post(
    '/api/orders',
    requireAuth,
    wrap((req, res) => {
      const data = createOrderSchema.parse(req.body);
      const created = createOrder(ctx, data, req.user!);
      res.status(201).json(created);
    })
  );

  app.put(
    '/api/orders/:id',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      const data = updateOrderSchema.parse(req.body);
      const updated = updateOrder(ctx, id, data, req.user!);
      res.json(updated);
    })
  );

  app.post(
    '/api/orders/:id/waybill',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      const data = waybillSchema.parse(req.body);
      res.json(markWaybillCreated(ctx, id, data, req.user!));
    })
  );

  app.put(
    '/api/orders/:id/waybill',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      const data = waybillSchema.parse(req.body);
      res.json(updateWaybill(ctx, id, data, req.user!));
    })
  );

  app.post(
    '/api/orders/:id/cancel',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      const data = cancelOrderSchema.parse(req.body);
      res.json(cancelOrder(ctx, id, data.reason, req.user!));
    })
  );

  app.post(
    '/api/orders/:id/return',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      const data = returnOrderSchema.parse(req.body);
      res.json(returnOrder(ctx, id, data.reason, req.user!));
    })
  );

  app.post(
    '/api/orders/:id/status',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      const data = updateOrderStatusSchema.parse(req.body);
      res.json(updateOrderStatus(ctx, id, data.status, data.note, req.user!));
    })
  );

  app.post(
    '/api/orders/:id/payment',
    requireAuth,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã đơn hàng');
      const data = updatePaymentStatusSchema.parse(req.body);
      res.json(updatePaymentStatus(ctx, id, data.paymentStatus, req.user!));
    })
  );

  // ---------- Reports ----------
  app.get(
    '/api/reports',
    requireAuth,
    wrap((req, res) => {
      const parsed = dateRangeQuerySchema.parse({
        period: typeof req.query.period === 'string' ? req.query.period : 'day',
        date: typeof req.query.date === 'string' ? req.query.date : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        paymentMethod: parsePaymentMethodQuery(req.query),
      });
      res.json(getReport(ctx, parsed));
    })
  );

  app.get(
    '/api/reports/export',
    requireAuth,
    wrap((req, res) => {
      const parsed = dateRangeQuerySchema.parse({
        period: typeof req.query.period === 'string' ? req.query.period : 'day',
        date: typeof req.query.date === 'string' ? req.query.date : undefined,
        from: typeof req.query.from === 'string' ? req.query.from : undefined,
        to: typeof req.query.to === 'string' ? req.query.to : undefined,
        paymentMethod: parsePaymentMethodQuery(req.query),
      });
      const report = getReport(ctx, parsed);
      const headers = ['Mục', 'Chi tiết', 'Số lượng / Số đơn', 'Tỷ trọng (%)', 'Giá trị (VND)'];
      const rows: Array<Array<unknown>> = [
        ['Tổng hợp', `Kỳ báo cáo (${report.startDate} đến ${report.endDate})`, '', '', ''],
        ['Số đơn hợp lệ', '', report.orderCount, '', report.totalRevenue],
        ['Tổng số lượng bán', '', report.totalQuantitySold, '100', ''],
        ['Số đơn hoàn hàng', '', report.returnedCount, '', ''],
        ['Số đơn đã hủy', '', report.cancelledCount, '', ''],
        ['Thanh toán COD', 'COD', report.byPaymentMethod.COD.count, '', report.byPaymentMethod.COD.amount],
        ['Thanh toán CK', 'CK', report.byPaymentMethod.CK.count, '', report.byPaymentMethod.CK.amount],
        ...report.byProduct.map((p) => [
          'Sản phẩm',
          `${p.sku} - ${p.productName}`,
          p.quantitySold,
          p.sharePercent,
          p.revenue,
        ]),
      ];

      const csv = buildCsv(headers, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="bao-cao-${report.startDate}-${report.endDate}.csv"`
      );
      res.send(csv);
    })
  );

  // ---------- Users (admin only) ----------
  app.get(
    '/api/users',
    requireAuth,
    requireAdmin,
    wrap((_req, res) => {
      res.json({ items: listUsers(ctx) });
    })
  );

  app.post(
    '/api/users',
    requireAuth,
    requireAdmin,
    wrap((req, res) => {
      const data = createUserSchema.parse(req.body);
      res.status(201).json(createUser(ctx, data, req.user!));
    })
  );

  app.patch(
    '/api/users/:id/active',
    requireAuth,
    requireAdmin,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã người dùng');
      const data = toggleUserActiveSchema.parse(req.body);
      res.json(toggleUserActive(ctx, id, data.isActive, req.user!));
    })
  );

  app.post(
    '/api/users/:id/reset-password',
    requireAuth,
    requireAdmin,
    wrap((req, res) => {
      const id = parsePositiveIntId(getParamString(req.params.id), 'Mã người dùng');
      const data = resetPasswordSchema.parse(req.body);
      res.json(resetUserPassword(ctx, id, data.password, req.user!));
    })
  );

  // API 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Không tìm thấy đường dẫn API' });
  });

  // Error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        error: err.message,
        details: err.details,
      });
    }
    if (err instanceof ZodError) {
      const formatted = formatZodMessage(err);
      return res.status(400).json({
        error: formatted.message,
        details: formatted.details,
      });
    }
    console.error('Server error:', err);
    return res.status(500).json({
      error: 'Đã xảy ra lỗi hệ thống, vui lòng thử lại',
    });
  });

  // ---------- Frontend serving ----------
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd && process.env.VITEST !== 'true') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${port} (DB: ${ctx.dbPath})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
