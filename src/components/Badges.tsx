import {
  getOrderStatusLabel,
  getPaymentStatusLabel,
  getStockStatus,
} from '../lib/format';
import type { OrderStatus } from '../server/types';

export function StockBadge({
  stockQuantity,
  lowStockThreshold,
}: {
  stockQuantity: number;
  lowStockThreshold: number;
}) {
  const status = getStockStatus(stockQuantity, lowStockThreshold);
  const cls =
    status.key === 'out_of_stock'
      ? 'bg-red-50 text-red-700 border-red-200'
      : status.key === 'low_stock'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
      {status.label}
    </span>
  );
}

export function PaymentMethodBadge({ method }: { method: 'COD' | 'CK' }) {
  const cls =
    method === 'COD'
      ? 'bg-amber-50 text-amber-900 border-amber-300'
      : 'bg-sky-50 text-sky-900 border-sky-300';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold ${cls}`}>
      {method === 'COD' ? 'COD' : 'CK'}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: 'unpaid' | 'paid' }) {
  const cls =
    status === 'paid'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${cls}`}>
      {getPaymentStatusLabel(status)}
    </span>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const styles: Record<OrderStatus, string> = {
    new: 'bg-slate-100 text-slate-700 border-slate-300',
    waybill_created: 'bg-blue-50 text-blue-700 border-blue-200',
    handed_to_carrier: 'bg-purple-50 text-purple-700 border-purple-200',
    delivering: 'bg-orange-50 text-orange-700 border-orange-200',
    delivered: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    returned: 'bg-red-50 text-red-700 border-red-200',
    cancelled: 'bg-slate-100 text-red-700 border-red-300',
  };
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${styles[status]}`}>
      {getOrderStatusLabel(status)}
    </span>
  );
}
