'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function PilotError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الملخص"
      detail="حدث خطأ أثناء تحميل الملخص."
      reset={reset}
      backHref="/pilot"
      backLabel="العودة للشاشة الرئيسية"
    />
  );
}
