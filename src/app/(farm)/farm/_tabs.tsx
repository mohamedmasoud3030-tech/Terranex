'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/farm', label: 'العنابر والقطيع' },
  { href: '/farm/rounds', label: 'الجولة التفقدية' },
  { href: '/farm/breeding', label: 'التناسل والولادات' },
  { href: '/farm/money', label: 'المالية والأرباح' },
] as const;

/** The four tabs the owner asked for: one row on a phone, same order everywhere. */
export function FarmTabs() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="تبويبات المزرعة"
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
        gap: '0.25rem',
        position: 'sticky',
        bottom: 0,
        background: 'var(--surface)',
        borderTop: '1px solid var(--border, var(--brand-soft))',
        padding: '0.5rem',
      }}
    >
      {TABS.map((tab) => {
        const active = tab.href === '/farm' ? pathname === '/farm' : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            style={{
              display: 'block',
              textAlign: 'center',
              padding: '0.6rem 0.25rem',
              borderRadius: '0.6rem',
              fontSize: '0.8rem',
              lineHeight: 1.4,
              fontWeight: active ? 700 : 500,
              color: active ? 'var(--surface)' : 'var(--ink)',
              background: active ? 'var(--brand)' : 'transparent',
            }}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
