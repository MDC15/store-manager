import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDownToLine, PackagePlus, ArrowRight } from 'lucide-react';
import {
  OrderStatusBadge,
  PaymentMethodBadge,
  PaymentStatusBadge,
  StockBadge,
} from '../components/Badges';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { formatMoney, formatNumber } from '../lib/format';
import { formatVnDate, formatVnDateTime } from '../lib/timezone';
import type { DashboardDto } from '../server/types';

export function DashboardPage() {
  const { showError } = useToast();
  const [data, setData] = useState<DashboardDto | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<DashboardDto>('/api/dashboard');
      setData(res);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không thể tải tổng quan');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const warningProducts = [
    ...(data?.outOfStockProducts ?? []),
    ...(data?.lowStockProducts ?? []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tổng quan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Số liệu hôm nay {data ? formatVnDate(data.todayDate) : ''} (giờ Việt Nam)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/inventory"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            <ArrowDownToLine className="h-4 w-4" />
            <span>Nhập kho</span>
          </Link>
          <Link
            to="/orders/new"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800 whitespace-nowrap"
          >
            <PackagePlus className="h-4 w-4" />
            <span>Tạo đơn hàng</span>
          </Link>
        </div>
      </div>

      {/* Today KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Đơn hàng hôm nay</p>
          <p className="mt-2 font-data text-3xl font-bold text-slate-900">
            {loading ? '—' : formatNumber(data?.todayOrderCount ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {loading
              ? ''
              : `Loại trừ ${data?.todayReturnedCount ?? 0} hoàn · ${data?.todayCancelledCount ?? 0} hủy`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">
            Tổng số lượng bán hôm nay
          </p>
          <p className="mt-2 font-data text-3xl font-bold text-slate-900">
            {loading ? '—' : formatNumber(data?.todayTotalQuantity ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Tổng sản phẩm xuất bán</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-sm font-medium text-slate-500">Doanh thu hôm nay</p>
          <p className="mt-2 font-data text-3xl font-bold text-teal-800">
            {loading ? '—' : formatMoney(data?.todayRevenue ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Bao gồm phí vận chuyển</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent orders */}
        <section className="rounded-xl border border-slate-200 bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              5 đơn hàng gần nhất
            </h2>
            <Link
              to="/orders"
              className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              <span>Xem tất cả</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-500">Đang tải dữ liệu...</div>
          ) : (data?.recentOrders.length ?? 0) === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                Chưa có đơn hàng nào
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Hãy tạo đơn hàng đầu tiên để bắt đầu theo dõi bán hàng.
              </p>
              <Link
                to="/orders/new"
                className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
              >
                Tạo đơn hàng đầu tiên
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Mã đơn</th>
                    <th className="px-4 py-3">Khách hàng</th>
                    <th className="px-4 py-3">Thanh toán</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-5 py-3 text-right">Tổng tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data?.recentOrders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5">
                        <Link
                          to={`/orders/${order.id}`}
                          className="font-data font-semibold text-teal-700 hover:underline"
                        >
                          {order.code}
                        </Link>
                        <div className="text-xs text-slate-500">
                          {formatVnDateTime(order.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">
                          {order.customerName}
                        </div>
                        <div className="font-data text-xs text-slate-500">
                          {order.customerPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PaymentMethodBadge method={order.paymentMethod} />
                          <PaymentStatusBadge status={order.paymentStatus} />
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      <td className="px-5 py-3.5 text-right font-data font-semibold text-slate-900">
                        {formatMoney(order.grandTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Stock alerts */}
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-base font-semibold text-slate-900">
              Cảnh báo tồn kho
            </h2>
            <Link
              to="/inventory"
              className="text-sm font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              Mở kho
            </Link>
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-500">Đang kiểm tra tồn kho...</div>
          ) : warningProducts.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm font-medium text-emerald-700">
                Tất cả sản phẩm đều đủ hàng
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Không có sản phẩm nào sắp hết hoặc hết hàng.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {warningProducts.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 ${
                          p.stockQuantity <= 0 ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                      <p className="truncate text-sm font-medium text-slate-900">
                        {p.name}
                      </p>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      SKU: <span className="font-data">{p.sku}</span> · Ngưỡng cảnh báo: {p.lowStockThreshold}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`font-data text-base font-bold ${
                        p.stockQuantity <= 0 ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      {formatNumber(p.stockQuantity)}
                    </span>
                    <StockBadge
                      stockQuantity={p.stockQuantity}
                      lowStockThreshold={p.lowStockThreshold}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
