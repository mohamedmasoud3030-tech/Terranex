import type { Species } from '../domain/types';

/**
 * نظام ألوان التطبيق: الأخضر هو اللون الأساسي، وكل نوع/حالة/كارت ليه درجة
 * هادية متناسقة معاه. الألوان بتستخدم في شرائط وشارات صغيرة بس.
 */
export const APP_GREEN = '#15693E';

// الألوان دي بتتحط inline، فبتتخطى قواعد الوضع الليلي في index.css. عشان كده
// كل لون بيعدي على CSS variable وليها قيمة غامقة في الوضع الليلي (وإلا بيفضل غامق على غامق).
export const speciesColors: Record<Species, { dot: string; text: string; badge: string }> = {
  // أبقار: أخضر التطبيق نفسه
  cow: {
    dot: 'var(--sp-cow-dot, #15693E)',
    text: 'var(--sp-cow-text, #15693E)',
    badge: 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]',
  },
  // جاموس: أزرق رمادي هادي
  buffalo: {
    dot: 'var(--sp-buffalo-dot, #3F5A6B)',
    text: 'var(--sp-buffalo-text, #3F5A6B)',
    badge: 'bg-[#EEF3F6] border-[#CBD9E2] text-[#3F5A6B]',
  },
  // أغنام: بني ذهبي هادي
  sheep: {
    dot: 'var(--sp-sheep-dot, #8A6A2F)',
    text: 'var(--sp-sheep-text, #8A6A2F)',
    badge: 'bg-[#FBF5E9] border-[#EADCC0] text-[#8A6A2F]',
  },
};

export type StatusTone = 'present' | 'isolated' | 'dead' | 'sold';

export const statusColors: Record<StatusTone, { dot: string; badge: string; label: string }> = {
  present: { dot: '#15693E', badge: 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]', label: 'موجودة' },
  isolated: { dot: '#C2410C', badge: 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]', label: 'معزولة' },
  dead: { dot: '#C81E1E', badge: 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]', label: 'نافقة' },
  sold: { dot: '#3F5A6B', badge: 'bg-[#EEF3F6] border-[#CBD9E2] text-[#3F5A6B]', label: 'مبيعة' },
};

/** درجات الكروت الأربعة جوه الكارت الأخضر (عجول/خرفان × ذكور/إناث). */
export const herdCardColors = {
  calvesMale: '#1C7A4A',
  calvesFemale: '#2A8A57',
  sheepMale: '#5F5C27',
  sheepFemale: '#6E6B2E',
} as const;

/** لون العنبر حسب نوعه (مختلط = رمادي أخضر هادي). */
export const barnFocusColor = (focus: Species | 'mixed'): string =>
  focus === 'mixed' ? 'var(--sp-mixed-dot, #6B7A6F)' : speciesColors[focus].dot;
