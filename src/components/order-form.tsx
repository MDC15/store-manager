'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatMoney, normalizePhone } from '@/lib/format';
import { ORDER_SOURCE_OPTIONS, type NewOrderSource } from '@/lib/sources';
import { createOrderSchema } from '@/lib/validation';
import type { OrderDetailDto, ProductDto } from '@/server/types';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { MoneyInput } from '@/components/money-input';
import { EmptyState } from '@/components/empty-state';

const formSchema = z.object({
  customerName: z.string().trim().min(1, 'Vui lòng nhập tên khách hàng').max(150),
  customerPhone: z.string().trim().min(1, 'Vui lòng nhập số điện thoại'),
  customerAddress: z.string().trim().min(1, 'Vui lòng nhập địa chỉ giao hàng').max(500),
  source: z.enum(['threads', 'facebook', 'instagram', 'zalo', 'tiktok', 'other'], {
    message: 'Vui lòng chọn nguồn đơn hàng',
  }),
  paymentMethod: z.enum(['COD', 'CK']),
  ckAmount: z.number().int().min(0),
  note: z.string().max(1000),
  items: z
    .array(
      z.object({
        productId: z.string().min(1, 'Chọn sản phẩm'),
        quantity: z.number().int().min(1, 'SL tối thiểu 1'),
      })
    )
    .min(1, 'Đơn hàng phải có ít nhất 1 sản phẩm'),
});

type FormValues = z.infer<typeof formSchema>;

