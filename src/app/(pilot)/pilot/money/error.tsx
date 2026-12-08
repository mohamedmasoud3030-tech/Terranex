'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function PilotError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الفلوس"
      detail="حدث خطأ أثناء تحميل الفلوس."
      reset={reset}
      backHref="/pilot"
      backLabel="العودة للشاشة الرئيسية"
    />
  );
}
