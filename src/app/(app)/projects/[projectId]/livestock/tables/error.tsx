'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockTablesError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الجداول والرسوم"
      detail="حدث خطأ أثناء قراءة الجداول والرسوم."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
