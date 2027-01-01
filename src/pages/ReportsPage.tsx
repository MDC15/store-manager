import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PaymentMethodBadge } from '../components/Badges';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError, triggerDownload } from '../lib/api';
import { formatMoney, formatNumber } from '../lib/format';
import {
  addDaysToDateStr,
  formatVnDate,
  getVnDateString,
} from '../lib/timezone';
import type { ReportDto } from '../server/types';

type Period = 'day' | 'week' | 'month' | 'custom';

function shiftMonthDate(dateStr: string, deltaMonths: number): string {
  const [y, m] = dateStr.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  const year = next.getUTCFullYear();
  const month = String(next.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}-01`;
}

export function ReportsPage() {
  const { showError } = useToast();
  const today = getVnDateString();

  const [period, setPeriod] = useState<Period>('day');
  const [anchorDate, setAnchorDate] = useState(today);
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<'all' | 'COD' | 'CK'>('all');

  const [report, setReport] = useState<ReportDto | null>(null);
  const [loading, setLoading] = useState(true);

  const buildParams = useCallback(() => {
    const params = new URLSearchParams();
    params.set('period', period);
    if (paymentMethod !== 'all') {
      params.set('payment_method', paymentMethod);
    }
    if (period === 'custom') {
      params.set('from', customFrom);
      params.set('to', customTo);
    } else {
      params.set('date', anchorDate);
    }
    return params;
  }, [period, paymentMethod, anchorDate, customFrom, customTo]);

  const load = useCallback(async () => {
    if (period === 'custom' && (!customFrom || !customTo)) return;
    setLoading(true);
    try {
      const params = buildParams();
      const res = await apiRequest<ReportDto>(`/api/reports?${params.toString()}`);
      setReport(res);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không tải được báo cáo');
    } finally {
      setLoading(false);
    }
  }, [buildParams, period, customFrom, customTo, showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const shiftPeriod = (direction: -1 | 1) => {
    if (period === 'day') {
      setAnchorDate((d) => addDaysToDateStr(d, direction));
    } else if (period === 'week') {
      setAnchorDate((d) => addDaysToDateStr(d, direction * 7));
    } else if (period === 'month') {
      setAnchorDate((d) => shiftMonthDate(d, direction));
    }
  };

  const handleExport = () => {
    const params = buildParams();
    triggerDownload(`/api/reports/export?${params.toString()}`);
  };

  const periodRangeLabel = report
    ? report.startDate === report.endDate
      ? formatVnDate(report.startDate)
      : `${formatVnDate(report.startDate)} – ${formatVnDate(report.endDate)}`
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Báo cáo bán hàng
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {periodRangeLabel
              ? `Kỳ báo cáo: ${periodRangeLabel} (giờ Việt Nam, tuần Thứ 2 – Chủ nhật)`
              : 'Tổng hợp theo giờ Việt Nam'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>Xuất CSV</span>
        </button>
      </div>

      {/* Period controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Chọn kỳ báo cáo">
              {[
                { key: 'day', label: 'Ngày' },
                { key: 'week', label: 'Tuần' },
                { key: 'month', label: 'Tháng' },
                { key: 'custom', label: 'Tùy chỉnh' },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={period === item.key}
                  onClick={() => setPeriod(item.key as Period)}
                  className={`min-h-[38px] rounded-md px-4 text-sm font-medium transition-colors whitespace-nowrap ${
                    period === item.key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Lọc hình thức thanh toán">
              {(['all', 'COD', 'CK'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={paymentMethod === m}
                  onClick={() => setPaymentMethod(m)}
                  className={`min-h-[38px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                    paymentMethod === m
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m === 'all' ? 'Tất cả' : m}
                </button>
              ))}
            </div>
          </div>

          {period === 'custom' ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                aria-label="Từ ngày báo cáo"
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
              />
              <span className="text-slate-400">–</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                aria-label="Đến ngày báo cáo"
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                aria-label="Kỳ trước"
                className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <input
                type="date"
                value={anchorDate}
                onChange={(e) => {
                  if (e.target.value) setAnchorDate(e.target.value);
                }}
                aria-label="Chọn ngày mốc"
                className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                aria-label="Kỳ sau"
                className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(today)}
                className="min-h-[42px] rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
              >
                Hôm nay
              </button>
            </div>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Số đơn hàng</p>
          <p className="mt-2 font-data text-3xl font-bold text-slate-900">
            {loading ? '—' : formatNumber(report?.orderCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Loại trừ hoàn & hủy</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Tổng SL bán (Σ)</p>
          <p className="mt-2 font-data text-3xl font-bold text-slate-900">
            {loading ? '—' : formatNumber(report?.totalQuantitySold ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Cộng tất cả sản phẩm</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Tổng doanh thu</p>
          <p className="mt-2 font-data text-2xl font-bold text-teal-800">
            {loading ? '—' : formatMoney(report?.totalRevenue ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {report
              ? `Hàng ${formatMoney(report.productRevenue)} · Ship ${formatMoney(report.shippingTotal)}`
              : ''}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Đơn hoàn hàng</p>
          <p className="mt-2 font-data text-3xl font-bold text-orange-700">
            {loading ? '—' : formatNumber(report?.returnedCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Tách riêng khỏi doanh số</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Đơn đã hủy</p>
          <p className="mt-2 font-data text-3xl font-bold text-red-700">
            {loading ? '—' : formatNumber(report?.cancelledCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Tách riêng khỏi doanh số</p>
        </div>
      </div>

      {/* Breakdown by product & payment method */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:col-span-2">
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Số lượng bán theo sản phẩm
            </h2>
          </div>

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Đang tải dữ liệu...</div>
          ) : (report?.byProduct.length ?? 0) === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                Chưa có đơn hàng hợp lệ trong kỳ này
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Các số liệu hiển thị bằng 0. Thử chọn khoảng thời gian khác.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Sản phẩm</th>
                    <th className="px-4 py-3 text-right">SL bán</th>
                    <th className="px-4 py-3 text-right">Tỷ trọng</th>
                    <th className="px-5 py-3 text-right">Doanh thu hàng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report?.byProduct.map((p) => (
                    <tr key={p.productId} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">{p.productName}</div>
                        <div className="font-data text-xs text-slate-500">SKU: {p.sku}</div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-data text-base font-bold text-slate-900">
                        {formatNumber(p.quantitySold)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-data text-slate-600">
                        {p.sharePercent.toFixed(1)}%
                      </td>
                      <td className="px-5 py-3.5 text-right font-data font-medium text-slate-900">
                        {formatMoney(p.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/70 font-semibold text-slate-900">
                    <td className="px-5 py-3">Tổng cộng</td>
                    <td className="px-4 py-3 text-right font-data text-base font-bold">
                      {formatNumber(report?.totalQuantitySold ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-data">100.0%</td>
                    <td className="px-5 py-3 text-right font-data">
                      {formatMoney(report?.productRevenue ?? 0)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">
            Cơ cấu COD và CK
          </h2>
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4">
              <div className="flex items-center justify-between">
                <PaymentMethodBadge method="COD" />
                <span className="font-data text-sm font-semibold text-slate-800">
                  {formatNumber(report?.byPaymentMethod.COD.count ?? 0)} đơn
                </span>
              </div>
              <p className="mt-2 font-data text-xl font-bold text-slate-900">
                {formatMoney(report?.byPaymentMethod.COD.amount ?? 0)}
              </p>
            </div>

            <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-4">
              <div className="flex items-center justify-between">
                <PaymentMethodBadge method="CK" />
                <span className="font-data text-sm font-semibold text-slate-800">
                  {formatNumber(report?.byPaymentMethod.CK.count ?? 0)} đơn
                </span>
              </div>
              <p className="mt-2 font-data text-xl font-bold text-slate-900">
                {formatMoney(report?.byPaymentMethod.CK.amount ?? 0)}
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">
            Số đơn hàng theo ngày
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={report?.byDay ?? []}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip
                  formatter={(value) => [`${value} đơn`, 'Số đơn']}
                  labelFormatter={(label) => `Ngày ${label}`}
                />
                <Bar
                  dataKey="orderCount"
                  fill="#0f766e"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={48}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">
            Số lượng bán theo sản phẩm
          </h2>
          <div className="h-64 w-full">
            {(report?.byProduct.length ?? 0) === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400">
                Chưa có dữ liệu sản phẩm bán ra trong kỳ
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={report?.byProduct ?? []}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="productName" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip formatter={(value) => [`${value} sản phẩm`, 'SL bán']} />
                  <Bar
                    dataKey="quantitySold"
                    fill="#0284c7"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={48}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
