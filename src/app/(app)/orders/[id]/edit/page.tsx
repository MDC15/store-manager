'use client';

import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import type { OrderDetailDto } from '@/server/types';
import { OrderForm } from '@/components/order-form';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';

export default function EditOrderPage() {
  const params = useParams<{ id: string }>();
  const orderId = Number(params.id);
  const [order, setOrder] = React.useState<OrderDetailDto | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await apiFetch<OrderDetailDto>(`/api/orders/${orderId}`);
        if (active) setOrder(res);
      } catch (err) {
        const message = getErrorMessage(err, 'Không thể tải đơn hàng');
        if (active) {
          setError(message);
          toast.error(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    if (Number.isInteger(orderId) && orderId > 0) void load();
    else {
      setError('Mã đơn hàng không hợp lệ');
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [orderId]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-96 rounded-xl" />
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

  if (order.status !== 'new') {
    return (
      <div className="space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link href={`/orders/${order.id}`}>
            <ArrowLeft className="size-4" /> Quay lại chi tiết đơn
          </Link>
        </Button>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <AlertTriangle className="size-6" />
            </div>
            <h1 className="text-lg font-semibold text-slate-900">
              Không thể sửa đơn hàng
            </h1>
            <p className="max-w-md text-sm text-slate-500">
              Chỉ đơn hàng đang ở trạng thái <strong>Mới</strong> mới được phép chỉnh sửa nội dung.
              Đơn {order.code} hiện ở trạng thái khác.
            </p>
            <Button asChild>
              <Link href={`/orders/${order.id}`}>Xem chi tiết đơn</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <OrderForm mode="edit" order={order} />;
}
