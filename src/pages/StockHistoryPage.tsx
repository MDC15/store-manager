import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { StockBadge } from '../components/Badges';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { formatNumber, formatMoney, getMovementTypeLabel } from '../lib/format';
import { formatVnDateTime } from '../lib/timezone';
import type { ProductDto, StockMovementDto } from '../server/types';

export function StockHistoryPage() {
  const { id } = useParams();
  const { showError } = useToast();
  const [product, setProduct] = useState<ProductDto | null>(null);
  const [movements, setMovements] = useState<StockMovementDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    apiRequest<{ product: ProductDto; movements: StockMovementDto[] }>(
      `/api/products/${id}/history`
    )
      .then((res) => {
        setProduct(res.product);
        setMovements(res.movements);
      })
      .catch((err) => {
        showError(err instanceof ApiError ? err.message : 'Không tải được lịch sử kho');
      })
      .finally(() => setLoading(false));
  }, [id, showError]);

  return (
    <div className="space-y-6">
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
            Lịch sử tồn kho
          </h1>
          {product && (
            <p className="text-sm text-slate-500">
              {product.name} · SKU: <span className="font-data">{product.sku}</span> · Đơn giá:{' '}
              <span className="font-data">{formatMoney(product.price)}</span>
            </p>
          )}
        </div>
      </div>

      {product && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4">
          <div>
            <p className="text-xs text-slate-500">Tồn kho hiện tại</p>
            <p className="font-data text-2xl font-bold text-slate-900">
              {formatNumber(product.stockQuantity)}
            </p>
          </div>
          <StockBadge
            stockQuantity={product.stockQuantity}
            lowStockThreshold={product.lowStockThreshold}
          />
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Đang tải lịch sử biến động...
          </div>
        ) : movements.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Chưa có biến động tồn kho nào cho sản phẩm này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Thời gian</th>
                  <th className="px-4 py-3">Loại</th>
                  <th className="px-4 py-3 text-right">Thay đổi</th>
                  <th className="px-4 py-3 text-right">Tồn sau</th>
                  <th className="px-4 py-3">Mã đơn</th>
                  <th className="px-4 py-3">Người thực hiện</th>
                  <th className="px-5 py-3">Lý do</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5 font-data text-xs text-slate-600 whitespace-nowrap">
                      {formatVnDateTime(m.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800 whitespace-nowrap">
                      {getMovementTypeLabel(m.type)}
                    </td>
                    <td
                      className={`px-4 py-3.5 text-right font-data font-bold ${
                        m.quantityChange > 0
                          ? 'text-emerald-700'
                          : m.quantityChange < 0
                            ? 'text-red-700'
                            : 'text-slate-700'
                      }`}
                    >
                      {m.quantityChange > 0 ? `+${m.quantityChange}` : m.quantityChange}
                    </td>
                    <td className="px-4 py-3.5 text-right font-data font-semibold text-slate-900">
                      {formatNumber(m.stockAfter)}
                    </td>
                    <td className="px-4 py-3.5 font-data text-xs">
                      {m.orderId && m.orderCode ? (
                        <Link
                          to={`/orders/${m.orderId}`}
                          className="font-semibold text-teal-700 hover:underline"
                        >
                          {m.orderCode}
                        </Link>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap">
                      {m.createdByName}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
