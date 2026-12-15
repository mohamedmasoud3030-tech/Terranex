import React, { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { BottomSheetModal } from './BottomSheetModal';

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
        className={`min-h-[40px] flex items-center justify-center gap-2 rounded-xl bg-[#15693E] text-white font-semibold transition-colors hover:bg-[#115532] active:scale-[0.98] whitespace-nowrap shrink-0 ${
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
          className={`min-h-[40px] flex items-center justify-center gap-2 rounded-xl border border-[#15693E] text-[#15693E] bg-white font-semibold transition-colors hover:bg-[#15693E]/5 whitespace-nowrap shrink-0 ${
            variant === 'full' ? 'w-full px-5 py-3 text-base' : 'px-4 py-2 text-sm'
          }`}
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>تثبيت على iPhone</span>
        </button>

        <BottomSheetModal
          isOpen={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="تثبيت التطبيق على iPhone / iPad"
          maxWidthClass="sm:max-w-md"
          footer={
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#15693E] text-white font-bold hover:bg-[#115532]"
            >
              فهمت
            </button>
          }
        >
          <ol className="space-y-3 text-base text-[#141C16] leading-relaxed">
            <li>1. اضغط على زر <strong>المشاركة (Share)</strong> أسفل متصفح Safari.</li>
            <li>2. مرر للأسفل واختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</li>
            <li>3. اضغط <strong>إضافة</strong> ليفتح التطبيق مثل أي تطبيق جوال ويعمل بدون إنترنت داخل العنابر.</li>
          </ol>
        </BottomSheetModal>
      </>
    );
  }

  return null;
};
