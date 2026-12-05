'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockMoneyError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="فلوس المزرعة"
      detail="حدث خطأ أثناء قراءة فلوس المزرعة."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
