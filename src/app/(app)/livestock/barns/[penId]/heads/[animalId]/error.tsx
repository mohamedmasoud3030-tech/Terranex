'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function BarnHeadError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="بطاقة الرأس"
      detail="حدث خطأ أثناء تحميل بطاقة الرأس. الصفحة للقراءة فقط، ولم يُعرض أي رقم قديم."
      reset={reset}
      backHref="/livestock/barns"
      backLabel="العودة إلى العنابر"
    />
  );
}
