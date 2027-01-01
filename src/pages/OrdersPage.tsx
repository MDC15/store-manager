import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  PackageCheck,
  PackagePlus,
  Search,
} from 'lucide-react';
import {
  OrderStatusBadge,
  PaymentMethodBadge,
  PaymentStatusBadge,
} from '../components/Badges';
import { WaybillModal } from '../components/WaybillModal';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError, triggerDownload } from '../lib/api';
import { formatMoney, formatNumber, getOrderStatusLabel } from '../lib/format';
import { formatVnDate, formatVnDateTime } from '../lib/timezone';
import type {
  OrderDetailDto,
  OrderListItemDto,
  OrderStatus,
  OrderStatusCounts,
} from '../server/types';

interface OrdersResponse {
  items: OrderListItemDto[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  statusCounts: OrderStatusCounts;
}

const VALID_STATUS_FILTERS: Array<'all' | OrderStatus> = [
  'all',
  'new',
  'waybill_created',
  'handed_to_carrier',
  'delivering',
  'delivered',
  'returned',
  'cancelled',
];

const EMPTY_STATUS_COUNTS: OrderStatusCounts = {
  all: 0,
  new: 0,
  waybill_created: 0,
  handed_to_carrier: 0,
  delivering: 0,
  delivered: 0,
  returned: 0,
  cancelled: 0,
};

function parseStatusParam(raw: string | null): 'all' | OrderStatus {
  if (raw && (VALID_STATUS_FILTERS as string[]).includes(raw)) {
    return raw as 'all' | OrderStatus;
  }
  return 'all';
}

function parsePaymentMethodParam(raw: string | null): 'all' | 'COD' | 'CK' {
  if (raw === 'COD' || raw === 'CK') return raw;
  return 'all';
}

function parsePaymentStatusParam(raw: string | null): 'all' | 'unpaid' | 'paid' {
  if (raw === 'paid' || raw === 'unpaid') return raw;
  return 'all';
}

function parsePageParam(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

export function OrdersPage() {
  const { showSuccess, showError } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const status = parseStatusParam(searchParams.get('status'));
  const paymentMethod = parsePaymentMethodParam(
    searchParams.get('payment_method') ?? searchParams.get('paymentMethod')
  );
  const paymentStatus = parsePaymentStatusParam(searchParams.get('paymentStatus'));
  const urlSearch = searchParams.get('search') ?? '';
  const from = searchParams.get('from') ?? '';
  const to = searchParams.get('to') ?? '';
  const page = parsePageParam(searchParams.get('page'));

  const [searchDraft, setSearchDraft] = useState(urlSearch);
  useEffect(() => {
    setSearchDraft(urlSearch);
  }, [urlSearch]);

  const [data, setData] = useState<OrdersResponse>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 15,
    totalPages: 1,
    statusCounts: EMPTY_STATUS_COUNTS,
  });
  const [loading, setLoading] = useState(true);
  const [waybillOrder, setWaybillOrder] = useState<OrderListItemDto | null>(null);

