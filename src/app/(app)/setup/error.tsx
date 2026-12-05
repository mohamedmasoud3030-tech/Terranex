'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function SetupError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="إعداد المزرعة"
      detail="حدث خطأ أثناء إعداد المزرعة."
      reset={reset}
      backHref={"/"}
      backLabel="العودة إلى اللوحة الرئيسية"
    />
  );
}
