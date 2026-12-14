import React, { useState } from 'react';
import { NumericKeypad, type NumericKeypadKey } from './NumericKeypad';

export function applyKeypadKey(current: string, key: NumericKeypadKey): string {
  if (key === 'مسح') return '';
  if (key === 'حذف') return current.slice(0, -1);
  return (current + key).replace(/^0+(?=\d)/, '').slice(0, 10);
}

interface KeypadNumberFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
  hint?: string;
  /** أرقام بتبدأ بصفر (زي الموبايل) مايتشالش الصفر بتاعها. */
  keepLeadingZeros?: boolean;
}

/**
 * Drop-in replacement for `<input type="number">` anywhere in the app: same row
 * look as the ear-tag row of the quick-register sheet, and tapping it opens the
 * app's own keypad right underneath, so the iOS keyboard never covers the form.
 */
export const KeypadNumberField: React.FC<KeypadNumberFieldProps> = ({
  label,
  value,
  onChange,
  suffix,
  hint,
  keepLeadingZeros = false,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-pressed={open}
        aria-label={label}
        className={`w-full min-h-[56px] rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-right transition-colors ${
          open ? 'bg-[#F0F7F3] border-[#15693E]' : 'bg-[#F7F8F6] border-[#E2E6DF]'
        }`}
      >
        <span className="text-sm font-bold text-[#2F3A32]">
          {label}
          {hint ? <span className="block text-xs font-medium text-[#526056]">{hint}</span> : null}
        </span>
        <span className="flex items-baseline gap-1.5">
          <span
            dir="ltr"
            className={`font-mono text-2xl font-extrabold tracking-wider tabular-nums ${
              value ? 'text-[#141C16]' : 'text-[#8A938C]'
            }`}
          >
            {value || '—'}
          </span>
          {suffix ? <span className="text-xs font-bold text-[#526056]">{suffix}</span> : null}
        </span>
      </button>
      {open ? <NumericKeypad onKey={(key) =>
                  onChange(
                    keepLeadingZeros && key !== 'مسح' && key !== 'حذف'
                      ? (value + key).slice(0, 15)
                      : applyKeypadKey(value, key),
                  )
                } /> : null}
    </div>
  );
};
