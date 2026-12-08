'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function OfflineError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="شاشة مفيش اتصال"
      detail="حدث خطأ أثناء تحميل الشاشة."
      reset={reset}
      backHref="/pilot"
      backLabel="العودة للشاشة الرئيسية"
    />
  );
}
