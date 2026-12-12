import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'full' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#15693E] text-white font-semibold transition-colors hover:bg-[#115532] active:scale-[0.98] whitespace-nowrap shrink-0 ${
          variant === 'full' ? 'w-full px-5 py-3 text-base' : 'px-4 py-2 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>تثبيت التطبيق على الجهاز</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[#15693E] text-[#15693E] bg-white font-semibold transition-colors hover:bg-[#15693E]/5 whitespace-nowrap shrink-0 ${
            variant === 'full' ? 'w-full px-5 py-3 text-base' : 'px-4 py-2 text-sm'
          }`}
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>تثبيت على iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
            <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl border border-[#E2E6DF]">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-[#141C16]">تثبيت التطبيق على iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#526056] hover:bg-[#F7F8F6]"
                  aria-label="إغلاق"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="space-y-3 text-sm text-[#141C16] leading-relaxed">
                <li>١. اضغط على زر <strong>المشاركة (Share)</strong> أسفل متصفح Safari.</li>
                <li>٢. مرر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</li>
                <li>٣. اضغط <strong>إضافة</strong> ليفتح التطبيق مثل أي تطبيق جوال ويعمل بدون إنترنت داخل العنابر.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-semibold hover:bg-[#115532]"
              >
                فهمت
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
