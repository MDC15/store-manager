'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  MapPin,
  PackageCheck,
  Phone,
  RotateCcw,
  Save,
  StickyNote,
  Truck,
  User,
  Wallet,
  XCircle,
} from 'lucide-react';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import {
  formatMoney,
  getOrderSourceLabel,
  getOrderStatusLabel,
} from '@/lib/format';
import { formatVnDateTime } from '@/lib/timezone';
import type { OrderDetailDto } from '@/server/types';
import {
  OrderStatusBadge,
  PaymentMethodBadge,
  PaymentStatusBadge,
  SourceBadge,
} from '@/components/badges';
import { ConfirmActionDialog } from '@/components/confirm-action-dialog';
import { EmptyState } from '@/components/empty-state';
import { WaybillDialog } from '@/components/waybill-dialog';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

type ConfirmKind = 'handed_to_carrier' | 'delivering' | 'delivered' | 'cancel' | 'return';

const CONFIRM_CONFIG: Record<
  ConfirmKind,
  {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    requireText?: boolean;
    textLabel?: string;
  }
> = {
  handed_to_carrier: {
    title: 'Xác nhận đã giao vận chuyển?',
    description: 'Đơn hàng sẽ chuyển sang trạng thái Đã giao vận chuyển.',
    confirmLabel: 'Xác nhận',
  },
  delivering: {
    title: 'Xác nhận đang giao hàng?',
    description: 'Đơn hàng sẽ chuyển sang trạng thái Đang giao hàng.',
    confirmLabel: 'Xác nhận',
  },
  delivered: {
    title: 'Xác nhận đã giao hàng?',
    description: 'Đơn hàng sẽ chuyển sang trạng thái Đã giao hàng.',
    confirmLabel: 'Xác nhận',
  },
  cancel: {
    title: 'Hủy đơn hàng?',
    description:
      'Đơn hàng sẽ chuyển sang trạng thái Hủy, tồn kho được hoàn lại và đơn không tính vào báo cáo bán hàng.',
    confirmLabel: 'Hủy đơn',
    destructive: true,
    requireText: true,
    textLabel: 'Lý do hủy đơn *',
  },
  return: {
    title: 'Xác nhận hoàn hàng?',
    description:
      'Đơn hàng sẽ chuyển sang trạng thái Hoàn hàng, tồn kho được hoàn lại và đơn không tính vào báo cáo bán hàng.',
    confirmLabel: 'Xác nhận hoàn hàng',
    destructive: true,
    requireText: true,
    textLabel: 'Lý do hoàn hàng *',
  },
};

