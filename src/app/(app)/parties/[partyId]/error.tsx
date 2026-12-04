'use client';

import { RouteError } from '@/shared/ui/route-error';

export default function PartyDetailError({ reset }: { reset: () => void }) {
  return (
    <RouteError
      surface="صفحة الطرف"
      detail="حدث خطأ أثناء تحميل بيانات الطرف ومعاملاته. أعد المحاولة؛ وإن كنت تحفظ تعديلًا فراجع الصفحة قبل إعادة الحفظ."
      reset={reset}
      backHref="/parties"
      backLabel="العودة إلى الأطراف"
    />
  );
}
