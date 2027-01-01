import { type ClipboardEvent, type ChangeEvent } from 'react';
import { formatMoneyInputDigits, parseMoney } from '../lib/format';

export function MoneyInput({
  id,
  name,
  value,
  onChange,
  disabled = false,
  placeholder = '0',
  className = '',
  autoFocus = false,
  'aria-label': ariaLabel,
}: {
  id?: string;
  name?: string;
  value: number;
  onChange: (nextValue: number) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  'aria-label'?: string;
}) {
  const displayValue = formatMoneyInputDigits(value);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange(parseMoney(e.target.value));
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text');
    onChange(parseMoney(pasted));
  };

  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={displayValue}
        onChange={handleChange}
        onPaste={handlePaste}
        className={`block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-8 pl-3.5 text-right font-data text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 ${className}`}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-data text-sm font-medium text-slate-500"
      >
        đ
      </span>
    </div>
  );
}