export interface OrderFormSubmitValues {
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  source: NewOrderSource;
  paymentMethod: 'COD' | 'CK';
  ckAmount?: number;
  note: string;
  items: Array<{ productId: number; quantity: number }>;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function OrderForm({
  mode,
  order,
}: {
  mode: 'create' | 'edit';
  order?: OrderDetailDto;
}) {
  const router = useRouter();
  const [products, setProducts] = React.useState<ProductDto[]>([]);
  const [productsLoading, setProductsLoading] = React.useState(true);
  const [productsError, setProductsError] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [createdOrder, setCreatedOrder] = React.useState<OrderDetailDto | null>(null);
  const [ckTouched, setCkTouched] = React.useState(mode === 'edit');
  const idempotencyKeyRef = React.useRef<string>(makeIdempotencyKey());

  const loadProducts = React.useCallback(async () => {
    setProductsLoading(true);
    setProductsError('');
    try {
      const res = await apiFetch<{ items: ProductDto[] }>(
        '/api/products?activeOnly=true&sort=name'
      );
      setProducts(res.items);
    } catch (err) {
      setProductsError(getErrorMessage(err, 'Không thể tải danh sách sản phẩm'));
    } finally {
      setProductsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const buildDefaults = React.useCallback((): FormValues => {
    if (order) {
      return {
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        customerAddress: order.customerAddress,
        source: (order.source === 'unknown'
          ? 'other'
          : order.source) as FormValues['source'],
        paymentMethod: order.paymentMethod,
        ckAmount: order.paymentMethod === 'CK' ? order.ckAmount : 0,
        note: order.note,
        items: order.items.map((i) => ({
          productId: String(i.productId),
          quantity: i.quantity,
        })),
      };
    }
    return {
      customerName: '',
      customerPhone: '',
      customerAddress: '',
      source: undefined as unknown as FormValues['source'],
      paymentMethod: 'COD',
      ckAmount: 0,
      note: '',
      items: [{ productId: '', quantity: 1 }],
    };
  }, [order]);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema) as never,
    defaultValues: buildDefaults(),
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'items',
  });

  const watchedItems = form.watch('items');
  const paymentMethod = form.watch('paymentMethod');
  const watchedCkAmount = form.watch('ckAmount');
  const watchedSource = form.watch('source');

  const productMap = React.useMemo(
    () => new Map(products.map((p) => [String(p.id), p])),
    [products]
  );

  const goodsTotal = React.useMemo(() => {
    return (watchedItems ?? []).reduce((sum, item) => {
      const product = productMap.get(item.productId);
      const qty = Number.isFinite(item.quantity) ? item.quantity : 0;
      return sum + (product ? product.price * qty : 0);
    }, 0);
  }, [watchedItems, productMap]);

  React.useEffect(() => {
    if (paymentMethod !== 'CK' || ckTouched || mode === 'edit') return;
    form.setValue('ckAmount', goodsTotal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goodsTotal, paymentMethod, ckTouched, mode]);

  const totalQuantity = (watchedItems ?? []).reduce(
    (sum, item) => sum + (Number.isFinite(item.quantity) ? item.quantity : 0),
    0
  );

  const handlePhoneBlur = async (phone: string) => {
    const normalized = normalizePhone(phone);
    if (normalized.length < 9 || mode === 'edit') return;
    try {
      const res = await apiFetch<{
        customer: { customerName: string; customerPhone: string; customerAddress: string } | null;
      }>(`/api/customers/lookup?phone=${encodeURIComponent(normalized)}`);
      if (!res.customer) return;
      if (!form.getValues('customerName')) {
        form.setValue('customerName', res.customer.customerName, { shouldValidate: true });
      }
      if (!form.getValues('customerAddress')) {
        form.setValue('customerAddress', res.customer.customerAddress, { shouldValidate: true });
      }
    } catch {
      // Lookup failure should not block order entry
    }
  };

  const onSubmit = async (values: FormValues) => {
    setSubmitting(true);
    try {
      const cleanedItems = values.items.map((item) => ({
        productId: Number(item.productId),
        quantity: Number(item.quantity),
      }));
      const payload: OrderFormSubmitValues = {
        customerName: values.customerName.trim(),
        customerPhone: normalizePhone(values.customerPhone),
        customerAddress: values.customerAddress.trim(),
        source: values.source,
        paymentMethod: values.paymentMethod,
        ckAmount: values.paymentMethod === 'CK' ? values.ckAmount : undefined,
        note: values.note.trim(),
        items: cleanedItems,
      };

      if (mode === 'create') {
        const body = { ...payload, idempotencyKey: idempotencyKeyRef.current };
        const parsed = createOrderSchema.safeParse(body);
        if (!parsed.success) {
          toast.error(parsed.error.issues[0]?.message ?? 'Dữ liệu đơn hàng chưa hợp lệ');
          return;
        }
        const created = await apiFetch<OrderDetailDto>('/api/orders', {
          method: 'POST',
          body: JSON.stringify(body),
        });
        setCreatedOrder(created);
        toast.success(`Đã tạo đơn hàng ${created.code}`);
      } else if (order) {
        const updated = await apiFetch<OrderDetailDto>(`/api/orders/${order.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast.success(`Đã cập nhật đơn hàng ${updated.code}`);
        router.push(`/orders/${updated.id}`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể lưu đơn hàng'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateNew = () => {
    setCreatedOrder(null);
    idempotencyKeyRef.current = makeIdempotencyKey();
    setCkTouched(false);
    form.reset(buildDefaults());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (createdOrder) {
    return (
      <div className="mx-auto max-w-xl">
        <Card className="gap-4 py-8">
          <CardContent className="flex flex-col items-center gap-4 text-center">
            <div className="flex size-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="size-8" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-bold text-slate-900">Tạo đơn hàng thành công</h1>
              <p className="text-sm text-slate-500">
                Mã đơn <strong className="text-slate-900">{createdOrder.code}</strong> · Khách{' '}
                {createdOrder.customerName}
              </p>
            </div>
            <div className="w-full space-y-2 rounded-xl border border-border bg-slate-50/70 p-4 text-left text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Tiền hàng</span>
                <span className="font-medium">{formatMoney(createdOrder.totalAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hình thức thanh toán</span>
                <span className="font-medium">{createdOrder.paymentMethod}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng COD</span>
                <span className="font-medium">{formatMoney(createdOrder.codAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Tổng CK</span>
                <span className="font-medium">{formatMoney(createdOrder.ckAmount)}</span>
              </div>
            </div>
            <div className="flex w-full flex-col gap-2 pt-2">
              <Button type="button" size="lg" onClick={handleCreateNew}>
                <Plus className="size-4" /> Tạo đơn mới
              </Button>
              <Button type="button" variant="outline" size="lg" onClick={() => router.push('/orders')}>
                Trở về
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => router.push(`/orders/${createdOrder.id}`)}
              >
                Xem chi tiết đơn
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (productsLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-56" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-96 rounded-xl lg:col-span-2" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }

  if (productsError) {
    return (
      <EmptyState
        icon={ShoppingCart}
        title="Không thể tải danh sách sản phẩm"
        description={productsError}
        action={
          <Button onClick={() => void loadProducts()}>
            Thử lại
          </Button>
        }
      />
    );
  }

  if (products.length === 0) {
    return (
      <EmptyState
        icon={ShoppingCart}
        title="Chưa có sản phẩm đang bán"
        description="Quản trị viên cần thêm sản phẩm vào kho trước khi tạo đơn hàng."
        action={
          <Button asChild>
            <Link href="/inventory">Đến tồn kho</Link>
          </Button>
        }
      />
    );
  }

  const amountValue = paymentMethod === 'CK' ? Number(watchedCkAmount) || 0 : goodsTotal;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {mode === 'create' ? 'Tạo đơn hàng' : `Sửa đơn ${order?.code ?? ''}`}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {mode === 'create'
              ? 'Nhập thông tin khách hàng, chọn nguồn đơn và sản phẩm'
              : 'Chỉ được sửa nội dung đơn khi trạng thái là Mới'}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={mode === 'create' ? '/orders' : `/orders/${order?.id ?? ''}`}>
            <ArrowLeft className="size-4" /> Quay lại
          </Link>
        </Button>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="text-base">Thông tin khách hàng</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 px-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="customerPhone">Số điện thoại *</Label>
                  <Input
                    id="customerPhone"
                    placeholder="VD: 0912345678"
                    autoComplete="off"
                    aria-invalid={!!form.formState.errors.customerPhone}
                    {...form.register('customerPhone', {
                      onBlur: (e) => void handlePhoneBlur(e.target.value),
                    })}
                  />
                  {form.formState.errors.customerPhone ? (
                    <p className="text-xs font-medium text-destructive">
                      {form.formState.errors.customerPhone.message}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="customerName">Tên khách hàng *</Label>
                  <Input
                    id="customerName"
                    placeholder="Nhập tên khách hàng"
                    aria-invalid={!!form.formState.errors.customerName}
                    {...form.register('customerName')}
                  />
                  {form.formState.errors.customerName ? (
                    <p className="text-xs font-medium text-destructive">
                      {form.formState.errors.customerName.message}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="customerAddress">Địa chỉ giao hàng *</Label>
                <Input
                  id="customerAddress"
                  placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành"
                  aria-invalid={!!form.formState.errors.customerAddress}
                  {...form.register('customerAddress')}
                />
                {form.formState.errors.customerAddress ? (
                  <p className="text-xs font-medium text-destructive">
                    {form.formState.errors.customerAddress.message}
                  </p>
                ) : null}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="source">Nguồn đơn hàng *</Label>
                  <Select
                    value={watchedSource ?? ''}
                    onValueChange={(value) =>
                      form.setValue('source', value as FormValues['source'], {
                        shouldValidate: true,
                      })
                    }
                  >
                    <SelectTrigger id="source" aria-invalid={!!form.formState.errors.source}>
                      <SelectValue placeholder="Chọn nguồn đơn" />
                    </SelectTrigger>
                    <SelectContent>
                      {ORDER_SOURCE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {form.formState.errors.source ? (
                    <p className="text-xs font-medium text-destructive">
                      {form.formState.errors.source.message}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="paymentMethod">Hình thức thanh toán *</Label>
                  <Select
                    value={paymentMethod}
                    onValueChange={(value) => {
                      const next = value as 'COD' | 'CK';
                      form.setValue('paymentMethod', next, { shouldValidate: true });
                      if (next === 'CK' && !ckTouched) {
                        form.setValue('ckAmount', goodsTotal);
                      }
                    }}
                  >
                    <SelectTrigger id="paymentMethod">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="COD">COD - Thu tiền khi giao hàng</SelectItem>
                      <SelectItem value="CK">CK - Chuyển khoản</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="gap-4 py-5">
            <CardHeader className="flex flex-row items-center justify-between px-5">
              <CardTitle className="text-base">Sản phẩm trong đơn</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append({ productId: '', quantity: 1 })}
              >
                <Plus className="size-3.5" /> Thêm sản phẩm
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 px-5">
              {fields.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-slate-500">
                  Chưa có sản phẩm nào trong đơn
                </p>
              ) : null}
              {fields.map((field, index) => {
                const row = watchedItems?.[index];
                const selected = row ? productMap.get(row.productId) : undefined;
                const qty = row && Number.isFinite(row.quantity) ? row.quantity : 0;
                const fieldErrors = form.formState.errors.items?.[index];
                return (
                  <div
                    key={field.id}
                    className="grid gap-3 rounded-xl border border-border bg-slate-50/40 p-3 sm:grid-cols-[1fr_100px_120px_40px] sm:items-start"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor={`item-product-${index}`} className="text-xs text-slate-500">
                        Sản phẩm
                      </Label>
                      <Select
                        value={row?.productId ?? ''}
                        onValueChange={(value) =>
                          form.setValue(`items.${index}.productId`, value, {
                            shouldValidate: true,
                          })
                        }
                      >
                        <SelectTrigger id={`item-product-${index}`} aria-invalid={!!fieldErrors?.productId}>
                          <SelectValue placeholder="Chọn sản phẩm" />
                        </SelectTrigger>
                        <SelectContent>
                          {products.map((p) => (
                            <SelectItem key={p.id} value={String(p.id)} disabled={p.stockQuantity <= 0}>
                              {p.name} ({p.sku}) · {formatMoney(p.price)} · còn {p.stockQuantity}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {fieldErrors?.productId ? (
                        <p className="text-xs font-medium text-destructive">
                          {fieldErrors.productId.message}
                        </p>
                      ) : null}
                      {selected ? (
                        <p className="text-xs text-slate-500">
                          Tồn kho còn {selected.stockQuantity}
                          {qty > selected.stockQuantity ? (
                            <span className="font-medium text-destructive">
                              {' '}
                              · Không đủ hàng
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`item-qty-${index}`} className="text-xs text-slate-500">
                        Số lượng
                      </Label>
                      <Input
                        id={`item-qty-${index}`}
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        aria-invalid={!!fieldErrors?.quantity}
                        {...form.register(`items.${index}.quantity`, { valueAsNumber: true })}
                      />
                      {fieldErrors?.quantity ? (
                        <p className="text-xs font-medium text-destructive">
                          {fieldErrors.quantity.message}
                        </p>
                      ) : null}
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-slate-500">Thành tiền</Label>
                      <div className="flex h-10 items-center justify-end rounded-lg border border-transparent bg-white px-3 text-sm font-medium tabular-nums">
                        {formatMoney((selected?.price ?? 0) * (qty > 0 ? qty : 0))}
                      </div>
                    </div>
                    <div className="pt-5 sm:pt-6">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={fields.length <= 1}
                        onClick={() => remove(index)}
                        aria-label="Xóa sản phẩm"
                        className="text-slate-400 hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
              {form.formState.errors.items?.message ? (
                <p className="text-xs font-medium text-destructive">
                  {form.formState.errors.items.message}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="text-base">Ghi chú</CardTitle>
            </CardHeader>
            <CardContent className="px-5">
              <Textarea
                placeholder="Ghi chú thêm cho đơn hàng (không bắt buộc)"
                {...form.register('note')}
              />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card className="gap-4 py-5">
            <CardHeader className="px-5">
              <CardTitle className="text-base">Thanh toán</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 px-5 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <span>Tổng số lượng</span>
                <span className="font-medium text-slate-900">{totalQuantity}</span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Tiền hàng</span>
                <span className="font-semibold text-slate-900">{formatMoney(goodsTotal)}</span>
              </div>
              <Separator />
              {paymentMethod === 'CK' ? (
                <div className="space-y-2">
                  <Label htmlFor="ckAmount">Tổng CK *</Label>
                  <MoneyInput
                    id="ckAmount"
                    value={Number.isFinite(watchedCkAmount) ? watchedCkAmount : 0}
                    onChange={(value) => {
                      setCkTouched(true);
                      form.setValue('ckAmount', value, { shouldValidate: true });
                    }}
                  />
                  <p className="text-xs text-slate-500">
                    Mặc định bằng tiền hàng, có thể sửa theo số tiền khách đã chuyển.
                  </p>
                  {(Number(watchedCkAmount) || 0) <= 0 ? (
                    <p className="text-xs font-medium text-destructive">
                      Tổng CK phải lớn hơn 0
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600">Tổng COD</span>
                    <span className="font-semibold text-slate-900">{formatMoney(amountValue)}</span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Tổng COD ban đầu bằng tiền hàng. Phí VC thực tế sẽ được nhập khi tạo đơn vận chuyển.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Button type="submit" size="lg" className="w-full" disabled={submitting}>
            {submitting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            {submitting
              ? 'Đang lưu...'
              : mode === 'create'
                ? 'Tạo đơn hàng'
                : 'Lưu thay đổi'}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => router.push(mode === 'create' ? '/orders' : `/orders/${order?.id ?? ''}`)}
            disabled={submitting}
          >
            Hủy
          </Button>
        </div>
      </form>
    </div>
  );
}
