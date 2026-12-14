import React from 'react';
import { Delete } from 'lucide-react';

export const NUMERIC_KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'مسح', '0', 'حذف'] as const;
export type NumericKeypadKey = (typeof NUMERIC_KEYPAD_KEYS)[number];

interface NumericKeypadProps {
  onKey: (key: NumericKeypadKey) => void;
  className?: string;
}

/**
 * The barn-floor keypad used on the quick-register sheet: big targets, its own
 * layout, and no native iOS keyboard. Every screen that asks for a number uses
 * this so the keyboard can never cover the sheet.
 */
export const NumericKeypad: React.FC<NumericKeypadProps> = ({ onKey, className = '' }) => (
  <div dir="ltr" className={`grid grid-cols-3 gap-2 pt-1 ${className}`}>
    {NUMERIC_KEYPAD_KEYS.map((key) => {
      const isControl = key === 'مسح' || key === 'حذف';
      return (
        <button
          key={key}
          type="button"
          onClick={() => onKey(key)}
          className={`min-h-[52px] rounded-2xl text-xl font-extrabold flex items-center justify-center select-none active:scale-[0.98] ${
            isControl
              ? 'bg-[#F7F8F6] border border-[#E2E6DF] text-sm text-[#2F3A32]'
              : 'bg-[#F0F7F3] border border-[#CBE4D4] text-[#141C16]'
          }`}
        >
          {key === 'حذف' ? <Delete className="w-5 h-5" /> : key}
        </button>
      );
    })}
  </div>
);
