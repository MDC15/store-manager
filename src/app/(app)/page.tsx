'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  ClipboardList,
  PackageX,
  PlusCircle,
  RotateCcw,
  TrendingUp,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatMoney, formatNumber } from '@/lib/format';
import { formatVnDateTime } from '@/lib/timezone';
import type { DashboardDto } from '@/server/types';
import { OrderStatusBadge, PaymentMethodBadge, SourceBadge } from '@/components/badges';
import { EmptyState, PageHeader } from '@/components/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default function DashboardPage() {
  const [data, setData] = React.useState<DashboardDto | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<DashboardDto>('/api/dashboard');
      setData(res);
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể tải tổng quan');
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-48" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Không thể tải dữ liệu tổng quan"
        description={error}
        action={
          <Button onClick={() => void load()}>
            <RotateCcw className="size-4" /> Thử lại
          </Button>
        }
      />
    );
  }

  if (!data) return null;

  const kpis = [
    {
      label: 'Đơn hợp lệ hôm nay',
      value: formatNumber(data.todayOrderCount),
      icon: ClipboardList,
      hint: `${formatNumber(data.todayTotalQuantity)} sản phẩm đã bán`,
    },
    {
      label: 'Doanh thu tiền hàng',
      value: formatMoney(data.todayRevenue),
      icon: TrendingUp,
      hint: 'Không gồm phí VC thực tế',
    },
    {
      label: 'Tổng COD hôm nay',
      value: formatMoney(data.todayCod),
      icon: Wallet,
      hint: 'Các đơn thanh toán COD',
    },
    {
      label: 'Tổng CK hôm nay',
      value: formatMoney(data.todayCk),
      icon: Wallet,
      hint: 'Các đơn chuyển khoản',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tổng quan"
        description={`Hôm nay ${data.todayDate} (giờ Việt Nam)`}
        actions={
          <Button asChild>
            <Link href="/orders/new">
              <PlusCircle className="size-4" /> Tạo đơn hàng
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="gap-3 py-5">
              <CardContent className="px-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="text-xl font-bold tracking-tight text-slate-900">
                      {kpi.value}
                    </p>
                  </div>
                  <div className="flex size-9 items-center justify-center rounded-lg bg-teal-50 text-primary">
                    <Icon className="size-4" />
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-400">{kpi.hint}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-sm">Đơn hoàn hàng hôm nay</CardTitle>
            <CardDescription>Không tính vào doanh số bán</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between px-5">
            <span className="text-2xl font-bold text-rose-600">
              {formatNumber(data.todayReturnedCount)}
            </span>
            <RotateCcw className="size-5 text-rose-400" />
          </CardContent>
        </Card>
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-sm">Đơn đã hủy hôm nay</CardTitle>
            <CardDescription>Không tính vào doanh số bán</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between px-5">
            <span className="text-2xl font-bold text-slate-600">
              {formatNumber(data.todayCancelledCount)}
            </span>
            <XCircle className="size-5 text-slate-400" />
          </CardContent>
        </Card>
        <Card className="gap-3 py-5">
          <CardHeader className="px-5">
            <CardTitle className="text-sm">Cảnh báo tồn kho</CardTitle>
            <CardDescription>
              {data.outOfStockProducts.length} hết hàng · {data.lowStockProducts.length} sắp hết
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center justify-between px-5">
            <span className="text-2xl font-bold text-amber-600">
              {data.outOfStockProducts.length + data.lowStockProducts.length}
            </span>
            <Button asChild variant="ghost" size="sm">
              <Link href="/inventory">
                Xem kho <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="gap-4 py-5 xl:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between px-5">
            <div className="space-y-1">
              <CardTitle className="text-base">Đơn hàng gần đây</CardTitle>
              <CardDescription>5 đơn mới nhất</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/orders">
                Tất cả đơn <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="px-0">
            {data.recentOrders.length === 0 ? (
              <div className="px-5">
                <EmptyState
                  icon={ClipboardList}
                  title="Chưa có đơn hàng nào"
                  description="Tạo đơn đầu tiên để bắt đầu quản lý bán hàng."
                  action={
                    <Button asChild size="sm">
                      <Link href="/orders/new">
                        <PlusCircle className="size-4" /> Tạo đơn hàng
                      </Link>
                    </Button>
                  }
                />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Mã đơn</TableHead>
                    <TableHead>Khách hàng</TableHead>
                    <TableHead>Nguồn</TableHead>
                    <TableHead>Trạng thái</TableHead>
                    <TableHead>Thanh toán</TableHead>
                    <TableHead className="text-right">Tổng tiền</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.recentOrders.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell>
                        <Link
                          href={`/orders/${order.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {order.code}
                        </Link>
                        <p className="text-xs text-slate-400">
                          {formatVnDateTime(order.createdAt)}
                        </p>
                      </TableCell>
                      <TableCell>
                        <p className="font-medium text-slate-800">{order.customerName}</p>
                        <p className="text-xs text-slate-400">{order.customerPhone}</p>
                      </TableCell>
                      <TableCell>
                        <SourceBadge source={order.source} />
                      </TableCell>
                      <TableCell>
                        <OrderStatusBadge status={order.status} />
                      </TableCell>
                      <TableCell>
                        <PaymentMethodBadge method={order.paymentMethod} />
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(
                          order.paymentMethod === 'COD'
                            ? order.codAmount
                            : order.ckAmount
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="gap-4 py-5">
            <CardHeader className="flex flex-row items-center justify-between px-5">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Boxes className="size-4 text-primary" /> Sắp hết hàng
                </CardTitle>
                <CardDescription>Tồn kho thấp hơn hoặc bằng ngưỡng</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-5">
              {data.lowStockProducts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500">
                  Không có sản phẩm nào sắp hết hàng
                </p>
              ) : (
                <div className="space-y-2">
                  {data.lowStockProducts.slice(0, 6).map((p) => (
                    <Link
                      key={p.id}
                      href="/inventory"
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm hover:bg-slate-50"
                    >
                      <div>
                        <p className="font-medium text-slate-800">{p.name}</p>
                        <p className="text-xs text-slate-400">SKU {p.sku}</p>
                      </div>
                      <Badge variant="stock-low_stock">Còn {p.stockQuantity}</Badge>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="flex items-center gap-2 text-base">
                <PackageX className="size-4 text-rose-500" /> Hết hàng
              </CardTitle>
              <CardDescription>Sản phẩm cần nhập thêm</CardDescription>
            </CardHeader>
            <CardContent className="px-5">
              {data.outOfStockProducts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500">
                  Không có sản phẩm nào hết hàng
                </p>
              ) : (
                <div className="space-y-2">
                  {data.outOfStockProducts.slice(0, 6).map((p) => (
                    <Link
                      key={p.id}
                      href="/inventory"
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm hover:bg-slate-50"
                    >
                      <div>
                        <p className="font-medium text-slate-800">{p.name}</p>
                        <p className="text-xs text-slate-400">SKU {p.sku}</p>
                      </div>
                      <Badge variant="stock-out_of_stock">Hết hàng</Badge>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
