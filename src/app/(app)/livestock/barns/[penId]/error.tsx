'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function BarnError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="العنبر"
      detail="حدث خطأ أثناء تحميل العنبر. الصفحة للقراءة فقط، ولم يُعرض أي رقم قديم."
      reset={reset}
      backHref="/livestock/barns"
      backLabel="العودة إلى العنابر"
    />
  );
}
