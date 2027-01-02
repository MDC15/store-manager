import { z } from 'zod';
import { normalizePhone } from './format';

export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => normalizePhone(v))
  .refine((v) => /^\d{9,11}$/.test(v), {
    message: 'Số điện thoại chỉ được chứa 9 đến 11 chữ số',
  });

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Vui lòng nhập tên đăng nhập'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});

export const createProductSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mã SKU')
    .max(50, 'Mã SKU tối đa 50 ký tự'),
  name: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên sản phẩm')
    .max(200, 'Tên sản phẩm tối đa 200 ký tự'),
  price: z
    .number({ message: 'Đơn giá phải là số nguyên' })
    .int('Đơn giá phải là số nguyên (VND)')
    .min(0, 'Đơn giá không được âm'),
  stockQuantity: z
    .number({ message: 'Tồn kho ban đầu phải là số nguyên' })
    .int('Tồn kho ban đầu phải là số nguyên')
    .min(0, 'Tồn kho không được âm'),
  lowStockThreshold: z
    .number({ message: 'Ngưỡng cảnh báo phải là số nguyên' })
    .int('Ngưỡng cảnh báo phải là số nguyên')
    .min(0, 'Ngưỡng cảnh báo không được âm')
    .default(5),
  note: z.string().trim().max(1000, 'Ghi chú tối đa 1000 ký tự').default(''),
  isActive: z.boolean().default(true),
});

export const updateProductSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mã SKU')
    .max(50, 'Mã SKU tối đa 50 ký tự'),
  name: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập tên sản phẩm')
    .max(200, 'Tên sản phẩm tối đa 200 ký tự'),
  price: z
    .number({ message: 'Đơn giá phải là số nguyên' })
    .int('Đơn giá phải là số nguyên (VND)')
    .min(0, 'Đơn giá không được âm')
    .optional(),
  lowStockThreshold: z
    .number({ message: 'Ngưỡng cảnh báo phải là số nguyên' })
    .int('Ngưỡng cảnh báo phải là số nguyên')
    .min(0, 'Ngưỡng cảnh báo không được âm'),
  note: z.string().trim().max(1000, 'Ghi chú tối đa 1000 ký tự').default(''),
  isActive: z.boolean(),
});

export const importStockSchema = z.object({
  quantity: z
    .number({ message: 'Số lượng nhập phải là số nguyên' })
    .int('Số lượng nhập phải là số nguyên')
    .min(1, 'Số lượng nhập phải lớn hơn 0'),
  note: z.string().trim().max(500, 'Ghi chú tối đa 500 ký tự').default(''),
});

export const adjustStockSchema = z
  .object({
    mode: z.enum(['set', 'delta']),
    value: z
      .number({ message: 'Giá trị phải là số nguyên' })
      .int('Giá trị phải là số nguyên'),
    reason: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập lý do điều chỉnh tồn kho')
      .max(500, 'Lý do tối đa 500 ký tự'),
  })
  .refine((data) => (data.mode === 'set' ? data.value >= 0 : data.value !== 0), {
    message: 'Tồn kho mới không được âm và độ chênh lệch phải khác 0',
    path: ['value'],
  });

const ORDER_SOURCE_ENUM = z.enum(
  ['threads', 'facebook', 'instagram', 'zalo', 'tiktok', 'other'],
  { message: 'Vui lòng chọn nguồn đơn hàng' }
);

export const orderItemInputSchema = z.object({
  productId: z
    .number({ message: 'Vui lòng chọn sản phẩm' })
    .int('Mã sản phẩm không hợp lệ')
    .positive('Vui lòng chọn sản phẩm'),
  quantity: z
    .number({ message: 'Số lượng phải là số nguyên' })
    .int('Số lượng phải là số nguyên')
    .min(1, 'Số lượng phải lớn hơn 0'),
});

export const createOrderSchema = z
  .object({
    customerName: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập tên khách hàng')
      .max(150, 'Tên khách hàng tối đa 150 ký tự'),
    customerPhone: phoneSchema,
    customerAddress: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập địa chỉ giao hàng')
      .max(500, 'Địa chỉ tối đa 500 ký tự'),
    source: ORDER_SOURCE_ENUM,
    paymentMethod: z.enum(['COD', 'CK'], {
      message: 'Vui lòng chọn hình thức thanh toán COD hoặc CK',
    }),
    ckAmount: z
      .number({ message: 'Tổng CK phải là số nguyên' })
      .int('Tổng CK phải là số nguyên (VND)')
      .min(1, 'Tổng CK phải lớn hơn 0')
      .optional(),
    note: z.string().trim().max(1000, 'Ghi chú tối đa 1000 ký tự').default(''),
    idempotencyKey: z.string().trim().min(1).max(120).optional(),
    items: z
      .array(orderItemInputSchema)
      .min(1, 'Đơn hàng phải có ít nhất 1 sản phẩm'),
  })
  .superRefine((val, ctx) => {
    const seen = new Set<number>();
    val.items.forEach((item, idx) => {
      if (seen.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Không được chọn trùng cùng một sản phẩm trong một đơn hàng',
          path: ['items', idx, 'productId'],
        });
      }
      seen.add(item.productId);
    });
  });

