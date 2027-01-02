'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Lightbulb, Save } from 'lucide-react';
import { ApiError, apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatMoney } from '@/lib/format';
import { getWaybillSuggestion } from '@/lib/order-money';
import type { OrderDetailDto } from '@/server/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/money-input';
import { Separator } from '@/components/ui/separator';

const waybillFormSchema = z.object({
  trackingCode: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập mã vận đơn')
    .max(100, 'Mã vận đơn tối đa 100 ký tự'),
  actualShippingFee: z
    .number({ message: 'Phí VC thực tế phải là số nguyên' })
    .int('Phí VC thực tế phải là số nguyên (VND)')
    .min(0, 'Phí VC thực tế không được âm'),
  amount: z
    .number({ message: 'Tổng tiền phải là số nguyên' })
    .int('Tổng tiền phải là số nguyên (VND)')
    .min(1, 'Tổng tiền phải lớn hơn 0'),
});

type WaybillFormValues = z.infer<typeof waybillFormSchema>;

export function WaybillDialog({
  open,
  onOpenChange,
  order,
  mode,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderDetailDto;
  mode: 'create' | 'edit';
  onSaved: (updated: OrderDetailDto) => void;
}) {
  const isCod = order.paymentMethod === 'COD';
  const [submitting, setSubmitting] = React.useState(false);
  const [codTouched, setCodTouched] = React.useState(false);

  const form = useForm<WaybillFormValues>({
    resolver: zodResolver(waybillFormSchema) as never,
    defaultValues: {
      trackingCode: '',
      actualShippingFee: 0,
      amount: 0,
    },
  });

  React.useEffect(() => {
    if (!open) return;
    const suggestion = getWaybillSuggestion({
      paymentMethod: order.paymentMethod,
      totalAmount: order.totalAmount,
      actualShippingFee: order.actualShippingFee,
    });
    const initialAmount = isCod
      ? mode === 'create'
        ? suggestion.suggestedCod
        : order.codAmount
      : order.ckAmount;
    form.reset({
      trackingCode: order.trackingCode ?? '',
      actualShippingFee: order.actualShippingFee,
      amount: initialAmount,
    });
    setCodTouched(isCod && mode === 'edit');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order.id, mode]);

  const watchedFee = form.watch('actualShippingFee');
  const watchedAmount = form.watch('amount');
  const suggestion = getWaybillSuggestion({
    paymentMethod: order.paymentMethod,
    totalAmount: order.totalAmount,
    actualShippingFee: Number.isFinite(watchedFee) ? watchedFee : 0,
    currentCodAmount: watchedAmount,
    currentCkAmount: watchedAmount,
  });

  React.useEffect(() => {
    if (!open || !isCod || codTouched) return;
    form.setValue('amount', suggestion.suggestedCod, { shouldValidate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchedFee, open, isCod, codTouched]);

  const onSubmit = async (values: WaybillFormValues) => {
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        trackingCode: values.trackingCode.trim(),
        actualShippingFee: values.actualShippingFee,
      };
      if (isCod) payload.codAmount = values.amount;
      else payload.ckAmount = values.amount;

      const updated = await apiFetch<OrderDetailDto>(
        `/api/orders/${order.id}/waybill`,
        {
          method: mode === 'create' ? 'POST' : 'PUT',
          body: JSON.stringify(payload),
        }
      );
      toast.success(
        mode === 'create'
          ? 'Đã tạo đơn và lưu mã vận đơn'
          : 'Đã cập nhật thông tin vận đơn'
      );
      onSaved(updated);
      onOpenChange(false);
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 409 || /mã vận đơn/i.test(error.message))
      ) {
        form.setError('trackingCode', { message: error.message });
      }
      toast.error(getErrorMessage(error, 'Không thể lưu vận đơn'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === 'create' ? 'Đánh dấu đã tạo đơn' : 'Sửa thông tin vận đơn'}
          </DialogTitle>
          <DialogDescription>
            Đơn {order.code} · {order.customerName} · Thanh toán {order.paymentMethod}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="trackingCode"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Mã vận đơn</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="VD: GHN-123456"
                      autoComplete="off"
                      autoFocus
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="actualShippingFee"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phí VC thực tế</FormLabel>
                  <MoneyInput
                    name={field.name}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />

            <Separator />

            <div className="space-y-1 rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
              <div className="flex items-center justify-between text-slate-600">
                <span>Tiền hàng</span>
                <span className="font-medium text-slate-900">
                  {formatMoney(order.totalAmount)}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>Phí VC thực tế</span>
                <span className="font-medium text-slate-900">
                  {formatMoney(Number.isFinite(watchedFee) ? watchedFee : 0)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 pt-1 font-semibold text-slate-900">
                <span>Tổng cộng sau phí VC</span>
                <span>{formatMoney(suggestion.grandTotal)}</span>
              </div>
            </div>

            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{isCod ? 'Tổng COD' : 'Tổng CK'}</FormLabel>
                  <MoneyInput
                    name={field.name}
                    value={field.value}
                    onChange={(value) => {
                      field.onChange(value);
                      if (isCod) setCodTouched(true);
                    }}
                    onBlur={field.onBlur}
                  />
                  <FormMessage />
                  {isCod ? (
                    <div className="flex items-start gap-2 rounded-lg border border-teal-100 bg-teal-50/60 px-3 py-2 text-xs text-teal-900">
                      <Lightbulb className="mt-0.5 size-3.5 shrink-0" />
                      <div className="flex-1 space-y-1">
                        <p>
                          Gợi ý Tổng COD = tiền hàng + phí VC thực tế:{' '}
                          <strong>{formatMoney(suggestion.suggestedCod)}</strong>
                          {!codTouched ? ' (đang tự động cập nhật)' : ' (đã nhập tay)'}
                        </p>
                        {codTouched &&
                        field.value !== suggestion.suggestedCod ? (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs"
                            onClick={() => {
                              field.onChange(suggestion.suggestedCod);
                              setCodTouched(false);
                            }}
                          >
                            Dùng giá trị gợi ý
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs text-blue-900">
                      <Lightbulb className="mt-0.5 size-3.5 shrink-0" />
                      <div className="flex-1 space-y-1">
                        <p>
                          Tổng CK khách đã chuyển:{' '}
                          <strong>{formatMoney(order.ckAmount)}</strong>. Gợi ý sau phí
                          VC thực tế:{' '}
                          <strong>{formatMoney(suggestion.suggestedCk)}</strong> (không
                          tự ghi đè).
                        </p>
                        {watchedAmount !== suggestion.suggestedCk ? (
                          <Button
                            type="button"
                            variant="link"
                            size="sm"
                            className="h-auto p-0 text-xs"
                            onClick={() =>
                              form.setValue('amount', suggestion.suggestedCk, {
                                shouldValidate: true,
                              })
                            }
                          >
                            Dùng giá trị gợi ý
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={submitting}>
                <Save className="size-4" />
                {submitting ? 'Đang lưu...' : 'Lưu vận đơn'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
