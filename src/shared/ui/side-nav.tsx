'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isSectorEnabled } from '@/features/workspace/edition';

const ICONS: Record<string, string> = {
  home: 'M2.5 7.5 8 2.5l5.5 5v6h-3.8V9.6H6.3v3.9H2.5z',
  owner: 'M8 2.5l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.7l-3.6 1.9.7-4L2.2 6.8l4-.6z',
  projects: 'M2 5.2h12v8.3H2zM5.5 5.2V3h5v2.2M2 8.6h12',
  portfolios: 'M2 4.5 8 2l6 2.5-6 2.5zM2 8l6 2.5L14 8M2 11.2 8 13.7l6-2.5',
  assets: 'M3 13.5V6.2L8 2.5l5 3.7v7.3M6.2 13.5V9h3.6v4.5',
  intake: 'M8 2.5v11M2.5 8h11',
  invoices: 'M3.5 2h9v12l-1.8-1.2L9 14l-1-1.2L7 14l-1.7-1.2L3.5 14zM6 5.5h4M6 8.2h4',
  journal: 'M3 2.5h8.5a1.5 1.5 0 0 1 1.5 1.5v9.5H4.5A1.5 1.5 0 0 1 3 12zM6 6h5M6 8.8h5',
  transactions: 'M2.5 5.5h10l-2.3-2.3M13.5 10.5h-10l2.3 2.3',
  documents: 'M4 2h5l3 3v9H4zM9 2v3h3M6 8.5h4M6 11h4',
  inventory: 'M2.5 5.5 8 2.5l5.5 3v5L8 13.5l-5.5-3zM2.5 5.5 8 8.5l5.5-3M8 8.5v5',
  vat: 'M3 13 13 3M4.5 5.5a1 1 0 1 0 0-.01M11.5 11.5a1 1 0 1 0 0-.01',
  reports: 'M2.5 13.5h11M4.5 13.5V8M8 13.5V3.5M11.5 13.5V6',
  settings: 'M8 5.6a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8zM8 1.8v1.7M8 12.5v1.7M1.8 8h1.7M12.5 8h1.7',
  livestock: 'M2 12.2h12M3.4 12.2V6.6M8 12.2V6.6M12.6 12.2V6.6M2.6 8.9h10.8',
};

const LINKS: ReadonlyArray<{ href: string; label: string; icon: keyof typeof ICONS; match: (p: string) => boolean }> = [
  { href: '/', label: 'لوحة الإدارة', icon: 'home', match: (p) => p === '/' },
  { href: '/owner', label: 'للمالك', icon: 'owner', match: (p) => p.startsWith('/owner') },
  { href: '/projects', label: 'المشاريع', icon: 'projects', match: (p) => p.startsWith('/projects') },
  { href: '/livestock', label: 'لوحة المزرعة', icon: 'livestock', match: (p) => p === '/livestock' || p.startsWith('/livestock/') },
  { href: '/portfolios', label: 'المحافظ', icon: 'portfolios', match: (p) => p.startsWith('/portfolios') },
  { href: '/assets', label: 'الأصول والأداء', icon: 'assets', match: (p) => p.startsWith('/assets') },
  { href: '/invoices', label: 'الفواتير', icon: 'invoices', match: (p) => p.startsWith('/invoices') },
  { href: '/journal', label: 'دفتر التسجيلات', icon: 'journal', match: (p) => p.startsWith('/journal') },
  { href: '/transactions', label: 'حركات البنك', icon: 'transactions', match: (p) => p.startsWith('/transactions') },
  { href: '/documents', label: 'المستندات', icon: 'documents', match: (p) => p.startsWith('/documents') },
  { href: '/inventory', label: 'المخزون', icon: 'inventory', match: (p) => p.startsWith('/inventory') },
  { href: '/vat', label: 'الضريبة', icon: 'vat', match: (p) => p.startsWith('/vat') },
  { href: '/reports', label: 'التقارير', icon: 'reports', match: (p) => p.startsWith('/reports') },
  { href: '/settings', label: 'الإعدادات', icon: 'settings', match: (p) => p.startsWith('/settings') },
  { href: '/intake', label: 'إدخال مشروع', icon: 'intake', match: (p) => p.startsWith('/intake') },
];

export function SideNav() {
  const pathname = usePathname() ?? '/';
  return (
    <nav className="side-nav" aria-label="التنقل الرئيسي">
      {LINKS.filter(
        (link) =>
          (link.href !== '/inventory' || isSectorEnabled('AGRICULTURE')) &&
          (link.href !== '/livestock' || isSectorEnabled('LIVESTOCK')),
      ).map((link) => (
        <Link key={link.href} href={link.href} aria-current={link.match(pathname) ? 'page' : undefined}>
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICONS[link.icon]} />
          </svg>
          <span>{link.label}</span>
        </Link>
      ))}
    </nav>
  );
}
