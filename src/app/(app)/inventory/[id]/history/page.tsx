'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, ArrowLeft, History, RotateCcw } from 'lucide-react';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatMoney, getMovementTypeLabel } from '@/lib/format';
import { formatVnDateTime } from '@/lib/timezone';
import type { ProductDto, StockMovementDto } from '@/server/types';
import { StockStatusBadge } from '@/components/badges';
import { EmptyState, PageHeader } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface HistoryResponse {
  product: ProductDto;
  movements: StockMovementDto[];
}

export default function ProductHistoryPage() {
  const params = useParams<{ id: string }>();
  const productId = Number(params.id);
  const [data, setData] = React.useState<HistoryResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<HistoryResponse>(`/api/products/${productId}/history`);
      setData(res);
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể tải lịch sử kho');
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  React.useEffect(() => {
    if (Number.isInteger(productId) && productId > 0) void load();
    else {
      setError('Mã sản phẩm không hợp lệ');
      setLoading(false);
    }
  }, [productId, load]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-80 rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Không thể tải lịch sử kho"
        description={error || 'Sản phẩm không tồn tại'}
        action={
          <Button asChild>
            <Link href="/inventory">Về tồn kho</Link>
          </Button>
        }
      />
    );
  }

  const { product, movements } = data;

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm" className="-ml-2">
        <Link href="/inventory">
          <ArrowLeft className="size-4" /> Tồn kho
        </Link>
      </Button>

      <PageHeader
        title={`Lịch sử kho · ${product.name}`}
        description={`SKU ${product.sku} · Đơn giá ${formatMoney(product.price)}`}
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RotateCcw className="size-4" /> Làm mới
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="gap-0 py-4">
          <CardContent className="px-4">
            <p className="text-xs font-medium text-slate-500">Tồn kho hiện tại</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{product.stockQuantity}</p>
          </CardContent>
        </Card>
        <Card className="gap-0 py-4">
          <CardContent className="px-4">
            <p className="text-xs font-medium text-slate-500">Trạng thái</p>
            <div className="mt-2">
              <StockStatusBadge
                stockQuantity={product.stockQuantity}
                lowStockThreshold={product.lowStockThreshold}
              />
            </div>
          </CardContent>
        </Card>
        <Card className="gap-0 py-4">
          <CardContent className="px-4">
            <p className="text-xs font-medium text-slate-500">Ngưỡng cảnh báo</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {product.lowStockThreshold}
            </p>
          </CardContent>
        </Card>
      </div>

      {movements.length === 0 ? (
        <EmptyState
          icon={History}
          title="Chưa có biến động kho"
          description="Các lần nhập kho, bán hàng, hủy/hoàn đơn và điều chỉnh sẽ hiển thị tại đây."
        />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Thời gian</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead className="text-right">Thay đổi</TableHead>
                  <TableHead className="text-right">Tồn sau</TableHead>
                  <TableHead>Đơn hàng</TableHead>
                  <TableHead>Lý do</TableHead>
                  <TableHead className="pr-5">Người thực hiện</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="pl-5 text-xs text-slate-500">
                      {formatVnDateTime(m.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{getMovementTypeLabel(m.type)}</Badge>
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right font-semibold tabular-nums',
                        m.quantityChange > 0
                          ? 'text-emerald-600'
                          : m.quantityChange < 0
                            ? 'text-rose-600'
                            : 'text-slate-500'
                      )}
                    >
                      {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m.stockAfter}</TableCell>
                    <TableCell>
                      {m.orderId ? (
                        <Link
                          href={`/orders/${m.orderId}`}
                          className="text-primary hover:underline"
                        >
                          {m.orderCode ?? `#${m.orderId}`}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[260px] whitespace-normal text-slate-600">
                      {m.reason || '—'}
                    </TableCell>
                    <TableCell className="pr-5 text-slate-600">{m.createdByName}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
