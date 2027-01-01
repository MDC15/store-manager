import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownToLine,
  History,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { StockBadge } from '../components/Badges';
import { ConfirmDialog, Modal } from '../components/Modal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { formatNumber, formatMoney } from '../lib/format';
import type { ProductDto } from '../server/types';

interface ProductsResponse {
  items: ProductDto[];
  summary: {
    totalTypes: number;
    totalUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
}

export function InventoryPage() {
  const { user } = useAuth();
  const { showSuccess, showError } = useToast();
  const isAdmin = user?.role === 'admin';

  const [data, setData] = useState<ProductsResponse>({
    items: [],
    summary: { totalTypes: 0, totalUnits: 0, lowStockCount: 0, outOfStockCount: 0 },
  });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'low_stock' | 'out_of_stock'>('all');
  const [sort, setSort] = useState<'name' | 'stock_asc' | 'stock_desc'>('name');

  // Import modal
  const [importTarget, setImportTarget] = useState<ProductDto | null>(null);
  const [importQty, setImportQty] = useState('10');
  const [importNote, setImportNote] = useState('');
  const [importError, setImportError] = useState('');
  const [importSubmitting, setImportSubmitting] = useState(false);

  // Adjust modal (admin only)
  const [adjustTarget, setAdjustTarget] = useState<ProductDto | null>(null);
  const [adjustMode, setAdjustMode] = useState<'set' | 'delta'>('set');
  const [adjustValue, setAdjustValue] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustError, setAdjustError] = useState('');
  const [adjustConfirmOpen, setAdjustConfirmOpen] = useState(false);
  const [adjustSubmitting, setAdjustSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (filter !== 'all') params.set('filter', filter);
      params.set('sort', sort);
      const res = await apiRequest<ProductsResponse>(`/api/products?${params.toString()}`);
      setData(res);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không thể tải danh sách kho hàng');
    } finally {
      setLoading(false);
    }
  }, [search, filter, sort, showError]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [load]);

  const openImportModal = (product: ProductDto) => {
    setImportTarget(product);
    setImportQty('');
    setImportNote('');
    setImportError('');
  };

  const handleImportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!importTarget) return;
    setImportError('');
    const qty = Number(importQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setImportError('Số lượng nhập phải là số nguyên lớn hơn 0');
      return;
    }
    setImportSubmitting(true);
    try {
      await apiRequest(`/api/products/${importTarget.id}/import`, {
        method: 'POST',
        body: JSON.stringify({ quantity: qty, note: importNote.trim() }),
      });
      showSuccess(`Đã nhập thêm ${qty} cho ${importTarget.name}`);
      setImportTarget(null);
      await load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể nhập kho';
      setImportError(msg);
      showError(msg);
    } finally {
      setImportSubmitting(false);
    }
  };

  const openAdjustModal = (product: ProductDto) => {
    setAdjustTarget(product);
    setAdjustMode('set');
    setAdjustValue(String(product.stockQuantity));
    setAdjustReason('');
    setAdjustError('');
  };

  const handleAdjustPreConfirm = (e: FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustError('');
    const val = Number(adjustValue);
    if (adjustValue.trim() === '' || !Number.isInteger(val)) {
      setAdjustError('Vui lòng nhập số nguyên hợp lệ');
      return;
    }
    const nextStock = adjustMode === 'set' ? val : adjustTarget.stockQuantity + val;
    if (nextStock < 0) {
      setAdjustError(`Tồn kho mới không được âm (đang tính ra ${nextStock})`);
      return;
    }
    if (nextStock === adjustTarget.stockQuantity) {
      setAdjustError('Tồn kho mới trùng với tồn kho hiện tại');
      return;
    }
    if (!adjustReason.trim()) {
      setAdjustError('Vui lòng nhập lý do điều chỉnh tồn kho');
      return;
    }
    setAdjustConfirmOpen(true);
  };

  const handleAdjustConfirm = async () => {
    if (!adjustTarget) return;
    setAdjustSubmitting(true);
    try {
      await apiRequest(`/api/products/${adjustTarget.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          mode: adjustMode,
          value: Number(adjustValue),
          reason: adjustReason.trim(),
        }),
      });
      showSuccess(`Đã điều chỉnh tồn kho cho ${adjustTarget.name}`);
      setAdjustConfirmOpen(false);
      setAdjustTarget(null);
      await load();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể điều chỉnh tồn kho';
      setAdjustConfirmOpen(false);
      setAdjustError(msg);
      showError(msg);
    } finally {
      setAdjustSubmitting(false);
    }
  };

  const computedNewStock =
    adjustTarget && adjustValue.trim() !== '' && Number.isInteger(Number(adjustValue))
      ? adjustMode === 'set'
        ? Number(adjustValue)
        : adjustTarget.stockQuantity + Number(adjustValue)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Kho hàng
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatNumber(data.summary.totalTypes)} loại sản phẩm đang bán · Tổng{' '}
            <span className="font-data font-semibold text-slate-800">
              {formatNumber(data.summary.totalUnits)}
            </span>{' '}
            đơn vị tồn kho
          </p>
        </div>

        {isAdmin && (
          <Link
            to="/inventory/new"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm sản phẩm</span>
          </Link>
        )}
      </div>

      {/* Filters toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative flex-1 md:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên hoặc mã SKU..."
              aria-label="Tìm kiếm sản phẩm"
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Lọc trạng thái tồn kho">
              {[
                { key: 'all', label: 'Tất cả' },
                { key: 'low_stock', label: `Sắp hết (${data.summary.lowStockCount})` },
                { key: 'out_of_stock', label: `Hết hàng (${data.summary.outOfStockCount})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.key}
                  onClick={() => setFilter(tab.key as typeof filter)}
                  className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    filter === tab.key
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              aria-label="Sắp xếp sản phẩm"
              className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 focus:border-teal-600 focus:outline-none"
            >
              <option value="name">Sắp xếp: Tên A–Z</option>
              <option value="stock_asc">Tồn kho: Thấp đến cao</option>
              <option value="stock_desc">Tồn kho: Cao đến thấp</option>
            </select>
          </div>
        </div>
      </div>

      {/* Product table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Đang tải danh sách sản phẩm...
          </div>
        ) : data.items.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              Không tìm thấy sản phẩm phù hợp
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Thử đổi từ khóa tìm kiếm hoặc bộ lọc.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">SKU</th>
                  <th className="px-4 py-3">Tên sản phẩm</th>
                  <th className="px-4 py-3 text-right">Đơn giá</th>
                  <th className="px-4 py-3 text-right">Tồn kho</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((product) => (
                  <tr
                    key={product.id}
                    className={`hover:bg-slate-50 ${!product.isActive ? 'bg-slate-50/60 opacity-75' : ''}`}
                  >
                    <td className="px-5 py-3.5 font-data font-medium text-slate-700">
                      {product.sku}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-medium text-slate-900">
                        {product.name}
                        {!product.isActive && (
                          <span className="ml-2 text-xs font-normal text-slate-500">
                            (Ngừng bán)
                          </span>
                        )}
                      </div>
                      {product.note && (
                        <div className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                          {product.note}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-data text-slate-900">
                      {formatMoney(product.price)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <span
                        className={`font-data text-lg font-bold ${
                          product.stockQuantity <= 0
                            ? 'text-red-700'
                            : product.stockQuantity <= product.lowStockThreshold
                              ? 'text-amber-700'
                              : 'text-slate-900'
                        }`}
                      >
                        {formatNumber(product.stockQuantity)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <StockBadge
                        stockQuantity={product.stockQuantity}
                        lowStockThreshold={product.lowStockThreshold}
                      />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openImportModal(product)}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 whitespace-nowrap"
                        >
                          <ArrowDownToLine className="h-3.5 w-3.5" />
                          <span>Nhập kho</span>
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openAdjustModal(product)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                            title="Điều chỉnh tồn kho (Quản trị)"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            <span>Điều chỉnh</span>
                          </button>
                        )}
                        <Link
                          to={`/inventory/${product.id}/edit`}
                          aria-label={`Sửa ${product.name}`}
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Link>
                        <Link
                          to={`/inventory/${product.id}/history`}
                          aria-label={`Lịch sử kho ${product.name}`}
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                        >
                          <History className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Import stock modal */}
      <Modal
        open={Boolean(importTarget)}
        title={`Nhập kho — ${importTarget?.name ?? ''}`}
        onClose={() => setImportTarget(null)}
      >
        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            Tồn kho hiện tại:{' '}
            <span className="font-data font-bold text-slate-900">
              {formatNumber(importTarget?.stockQuantity ?? 0)}
            </span>
          </div>

          {importError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {importError}
            </div>
          )}

          <div>
            <label htmlFor="import-qty" className="mb-1.5 block text-sm font-medium text-slate-700">
              Số lượng nhập thêm
            </label>
            <input
              id="import-qty"
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={importQty}
              onChange={(e) => setImportQty(e.target.value)}
              placeholder="Ví dụ: 10"
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm focus:border-teal-600 focus:outline-none"
              autoFocus
            />
          </div>

          <div>
            <label htmlFor="import-note" className="mb-1.5 block text-sm font-medium text-slate-700">
              Ghi chú nhập kho
            </label>
            <input
              id="import-note"
              type="text"
              value={importNote}
              onChange={(e) => setImportNote(e.target.value)}
              placeholder="Ví dụ: Nhập lô mới từ nhà cung cấp"
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setImportTarget(null)}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={importSubmitting}
              className="min-h-[42px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {importSubmitting ? 'Đang lưu...' : 'Xác nhận nhập kho'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Adjust stock modal (admin only) */}
      <Modal
        open={Boolean(adjustTarget) && !adjustConfirmOpen}
        title={`Điều chỉnh tồn kho — ${adjustTarget?.name ?? ''}`}
        onClose={() => setAdjustTarget(null)}
      >
        <form onSubmit={handleAdjustPreConfirm} className="space-y-4">
          <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm text-slate-700">
            Tồn kho hiện tại:{' '}
            <span className="font-data font-bold text-slate-900">
              {formatNumber(adjustTarget?.stockQuantity ?? 0)}
            </span>
          </div>

          {adjustError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {adjustError}
            </div>
          )}

          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">
              Cách điều chỉnh
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setAdjustMode('set');
                  setAdjustValue(String(adjustTarget?.stockQuantity ?? 0));
                }}
                className={`min-h-[40px] rounded-lg border px-3 text-sm font-medium ${
                  adjustMode === 'set'
                    ? 'border-teal-600 bg-teal-50 text-teal-800'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                Đặt tồn kho mới
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdjustMode('delta');
                  setAdjustValue('');
                }}
                className={`min-h-[40px] rounded-lg border px-3 text-sm font-medium ${
                  adjustMode === 'delta'
                    ? 'border-teal-600 bg-teal-50 text-teal-800'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                Tăng / giảm (+/-)
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="adjust-val" className="mb-1.5 block text-sm font-medium text-slate-700">
              {adjustMode === 'set' ? 'Số lượng tồn kho mới' : 'Số lượng thay đổi (ví dụ: -2 hoặc 5)'}
            </label>
            <input
              id="adjust-val"
              type="number"
              step="1"
              value={adjustValue}
              onChange={(e) => setAdjustValue(e.target.value)}
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm focus:border-teal-600 focus:outline-none"
            />
            {computedNewStock !== null && (
              <p className="mt-1 text-xs text-slate-500">
                Tồn kho sau điều chỉnh:{' '}
                <span className={`font-data font-semibold ${computedNewStock < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                  {formatNumber(computedNewStock)}
                </span>
              </p>
            )}
          </div>

          <div>
            <label htmlFor="adjust-reason" className="mb-1.5 block text-sm font-medium text-slate-700">
              Lý do điều chỉnh <span className="text-red-600">*</span>
            </label>
            <input
              id="adjust-reason"
              type="text"
              value={adjustReason}
              onChange={(e) => setAdjustReason(e.target.value)}
              placeholder="Ví dụ: Kiểm kê thực tế lệch 1 cái"
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustTarget(null)}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-lg bg-amber-600 px-5 text-sm font-semibold text-white hover:bg-amber-700"
            >
              Tiếp tục xác nhận
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={adjustConfirmOpen}
        title="Xác nhận điều chỉnh tồn kho"
        description={`Bạn sắp đổi tồn kho của "${adjustTarget?.name ?? ''}" từ ${formatNumber(adjustTarget?.stockQuantity ?? 0)} sang ${formatNumber(computedNewStock ?? 0)} với lý do: "${adjustReason.trim()}". Thao tác này sẽ được lưu vào lịch sử kho.`}
        confirmLabel="Xác nhận điều chỉnh"
        loading={adjustSubmitting}
        onConfirm={() => void handleAdjustConfirm()}
        onClose={() => setAdjustConfirmOpen(false)}
      />
    </div>
  );
}
