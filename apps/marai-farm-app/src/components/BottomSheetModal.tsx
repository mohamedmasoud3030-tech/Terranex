import React, { useEffect, useRef } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { useRegisterModal, useVisualViewport } from '../hooks/useModalHistory';
import { createPortal } from 'react-dom';

interface BottomSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  onBack?: () => void;
  footer?: React.ReactNode;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const BottomSheetModal: React.FC<BottomSheetModalProps> = ({
  isOpen,
  onClose,
  title,
  onBack,
  footer,
  maxWidthClass = 'sm:max-w-lg',
  children,
}) => {
  useRegisterModal(isOpen, onClose);
  const vv = useVisualViewport(isOpen);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  // Ensure focused field scrolls smoothly into view above virtual keyboard
  useEffect(() => {
    if (!isOpen) return;
    const bodyEl = bodyRef.current;
    if (!bodyEl) return;

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT'
      ) {
        window.setTimeout(() => {
          target.scrollIntoView({ block: 'center', behavior: 'smooth' });
          // iOS can shift the layout viewport when the keyboard animates in
          if (window.scrollY !== 0) window.scrollTo(0, 0);
        }, 260);
      }
    };

    bodyEl.addEventListener('focusin', handleFocusIn);
    return () => {
      bodyEl.removeEventListener('focusin', handleFocusIn);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 px-0 pt-14 pb-0 sm:p-4 overscroll-none"
      style={vv.bottomOffset > 0 ? { paddingBottom: `${vv.bottomOffset}px` } : undefined}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={
          vv.keyboardOpen && vv.viewportHeight
            ? { maxHeight: `${Math.max(240, vv.viewportHeight - 16)}px` }
            : vv.maxHeight
              ? { maxHeight: `min(${vv.maxHeight}px, var(--app-vv-height, 90dvh))` }
              : { maxHeight: 'min(90dvh, var(--app-vv-height, 90dvh))' }
        }
        className={`w-full ${maxWidthClass} flex flex-col rounded-t-3xl sm:rounded-3xl bg-white border border-[#E2E6DF] shadow-2xl overflow-hidden animate-sheet-up`}
      >
        {/* Fixed Header */}
        <div className="shrink-0 px-5 pt-2.5 pb-3 border-b border-[#E2E6DF] bg-white">
          <div className="sm:hidden w-10 h-1 rounded-full bg-[#D1D7CF] mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="رجوع"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F7F8F6] flex items-center justify-center text-[#141C16] shrink-0"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
              )}
              <h3 className="text-lg font-extrabold text-[#141C16] truncate">{title}</h3>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#2F3A32] hover:bg-[#F7F8F6] shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          ref={bodyRef}
          className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-5 py-4 space-y-4 ${
            vv.keyboardOpen ? 'pb-24' : ''
          }`}
        >
          {children}
        </div>

        {/* Fixed Footer (Save button + safe-area) */}
        {footer && (
          <div
            className={`shrink-0 px-5 pt-3 border-t border-[#E2E6DF] bg-white ${
              vv.keyboardOpen ? 'pb-3' : 'pb-[max(12px,env(safe-area-inset-bottom,12px))]'
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
