import { Badge, type badgeVariants } from '@/components/ui/badge';
import type { VariantProps } from 'class-variance-authority';
import {
  getOrderSourceLabel,
  getOrderStatusLabel,
  getPaymentStatusLabel,
} from '@/lib/format';
import { getStockStatus } from '@/lib/format';

type BadgeVariant = VariantProps<typeof badgeVariants>['variant'];

const STATUS_VARIANTS: Record<string, BadgeVariant> = {
  new: 'status-new',
  waybill_created: 'status-waybill_created',
  handed_to_carrier: 'status-handed_to_carrier',
  delivering: 'status-delivering',
  delivered: 'status-delivered',
  returned: 'status-returned',
  cancelled: 'status-cancelled',
};

const SOURCE_VARIANTS: Record<string, BadgeVariant> = {
  threads: 'source-threads',
  facebook: 'source-facebook',
  instagram: 'source-instagram',
  zalo: 'source-zalo',
  tiktok: 'source-tiktok',
  other: 'source-other',
  unknown: 'source-unknown',
};

export function OrderStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={STATUS_VARIANTS[status] ?? 'secondary'}>
      {getOrderStatusLabel(status)}
    </Badge>
  );
}

export function PaymentMethodBadge({ method }: { method: 'COD' | 'CK' }) {
  return (
    <Badge variant={method === 'COD' ? 'payment-COD' : 'payment-CK'}>{method}</Badge>
  );
}

export function PaymentStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant={status === 'paid' ? 'payment-paid' : 'payment-unpaid'}>
      {getPaymentStatusLabel(status)}
    </Badge>
  );
}

export function SourceBadge({ source }: { source: string }) {
  return (
    <Badge variant={SOURCE_VARIANTS[source] ?? 'source-unknown'}>
      <span className="size-1.5 shrink-0 rounded-full" aria-hidden="true" />
      {getOrderSourceLabel(source)}
    </Badge>
  );
}

export function StockStatusBadge({
  stockQuantity,
  lowStockThreshold,
}: {
  stockQuantity: number;
  lowStockThreshold: number;
}) {
  const status = getStockStatus(stockQuantity, lowStockThreshold);
  const variantMap: Record<string, BadgeVariant> = {
    in_stock: 'stock-in_stock',
    low_stock: 'stock-low_stock',
    out_of_stock: 'stock-out_of_stock',
  };
  return <Badge variant={variantMap[status.key]}>{status.label}</Badge>;
}
