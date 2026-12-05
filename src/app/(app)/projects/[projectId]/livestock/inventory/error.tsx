'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockInventoryError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="مخزون الأعلاف والأدوية"
      detail="حدث خطأ أثناء قراءة المخزون."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
