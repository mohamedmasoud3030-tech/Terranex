'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function HeadFileError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="ملف الرأس"
      detail="حدث خطأ أثناء قراءة أوزان الرأس وتكاليفه."
      reset={reset}
      backHref="/livestock"
      backLabel="العودة إلى المزرعة"
    />
  );
}
