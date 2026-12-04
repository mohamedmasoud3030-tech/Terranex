'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function PartiesError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="الأطراف"
      detail="حدث خطأ أثناء تحميل الأطراف. أعد المحاولة؛ وإن كنت تحفظ طرفًا فراجع القائمة قبل إعادة الحفظ حتى لا يُسجّل مرتين."
      reset={reset}
      backHref="/"
      backLabel="العودة إلى اللوحة الرئيسية"
    />
  );
}
