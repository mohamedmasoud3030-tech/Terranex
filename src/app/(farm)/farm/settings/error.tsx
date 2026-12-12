'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function FarmTabError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="شاشة المزرعة"
      detail="حدث خطأ أثناء فتح الشاشة. البيانات على جهازك ما اتغيّرتش."
      reset={reset}
      backHref="/farm"
      backLabel="العودة إلى العنابر"
    />
  );
}
