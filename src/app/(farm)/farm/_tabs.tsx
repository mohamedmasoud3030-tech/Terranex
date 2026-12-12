'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import shell from '@/features/farm/farm-shell.module.css';

const TABS = [
  { href: '/farm', label: 'العنابر والقطيع' },
  { href: '/farm/rounds', label: 'الجولة' },
  { href: '/farm/breeding', label: 'الولادات' },
  { href: '/farm/money', label: 'الأرباح' },
] as const;

/** The four tabs the owner drew: one row under the thumb, same order everywhere. */
export function FarmTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="تبويبات المزرعة" className={shell.tabBar}>
      {TABS.map((tab) => {
        const active = tab.href === '/farm' ? pathname === '/farm' : pathname.startsWith(tab.href);
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? 'page' : undefined} className={`${shell.tab} ${active ? shell.tabActive : ''}`}>
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
