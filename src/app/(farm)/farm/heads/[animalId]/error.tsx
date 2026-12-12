'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function FarmHeadError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="ملف الرأس"
      detail="حدث خطأ أثناء فتح ملف الرأس. البيانات على جهازك ما اتغيّرتش."
      reset={reset}
      backHref="/farm"
      backLabel="العودة إلى العنابر"
    />
  );
}
