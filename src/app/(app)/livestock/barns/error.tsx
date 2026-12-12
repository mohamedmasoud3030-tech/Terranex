'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function BarnsError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="العنابر"
      detail="حدث خطأ أثناء تحميل العنابر. الصفحة للقراءة فقط، ولم يُعرض أي عدد قديم."
      reset={reset}
      backHref="/livestock"
      backLabel="العودة إلى لوحة المزرعة"
    />
  );
}
