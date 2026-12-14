import React from 'react';

interface KeypadFieldProps {
  label: string;
  value: string;
  suffix?: string;
  placeholder?: string;
  active: boolean;
  onSelect: () => void;
}

/**
 * One number in a form, drawn like the ear-tag row of the quick-register sheet:
 * the value lives in the row itself and the shared NumericKeypad types into it,
 * so the iOS keyboard never opens over the sheet.
 */
export const KeypadField: React.FC<KeypadFieldProps> = ({
  label,
  value,
  suffix,
  placeholder = '—',
  active,
  onSelect,
}) => (
  <button
    type="button"
    onClick={onSelect}
    aria-pressed={active}
    className={`w-full min-h-[56px] rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-right transition-colors ${
      active ? 'bg-[#F0F7F3] border-[#15693E]' : 'bg-[#F7F8F6] border-[#E2E6DF]'
    }`}
  >
    <span className="text-sm font-bold text-[#2F3A32]">{label}</span>
    <span className="flex items-baseline gap-1.5">
      <span
        dir="ltr"
        className={`font-mono text-2xl font-extrabold tracking-wider tabular-nums ${
          value ? 'text-[#141C16]' : 'text-[#8A938C]'
        }`}
      >
        {value || placeholder}
      </span>
      {suffix ? <span className="text-xs font-bold text-[#526056]">{suffix}</span> : null}
    </span>
  </button>
);
