import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  PackageCheck,
  Pencil,
  RotateCcw,
  Send,
  Truck,
} from 'lucide-react';
import {
  OrderStatusBadge,
  PaymentMethodBadge,
  PaymentStatusBadge,
} from '../components/Badges';
import { Modal } from '../components/Modal';
import { WaybillModal } from '../components/WaybillModal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { formatMoney, formatNumber, getOrderStatusLabel } from '../lib/format';
import { formatVnDateTime } from '../lib/timezone';
import type { OrderDetailDto } from '../server/types';

export function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const isAdmin = user?.role === 'admin';

  const [order, setOrder] = useState<OrderDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [waybillOpen, setWaybillOpen] = useState(false);
  const [waybillMode, setWaybillMode] = useState<'create' | 'edit'>('create');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const [returnOpen, setReturnOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnError, setReturnError] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiRequest<OrderDetailDto>(`/api/orders/${id}`);
      setOrder(res);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không tải được chi tiết đơn hàng');
      navigate('/orders', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [id, navigate, showError]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStatusChange = async (
    status: 'handed_to_carrier' | 'delivering' | 'delivered'
  ) => {
    if (!order) return;
    setBusy(true);
    try {
      const updated = await apiRequest<OrderDetailDto>(
        `/api/orders/${order.id}/status`,
        {
          method: 'POST',
          body: JSON.stringify({ status, note: '' }),
        }
      );
      setOrder(updated);
      showSuccess(`Đã chuyển trạng thái đơn sang "${getOrderStatusLabel(status)}"`);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không cập nhật được trạng thái');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePayment = async () => {
    if (!order) return;
    const next = order.paymentStatus === 'paid' ? 'unpaid' : 'paid';
    setBusy(true);
    try {
      const updated = await apiRequest<OrderDetailDto>(
        `/api/orders/${order.id}/payment`,
        {
          method: 'POST',
          body: JSON.stringify({ paymentStatus: next }),
        }
      );
      setOrder(updated);
      showSuccess(
        next === 'paid'
          ? 'Đã đánh dấu thanh toán thành công'
          : 'Đã chuyển về chưa thanh toán'
      );
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không cập nhật được thanh toán');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setCancelError('');
    if (!cancelReason.trim()) {
      setCancelError('Vui lòng nhập lý do hủy đơn');
      return;
    }
    setBusy(true);
    try {
      const updated = await apiRequest<OrderDetailDto>(
        `/api/orders/${order.id}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: cancelReason.trim() }),
        }
      );
      setOrder(updated);
      setCancelOpen(false);
      setCancelReason('');
      showSuccess('Đã hủy đơn hàng và hoàn lại tồn kho');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không hủy được đơn hàng';
      setCancelError(msg);
      showError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleReturnSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!order) return;
    setReturnError('');
    if (!returnReason.trim()) {
      setReturnError('Vui lòng nhập lý do hoàn hàng');
      return;
    }
    setBusy(true);
    try {
      const updated = await apiRequest<OrderDetailDto>(
        `/api/orders/${order.id}/return`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: returnReason.trim() }),
        }
      );
      setOrder(updated);
      setReturnOpen(false);
      setReturnReason('');
      showSuccess('Đã ghi nhận hoàn hàng và hoàn lại tồn kho');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể đánh dấu hoàn hàng';
      setReturnError(msg);
      showError(msg);
    } finally {
      setBusy(false);
    }
  };

  if (loading || !order) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Đang tải chi tiết đơn hàng...
      </div>
    );
  }

  const canEditOrder = order.status === 'new';
  const canCancel = order.status === 'new' || order.status === 'waybill_created';
  const canReturn =
    order.status === 'handed_to_carrier' ||
    order.status === 'delivering' ||
    order.status === 'delivered';
  const canEditWaybill =
    order.status === 'waybill_created' ||
    order.status === 'handed_to_carrier' ||
    (isAdmin && (order.status === 'delivering' || order.status === 'delivered'));
  const canTogglePaid = order.status !== 'cancelled' && order.status !== 'returned';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <Link
            to="/orders"
            aria-label="Quay lại danh sách đơn hàng"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-data text-2xl font-bold tracking-tight text-slate-900">
                {order.code}
              </h1>
              <OrderStatusBadge status={order.status} />
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Tạo lúc {formatVnDateTime(order.createdAt)} · Người tạo: {order.createdByName}
            </p>
          </div>
        </div>

        {/* Contextual status transition buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {order.status === 'new' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setWaybillMode('create');
                  setWaybillOpen(true);
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <PackageCheck className="h-4 w-4" />
                <span>Đánh dấu đã tạo đơn</span>
              </button>
              {canEditOrder && (
                <Link
                  to={`/orders/${order.id}/edit`}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-4 w-4" />
                  <span>Sửa đơn</span>
                </Link>
              )}
            </>
          )}

          {order.status === 'waybill_created' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStatusChange('handed_to_carrier')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-purple-700 px-4 text-sm font-semibold text-white hover:bg-purple-800 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              <span>Đã giao vận chuyển</span>
            </button>
          )}

          {order.status === 'handed_to_carrier' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStatusChange('delivering')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
            >
              <Truck className="h-4 w-4" />
              <span>Đang giao hàng</span>
            </button>
          )}

          {order.status === 'delivering' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStatusChange('delivered')}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Đã giao hàng</span>
            </button>
          )}

          {canReturn && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setReturnReason('');
                setReturnError('');
                setReturnOpen(true);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Hoàn hàng</span>
            </button>
          )}

          {canCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCancelReason('');
                setCancelError('');
                setCancelOpen(true);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
            >
              <Ban className="h-4 w-4" />
              <span>Hủy đơn</span>
            </button>
          )}
        </div>
      </div>

      {order.status === 'cancelled' && order.cancelReason && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          <strong>Lý do hủy đơn:</strong> {order.cancelReason} (đã hoàn lại tồn kho)
        </div>
      )}

      {order.status === 'returned' && order.cancelReason && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          <strong>Lý do hoàn hàng:</strong> {order.cancelReason} (đã hoàn lại tồn kho)
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Items table */}
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                Sản phẩm trong đơn ({formatNumber(order.totalQuantity)} sản phẩm)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="px-5 py-3">Sản phẩm</th>
                    <th className="px-4 py-3 text-right">Đơn giá chốt</th>
                    <th className="px-4 py-3 text-right">Số lượng</th>
                    <th className="px-5 py-3 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {order.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">
                          {item.productNameSnapshot}
                        </div>
                        <div className="font-data text-xs text-slate-500">
                          SKU: {item.productSku}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right font-data text-slate-700">
                        {formatMoney(item.unitPriceSnapshot)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-data font-bold text-slate-900">
                        {formatNumber(item.quantity)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-data font-semibold text-slate-900">
                        {formatMoney(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-2 border-t border-slate-200 bg-slate-50/60 px-5 py-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Tiền hàng</span>
                <span className="font-data font-medium text-slate-900">
                  {formatMoney(order.totalAmount)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Phí vận chuyển</span>
                <span className="font-data font-medium text-slate-900">
                  {formatMoney(order.shippingFee)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                <span>Tổng cộng</span>
                <span className="font-data text-teal-800">
                  {formatMoney(order.grandTotal)}
                </span>
              </div>
            </div>
          </section>

          {/* Status Timeline */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900">
              Lịch sử trạng thái & thay đổi
            </h2>
            <ol className="space-y-3">
              {order.statusLogs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-col gap-0.5 border-b border-slate-100 pb-3 last:border-b-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {log.note || getOrderStatusLabel(log.toStatus)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {log.createdByName} · Trạng thái: {getOrderStatusLabel(log.toStatus)}
                    </p>
                  </div>
                  <span className="font-data text-xs text-slate-500 whitespace-nowrap">
                    {formatVnDateTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Right column: Shipping, Customer, Payment */}
        <div className="space-y-6">
          {/* Vận chuyển */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">Vận chuyển</h2>
              {canEditWaybill && (
                <button
                  type="button"
                  onClick={() => {
                    setWaybillMode('edit');
                    setWaybillOpen(true);
                  }}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Sửa vận đơn</span>
                </button>
              )}
            </div>
            <dl className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Mã vận đơn</dt>
                <dd className="font-data font-semibold text-slate-900">
                  {order.trackingCode ?? <span className="font-normal text-slate-400">Chưa có</span>}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Phí vận chuyển</dt>
                <dd className="font-data font-medium text-slate-900">
                  {formatMoney(order.shippingFee)}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Tổng COD</dt>
                <dd className="font-data font-semibold text-amber-800">
                  {order.paymentMethod === 'CK' ? (
                    <span className="font-normal text-slate-500">0đ (CK)</span>
                  ) : (
                    formatMoney(order.codAmount)
                  )}
                </dd>
              </div>
              {order.waybillCreatedAt && (
                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                  <dt className="text-slate-500">Tạo vận đơn</dt>
                  <dd className="font-data text-slate-700">
                    {formatVnDateTime(order.waybillCreatedAt)}
                  </dd>
                </div>
              )}
              {order.deliveredAt && (
                <div className="flex items-center justify-between text-xs">
                  <dt className="text-slate-500">Giao thành công</dt>
                  <dd className="font-data text-emerald-700">
                    {formatVnDateTime(order.deliveredAt)}
                  </dd>
                </div>
              )}
              {order.returnedAt && (
                <div className="flex items-center justify-between text-xs">
                  <dt className="text-slate-500">Hoàn hàng lúc</dt>
                  <dd className="font-data text-red-700">
                    {formatVnDateTime(order.returnedAt)}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-base font-semibold text-slate-900">
              Thông tin khách hàng
            </h2>
            <dl className="space-y-2.5 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Họ tên</dt>
                <dd className="font-medium text-slate-900">{order.customerName}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Số điện thoại</dt>
                <dd className="font-data font-medium text-slate-900">
                  {order.customerPhone}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Địa chỉ giao hàng</dt>
                <dd className="text-slate-800">{order.customerAddress}</dd>
              </div>
              {order.note && (
                <div>
                  <dt className="text-xs text-slate-500">Ghi chú</dt>
                  <dd className="text-slate-700">{order.note}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="mb-3 text-base font-semibold text-slate-900">
              Thanh toán
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Hình thức</span>
                <PaymentMethodBadge method={order.paymentMethod} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Trạng thái</span>
                <PaymentStatusBadge status={order.paymentStatus} />
              </div>
              {order.status === 'delivered' && order.paymentStatus === 'unpaid' && (
                <p className="text-xs text-slate-500">
                  Đã giao hàng không tự động đánh dấu đã thu tiền. Hãy xác nhận thủ công khi shop nhận được tiền đối soát.
                </p>
              )}
              {canTogglePaid && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTogglePayment()}
                  className="mt-2 flex min-h-[42px] w-full items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                >
                  {order.paymentStatus === 'paid'
                    ? 'Đánh dấu chưa thanh toán'
                    : 'Đánh dấu đã thanh toán'}
                </button>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Waybill Modal */}
      <WaybillModal
        open={waybillOpen}
        mode={waybillMode}
        order={order}
        onClose={() => setWaybillOpen(false)}
        onSaved={(updated) => {
          setOrder(updated);
          setWaybillOpen(false);
          showSuccess(
            waybillMode === 'create'
              ? 'Đã lưu vận đơn và chuyển trạng thái sang "Đã tạo đơn"'
              : 'Đã cập nhật thông tin vận đơn'
          );
        }}
      />

      {/* Return Order Modal */}
      <Modal
        open={returnOpen}
        title={`Xác nhận hoàn hàng — ${order.code}`}
        onClose={() => setReturnOpen(false)}
      >
        <form onSubmit={handleReturnSubmit} className="space-y-4">
          <p className="text-sm text-slate-600">
            Khi ghi nhận hoàn hàng, số lượng sản phẩm trong đơn sẽ được hoàn lại tồn kho một lần duy nhất với loại "Hoàn kho hoàn hàng".
          </p>

          {returnError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {returnError}
            </div>
          )}

          <div>
            <label htmlFor="return-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
              Lý do hoàn hàng <span className="text-red-600">*</span>
            </label>
            <textarea
              id="return-reason"
              rows={3}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Ví dụ: Khách từ chối nhận hàng, không liên lạc được..."
              className="block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              autoFocus
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setReturnOpen(false)}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] rounded-lg bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {busy ? 'Đang xử lý...' : 'Xác nhận hoàn hàng'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Cancel Order Modal */}
      <Modal
        open={cancelOpen}
        title={`Hủy đơn hàng ${order.code}`}
        onClose={() => setCancelOpen(false)}
      >
        <form onSubmit={handleCancelSubmit} className="space-y-4">
          <p className="text-sm text-slate-600">
            Khi hủy đơn, toàn bộ số lượng sản phẩm trong đơn sẽ được hoàn lại vào tồn kho. Đơn hàng vẫn được lưu lại trong hệ thống để đối chiếu.
          </p>

          {cancelError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {cancelError}
            </div>
          )}

          <div>
            <label htmlFor="cancel-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
              Lý do hủy đơn <span className="text-red-600">*</span>
            </label>
            <textarea
              id="cancel-reason"
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ví dụ: Khách đổi ý không nhận hàng"
              className="block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              autoFocus
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCancelOpen(false)}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[42px] rounded-lg bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
            >
              {busy ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
