'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockCycleError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="دورة الرأس"
      detail="حدث خطأ أثناء قراءة دورة الرأس."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
