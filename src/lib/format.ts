export function formatMoney(value: number): string {
  const integer = Math.trunc(Number.isFinite(value) ? value : 0);
  const absFormatted = Math.abs(integer)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${integer < 0 ? '-' : ''}${absFormatted}đ`;
}

export function formatMoneyInputDigits(value: number): string {
  const integer = Math.max(0, Math.trunc(Number.isFinite(value) ? value : 0));
  if (integer === 0) return '0';
  return integer.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseMoney(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const parsed = Number.parseInt(digits, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
}

/** Alias kept for backward compatibility */
export const formatVnd = formatMoney;

export function normalizePhone(raw: string): string {
  return raw.replace(/\s+/g, '');
}

export function formatNumber(value: number): string {
  const integer = Math.trunc(Number.isFinite(value) ? value : 0);
  return integer.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function getStockStatus(
  stockQuantity: number,
  lowStockThreshold: number
): {
  key: 'in_stock' | 'low_stock' | 'out_of_stock';
  label: string;
} {
  if (stockQuantity <= 0) {
    return { key: 'out_of_stock', label: 'Hết hàng' };
  }
  if (stockQuantity <= lowStockThreshold) {
    return { key: 'low_stock', label: 'Sắp hết' };
  }
  return { key: 'in_stock', label: 'Còn hàng' };
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  new: 'Mới',
  waybill_created: 'Đã tạo đơn',
  handed_to_carrier: 'Đã giao vận chuyển',
  delivering: 'Đang giao hàng',
  delivered: 'Đã giao hàng',
  returned: 'Hoàn hàng',
  cancelled: 'Hủy',
};

export function getOrderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

export const ORDER_SOURCE_LABELS: Record<string, string> = {
  threads: 'Threads',
  facebook: 'Facebook',
  instagram: 'Instagram',
  zalo: 'Zalo',
  tiktok: 'TikTok',
  other: 'Khác',
  unknown: 'Chưa xác định',
};

export function getOrderSourceLabel(source: string): string {
  return ORDER_SOURCE_LABELS[source] ?? source;
}

export function getPaymentStatusLabel(status: string): string {
  return status === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán';
}

export function getMovementTypeLabel(type: string): string {
  switch (type) {
    case 'import':
      return 'Nhập kho';
    case 'sale':
      return 'Bán hàng';
    case 'cancel_return':
      return 'Hoàn kho hủy đơn';
    case 'order_return':
      return 'Hoàn kho hoàn hàng';
    case 'adjust':
      return 'Điều chỉnh';
    default:
      return type;
  }
}

export function getRoleLabel(role: string): string {
  return role === 'admin' ? 'Quản trị' : 'Nhân viên';
}
