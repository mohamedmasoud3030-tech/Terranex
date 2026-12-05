'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function CashError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="مساحة الخزنة"
      detail="حدث خطأ أثناء قراءة حركات الخزنة ومراجعة البنك."
      reset={reset}
      backHref={"/projects"}
      backLabel="العودة إلى المشاريع"
    />
  );
}
