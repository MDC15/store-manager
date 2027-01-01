import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Eye, Plus, Trash2, UserCheck } from 'lucide-react';
import { OrderStatusBadge, PaymentMethodBadge } from '../components/Badges';
import { MoneyInput } from '../components/MoneyInput';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { formatMoney, formatNumber, normalizePhone } from '../lib/format';
import type { OrderDetailDto, ProductDto } from '../server/types';

interface LineItemState {
  productId: string;
  quantity: string;
  originalQuantity?: number;
  snapshotPrice?: number;
  snapshotName?: string;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function OrderFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const createdIdParam = !isEdit ? searchParams.get('created') : null;
  const { showSuccess, showError } = useToast();

  const idempotencyKeyRef = useRef<string>(makeIdempotencyKey());

  const [products, setProducts] = useState<ProductDto[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [shippingFee, setShippingFee] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'CK'>('COD');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<LineItemState[]>([
    { productId: '', quantity: '1' },
  ]);

  const [createdOrder, setCreatedOrder] = useState<OrderDetailDto | null>(null);
  const [loadingCreated, setLoadingCreated] = useState(false);

  const [phoneSuggestion, setPhoneSuggestion] = useState<{
    customerName: string;
    customerPhone: string;
    customerAddress: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const resetBlankForm = () => {
    idempotencyKeyRef.current = makeIdempotencyKey();
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setShippingFee(0);
    setPaymentMethod('COD');
    setNote('');
    setLines([{ productId: '', quantity: '1' }]);
    setPhoneSuggestion(null);
    setError('');
    setFieldErrors({});
    setCreatedOrder(null);
  };

  useEffect(() => {
    if (!createdIdParam) {
      setCreatedOrder(null);
      return;
    }
    const numericId = Number(createdIdParam);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setCreatedOrder(null);
      return;
    }
    if (createdOrder && createdOrder.id === numericId) return;
    let active = true;
    setLoadingCreated(true);
    apiRequest<OrderDetailDto>(`/api/orders/${numericId}`)
      .then((ord) => {
        if (active) setCreatedOrder(ord);
      })
      .catch(() => {
        if (active) {
          showError('Không tìm thấy thông tin đơn hàng vừa tạo');
          navigate('/orders/new', { replace: true });
        }
      })
      .finally(() => {
        if (active) setLoadingCreated(false);
      });
    return () => {
      active = false;
    };
  }, [createdIdParam, createdOrder, navigate, showError]);

  useEffect(() => {
    let active = true;
    const loadData = async () => {
      setLoading(true);
      try {
        const prodRes = await apiRequest<{ items: ProductDto[] }>(
          '/api/products?sort=name'
        );
        if (!active) return;
        setProducts(prodRes.items);

        if (isEdit && id) {
          const order = await apiRequest<OrderDetailDto>(`/api/orders/${id}`);
          if (!active) return;
          if (order.status !== 'new') {
            showError('Chỉ có thể chỉnh sửa đơn hàng ở trạng thái Mới');
            navigate(`/orders/${id}`, { replace: true });
            return;
          }
          setCustomerName(order.customerName);
          setCustomerPhone(order.customerPhone);
          setCustomerAddress(order.customerAddress);
          setShippingFee(order.shippingFee);
          setPaymentMethod(order.paymentMethod);
          setNote(order.note);
          setLines(
            order.items.map((item) => ({
              productId: String(item.productId),
              quantity: String(item.quantity),
              originalQuantity: item.quantity,
              snapshotPrice: item.unitPriceSnapshot,
              snapshotName: item.productNameSnapshot,
            }))
          );
        }
      } catch (err) {
        if (!active) return;
        showError(err instanceof ApiError ? err.message : 'Không tải được dữ liệu');
        navigate('/orders', { replace: true });
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadData();
    return () => {
      active = false;
    };
  }, [id, isEdit, navigate, showError]);

  // Customer lookup by phone
  useEffect(() => {
    const clean = normalizePhone(customerPhone);
    if (!/^\d{9,11}$/.test(clean) || isEdit) {
      setPhoneSuggestion(null);
      return;
    }
    const timer = window.setTimeout(() => {
      apiRequest<{
        customer: {
          customerName: string;
          customerPhone: string;
          customerAddress: string;
        } | null;
      }>(`/api/customers/lookup?phone=${encodeURIComponent(clean)}`)
        .then((res) => {
          if (
            res.customer &&
            (res.customer.customerName !== customerName ||
              res.customer.customerAddress !== customerAddress)
          ) {
            setPhoneSuggestion(res.customer);
          } else {
            setPhoneSuggestion(null);
          }
        })
        .catch(() => setPhoneSuggestion(null));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [customerPhone, customerName, customerAddress, isEdit]);

  const productById = useMemo(
    () => new Map(products.map((p) => [String(p.id), p])),
    [products]
  );

  const selectedProductIds = new Set(
    lines.map((l) => l.productId).filter(Boolean)
  );

  const computedSubtotal = useMemo(() => {
    return lines.reduce((sum, line) => {
      const prod = productById.get(line.productId);
      const unitPrice = line.snapshotPrice ?? prod?.price ?? 0;
      const qty = Number(line.quantity);
      if (!Number.isFinite(qty) || qty <= 0) return sum;
      return sum + Math.trunc(qty) * unitPrice;
    }, 0);
  }, [lines, productById]);

  const shippingFeeNum = Number.isInteger(shippingFee) && shippingFee >= 0 ? shippingFee : 0;

  const computedGrandTotal = computedSubtotal + shippingFeeNum;

  const updateLine = (index: number, patch: Partial<LineItemState>) => {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        const updated = { ...line, ...patch };
        if (patch.productId !== undefined && patch.productId !== line.productId) {
          delete updated.snapshotPrice;
          delete updated.snapshotName;
          delete updated.originalQuantity;
        }
        return updated;
      })
    );
  };

  const addLine = () => {
    setLines((prev) => [...prev, { productId: '', quantity: '1' }]);
  };

  const removeLine = (index: number) => {
    setLines((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const errs: Record<string, string> = {};

    if (!customerName.trim()) {
      errs.customerName = 'Vui lòng nhập tên khách hàng';
    }
    const cleanPhone = normalizePhone(customerPhone);
    if (!/^\d{9,11}$/.test(cleanPhone)) {
      errs.customerPhone = 'Số điện thoại chỉ được chứa 9 đến 11 chữ số';
    }
    if (!customerAddress.trim()) {
      errs.customerAddress = 'Vui lòng nhập địa chỉ giao hàng';
    }
    if (!Number.isInteger(shippingFee) || shippingFee < 0) {
      errs.shippingFee = 'Phí vận chuyển phải là số nguyên không âm';
    }

    const seen = new Set<number>();
    const parsedItems: Array<{ productId: number; quantity: number }> = [];

    lines.forEach((line, idx) => {
      const prodId = Number(line.productId);
      const qty = Number(line.quantity);
      if (!line.productId || !Number.isInteger(prodId) || prodId <= 0) {
        errs[`item_${idx}`] = 'Vui lòng chọn sản phẩm';
        return;
      }
      if (seen.has(prodId)) {
        errs[`item_${idx}`] = 'Không được chọn trùng cùng một sản phẩm';
        return;
      }
      seen.add(prodId);

      if (!Number.isInteger(qty) || qty <= 0) {
        errs[`item_${idx}`] = 'Số lượng phải là số nguyên lớn hơn 0';
        return;
      }

      const prod = productById.get(line.productId);
      if (prod) {
        const available = prod.stockQuantity + (line.originalQuantity ?? 0);
        if (qty > available) {
          errs[`item_${idx}`] = `${prod.name} chỉ còn ${available} khả dụng, không đủ để bán ${qty}`;
        }
      }
      parsedItems.push({ productId: prodId, quantity: qty });
    });

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setError('Vui lòng kiểm tra lại các thông tin được đánh dấu bên dưới');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      if (isEdit && id) {
        const updated = await apiRequest<OrderDetailDto>(`/api/orders/${id}`, {
          method: 'PUT',
          body: JSON.stringify({
            customerName: customerName.trim(),
            customerPhone: cleanPhone,
            customerAddress: customerAddress.trim(),
            shippingFee,
            paymentMethod,
            note: note.trim(),
            items: parsedItems,
          }),
        });
        showSuccess(`Đã cập nhật đơn hàng ${updated.code}`);
        navigate(`/orders/${updated.id}`);
      } else {
        const created = await apiRequest<OrderDetailDto>('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            customerName: customerName.trim(),
            customerPhone: cleanPhone,
            customerAddress: customerAddress.trim(),
            shippingFee,
            paymentMethod,
            note: note.trim(),
            idempotencyKey: idempotencyKeyRef.current,
            items: parsedItems,
          }),
        });
        setCreatedOrder(created);
        showSuccess(`Tạo đơn thành công: ${created.code}`);
        navigate(`/orders/new?created=${created.id}`, { replace: true });
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Không thể lưu đơn hàng';
      setError(msg);
      showError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAnother = async () => {
    resetBlankForm();
    navigate('/orders/new', { replace: true });
    try {
      const prodRes = await apiRequest<{ items: ProductDto[] }>(
        '/api/products?sort=name'
      );
      setProducts(prodRes.items);
    } catch {
      // Keep previously loaded product list if refresh fails
    }
  };

  if (!isEdit && createdIdParam) {
    if (loadingCreated && !createdOrder) {
      return (
        <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Đang tải thông tin đơn hàng vừa tạo...
        </div>
      );
    }

    if (createdOrder) {
      return (
        <div className="mx-auto max-w-2xl">
          <div className="rounded-xl border border-emerald-200 bg-white p-6 shadow-xs sm:p-8">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                Tạo đơn thành công
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Đơn hàng đã được lưu và tự động trừ tồn kho.
              </p>
            </div>

            <dl className="mt-6 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-500">Mã đơn</dt>
                <dd className="mt-0.5 font-data text-base font-bold text-teal-800">
                  {createdOrder.code}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Trạng thái</dt>
                <dd className="mt-1">
                  <OrderStatusBadge status={createdOrder.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Khách hàng</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {createdOrder.customerName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Số điện thoại</dt>
                <dd className="mt-0.5 font-data font-medium text-slate-900">
                  {createdOrder.customerPhone}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Hình thức thanh toán</dt>
                <dd className="mt-1">
                  <PaymentMethodBadge method={createdOrder.paymentMethod} />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Tổng cộng</dt>
                <dd className="mt-0.5 font-data text-xl font-bold text-slate-900">
                  {formatMoney(createdOrder.grandTotal)}
                </dd>
              </div>
            </dl>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => void handleCreateAnother()}
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-6 text-base font-semibold text-white hover:bg-teal-800"
              >
                <Plus className="h-5 w-5" />
                <span>Tạo đơn mới</span>
              </button>
              <Link
                to="/orders"
                className="inline-flex min-h-[52px] items-center justify-center rounded-lg border-2 border-slate-300 bg-white px-6 text-base font-semibold text-slate-800 hover:bg-slate-50"
              >
                Trở về
              </Link>
            </div>

            <div className="mt-4 text-center">
              <Link
                to={`/orders/${createdOrder.id}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-sm font-medium text-teal-700 hover:bg-teal-50 hover:underline"
              >
                <Eye className="h-4 w-4" />
                <span>Xem chi tiết đơn</span>
              </Link>
            </div>
          </div>
        </div>
      );
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex items-center gap-3">
        <Link
          to={isEdit && id ? `/orders/${id}` : '/orders'}
          aria-label="Quay lại"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {isEdit ? 'Chỉnh sửa đơn hàng' : 'Tạo đơn hàng mới'}
          </h1>
          <p className="text-sm text-slate-500">
            Tổng tiền và trừ tồn kho được tính tự động, an toàn trên máy chủ.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Đang tải dữ liệu...
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
            >
              {error}
            </div>
          )}

          {/* Customer info */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="mb-4 text-base font-semibold text-slate-900">
              1. Thông tin khách hàng
            </h2>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ord-phone" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Số điện thoại <span className="text-red-600">*</span>
                </label>
                <input
                  id="ord-phone"
                  type="tel"
                  inputMode="numeric"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Ví dụ: 0912345678"
                  className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm focus:border-teal-600 focus:outline-none"
                />
                {fieldErrors.customerPhone && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.customerPhone}</p>
                )}
                {phoneSuggestion && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerName(phoneSuggestion.customerName);
                      setCustomerAddress(phoneSuggestion.customerAddress);
                      setPhoneSuggestion(null);
                    }}
                    className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-left text-xs font-medium text-teal-800 hover:bg-teal-100"
                  >
                    <UserCheck className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Khách cũ: <strong>{phoneSuggestion.customerName}</strong> — Bấm để điền nhanh
                    </span>
                  </button>
                )}
              </div>

              <div>
                <label htmlFor="ord-name" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Tên khách hàng <span className="text-red-600">*</span>
                </label>
                <input
                  id="ord-name"
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Ví dụ: An"
                  className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
                />
                {fieldErrors.customerName && (
                  <p className="mt-1 text-xs text-red-600">{fieldErrors.customerName}</p>
                )}
              </div>
            </div>

            <div className="mt-4">
              <label htmlFor="ord-address" className="mb-1.5 block text-sm font-medium text-slate-700">
                Địa chỉ giao hàng <span className="text-red-600">*</span>
              </label>
              <input
                id="ord-address"
                type="text"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="Số nhà, đường, phường/xã, quận/huyện..."
                className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
              />
              {fieldErrors.customerAddress && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.customerAddress}</p>
              )}
            </div>
          </section>

          {/* Product lines */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900">
                2. Sản phẩm đặt mua
              </h2>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3.5 text-sm font-semibold text-teal-800 hover:bg-teal-100"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm sản phẩm</span>
              </button>
            </div>

            <div className="space-y-3">
              {lines.map((line, index) => {
                const selectedProd = productById.get(line.productId);
                const unitPrice = line.snapshotPrice ?? selectedProd?.price ?? 0;
                const qtyNum = Number(line.quantity);
                const lineTotal =
                  Number.isFinite(qtyNum) && qtyNum > 0
                    ? Math.trunc(qtyNum) * unitPrice
                    : 0;
                const availableStock = selectedProd
                  ? selectedProd.stockQuantity + (line.originalQuantity ?? 0)
                  : null;

                return (
                  <div
                    key={index}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5"
                  >
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                      <div className="sm:col-span-6">
                        <label
                          htmlFor={`line-prod-${index}`}
                          className="mb-1 block text-xs font-medium text-slate-600"
                        >
                          Sản phẩm
                        </label>
                        <select
                          id={`line-prod-${index}`}
                          value={line.productId}
                          onChange={(e) =>
                            updateLine(index, { productId: e.target.value })
                          }
                          className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                        >
                          <option value="">-- Chọn sản phẩm --</option>
                          {products
                            .filter(
                              (p) =>
                                p.isActive || String(p.id) === line.productId
                            )
                            .map((p) => {
                              const alreadyPicked =
                                selectedProductIds.has(String(p.id)) &&
                                line.productId !== String(p.id);
                              const maxAvail =
                                p.stockQuantity +
                                (String(p.id) === line.productId
                                  ? line.originalQuantity ?? 0
                                  : 0);
                              return (
                                <option
                                  key={p.id}
                                  value={String(p.id)}
                                  disabled={alreadyPicked}
                                >
                                  {p.sku} — {p.name} (còn {formatNumber(maxAvail)}) — {formatMoney(p.price)}
                                  {!p.isActive ? ' [Ngừng bán]' : ''}
                                </option>
                              );
                            })}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`line-qty-${index}`}
                          className="mb-1 block text-xs font-medium text-slate-600"
                        >
                          Số lượng
                        </label>
                        <input
                          id={`line-qty-${index}`}
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          value={line.quantity}
                          onChange={(e) =>
                            updateLine(index, { quantity: e.target.value })
                          }
                          className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-data text-sm focus:border-teal-600 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between sm:col-span-3 sm:block sm:text-right">
                        <span className="text-xs text-slate-500 sm:block">
                          {selectedProd ? `${formatMoney(unitPrice)} / cái` : 'Thành tiền'}
                        </span>
                        <span className="font-data text-base font-bold text-slate-900">
                          {formatMoney(lineTotal)}
                        </span>
                      </div>

                      <div className="flex justify-end sm:col-span-1">
                        <button
                          type="button"
                          onClick={() => removeLine(index)}
                          disabled={lines.length <= 1}
                          aria-label={`Xóa dòng sản phẩm ${index + 1}`}
                          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {availableStock !== null && (
                      <p className="mt-1.5 text-xs text-slate-500">
                        Tồn kho khả dụng:{' '}
                        <span className="font-data font-semibold text-slate-800">
                          {formatNumber(availableStock)}
                        </span>
                      </p>
                    )}
                    {fieldErrors[`item_${index}`] && (
                      <p className="mt-1 text-xs font-medium text-red-600">
                        {fieldErrors[`item_${index}`]}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Payment & summary */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="mb-4 text-base font-semibold text-slate-900">
              3. Thanh toán & tổng cộng
            </h2>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-4">
                <div>
                  <span className="mb-1.5 block text-sm font-medium text-slate-700">
                    Hình thức thanh toán <span className="text-red-600">*</span>
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('COD')}
                      className={`min-h-[48px] rounded-lg border px-4 text-sm font-semibold transition-colors ${
                        paymentMethod === 'COD'
                          ? 'border-amber-500 bg-amber-50 text-amber-900'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      COD (Thu hộ)
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('CK')}
                      className={`min-h-[48px] rounded-lg border px-4 text-sm font-semibold transition-colors ${
                        paymentMethod === 'CK'
                          ? 'border-sky-600 bg-sky-50 text-sky-900'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      CK (Chuyển khoản)
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="ord-ship" className="mb-1.5 block text-sm font-medium text-slate-700">
                    Phí vận chuyển (VND)
                  </label>
                  <MoneyInput
                    id="ord-ship"
                    value={shippingFee}
                    onChange={setShippingFee}
                    aria-label="Phí vận chuyển"
                  />
                  {fieldErrors.shippingFee && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.shippingFee}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="ord-note" className="mb-1.5 block text-sm font-medium text-slate-700">
                    Ghi chú đơn hàng
                  </label>
                  <textarea
                    id="ord-note"
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Ghi chú giao hàng, giờ nhận..."
                    className="block w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-xl bg-slate-50 p-5">
                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Tiền hàng</span>
                    <span className="font-data font-medium text-slate-900">
                      {formatMoney(computedSubtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Phí vận chuyển</span>
                    <span className="font-data font-medium text-slate-900">
                      {formatMoney(shippingFeeNum)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                    <span className="text-base font-semibold text-slate-900">
                      Tổng cộng
                    </span>
                    <span className="font-data text-2xl font-bold text-teal-800">
                      {formatMoney(computedGrandTotal)}
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <Link
                    to={isEdit && id ? `/orders/${id}` : '/orders'}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Hủy
                  </Link>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[48px] items-center justify-center rounded-lg bg-teal-700 px-6 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    {submitting
                      ? 'Đang lưu đơn...'
                      : isEdit
                        ? 'Lưu cập nhật'
                        : 'Xác nhận tạo đơn'}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
