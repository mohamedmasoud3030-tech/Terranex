'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function CashError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="مساحة الفلوس"
      detail="حدث خطأ أثناء قراءة حركات الفلوس والمطابقة البنكية."
      reset={reset}
      backHref={"/projects"}
      backLabel="العودة إلى المشاريع"
    />
  );
}