  const updateParams = useCallback(
    (patch: Record<string, string | null>, resetPage = true) => {
      const next = new URLSearchParams(searchParams);
      // Normalize legacy camelCase key to payment_method
      if ('payment_method' in patch) {
        next.delete('paymentMethod');
      }
      for (const [k, v] of Object.entries(patch)) {
        if (!v || v === 'all') {
          next.delete(k);
        } else {
          next.set(k, v);
        }
      }
      if (resetPage) {
        next.delete('page');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  // Debounce typing in search box to URL query string
  useEffect(() => {
    const trimmedDraft = searchDraft.trim();
    if (trimmedDraft === urlSearch.trim()) return;
    const timer = window.setTimeout(() => {
      updateParams({ search: trimmedDraft || null }, true);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchDraft, urlSearch, updateParams]);

  const buildApiParams = useCallback(() => {
    const params = new URLSearchParams();
    if (urlSearch.trim()) params.set('search', urlSearch.trim());
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (paymentMethod !== 'all') params.set('payment_method', paymentMethod);
    if (paymentStatus !== 'all') params.set('paymentStatus', paymentStatus);
    if (status !== 'all') params.set('status', status);
    return params;
  }, [urlSearch, from, to, paymentMethod, paymentStatus, status]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = buildApiParams();
      params.set('page', String(page));
      params.set('pageSize', '15');
      const res = await apiRequest<OrdersResponse>(`/api/orders?${params.toString()}`);
      setData(res);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không tải được danh sách đơn hàng');
    } finally {
      setLoading(false);
    }
  }, [buildApiParams, page, showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleResetFilters = () => {
    setSearchDraft('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  const handleExportCsv = () => {
    const params = buildApiParams();
    triggerDownload(`/api/orders/export?${params.toString()}`);
  };

  const handleWaybillSaved = (updated: OrderDetailDto) => {
    setWaybillOrder(null);
    showSuccess(`Đã đánh dấu đơn ${updated.code} là "Đã tạo đơn"`);
    void load();
  };

  const activeFilterDescriptions = useMemo(() => {
    const parts: string[] = [];
    if (status !== 'all') parts.push(`trạng thái "${getOrderStatusLabel(status)}"`);
    if (paymentMethod !== 'all') parts.push(`thanh toán ${paymentMethod}`);
    if (paymentStatus !== 'all') {
      parts.push(paymentStatus === 'paid' ? 'Đã thanh toán' : 'Chưa thanh toán');
    }
    if (urlSearch.trim()) parts.push(`từ khóa "${urlSearch.trim()}"`);
    if (from && to) parts.push(`từ ${formatVnDate(from)} đến ${formatVnDate(to)}`);
    else if (from) parts.push(`từ ${formatVnDate(from)}`);
    else if (to) parts.push(`đến ${formatVnDate(to)}`);
    return parts;
  }, [status, paymentMethod, paymentStatus, urlSearch, from, to]);

  const hasActiveFilters = activeFilterDescriptions.length > 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Đơn hàng
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Hiển thị <span className="font-data font-semibold text-slate-800">{formatNumber(data.total)}</span> đơn hàng phù hợp
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Xuất CSV</span>
          </button>
          <Link
            to="/orders/new"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4" />
            <span>Tạo đơn hàng</span>
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Tìm mã đơn, mã vận đơn, tên khách, SĐT..."
              aria-label="Tìm kiếm đơn hàng"
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2 md:col-span-4">
            <input
              type="date"
              value={from}
              onChange={(e) => updateParams({ from: e.target.value || null }, true)}
              aria-label="Từ ngày"
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
            />
            <span className="text-slate-400">–</span>
            <input
              type="date"
              value={to}
              onChange={(e) => updateParams({ to: e.target.value || null }, true)}
              aria-label="Đến ngày"
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div className="flex items-center justify-end md:col-span-3">
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters && !searchDraft}
              className="min-h-[44px] w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 md:w-auto"
            >
              Xóa bộ lọc
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Lọc hình thức thanh toán">
            {(['all', 'COD', 'CK'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={paymentMethod === m}
                onClick={() => updateParams({ payment_method: m === 'all' ? null : m }, true)}
                className={`min-h-[34px] rounded-md px-3.5 text-xs font-semibold transition-colors ${
                  paymentMethod === m
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'all' ? 'Tất cả' : m}
              </button>
            ))}
          </div>

          <select
            value={paymentStatus}
            onChange={(e) =>
              updateParams(
                { paymentStatus: e.target.value === 'all' ? null : e.target.value },
                true
              )
            }
            aria-label="Lọc trạng thái thanh toán"
            className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-teal-600 focus:outline-none"
          >
            <option value="all">Thanh toán: Tất cả</option>
            <option value="paid">Đã thanh toán</option>
            <option value="unpaid">Chưa thanh toán</option>
          </select>
        </div>

        {/* Status tabs with counts */}
        <div
          className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3"
          role="tablist"
          aria-label="Lọc theo trạng thái đơn hàng"
        >
          {VALID_STATUS_FILTERS.map((st) => {
            const count = data.statusCounts?.[st] ?? 0;
            const active = status === st;
            const label = st === 'all' ? 'Tất cả' : getOrderStatusLabel(st);
            return (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => updateParams({ status: st === 'all' ? null : st }, true)}
                className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`font-data text-xs ${
                    active ? 'text-teal-100' : 'text-slate-500'
                  }`}
                >
                  ({formatNumber(count)})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Đang tải danh sách đơn hàng...
          </div>
        ) : data.items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-800">
              {hasActiveFilters
                ? `Không có đơn hàng nào khớp bộ lọc: ${activeFilterDescriptions.join(', ')}`
                : 'Chưa có đơn hàng nào'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {hasActiveFilters
                ? 'Thử bỏ bớt điều kiện lọc để xem thêm đơn hàng.'
                : 'Bấm "Tạo đơn hàng" để thêm đơn đầu tiên.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-4 inline-flex min-h-[40px] items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-3.5 py-3">Mã đơn</th>
                  <th className="px-2.5 py-3">Khách hàng</th>
                  <th className="px-2.5 py-3">Mã vận đơn</th>
                  <th className="px-2.5 py-3 text-right">Phí VC</th>
                  <th className="px-2.5 py-3 text-right">Tổng tiền</th>
                  <th className="px-2.5 py-3 text-right">Tổng COD</th>
                  <th className="px-2.5 py-3">Thanh toán</th>
                  <th className="px-2.5 py-3">Trạng thái</th>
                  <th className="px-3.5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <td className="px-3.5 py-3 whitespace-nowrap">
                      <Link
                        to={`/orders/${order.id}`}
                        className="font-data font-semibold text-teal-700 hover:underline"
                      >
                        {order.code}
                      </Link>
                      <div className="font-data text-[11px] text-slate-500">
                        {formatVnDateTime(order.createdAt)}
                      </div>
                    </td>
                    <td className="px-2.5 py-3">
                      <div className="font-medium text-slate-900">
                        {order.customerName}
                      </div>
                      <div className="font-data text-[11px] text-slate-500">
                        {order.customerPhone}
                      </div>
                    </td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      {order.trackingCode ? (
                        <span className="font-data text-xs font-semibold text-slate-800">
                          {order.trackingCode}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-2.5 py-3 text-right font-data text-slate-700 whitespace-nowrap">
                      {formatMoney(order.shippingFee)}
                    </td>
                    <td className="px-2.5 py-3 text-right font-data font-semibold text-slate-900 whitespace-nowrap">
                      {formatMoney(order.grandTotal)}
                    </td>
                    <td className="px-2.5 py-3 text-right font-data whitespace-nowrap">
                      {order.paymentMethod === 'CK' ? (
                        <span className="text-slate-400">0đ</span>
                      ) : (
                        <span className="font-semibold text-amber-800">
                          {formatMoney(order.codAmount)}
                        </span>
                      )}
                    </td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <PaymentMethodBadge method={order.paymentMethod} />
                        <PaymentStatusBadge status={order.paymentStatus} />
                      </div>
                    </td>
                    <td className="px-2.5 py-3 whitespace-nowrap">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="px-3.5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex flex-col items-end gap-1.5">
                        {order.status === 'new' && (
                          <button
                            type="button"
                            onClick={() => setWaybillOrder(order)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-[11px] font-semibold text-white hover:bg-blue-700"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            <span>Đánh dấu đã tạo đơn</span>
                          </button>
                        )}
                        <Link
                          to={`/orders/${order.id}`}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Xem</span>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
            <span>
              Trang <strong className="font-data text-slate-900">{data.page}</strong> /{' '}
              <span className="font-data">{data.totalPages}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() =>
                  updateParams({ page: data.page - 1 <= 1 ? null : String(data.page - 1) }, false)
                }
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Trước</span>
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => updateParams({ page: String(data.page + 1) }, false)}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                <span>Sau</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      <WaybillModal
        open={Boolean(waybillOrder)}
        mode="create"
        order={waybillOrder}
        onClose={() => setWaybillOrder(null)}
        onSaved={handleWaybillSaved}
      />
    </div>
  );
}
