'use client';

import * as React from 'react';
import { Input } from '@/components/ui/input';
import { formatMoneyInputDigits, parseMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

interface MoneyInputProps {
  value: number;
  onChange: (value: number) => void;
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  onBlur?: () => void;
}

export function MoneyInput({
  value,
  onChange,
  id,
  name,
  placeholder = '0',
  disabled,
  className,
  onBlur,
  ...aria
}: MoneyInputProps) {
  const [display, setDisplay] = React.useState(() =>
    value > 0 ? formatMoneyInputDigits(value) : ''
  );

  React.useEffect(() => {
    const parsed = parseMoney(display);
    if (parsed !== value) {
      setDisplay(value > 0 ? formatMoneyInputDigits(value) : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className="relative">
      <Input
        id={id}
        name={name}
        inputMode="numeric"
        autoComplete="off"
        value={display}
        placeholder={placeholder}
        disabled={disabled}
        className={cn('pr-9 text-right tabular-nums', className)}
        aria-invalid={aria['aria-invalid']}
        aria-describedby={aria['aria-describedby']}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '');
          if (!digits) {
            setDisplay('');
            onChange(0);
            return;
          }
          const numberValue = Number.parseInt(digits, 10);
          const safe = Number.isSafeInteger(numberValue) ? numberValue : 0;
          setDisplay(safe > 0 ? formatMoneyInputDigits(safe) : '');
          onChange(safe);
        }}
        onBlur={() => {
          if (!display) setDisplay('');
          onBlur?.();
        }}
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-slate-500">
        đ
      </span>
    </div>
  );
}
