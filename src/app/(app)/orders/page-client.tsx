'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  PlusCircle,
  ReceiptText,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { ALL_ORDER_SOURCE_OPTIONS } from '@/lib/sources';
import { formatVnDateTime } from '@/lib/timezone';
import { ORDER_STATUS_LABELS } from '@/lib/format';
import type {
  OrderListItemDto,
  OrderListSummary,
  OrderStatusCounts,
} from '@/server/types';
import { OrderStatusBadge, PaymentMethodBadge, SourceBadge } from '@/components/badges';
import { DatePicker } from '@/components/date-picker';
import { EmptyState, PageHeader } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface OrdersResponse {
  items: OrderListItemDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  statusCounts: OrderStatusCounts;
  summary: OrderListSummary;
}

const STATUS_TABS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'new', label: ORDER_STATUS_LABELS.new },
  { value: 'waybill_created', label: ORDER_STATUS_LABELS.waybill_created },
  { value: 'handed_to_carrier', label: ORDER_STATUS_LABELS.handed_to_carrier },
  { value: 'delivering', label: ORDER_STATUS_LABELS.delivering },
  { value: 'delivered', label: ORDER_STATUS_LABELS.delivered },
  { value: 'returned', label: ORDER_STATUS_LABELS.returned },
  { value: 'cancelled', label: ORDER_STATUS_LABELS.cancelled },
];

const PAGE_SIZE = 20;

