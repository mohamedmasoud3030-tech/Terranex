'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockFarmReportError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="تقرير المزرعة"
      detail="حدث خطأ أثناء تجميع تقرير المزرعة من البيانات المسجلة."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
