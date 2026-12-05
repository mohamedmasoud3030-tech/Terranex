'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockBatchMoneyError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="فلوس الدفعة والشركاء"
      detail="حدث خطأ أثناء قراءة فلوس الدفعة."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
