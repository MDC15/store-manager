'use client';

import * as React from 'react';
import { format, parseISO } from 'date-fns';
import { vi } from 'date-fns/locale';
import { CalendarIcon, XIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { formatVnDate } from '@/lib/timezone';
import { cn } from '@/lib/utils';

function toDate(value: string | undefined): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  return parseISO(`${value}T00:00:00`);
}

export function DatePicker({
  value,
  onChange,
  placeholder = 'Chọn ngày',
  className,
  clearable = true,
  disabled,
}: {
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  placeholder?: string;
  className?: string;
  clearable?: boolean;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const selected = toDate(value);

  return (
    <div className={cn('flex items-center gap-1', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className={cn(
              'w-full justify-start gap-2 px-3 font-normal',
              !value && 'text-slate-400'
            )}
          >
            <CalendarIcon className="size-4 text-slate-400" />
            {value ? formatVnDate(value) : placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected}
            onSelect={(date) => {
              onChange(date ? format(date, 'yyyy-MM-dd') : undefined);
              setOpen(false);
            }}
          />
          <div className="flex items-center justify-between border-t border-border px-3 py-2">
            <span className="text-xs text-slate-500">
              {format(new Date(), 'dd/MM/yyyy', { locale: vi })}
            </span>
            {clearable && value ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  onChange(undefined);
                  setOpen(false);
                }}
              >
                <XIcon className="size-3.5" /> Xóa
              </Button>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
