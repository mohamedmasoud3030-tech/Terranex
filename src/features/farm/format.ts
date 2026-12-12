/**
 * تنسيق موحّد للأرقام والتواريخ في كل شاشات المزرعة.
 * الأرقام لاتينية (0-9) زي ما بتتكتب في الخانات، والتاريخ بيتعرض يوم/شهر/سنة.
 */
const LOCALE = 'en-US';

export const money = (value: number | null) =>
  value === null ? '—' : `${value.toLocaleString(LOCALE, { maximumFractionDigits: 2 })} ج.م`;

export const kilos = (value: number | null) =>
  value === null ? '—' : `${value.toLocaleString(LOCALE, { maximumFractionDigits: 1 })} كجم`;

/** المخزّن في الجهاز بصيغة YYYY-MM-DD، والمعروض يوم/شهر/سنة. */
export function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const [year, month, day] = iso.slice(0, 10).split('-');
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

/** عزل نص لاتيني جوه جملة عربية عشان ما يتقلبش اتجاهه. */
export const isolate = (text: string) => `\u2068${text}\u2069`;
