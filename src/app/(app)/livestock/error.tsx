'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockDashboardError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="لوحة المزرعة"
      detail="حدث خطأ أثناء تحميل أرقام المزرعة. الصفحة للقراءة فقط، ولم يُعرض أي رقم قديم."
      reset={reset}
      backHref="/"
      backLabel="العودة إلى اللوحة الرئيسية"
    />
  );
}
