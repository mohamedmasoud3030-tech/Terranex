'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function JournalError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="دفتر التسجيلات"
      detail="حدث خطأ أثناء تحميل دفتر التسجيلات. الصفحة للقراءة فقط."
      reset={reset}
      backHref="/"
      backLabel="العودة إلى اللوحة الرئيسية"
    />
  );
}
