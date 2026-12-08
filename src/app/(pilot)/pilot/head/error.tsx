'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function PilotError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الرأس"
      detail="حدث خطأ أثناء تحميل الرؤوس."
      reset={reset}
      backHref="/pilot"
      backLabel="العودة للشاشة الرئيسية"
    />
  );
}
