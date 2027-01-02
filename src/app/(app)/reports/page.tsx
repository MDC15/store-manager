import { Suspense } from 'react';
import ReportsPageClient from './page-client';
import { Skeleton } from '@/components/ui/skeleton';

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-80 rounded-xl" />
        </div>
      }
    >
      <ReportsPageClient />
    </Suspense>
  );
}