export default function OrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = Number(params.id);
  const [order, setOrder] = React.useState<OrderDetailDto | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [confirmKind, setConfirmKind] = React.useState<ConfirmKind | null>(null);
  const [processing, setProcessing] = React.useState(false);
  const [waybillOpen, setWaybillOpen] = React.useState(false);
  const [waybillMode, setWaybillMode] = React.useState<'create' | 'edit'>('create');
  const [paymentChanging, setPaymentChanging] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<OrderDetailDto>(`/api/orders/${orderId}`);
      setOrder(res);
    } catch (err) {
      setError(getErrorMessage(err, 'Không thể tải chi tiết đơn hàng'));
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  React.useEffect(() => {
    if (Number.isInteger(orderId) && orderId > 0) void load();
    else {
      setError('Mã đơn hàng không hợp lệ');
      setLoading(false);
    }
  }, [orderId, load]);

  const handleConfirm = async (text: string) => {
    if (!order || !confirmKind) return;
    setProcessing(true);
    try {
      let updated: OrderDetailDto;
      if (confirmKind === 'cancel') {
        updated = await apiFetch<OrderDetailDto>(`/api/orders/${order.id}/cancel`, {
          method: 'POST',
          body: JSON.stringify({ reason: text }),
        });
        toast.success('Đã hủy đơn hàng và hoàn lại tồn kho');
      } else if (confirmKind === 'return') {
        updated = await apiFetch<OrderDetailDto>(`/api/orders/${order.id}/return`, {
          method: 'POST',
          body: JSON.stringify({ reason: text }),
        });
        toast.success('Đã xác nhận hoàn hàng và hoàn lại tồn kho');
      } else {
        updated = await apiFetch<OrderDetailDto>(`/api/orders/${order.id}/status`, {
          method: 'POST',
          body: JSON.stringify({ status: confirmKind, note: '' }),
        });
        toast.success(
          `Đã chuyển trạng thái sang ${getOrderStatusLabel(confirmKind)}`
        );
      }
      setOrder(updated);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể cập nhật trạng thái đơn'));
      throw err;
    } finally {
      setProcessing(false);
    }
  };

  const togglePaymentStatus = async () => {
    if (!order) return;
    const next = order.paymentStatus === 'paid' ? 'unpaid' : 'paid';
    setPaymentChanging(true);
    try {
      const updated = await apiFetch<OrderDetailDto>(`/api/orders/${order.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({ paymentStatus: next }),
      });
      setOrder(updated);
      toast.success(
        next === 'paid' ? 'Đã đánh dấu đã thanh toán' : 'Đã chuyển về chưa thanh toán'
      );
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể cập nhật trạng thái thanh toán'));
    } finally {
      setPaymentChanging(false);
    }
  };

  if (loading && !order) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-48" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-80 rounded-xl lg:col-span-2" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Không thể tải đơn hàng"
        description={error || 'Đơn hàng không tồn tại'}
        action={
          <Button asChild>
            <Link href="/orders">Về danh sách đơn</Link>
          </Button>
        }
      />
    );
  }

  const confirmConfig = confirmKind ? CONFIRM_CONFIG[confirmKind] : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <Button asChild variant="ghost" size="sm" className="-ml-2">
            <Link href="/orders">
              <ArrowLeft className="size-4" /> Danh sách đơn hàng
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{order.code}</h1>
            <OrderStatusBadge status={order.status} />
            <SourceBadge source={order.source} />
          </div>
          <p className="text-sm text-slate-500">
            Tạo lúc {formatVnDateTime(order.createdAt)} bởi {order.createdByName}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {order.status === 'new' ? (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href={`/orders/${order.id}/edit`}>
                  <Edit3 className="size-4" /> Sửa đơn
                </Link>
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setWaybillMode('create');
                  setWaybillOpen(true);
                }}
              >
                <Truck className="size-4" /> Tạo đơn
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmKind('cancel')}
              >
                <XCircle className="size-4" /> Hủy đơn
              </Button>
            </>
          ) : null}

          {order.status === 'waybill_created' ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setWaybillMode('edit');
                  setWaybillOpen(true);
                }}
              >
                <Edit3 className="size-4" /> Sửa vận đơn
              </Button>
              <Button size="sm" onClick={() => setConfirmKind('handed_to_carrier')}>
                <PackageCheck className="size-4" /> Đã giao vận chuyển
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmKind('cancel')}
              >
                <XCircle className="size-4" /> Hủy đơn
              </Button>
            </>
          ) : null}

          {order.status === 'handed_to_carrier' ? (
            <>
              <Button size="sm" onClick={() => setConfirmKind('delivering')}>
                <Truck className="size-4" /> Đang giao hàng
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmKind('return')}
              >
                <RotateCcw className="size-4" /> Hoàn hàng
              </Button>
            </>
          ) : null}

          {order.status === 'delivering' ? (
            <>
              <Button size="sm" onClick={() => setConfirmKind('delivered')}>
                <CheckCircle2 className="size-4" /> Đã giao hàng
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setConfirmKind('return')}
              >
                <RotateCcw className="size-4" /> Hoàn hàng
              </Button>
            </>
          ) : null}

          {order.status === 'delivered' ? (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              onClick={() => setConfirmKind('return')}
            >
              <RotateCcw className="size-4" /> Hoàn hàng
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="text-base">Thông tin khách hàng</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 px-5 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  <User className="size-4" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Khách hàng</p>
                  <p className="font-medium text-slate-900">{order.customerName}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  <Phone className="size-4" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Số điện thoại</p>
                  <p className="font-medium text-slate-900">{order.customerPhone}</p>
                </div>
              </div>
              <div className="flex items-start gap-3 sm:col-span-2">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  <MapPin className="size-4" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Địa chỉ giao hàng</p>
                  <p className="font-medium text-slate-900">{order.customerAddress}</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  <Wallet className="size-4" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Nguồn đơn</p>
                  <p className="font-medium text-slate-900">
                    {getOrderSourceLabel(order.source)}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  <StickyNote className="size-4" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">Ghi chú</p>
                  <p className="whitespace-pre-wrap text-sm text-slate-700">
                    {order.note || 'Không có ghi chú'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="gap-4 overflow-hidden py-5">
            <CardHeader className="px-5">
              <CardTitle className="text-base">Sản phẩm ({order.totalQuantity})</CardTitle>
              <CardDescription>
                Giá và tên sản phẩm được lưu tại thời điểm tạo đơn, không thay đổi khi cập nhật sản phẩm.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-5">Sản phẩm</TableHead>
                    <TableHead className="text-right">Đơn giá</TableHead>
                    <TableHead className="text-right">SL</TableHead>
                    <TableHead className="pr-5 text-right">Thành tiền</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {order.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="pl-5">
                        <p className="font-medium text-slate-800">{item.productNameSnapshot}</p>
                        <p className="text-xs text-slate-400">SKU {item.productSku}</p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(item.unitPriceSnapshot)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                      <TableCell className="pr-5 text-right font-medium tabular-nums">
                        {formatMoney(item.lineTotal)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="size-4 text-slate-500" /> Lịch sử trạng thái
              </CardTitle>
            </CardHeader>
            <CardContent className="px-5">
              {order.statusLogs.length === 0 ? (
                <p className="text-sm text-slate-500">Chưa có lịch sử trạng thái.</p>
              ) : (
                <ol className="relative space-y-4 border-l border-slate-200 pl-5">
                  {order.statusLogs.map((log) => (
                    <li key={log.id} className="relative">
                      <span className="absolute top-1.5 -left-[26.5px] size-2.5 rounded-full border-2 border-white bg-primary" />
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {log.fromStatus
                            ? `${getOrderStatusLabel(log.fromStatus)} → ${getOrderStatusLabel(log.toStatus)}`
                            : getOrderStatusLabel(log.toStatus)}
                        </span>
                        <span className="text-xs text-slate-400">
                          {formatVnDateTime(log.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">Bởi {log.createdByName}</p>
                      {log.note ? (
                        <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
                          {log.note}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="text-base">Thanh toán</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 px-5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Hình thức</span>
                <PaymentMethodBadge method={order.paymentMethod} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Trạng thái thanh toán</span>
                <PaymentStatusBadge status={order.paymentStatus} />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Tiền hàng</span>
                <span className="font-medium tabular-nums">{formatMoney(order.totalAmount)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Phí VC thực tế</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(order.actualShippingFee)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2">
                <span className="text-slate-500">Tổng cộng sau phí VC</span>
                <span className="font-semibold tabular-nums">{formatMoney(order.grandTotal)}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-teal-50 px-3 py-2 text-teal-900">
                <span className="font-medium">Tổng COD</span>
                <span className="font-bold tabular-nums">{formatMoney(order.codAmount)}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-blue-50 px-3 py-2 text-blue-900">
                <span className="font-medium">Tổng CK</span>
                <span className="font-bold tabular-nums">{formatMoney(order.ckAmount)}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-1 w-full"
                disabled={paymentChanging}
                onClick={() => void togglePaymentStatus()}
              >
                <Save className="size-4" />
                {order.paymentStatus === 'paid'
                  ? 'Chuyển về chưa thanh toán'
                  : 'Đánh dấu đã thanh toán'}
              </Button>
            </CardContent>
          </Card>

          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="flex items-center gap-2 text-base">
                <Truck className="size-4 text-slate-500" /> Vận chuyển
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 px-5 text-sm">
              <div>
                <p className="text-xs text-slate-500">Mã vận đơn</p>
                <p className="font-medium text-slate-900">
                  {order.trackingCode || 'Chưa có'}
                </p>
              </div>
              <div className="space-y-1.5 text-xs text-slate-500">
                {order.waybillCreatedAt ? (
                  <p className="flex items-center gap-1.5">
                    <Clock className="size-3.5" /> Tạo vận đơn:{' '}
                    {formatVnDateTime(order.waybillCreatedAt)}
                  </p>
                ) : null}
                {order.deliveredAt ? (
                  <p className="flex items-center gap-1.5 text-emerald-700">
                    <CheckCircle2 className="size-3.5" /> Giao hàng:{' '}
                    {formatVnDateTime(order.deliveredAt)}
                  </p>
                ) : null}
                {order.returnedAt ? (
                  <p className="flex items-center gap-1.5 text-rose-700">
                    <RotateCcw className="size-3.5" /> Hoàn hàng:{' '}
                    {formatVnDateTime(order.returnedAt)}
                  </p>
                ) : null}
              </div>
              {order.cancelReason ? (
                <div className="rounded-lg border border-rose-100 bg-rose-50 px-3 py-2">
                  <p className="text-xs font-medium text-rose-700">Lý do hủy/hoàn</p>
                  <p className="mt-0.5 text-sm text-rose-900">{order.cancelReason}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>

      {waybillDialogElement(order, waybillOpen, waybillMode, setWaybillOpen, setOrder)}

      {confirmConfig ? (
        <ConfirmActionDialog
          open={!!confirmKind}
          onOpenChange={(open) => {
            if (!open && !processing) setConfirmKind(null);
          }}
          title={confirmConfig.title}
          description={confirmConfig.description}
          confirmLabel={confirmConfig.confirmLabel}
          destructive={confirmConfig.destructive}
          requireText={confirmConfig.requireText}
          textLabel={confirmConfig.textLabel}
          textPlaceholder="Nhập lý do cụ thể..."
          onConfirm={handleConfirm}
        />
      ) : null}
    </div>
  );
}

function waybillDialogElement(
  order: OrderDetailDto,
  open: boolean,
  mode: 'create' | 'edit',
  setOpen: (open: boolean) => void,
  setOrder: React.Dispatch<React.SetStateAction<OrderDetailDto | null>>
) {
  return (
    <WaybillDialog
      open={open}
      onOpenChange={setOpen}
      order={order}
      mode={mode}
      onSaved={(updated) => setOrder(updated)}
    />
  );
}
