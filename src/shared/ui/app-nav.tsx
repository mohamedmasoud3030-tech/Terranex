'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { isLivestockEdition, isSectorEnabled } from '@/features/workspace/edition';
import { isFieldRole } from '@/features/roles';
import { visibleAppLinks } from './nav-config';

/**
 * Primary navigation with current-route awareness. The desktop strip shows
 * the links inline; below 720px the same links plus the organization
 * switcher and sign-out live behind a native `<details>` "المزيد" control so
 * the header never consumes more than one row of a phone viewport.
 */
export const PRIMARY_LINKS: ReadonlyArray<{ href: string; label: string; match: (path: string) => boolean }> = [
  { href: '/', label: 'الرئيسية', match: (p) => p === '/' },
  { href: '/projects', label: 'المشاريع', match: (p) => p.startsWith('/projects') },
  { href: '/portfolios', label: 'المحافظ', match: (p) => p.startsWith('/portfolios') },
  { href: '/assets', label: 'الأصول', match: (p) => p.startsWith('/assets') },
  { href: '/parties', label: 'الأطراف', match: (p) => p.startsWith('/parties') },
];

type PhoneLink = { href: string; label: string; match: (path: string) => boolean };

/** Livestock edition: three links in the open, the rest folded under "المزيد". */
function phoneLinks(role?: string | null): { main: ReadonlyArray<PhoneLink>; more: ReadonlyArray<PhoneLink> } {
  if (!isLivestockEdition()) {
    const main = isFieldRole(role)
      ? PRIMARY_LINKS.filter((link) => link.href !== '/portfolios' && link.href !== '/assets')
      : PRIMARY_LINKS;
    return { main, more: [] };
  }
  const { main, more } = visibleAppLinks(
    {
      agriculture: isSectorEnabled('AGRICULTURE'),
      livestock: isSectorEnabled('LIVESTOCK'),
    },
    undefined,
    role ?? null,
  );
  // `visibleAppLinks` already carries «الأطراف» in the livestock fold, so the
  // phone menu and the desktop sidebar show the same list.
  return {
    main: main.map(({ href, label, match }) => ({ href, label, match })),
    more: more.map(({ href, label, match }) => ({ href, label, match })),
  };
}

export function AppNav({ tools, role }: { tools: ReactNode; role?: string | null }) {
  const pathname = usePathname() ?? '/';
  const { main, more } = phoneLinks(role);
  const render = (list: ReadonlyArray<PhoneLink>) =>
    list.map((link) => (
      <Link key={link.href} href={link.href} aria-current={link.match(pathname) ? 'page' : undefined}>
        {link.label}
      </Link>
    ));
  const links = render(main);
  return (
    <>
      <nav className="app-nav app-nav-desktop" aria-label="التنقل الرئيسي">
        {links}
      </nav>
      <div className="app-tools app-nav-desktop">{tools}</div>
      <details className="app-more app-nav-mobile">
        <summary aria-label="فتح القائمة">القائمة</summary>
        <div className="app-more-panel">
          <nav className="app-nav app-nav-stack" aria-label="التنقل الرئيسي (جوال)">
            {links}
          </nav>
          {more.length ? (
            <details className="side-more">
              <summary>المزيد</summary>
              <nav className="app-nav app-nav-stack" aria-label="المزيد">
                {render(more)}
              </nav>
            </details>
          ) : null}
          {tools}
        </div>
      </details>
    </>
  );
}
