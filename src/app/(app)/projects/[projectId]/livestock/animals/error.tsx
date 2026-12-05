'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function LivestockAnimalsError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الحيوانات والذبح والحجوزات"
      detail="حدث خطأ أثناء قراءة الحيوانات والحجوزات."
      reset={reset}
      backHref="/projects"
      backLabel="العودة إلى المشاريع"
    />
  );
}
