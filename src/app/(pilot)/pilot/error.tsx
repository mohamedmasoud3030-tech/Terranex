'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function PilotError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الشاشة الرئيسية"
      detail="حدث خطأ أثناء تحميل أرقام الدفعة. مفيش أي رقم قديم اتعرض."
      reset={reset}
      backHref="/pilot"
      backLabel="العودة للشاشة الرئيسية"
    />
  );
}
