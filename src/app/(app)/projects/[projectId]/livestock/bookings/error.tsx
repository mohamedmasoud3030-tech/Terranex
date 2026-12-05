'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockBookingsError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الحجوزات"
      detail="حدث خطأ أثناء قراءة حجوزات العملاء."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
