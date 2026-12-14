import React, { useRef } from 'react';
import { CalendarDays } from 'lucide-react';
import { formatDateNumeric } from '../utils/formatters';

interface DateFieldProps {
  /** ISO date (YYYY-MM-DD) or empty string. */
  value: string;
  onChange: (value: string) => void;
  /** "sm" matches the compact forms (44px, 14px text); "md" the primary forms. */
  size?: 'sm' | 'md';
  label?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Date input that stays visible on iOS Safari.
 *
 * iOS Safari collapses a bare `<input type="date">` to zero height as soon as
 * `-webkit-appearance: none` is applied (the whole field disappears under its
 * label, which is the bug reported on 14 Dec 2026). So the visible box here is
 * plain markup (dd/mm/yyyy text + calendar icon) and the native date input sits
 * on top of it, transparent and full-size: a tap anywhere opens the system
 * picker, and whatever the browser does with the native control's own
 * rendering can no longer hide the field.
 */
export const DateField: React.FC<DateFieldProps> = ({
  value,
  onChange,
  size = 'md',
  label,
  disabled,
  className = '',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const textSize = size === 'sm' ? 'text-sm' : 'text-base';
  const minHeight = size === 'sm' ? 'min-h-[44px]' : 'min-h-[46px]';

  const openPicker = () => {
    if (disabled) return;
    const el = inputRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    // Chrome/Edge open the calendar from any tap; iOS Safari ignores this and
    // opens its own picker from the tap itself, so a failure here is harmless.
    try {
      el?.showPicker?.();
    } catch {
      /* not allowed here — the native tap still opens the picker */
    }
  };

  return (
    <div
      className={`relative w-full ${minHeight} rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] flex items-center justify-between gap-2 px-3 ${
        disabled ? 'opacity-60' : ''
      } ${className}`}
    >
      <span
        dir="ltr"
        className={`${textSize} tabular-nums truncate ${value ? 'text-[#141C16]' : 'text-[#8A938C]'}`}
      >
        {value ? formatDateNumeric(value) : 'يوم/شهر/سنة'}
      </span>
      <CalendarDays className="w-4 h-4 shrink-0 text-[#526056]" aria-hidden="true" />
      <input
        ref={inputRef}
        type="date"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onClick={openPicker}
        onFocus={openPicker}
        aria-label={label ?? 'التاريخ'}
        className="absolute inset-0 h-full w-full cursor-pointer rounded-xl border-0 bg-transparent p-0 opacity-0"
        style={{ fontSize: '16px' }}
      />
    </div>
  );
};
