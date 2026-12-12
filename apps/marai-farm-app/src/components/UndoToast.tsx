import React, { useEffect } from 'react';
import { CheckCircle2, RotateCcw, X } from 'lucide-react';
import type { UndoToken } from '../data/repository';

interface UndoToastProps {
  token: UndoToken | null;
  busy?: boolean;
  onUndo: (token: UndoToken) => Promise<void>;
  onDismiss: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({ token, busy, onUndo, onDismiss }) => {
  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [token, onDismiss]);

  if (!token) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-3 right-3 md:left-auto md:right-6 z-40 md:max-w-md"
    >
      <div className="rounded-2xl bg-[#141C16] text-white shadow-xl border border-[#2C3A2F] px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <CheckCircle2 className="w-5 h-5 text-[#4ADE80] shrink-0" />
          <span className="text-sm font-bold leading-snug truncate">{token.label}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => onUndo(token)}
            className="min-h-[44px] px-4 py-1.5 rounded-xl bg-white text-[#141C16] text-sm font-extrabold hover:bg-[#F0F7F3] flex items-center gap-1.5 disabled:opacity-60"
          >
            <RotateCcw className="w-4 h-4" />
            <span>تراجع</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[36px] flex items-center justify-center text-white/70 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
