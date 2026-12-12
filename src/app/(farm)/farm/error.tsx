'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function FarmError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="مزرعتك"
      detail="حدث خطأ أثناء فتح الشاشة. البيانات على جهازك ما اتغيّرتش."
      reset={reset}
      backHref="/farm"
      backLabel="العودة إلى العنابر"
    />
  );
}
