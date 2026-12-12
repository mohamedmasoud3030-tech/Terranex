'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function FarmBarnError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="العنبر"
      detail="حدث خطأ أثناء فتح العنبر. البيانات على جهازك ما اتغيّرتش."
      reset={reset}
      backHref="/farm"
      backLabel="العودة إلى العنابر"
    />
  );
}
