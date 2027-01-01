import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/Modal';
import { MoneyInput } from '../components/MoneyInput';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import type { ProductDto } from '../server/types';

export function ProductFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const isAdmin = user?.role === 'admin';

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState(0);
  const [stockQuantity, setStockQuantity] = useState('0');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [note, setNote] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [hasOrders, setHasOrders] = useState(false);

  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    if (!isEdit || !id) return;
    let active = true;
    setLoading(true);
    apiRequest<ProductDto>(`/api/products/${id}`)
      .then((p) => {
        if (!active) return;
        setSku(p.sku);
        setName(p.name);
        setPrice(p.price);
        setStockQuantity(String(p.stockQuantity));
        setLowStockThreshold(String(p.lowStockThreshold));
        setNote(p.note);
        setIsActive(p.isActive);
        setHasOrders(p.hasOrders);
      })
      .catch((err) => {
        if (!active) return;
        showError(err instanceof ApiError ? err.message : 'Không tải được sản phẩm');
        navigate('/inventory', { replace: true });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isEdit, navigate, showError]);

  if (!isEdit && !isAdmin) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-base font-semibold text-slate-900">Không có quyền truy cập</p>
        <p className="mt-1 text-sm text-slate-500">
          Chỉ tài khoản quản trị mới được thêm sản phẩm mới.
        </p>
        <Link
          to="/inventory"
          className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-teal-700 px-4 text-sm font-medium text-white"
        >
          Quay lại kho hàng
        </Link>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!sku.trim()) {
      setError('Vui lòng nhập mã SKU');
      return;
    }
    if (!name.trim()) {
      setError('Vui lòng nhập tên sản phẩm');
      return;
    }
    if (isAdmin && (!Number.isInteger(price) || price < 0)) {
      setError('Đơn giá phải là số nguyên không âm (VND)');
      return;
    }
    const thresholdNum = Number(lowStockThreshold);
    if (!Number.isInteger(thresholdNum) || thresholdNum < 0) {
      setError('Ngưỡng cảnh báo phải là số nguyên không âm');
      return;
    }
    const initialStockNum = Number(stockQuantity);
    if (!isEdit && (!Number.isInteger(initialStockNum) || initialStockNum < 0)) {
      setError('Tồn kho ban đầu phải là số nguyên không âm');
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit && id) {
        const payload: Record<string, unknown> = {
          sku: sku.trim(),
          name: name.trim(),
          lowStockThreshold: thresholdNum,
          note: note.trim(),
          isActive,
        };
        if (isAdmin) {
          payload.price = price;
        }
        await apiRequest(`/api/products/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showSuccess('Đã cập nhật sản phẩm');
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            sku: sku.trim(),
            name: name.trim(),
            price,
            stockQuantity: initialStockNum,
            lowStockThreshold: thresholdNum,
            note: note.trim(),
            isActive,
          }),
        });
        showSuccess('Đã thêm sản phẩm mới');
      }
      navigate('/inventory');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể lưu sản phẩm';
      setError(msg);
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteOrDeactivate = async () => {
    if (!id) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ action: 'deleted' | 'deactivated' }>(
        `/api/products/${id}`,
        { method: 'DELETE' }
      );
      showSuccess(
        res.action === 'deactivated'
          ? 'Sản phẩm đã có đơn hàng nên đã được chuyển sang Ngừng bán'
          : 'Đã xóa sản phẩm'
      );
      setDeleteConfirmOpen(false);
      navigate('/inventory');
    } catch (err) {
      setDeleteConfirmOpen(false);
      showError(err instanceof ApiError ? err.message : 'Không thể xóa sản phẩm');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to="/inventory"
          aria-label="Quay lại kho hàng"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isEdit ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm mới'}
          </h1>
          <p className="text-sm text-slate-500">
            {isEdit
              ? 'Thay đổi giá sản phẩm sẽ không làm thay đổi các đơn hàng cũ.'
              : 'Nhập thông tin cơ bản và tồn kho ban đầu.'}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        {loading ? (
          <p className="text-sm text-slate-500">Đang tải thông tin sản phẩm...</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="prod-sku" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Mã SKU <span className="text-red-600">*</span>
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="Ví dụ: SP001"
                  className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="prod-price" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Đơn giá (VND) <span className="text-red-600">*</span>
                </label>
                <MoneyInput
                  id="prod-price"
                  value={price}
                  disabled={isEdit && !isAdmin}
                  onChange={setPrice}
                  placeholder="100.000"
                  aria-label="Đơn giá"
                />
                {isEdit && !isAdmin && (
                  <p className="mt-1 text-xs text-slate-500">
                    Chỉ tài khoản quản trị mới được đổi đơn giá.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="prod-name" className="mb-1.5 block text-sm font-medium text-slate-700">
                Tên sản phẩm <span className="text-red-600">*</span>
              </label>
              <input
                id="prod-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ví dụ: Áo thun cotton trắng"
                className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {!isEdit && (
                <div>
                  <label htmlFor="prod-stock" className="mb-1.5 block text-sm font-medium text-slate-700">
                    Tồn kho ban đầu
                  </label>
                  <input
                    id="prod-stock"
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                    className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label htmlFor="prod-threshold" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Ngưỡng cảnh báo sắp hết
                </label>
                <input
                  id="prod-threshold"
                  type="number"
                  min="0"
                  step="1"
                  inputMode="numeric"
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm focus:border-teal-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="prod-note" className="mb-1.5 block text-sm font-medium text-slate-700">
                Ghi chú
              </label>
              <textarea
                id="prod-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú thêm về màu sắc, quy cách, nhà cung cấp..."
                className="block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span className="text-sm font-medium text-slate-800">
                Đang bán (bỏ chọn để ngừng bán, không thể chọn trong đơn mới)
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
              <div>
                {isEdit && isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(true)}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 text-sm font-medium text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>{hasOrders ? 'Ngừng bán' : 'Xóa sản phẩm'}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to="/inventory"
                  className="inline-flex min-h-[42px] items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </Link>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[42px] items-center rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      <ConfirmDialog
        open={deleteConfirmOpen}
        title={hasOrders ? 'Ngừng bán sản phẩm' : 'Xóa sản phẩm'}
        description={
          hasOrders
            ? `"${name}" đã xuất hiện trong đơn hàng nên không thể xóa vĩnh viễn. Sản phẩm sẽ chuyển sang trạng thái Ngừng bán nhưng vẫn giữ nguyên trong đơn cũ và báo cáo.`
            : `Bạn có chắc chắn muốn xóa sản phẩm "${name}" khỏi hệ thống?`
        }
        confirmLabel={hasOrders ? 'Xác nhận ngừng bán' : 'Xác nhận xóa'}
        danger
        loading={submitting}
        onConfirm={() => void handleDeleteOrDeactivate()}
        onClose={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}
