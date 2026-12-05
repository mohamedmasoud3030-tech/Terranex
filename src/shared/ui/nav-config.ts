import { isLivestockEdition } from '@/features/workspace/edition';

/**
 * One list of app-level destinations, shared by the sidebar and the phone menu.
 * `tier: 'main'` links are always visible. `tier: 'more'` links sit under a
 * single "المزيد" fold in the livestock edition (a farm owner needs the farm,
 * not the books); every other edition shows all of them flat, as before.
 */
export type AppLink = {
  href: string;
  label: string;
  icon: string;
  tier: 'main' | 'more';
  match: (path: string) => boolean;
};

export const APP_LINKS: ReadonlyArray<AppLink> = [
  { href: '/', label: 'لوحة الإدارة', icon: 'home', tier: 'main', match: (p) => p === '/' },
  { href: '/livestock', label: 'لوحة المزرعة', icon: 'livestock', tier: 'main', match: (p) => p === '/livestock' || p.startsWith('/livestock/') },
  { href: '/projects', label: 'المشاريع', icon: 'projects', tier: 'main', match: (p) => p.startsWith('/projects') },
  { href: '/owner', label: 'للمالك', icon: 'owner', tier: 'more', match: (p) => p.startsWith('/owner') },
  { href: '/portfolios', label: 'المحافظ', icon: 'portfolios', tier: 'more', match: (p) => p.startsWith('/portfolios') },
  { href: '/assets', label: 'الأصول والأداء', icon: 'assets', tier: 'more', match: (p) => p.startsWith('/assets') },
  { href: '/invoices', label: 'الفواتير', icon: 'invoices', tier: 'more', match: (p) => p.startsWith('/invoices') },
  { href: '/journal', label: 'دفتر التسجيلات', icon: 'journal', tier: 'more', match: (p) => p.startsWith('/journal') },
  { href: '/transactions', label: 'حركات البنك', icon: 'transactions', tier: 'more', match: (p) => p.startsWith('/transactions') },
  { href: '/documents', label: 'المستندات', icon: 'documents', tier: 'more', match: (p) => p.startsWith('/documents') },
  { href: '/inventory', label: 'المخزون', icon: 'inventory', tier: 'more', match: (p) => p.startsWith('/inventory') },
  { href: '/vat', label: 'الضريبة', icon: 'vat', tier: 'more', match: (p) => p.startsWith('/vat') },
  { href: '/reports', label: 'التقارير', icon: 'reports', tier: 'more', match: (p) => p.startsWith('/reports') },
  { href: '/settings', label: 'الإعدادات', icon: 'settings', tier: 'more', match: (p) => p.startsWith('/settings') },
  { href: '/intake', label: 'إدخال مشروع', icon: 'intake', tier: 'more', match: (p) => p.startsWith('/intake') },
];

/** In the livestock edition the home is the farm screen; the old executive
 * dashboard stays one tap away under "المزيد". */
export const FULL_DASHBOARD_LINK: AppLink = {
  href: '/?full=1',
  label: 'لوحة الإدارة الكاملة',
  icon: 'home',
  tier: 'more',
  match: () => false,
};

const LIVESTOCK_LABELS: Record<string, string> = { '/': 'الرئيسية' };

export function visibleAppLinks(
  sectors: { agriculture: boolean; livestock: boolean },
  livestockEdition: boolean = isLivestockEdition(),
): { main: AppLink[]; more: AppLink[] } {
  const all = APP_LINKS.filter(
    (link) =>
      (link.href !== '/inventory' || sectors.agriculture) &&
      (link.href !== '/livestock' || sectors.livestock),
  ).map((link) => (livestockEdition && LIVESTOCK_LABELS[link.href] ? { ...link, label: LIVESTOCK_LABELS[link.href] } : link));
  if (!livestockEdition) return { main: all, more: [] };
  return {
    main: all.filter((link) => link.tier === 'main'),
    more: [FULL_DASHBOARD_LINK, ...all.filter((link) => link.tier === 'more')],
  };
}
