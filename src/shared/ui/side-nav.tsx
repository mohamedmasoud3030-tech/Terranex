'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { isSectorEnabled } from '@/features/workspace/edition';
import { visibleAppLinks, type AppLink } from './nav-config';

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
  parties: 'M5.6 7.4a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8zM1.8 13.2c0-2 1.7-3.6 3.8-3.6s3.8 1.6 3.8 3.6M10.6 3.9a1.7 1.7 0 1 1 0 3.4M11.4 9.7c1.7.3 2.8 1.7 2.8 3.5',
};

function NavLink({ link, pathname }: { link: AppLink; pathname: string }) {
  return (
    <Link href={link.href} aria-current={link.match(pathname) ? 'page' : undefined}>
      <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[link.icon]} />
      </svg>
      <span>{link.label}</span>
    </Link>
  );
}

export function SideNav({ role }: { role?: string | null } = {}) {
  const pathname = usePathname() ?? '/';
  const { main, more } = visibleAppLinks(
    {
      agriculture: isSectorEnabled('AGRICULTURE'),
      livestock: isSectorEnabled('LIVESTOCK'),
    },
    undefined,
    role ?? null,
  );
  return (
    <nav className="side-nav" aria-label="التنقل الرئيسي">
      {main.map((link) => (
        <NavLink key={link.href} link={link} pathname={pathname} />
      ))}
      {more.length ? (
        <details className="side-more" open={more.some((link) => link.match(pathname)) || undefined}>
          <summary>المزيد</summary>
          {more.map((link) => (
            <NavLink key={link.href} link={link} pathname={pathname} />
          ))}
        </details>
      ) : null}
    </nav>
  );
}
