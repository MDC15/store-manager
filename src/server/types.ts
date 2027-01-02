import type { OrderSource, OrderStatus, StockMovementType } from '../db/schema';

export type { OrderSource, OrderStatus, StockMovementType };

export interface AuthUser {
  id: number;
  name: string;
  username: string;
  role: 'admin' | 'staff';
  isActive: boolean;
}

export interface ProductDto {
  id: number;
  sku: string;
  name: string;
  price: number;
  stockQuantity: number;
  lowStockThreshold: number;
  note: string;
  isActive: boolean;
  hasOrders: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface StockMovementDto {
  id: number;
  productId: number;
  type: StockMovementType;
  quantityChange: number;
  stockAfter: number;
  orderId: number | null;
  orderCode: string | null;
  reason: string;
  createdByName: string;
  createdAt: number;
}

export interface OrderItemDto {
  id: number;
  orderId: number;
  productId: number;
  productSku: string;
  productNameSnapshot: string;
  unitPriceSnapshot: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderStatusLogDto {
  id: number;
  fromStatus: string | null;
  toStatus: string;
  note: string;
  createdByName: string;
  createdAt: number;
}

export interface OrderListItemDto {
  id: number;
  code: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  source: OrderSource;
  totalAmount: number;
  actualShippingFee: number;
  grandTotal: number;
  codAmount: number;
  ckAmount: number;
  trackingCode: string | null;
  paymentMethod: 'COD' | 'CK';
  paymentStatus: 'unpaid' | 'paid';
  status: OrderStatus;
  cancelReason: string | null;
  note: string;
  itemsSummary: string;
  totalQuantity: number;
  waybillCreatedAt: number | null;
  deliveredAt: number | null;
  returnedAt: number | null;
  createdByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface OrderDetailDto extends OrderListItemDto {
  items: OrderItemDto[];
  statusLogs: OrderStatusLogDto[];
}

export type OrderStatusCounts = {
  all: number;
} & Record<OrderStatus, number>;

export interface OrderListSummary {
  totalAmount: number;
  actualShippingFee: number;
  codAmount: number;
  ckAmount: number;
  totalQuantity: number;
}

export interface ReportProductRow {
  productId: number;
  sku: string;
  productName: string;
  quantitySold: number;
  sharePercent: number;
  revenue: number;
}

export interface ReportDayRow {
  date: string;
  label: string;
  orderCount: number;
  quantitySold: number;
  goodsRevenue: number;
  shippingFee: number;
  codTotal: number;
  ckTotal: number;
}

export interface ReportSourceRow {
  source: OrderSource;
  label: string;
  orderCount: number;
  quantitySold: number;
  goodsRevenue: number;
  codTotal: number;
  ckTotal: number;
}

export interface ReportDto {
  period: 'day' | 'week' | 'month' | 'custom';
  startDate: string;
  endDate: string;
  paymentMethod: 'all' | 'COD' | 'CK';
  source: 'all' | OrderSource;
  orderCount: number;
  totalQuantitySold: number;
  productRevenue: number;
  goodsRevenue: number;
  shippingTotal: number;
  totalCod: number;
  totalCk: number;
  totalRevenue: number;
  returnedCount: number;
  cancelledCount: number;
  byProduct: ReportProductRow[];
  bySource: ReportSourceRow[];
  byPaymentMethod: {
    COD: { count: number; amount: number };
    CK: { count: number; amount: number };
  };
  byDay: ReportDayRow[];
}

export interface DashboardDto {
  todayDate: string;
  todayOrderCount: number;
  todayTotalQuantity: number;
  todayRevenue: number;
  todayCod: number;
  todayCk: number;
  todayReturnedCount: number;
  todayCancelledCount: number;
  lowStockProducts: ProductDto[];
  outOfStockProducts: ProductDto[];
  recentOrders: OrderListItemDto[];
}

export interface UserDto {
  id: number;
  name: string;
  username: string;
  role: 'admin' | 'staff';
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}
