import { Suspense } from 'react';
import OrdersPageClient from './page-client';
import { Skeleton } from '@/components/ui/skeleton';

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      }
    >
      <OrdersPageClient />
    </Suspense>
  );
}
