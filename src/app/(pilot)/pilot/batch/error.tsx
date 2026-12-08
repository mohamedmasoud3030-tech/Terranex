'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function PilotError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الدفعة"
      detail="حدث خطأ أثناء تحميل الدفعة."
      reset={reset}
      backHref="/pilot"
      backLabel="العودة للشاشة الرئيسية"
    />
  );
}
