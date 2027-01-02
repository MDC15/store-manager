'use client';

import * as React from 'react';
import { DayPicker, type DayPickerProps } from 'react-day-picker';
import { vi } from 'date-fns/locale';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: DayPickerProps) {
  return (
    <DayPicker
      locale={vi}
      showOutsideDays={showOutsideDays}
      className={cn('p-3', className)}
      classNames={{
        months: 'relative flex flex-col gap-4 sm:flex-row',
        month: 'flex flex-col gap-4',
        month_caption: 'flex h-8 items-center justify-center px-8',
        caption_label: 'text-sm font-medium text-slate-900',
        nav: 'absolute top-0 right-0 left-0 flex items-center justify-between',
        button_previous: cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          'size-7 p-0'
        ),
        button_next: cn(
          buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
          'size-7 p-0'
        ),
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday:
          'flex size-9 items-center justify-center rounded-md text-xs font-normal text-slate-500',
        week: 'mt-1 flex w-full',
        day: 'relative flex size-9 items-center justify-center p-0 text-center text-sm',
        day_button:
          'size-9 rounded-lg p-0 font-normal text-slate-700 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
        selected: 'rounded-lg bg-primary text-primary-foreground',
        today: 'rounded-lg bg-slate-100 font-semibold',
        outside: 'text-slate-400 opacity-60',
        disabled: 'text-slate-300 opacity-50',
        hidden: 'invisible',
        range_start: 'rounded-l-lg bg-primary text-white',
        range_middle: 'rounded-none bg-teal-50 text-primary',
        range_end: 'rounded-r-lg bg-primary text-white',
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, ...chevronProps }) =>
          orientation === 'left' ? (
            <ChevronLeftIcon className="size-4" {...chevronProps} />
          ) : (
            <ChevronRightIcon className="size-4" {...chevronProps} />
          ),
      }}
      {...props}
    />
  );
}

export { Calendar };
