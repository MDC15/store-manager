import * as React from 'react';
import { Slot as SlotPrimitive } from 'radix-ui';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground',
        secondary: 'border-transparent bg-slate-100 text-slate-700',
        outline: 'border-border bg-white text-slate-700',
        destructive: 'border-transparent bg-red-100 text-red-700',
        /* Order status — single source of truth */
        'status-new': 'border-sky-200 bg-sky-50 text-sky-700',
        'status-waybill_created': 'border-indigo-200 bg-indigo-50 text-indigo-700',
        'status-handed_to_carrier': 'border-violet-200 bg-violet-50 text-violet-700',
        'status-delivering': 'border-amber-200 bg-amber-50 text-amber-800',
        'status-delivered': 'border-emerald-200 bg-emerald-50 text-emerald-700',
        'status-returned': 'border-rose-200 bg-rose-50 text-rose-700',
        'status-cancelled': 'border-slate-200 bg-slate-100 text-slate-600',
        /* Payment */
        'payment-COD': 'border-teal-200 bg-teal-50 text-teal-800',
        'payment-CK': 'border-blue-200 bg-blue-50 text-blue-700',
        'payment-paid': 'border-emerald-200 bg-emerald-50 text-emerald-700',
        'payment-unpaid': 'border-slate-200 bg-slate-50 text-slate-600',
        /* Source — colored dot + label */
        'source-threads': 'border-slate-200 bg-slate-50 text-slate-800 [&>span]:bg-slate-900',
        'source-facebook': 'border-blue-200 bg-blue-50 text-blue-800 [&>span]:bg-blue-600',
        'source-instagram': 'border-pink-200 bg-pink-50 text-pink-800 [&>span]:bg-pink-600',
        'source-zalo': 'border-sky-200 bg-sky-50 text-sky-800 [&>span]:bg-sky-500',
        'source-tiktok': 'border-slate-300 bg-slate-100 text-slate-900 [&>span]:bg-slate-900',
        'source-other': 'border-slate-200 bg-slate-50 text-slate-700 [&>span]:bg-slate-400',
        'source-unknown': 'border-slate-200 bg-white text-slate-500 [&>span]:bg-slate-300',
        /* Stock */
        'stock-in_stock': 'border-emerald-200 bg-emerald-50 text-emerald-700',
        'stock-low_stock': 'border-amber-200 bg-amber-50 text-amber-800',
        'stock-out_of_stock': 'border-rose-200 bg-rose-50 text-rose-700',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<'span'> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? SlotPrimitive.Slot : 'span';
  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  );
}

export { Badge, badgeVariants };