export const updateOrderSchema = z
  .object({
    customerName: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập tên khách hàng')
      .max(150, 'Tên khách hàng tối đa 150 ký tự'),
    customerPhone: phoneSchema,
    customerAddress: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập địa chỉ giao hàng')
      .max(500, 'Địa chỉ tối đa 500 ký tự'),
    source: ORDER_SOURCE_ENUM,
    paymentMethod: z.enum(['COD', 'CK']),
    ckAmount: z
      .number({ message: 'Tổng CK phải là số nguyên' })
      .int('Tổng CK phải là số nguyên (VND)')
      .min(1, 'Tổng CK phải lớn hơn 0')
      .optional(),
    note: z.string().trim().max(1000, 'Ghi chú tối đa 1000 ký tự').default(''),
    items: z
      .array(orderItemInputSchema)
      .min(1, 'Đơn hàng phải có ít nhất 1 sản phẩm'),
  })
  .superRefine((val, ctx) => {
    const seen = new Set<number>();
    val.items.forEach((item, idx) => {
      if (seen.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Không được chọn trùng cùng một sản phẩm trong một đơn hàng',
          path: ['items', idx, 'productId'],
        });
      }
      seen.add(item.productId);
    });
  });

export const waybillSchema = z.object({
  trackingCode: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mã vận đơn')
    .max(100, 'Mã vận đơn tối đa 100 ký tự'),
  actualShippingFee: z
    .number({ message: 'Phí VC thực tế phải là số nguyên' })
    .int('Phí VC thực tế phải là số nguyên (VND)')
    .min(0, 'Phí VC thực tế không được âm'),
  codAmount: z
    .number({ message: 'Tổng COD phải là số nguyên' })
    .int('Tổng COD phải là số nguyên (VND)')
    .min(1, 'Tổng COD phải lớn hơn 0')
    .optional(),
  ckAmount: z
    .number({ message: 'Tổng CK phải là số nguyên' })
    .int('Tổng CK phải là số nguyên (VND)')
    .min(1, 'Tổng CK phải lớn hơn 0')
    .optional(),
});

export const cancelOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do hủy đơn')
    .max(500, 'Lý do hủy tối đa 500 ký tự'),
});

export const returnOrderSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập lý do hoàn hàng')
    .max(500, 'Lý do hoàn hàng tối đa 500 ký tự'),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum([
    'waybill_created',
    'handed_to_carrier',
    'delivering',
    'delivered',
  ]),
  note: z.string().trim().max(500).default(''),
});

export const updatePaymentStatusSchema = z.object({
  paymentStatus: z.enum(['unpaid', 'paid']),
});

export const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập họ tên')
    .max(120, 'Họ tên tối đa 120 ký tự'),
  username: z
    .string()
    .trim()
    .min(3, 'Tên đăng nhập tối thiểu 3 ký tự')
    .max(50, 'Tên đăng nhập tối đa 50 ký tự')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Tên đăng nhập chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch nối'),
  password: z
    .string()
    .min(6, 'Mật khẩu tối thiểu 6 ký tự')
    .max(100, 'Mật khẩu tối đa 100 ký tự'),
  role: z.enum(['admin', 'staff']).default('staff'),
});

export const resetPasswordSchema = z.object({
  password: z
    .string()
    .min(6, 'Mật khẩu mới tối thiểu 6 ký tự')
    .max(100, 'Mật khẩu tối đa 100 ký tự'),
});

export const toggleUserActiveSchema = z.object({
  isActive: z.boolean(),
});

export const dateRangeQuerySchema = z.object({
  period: z.enum(['day', 'week', 'month', 'custom']).default('day'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  paymentMethod: z.enum(['all', 'COD', 'CK']).optional(),
  source: z
    .enum(['all', 'threads', 'facebook', 'instagram', 'zalo', 'tiktok', 'other', 'unknown'])
    .optional(),
});