export default function OrdersPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const status = searchParams.get('status') ?? 'all';
  const paymentMethod = searchParams.get('paymentMethod') ?? 'all';
  const source = searchParams.get('source') ?? 'all';
  const from = searchParams.get('from') ?? undefined;
  const to = searchParams.get('to') ?? undefined;
  const search = searchParams.get('search') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const [searchInput, setSearchInput] = React.useState(search);
  const [data, setData] = React.useState<OrdersResponse | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    setSearchInput(search);
  }, [search]);

  const buildQuery = React.useCallback(
    (overrides?: Record<string, string | undefined>, includePage = true) => {
      const params = new URLSearchParams();
      const current: Record<string, string | undefined> = {
        status: status === 'all' ? undefined : status,
        paymentMethod: paymentMethod === 'all' ? undefined : paymentMethod,
        source: source === 'all' ? undefined : source,
        from,
        to,
        search: search || undefined,
        page: page > 1 ? String(page) : undefined,
      };
      const merged = { ...current, ...overrides };
      for (const [key, value] of Object.entries(merged)) {
        if (value) params.set(key, value);
      }
      if (!includePage) params.delete('page');
      const qs = params.toString();
      return qs ? `?${qs}` : '';
    },
    [status, paymentMethod, source, from, to, search, page]
  );

  const updateParams = React.useCallback(
    (changes: Record<string, string | undefined>) => {
      const next: Record<string, string | undefined> = {
        status: status === 'all' ? undefined : status,
        paymentMethod: paymentMethod === 'all' ? undefined : paymentMethod,
        source: source === 'all' ? undefined : source,
        from,
        to,
        search: search || undefined,
        ...changes,
      };
      // Any filter change resets page to 1 unless page explicitly given
      if (!('page' in changes)) next.page = undefined;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(next)) {
        if (value) params.set(key, value);
      }
      const qs = params.toString();
      router.replace(qs ? `/orders?${qs}` : '/orders', { scroll: false });
    },
    [router, status, paymentMethod, source, from, to, search]
  );

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (status !== 'all') params.set('status', status);
      if (paymentMethod !== 'all') params.set('paymentMethod', paymentMethod);
      if (source !== 'all') params.set('source', source);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (search) params.set('search', search);
      params.set('page', String(page));
      params.set('pageSize', String(PAGE_SIZE));
      const res = await apiFetch<OrdersResponse>(`/api/orders?${params.toString()}`);
      setData(res);
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể tải danh sách đơn hàng');
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, [status, paymentMethod, source, from, to, search, page]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Sync debounced search to URL
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput.trim() !== search) {
        updateParams({ search: searchInput.trim() || undefined });
      }
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const columns = React.useMemo<ColumnDef<OrderListItemDto>[]>(
    () => [
      {
        accessorKey: 'code',
        header: 'Mã đơn',
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <Link
              href={`/orders/${row.original.id}`}
              className="font-semibold text-primary hover:underline"
            >
              {row.original.code}
            </Link>
            {row.original.trackingCode ? (
              <p className="text-xs text-slate-500">VD: {row.original.trackingCode}</p>
            ) : null}
            <p className="text-xs text-slate-400">{formatVnDateTime(row.original.createdAt)}</p>
          </div>
        ),
      },
      {
        accessorKey: 'customerName',
        header: 'Khách hàng',
        cell: ({ row }) => (
          <div className="max-w-[200px] space-y-0.5 whitespace-normal">
            <p className="font-medium text-slate-800">{row.original.customerName}</p>
            <p className="text-xs text-slate-500">{row.original.customerPhone}</p>
            <p className="line-clamp-1 text-xs text-slate-400">{row.original.customerAddress}</p>
          </div>
        ),
      },
      {
        accessorKey: 'source',
        header: 'Nguồn',
        cell: ({ row }) => <SourceBadge source={row.original.source} />,
      },
      {
        accessorKey: 'itemsSummary',
        header: 'Sản phẩm',
        cell: ({ row }) => (
          <div className="max-w-[220px] whitespace-normal">
            <p className="line-clamp-2 text-xs text-slate-600">{row.original.itemsSummary}</p>
            <p className="mt-0.5 text-xs text-slate-400">
              {row.original.totalQuantity} sản phẩm
            </p>
          </div>
        ),
      },
      {
        accessorKey: 'totalAmount',
        header: () => <div className="text-right">Tiền hàng</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            {formatMoney(row.original.totalAmount)}
          </div>
        ),
      },
      {
        accessorKey: 'actualShippingFee',
        header: () => <div className="text-right">Phí VC thực tế</div>,
        cell: ({ row }) => (
          <div className="text-right tabular-nums text-slate-600">
            {formatMoney(row.original.actualShippingFee)}
          </div>
        ),
      },
      {
        accessorKey: 'codAmount',
        header: () => <div className="text-right">Tổng COD</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            {formatMoney(row.original.codAmount)}
          </div>
        ),
      },
      {
        accessorKey: 'ckAmount',
        header: () => <div className="text-right">Tổng CK</div>,
        cell: ({ row }) => (
          <div className="text-right font-medium tabular-nums">
            {formatMoney(row.original.ckAmount)}
          </div>
        ),
      },
      {
        accessorKey: 'paymentMethod',
        header: 'Thanh toán',
        cell: ({ row }) => (
          <div className="flex flex-col items-start gap-1">
            <PaymentMethodBadge method={row.original.paymentMethod} />
            <span className="text-[11px] text-slate-500">
              {row.original.paymentStatus === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán'}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Trạng thái',
        cell: ({ row }) => <OrderStatusBadge status={row.original.status} />,
      },
    ],
    []
  );

  const table = useReactTable({
    data: data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualFiltering: true,
    manualSorting: true,
    pageCount: data?.totalPages ?? 0,
    state: {
      pagination: { pageIndex: page - 1, pageSize: PAGE_SIZE },
    },
  });

  const hasActiveFilters =
    status !== 'all' ||
    paymentMethod !== 'all' ||
    source !== 'all' ||
    !!from ||
    !!to ||
    !!search;

  const resetFilters = () => {
    setSearchInput('');
    router.replace('/orders', { scroll: false });
  };

  const counts = data?.statusCounts;

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Đơn hàng"
        description="Quản lý, lọc và theo dõi trạng thái tất cả đơn hàng"
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/orders/export${buildQuery(undefined, false)}`}>
                <Download className="size-4" /> Xuất CSV
              </a>
            </Button>
            <Button asChild size="sm">
              <Link href="/orders/new">
                <PlusCircle className="size-4" /> Tạo đơn hàng
              </Link>
            </Button>
          </>
        }
      />

      <Card className="gap-4 py-5">
        <CardContent className="space-y-4 px-5">
          <Tabs value={status} onValueChange={(value) => updateParams({ status: value === 'all' ? undefined : value })}>
            <TabsList className="h-auto flex-wrap justify-start">
              {STATUS_TABS.map((tab) => {
                const count =
                  tab.value === 'all'
                    ? counts?.all
                    : counts?.[tab.value as keyof OrderStatusCounts];
                return (
                  <TabsTrigger key={tab.value} value={tab.value} className="gap-1.5">
                    {tab.label}
                    <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {count ?? 0}
                    </span>
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1.5 xl:col-span-2">
              <Label htmlFor="search" className="text-xs text-slate-500">
                Tìm kiếm
              </Label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Mã đơn, mã vận đơn, tên, SĐT, địa chỉ..."
                  className="pl-9"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-500">Hình thức thanh toán</Label>
              <Select
                value={paymentMethod}
                onValueChange={(value) =>
                  updateParams({ paymentMethod: value === 'all' ? undefined : value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả hình thức</SelectItem>
                  <SelectItem value="COD">COD</SelectItem>
                  <SelectItem value="CK">CK</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-slate-500">Nguồn đơn</Label>
              <Select
                value={source}
                onValueChange={(value) =>
                  updateParams({ source: value === 'all' ? undefined : value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tất cả nguồn</SelectItem>
                  {ALL_ORDER_SOURCE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full space-y-1.5 sm:w-48">
              <Label className="text-xs text-slate-500">Từ ngày</Label>
              <DatePicker
                value={from}
                onChange={(value) => updateParams({ from: value })}
                placeholder="Chọn ngày bắt đầu"
              />
            </div>
            <div className="w-full space-y-1.5 sm:w-48">
              <Label className="text-xs text-slate-500">Đến ngày</Label>
              <DatePicker
                value={to}
                onChange={(value) => updateParams({ to: value })}
                placeholder="Chọn ngày kết thúc"
              />
            </div>
            {hasActiveFilters ? (
              <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                <X className="size-4" /> Xóa bộ lọc
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {loading && !data ? (
        <Card className="py-0">
          <CardContent className="space-y-3 px-0 py-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5">
                <Skeleton className="h-9 w-32" />
                <Skeleton className="h-9 flex-1" />
                <Skeleton className="h-9 w-24" />
                <Skeleton className="h-9 w-24" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : error && !data ? (
        <EmptyState
          icon={AlertTriangle}
          title="Không thể tải danh sách đơn hàng"
          description={error}
          action={
            <Button onClick={() => void load()}>
              <RotateCcw className="size-4" /> Thử lại
            </Button>
          }
        />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title={hasActiveFilters ? 'Không tìm thấy đơn hàng phù hợp' : 'Chưa có đơn hàng nào'}
          description={
            hasActiveFilters
              ? 'Hãy thử thay đổi hoặc xóa bộ lọc để xem thêm đơn hàng.'
              : 'Tạo đơn hàng đầu tiên để bắt đầu theo dõi bán hàng.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="outline" onClick={resetFilters}>
                <X className="size-4" /> Xóa bộ lọc
              </Button>
            ) : (
              <Button asChild>
                <Link href="/orders/new">
                  <PlusCircle className="size-4" /> Tạo đơn hàng
                </Link>
              </Button>
            )
          }
        />
      ) : data ? (
        <Card className="gap-0 overflow-hidden py-0">
          <CardContent className="px-0">
            <div className={loading ? 'opacity-60 transition-opacity' : undefined}>
              <Table>
                <TableHeader>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <TableRow key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <TableHead key={header.id}>
                          {header.isPlaceholder
                            ? null
                            : flexRender(header.column.columnDef.header, header.getContext())}
                        </TableHead>
                      ))}
                    </TableRow>
                  ))}
                </TableHeader>
                <TableBody>
                  {table.getRowModel().rows.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('a,button')) return;
                        router.push(`/orders/${row.original.id}`);
                      }}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <TableCell key={cell.id}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
                {summary ? (
                  <TableFooter>
                    <TableRow>
                      <TableCell colSpan={4} className="font-semibold text-slate-700">
                        Tổng cộng {data.total} đơn
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(summary.totalAmount)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(summary.actualShippingFee)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(summary.codAmount)}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatMoney(summary.ckAmount)}
                      </TableCell>
                      <TableCell colSpan={2} />
                    </TableRow>
                  </TableFooter>
                ) : null}
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {data && data.totalPages > 0 ? (
        <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
          <p className="text-xs text-slate-500">
            Hiển thị {data.items.length} / {data.total} đơn · Trang {data.page} /{' '}
            {Math.max(1, data.totalPages)}
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => updateParams({ page: String(page - 1) })}
            >
              <ChevronLeft className="size-4" /> Trước
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= data.totalPages}
              onClick={() => updateParams({ page: String(page + 1) })}
            >
              Sau <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
