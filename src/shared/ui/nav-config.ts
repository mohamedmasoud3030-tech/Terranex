import { isLivestockEdition } from '@/features/workspace/edition';
import { isFieldRole } from '@/features/roles';

/**
 * One list of app-level destinations, shared by the sidebar and the phone menu.
 * `tier: 'main'` links are always visible. `tier: 'more'` links sit under a
 * single "المزيد" fold in the livestock edition (a farm owner needs the farm,
 * not the books); every other edition shows all of them flat, as before.
 *
 * `livestockHidden` marks the accounting surfaces a farm owner never opens:
 * portfolios, assets, journal, bank transactions, documents and VAT. In the
 * livestock edition they leave the menu and "المزيد" for good; the pages,
 * their routes and their data stay exactly where they are, reachable by URL.
 */
export type AppLink = {
  href: string;
  label: string;
  icon: string;
  tier: 'main' | 'more';
  /** Kept in the product, removed from the livestock menu. */
  livestockHidden?: boolean;
  /** Money, profit and accounting surfaces a farm role never opens. */
  moneyOnly?: boolean;
  match: (path: string) => boolean;
};

export const APP_LINKS: ReadonlyArray<AppLink> = [
  { href: '/', label: 'لوحة الإدارة', icon: 'home', tier: 'main', match: (p) => p === '/' },
  { href: '/livestock', label: 'لوحة المزرعة', icon: 'livestock', tier: 'main', match: (p) => p === '/livestock' || p.startsWith('/livestock/') },
  { href: '/projects', label: 'المشاريع', icon: 'projects', tier: 'main', match: (p) => p.startsWith('/projects') },
  { href: '/livestock/barns', label: 'العنابر', icon: 'livestock', tier: 'more', match: (p) => p.startsWith('/livestock/barns') },
  { href: '/owner', label: 'للمالك', icon: 'owner', tier: 'more', moneyOnly: true, match: (p) => p.startsWith('/owner') },
  { href: '/portfolios', label: 'المحافظ', icon: 'portfolios', tier: 'more', livestockHidden: true, moneyOnly: true, match: (p) => p.startsWith('/portfolios') },
  { href: '/assets', label: 'الأصول والأداء', icon: 'assets', tier: 'more', livestockHidden: true, moneyOnly: true, match: (p) => p.startsWith('/assets') },
  { href: '/invoices', label: 'الفواتير', icon: 'invoices', tier: 'more', moneyOnly: true, match: (p) => p.startsWith('/invoices') },
  { href: '/journal', label: 'دفتر التسجيلات', icon: 'journal', tier: 'more', livestockHidden: true, moneyOnly: true, match: (p) => p.startsWith('/journal') },
  { href: '/transactions', label: 'حركات البنك', icon: 'transactions', tier: 'more', livestockHidden: true, moneyOnly: true, match: (p) => p.startsWith('/transactions') },
  { href: '/documents', label: 'المستندات', icon: 'documents', tier: 'more', livestockHidden: true, moneyOnly: true, match: (p) => p.startsWith('/documents') },
  { href: '/inventory', label: 'المخزون', icon: 'inventory', tier: 'more', match: (p) => p.startsWith('/inventory') },
  { href: '/vat', label: 'الضريبة', icon: 'vat', tier: 'more', livestockHidden: true, moneyOnly: true, match: (p) => p.startsWith('/vat') },
  { href: '/reports', label: 'التقارير', icon: 'reports', tier: 'more', moneyOnly: true, match: (p) => p.startsWith('/reports') },
  { href: '/settings', label: 'الإعدادات', icon: 'settings', tier: 'more', match: (p) => p.startsWith('/settings') },
  { href: '/intake', label: 'إدخال مشروع', icon: 'intake', tier: 'more', moneyOnly: true, match: (p) => p.startsWith('/intake') },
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

/**
 * Parties (buyers, suppliers, workers) stay in the farm menu on every width.
 * The desktop strip never carried it; the phone menu did. One list now, so a
 * farm owner can reach it from either.
 */
const PARTIES_LINK: AppLink = {
  href: '/parties',
  label: 'الأطراف',
  icon: 'parties',
  tier: 'more',
  match: (p) => p.startsWith('/parties'),
};

const LIVESTOCK_LABELS: Record<string, string> = { '/': 'الرئيسية' };

export function visibleAppLinks(
  sectors: { agriculture: boolean; livestock: boolean },
  livestockEdition: boolean = isLivestockEdition(),
  role: string | null | undefined = null,
): { main: AppLink[]; more: AppLink[] } {
  const all = APP_LINKS.filter(
    (link) =>
      (link.href !== '/inventory' || sectors.agriculture) &&
      (link.href !== '/livestock' || sectors.livestock) &&
      !(livestockEdition && link.livestockHidden) &&
      !(isFieldRole(role) && link.moneyOnly),
  ).map((link) => (livestockEdition && LIVESTOCK_LABELS[link.href] ? { ...link, label: LIVESTOCK_LABELS[link.href] } : link));
  if (!livestockEdition) return { main: all, more: [] };
  const more = all.filter((link) => link.tier === 'more');
  // Parties sits with the other kept surfaces, not at the end of the fold.
  const afterOwner = more.findIndex((link) => link.href === '/owner') + 1;
  more.splice(afterOwner || more.length, 0, PARTIES_LINK);
  return {
    main: all.filter((link) => link.tier === 'main'),
    more: [FULL_DASHBOARD_LINK, ...more],
  };
}
