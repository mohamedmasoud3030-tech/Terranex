'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import shell from '@/features/farm/farm-shell.module.css';
import { listBreedings, listRounds } from '@/features/farm/store';

const TABS = [
  { href: '/farm', label: 'العنابر والقطيع' },
  { href: '/farm/rounds', label: 'الجولة' },
  { href: '/farm/breeding', label: 'الولادات' },
  { href: '/farm/money', label: 'الأرباح' },
] as const;

/** The four tabs the owner drew: one row under the thumb, same order everywhere. */
export function FarmTabs() {
  const pathname = usePathname();
  const [counts, setCounts] = useState<{ rounds: number; births: number }>({ rounds: 0, births: 0 });

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [rounds, breedings] = await Promise.all([listRounds(), listBreedings()]);
      if (!alive) return;
      const today = new Date().toISOString().slice(0, 10);
      const soon = new Date();
      soon.setDate(soon.getDate() + 7);
      const limit = soon.toISOString().slice(0, 10);
      setCounts({
        rounds: rounds.filter((round) => round.date === today).length,
        births: breedings.filter((row) => row.dueDate >= today && row.dueDate <= limit).length,
      });
    })();
    return () => {
      alive = false;
    };
  }, [pathname]);

  const badgeFor = (href: string) => {
    if (href === '/farm/rounds') return counts.rounds;
    if (href === '/farm/breeding') return counts.births;
    return 0;
  };

  return (
    <nav aria-label="تبويبات المزرعة" className={shell.tabBar}>
      {TABS.map((tab) => {
        const active = tab.href === '/farm' ? pathname === '/farm' : pathname.startsWith(tab.href);
        return (
          <Link key={tab.href} href={tab.href} aria-current={active ? 'page' : undefined} className={`${shell.tab} ${active ? shell.tabActive : ''}`}>
            <span>
              {tab.label}
              {badgeFor(tab.href) > 0 ? <span className={shell.tabBadge}>{badgeFor(tab.href)}</span> : null}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
