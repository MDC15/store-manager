import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from './Modal';
import { MoneyInput } from './MoneyInput';
import { apiRequest, ApiError } from '../lib/api';
import { formatMoney } from '../lib/format';
import type { OrderDetailDto, OrderListItemDto } from '../server/types';

export function WaybillModal({
  open,
  mode,
  order,
  onClose,
  onSaved,
}: {
  open: boolean;
  mode: 'create' | 'edit';
  order: Pick<
    OrderListItemDto,
    'id' | 'code' | 'totalAmount' | 'shippingFee' | 'codAmount' | 'trackingCode' | 'paymentMethod'
  > | null;
  onClose: () => void;
  onSaved: (updated: OrderDetailDto) => void;
}) {
  const [trackingCode, setTrackingCode] = useState('');
  const [shippingFee, setShippingFee] = useState(0);
  const [codAmount, setCodAmount] = useState(0);
  const [codEditedManually, setCodEditedManually] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !order) return;
    setTrackingCode(order.trackingCode ?? '');
    setShippingFee(order.shippingFee ?? 0);
    const suggested = order.totalAmount + (order.shippingFee ?? 0);
    if (order.paymentMethod === 'CK') {
      setCodAmount(0);
      setCodEditedManually(false);
    } else if (mode === 'edit') {
      setCodAmount(order.codAmount);
      setCodEditedManually(order.codAmount !== suggested);
    } else {
      setCodAmount(suggested);
      setCodEditedManually(false);
    }
    setError('');
  }, [open, order, mode]);

  if (!order) return null;

  const isCK = order.paymentMethod === 'CK';
  const suggestedCod = order.totalAmount + shippingFee;

  const handleShippingChange = (nextFee: number) => {
    setShippingFee(nextFee);
    if (!isCK && !codEditedManually) {
      setCodAmount(order.totalAmount + nextFee);
    }
  };

  const handleCodChange = (nextCod: number) => {
    setCodEditedManually(true);
    setCodAmount(nextCod);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanTracking = trackingCode.trim();
    if (!cleanTracking) {
      setError('Vui lòng nhập mã vận đơn');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await apiRequest<OrderDetailDto>(
        `/api/orders/${order.id}/waybill`,
        {
          method: mode === 'create' ? 'POST' : 'PUT',
          body: JSON.stringify({
            trackingCode: cleanTracking,
            shippingFee,
            codAmount: isCK ? 0 : codAmount,
          }),
        }
      );
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể lưu thông tin vận đơn');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={
        mode === 'create'
          ? `Đánh dấu đã tạo đơn — ${order.code}`
          : `Sửa thông tin vận đơn — ${order.code}`
      }
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        <div>
          <label
            htmlFor="wb-tracking-code"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Mã vận đơn <span className="text-red-600">*</span>
          </label>
          <input
            id="wb-tracking-code"
            type="text"
            autoFocus
            value={trackingCode}
            onChange={(e) => setTrackingCode(e.target.value)}
            placeholder="Ví dụ: GHN123456789"
            className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="wb-shipping-fee"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Phí vận chuyển <span className="text-red-600">*</span>
          </label>
          <MoneyInput
            id="wb-shipping-fee"
            value={shippingFee}
            onChange={handleShippingChange}
            aria-label="Phí vận chuyển"
          />
          <p className="mt-1 text-xs text-slate-500">
            Tổng đơn sau khi tính ship:{' '}
            <span className="font-data font-semibold text-slate-800">
              {formatMoney(suggestedCod)}
            </span>
          </p>
        </div>

        <div>
          <label
            htmlFor="wb-cod-amount"
            className="mb-1.5 block text-sm font-medium text-slate-700"
          >
            Tổng COD
          </label>
          <MoneyInput
            id="wb-cod-amount"
            value={isCK ? 0 : codAmount}
            disabled={isCK}
            onChange={handleCodChange}
            aria-label="Tổng COD"
          />
          {isCK ? (
            <p className="mt-1 text-xs font-medium text-sky-700">
              Đơn CK không thu COD
            </p>
          ) : codEditedManually && codAmount !== suggestedCod ? (
            <p className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Gợi ý: <strong className="font-data">{formatMoney(suggestedCod)}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setCodAmount(suggestedCod);
                  setCodEditedManually(false);
                }}
                className="font-medium text-teal-700 hover:underline"
              >
                Dùng giá trị gợi ý
              </button>
            </p>
          ) : (
            <p className="mt-1 text-xs text-slate-500">
              Tự động bằng tiền hàng + phí vận chuyển ({formatMoney(suggestedCod)})
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[42px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting
              ? 'Đang lưu...'
              : mode === 'create'
                ? 'Lưu & đánh dấu đã tạo đơn'
                : 'Lưu thay đổi'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
