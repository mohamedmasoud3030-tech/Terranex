'use client';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * CompactTabs: one long page, one panel at a time.
 *
 * The operator's complaint was length, not missing data: a workspace page
 * stacked every detail section on top of the next, so the summary they came
 * for sat above ten screens of tables. This strip keeps the summary on the
 * first screen and shows one detail panel at a time.
 *
 * Nothing is removed and nothing is hidden from paper:
 * - every panel is server-rendered and stays in the DOM; the inactive ones are
 *   only `hidden`, so a print or a "save as PDF" still contains all of them
 *   (globals.css re-shows them under `@media print`);
 * - without JavaScript the panels are all visible (the inline `noscript`
 *   rule), which is the old long page rather than an empty one;
 * - a `#hash` link into a panel (from a stat tile or another page) opens that
 *   panel, on load and on later hash changes.
 *
 * Item shape is `{ href: '#id', label }` on purpose: the id half is the
 * anchor other pages and tests already use, and the section that owns it
 * keeps its own `id` attribute.
 */
export type CompactTabItem = { href: string; label: string };

export function CompactTabs({
  label,
  items,
  panels,
  aliases,
  className = '',
}: {
  label: string;
  items: readonly CompactTabItem[];
  panels: Readonly<Record<string, ReactNode>>;
  /** Extra `#hash` targets that live inside a panel: `{ '#births': '#headcount' }`
   * opens the `#headcount` panel and scrolls to the element with that id. */
  aliases?: Readonly<Record<string, string>>;
  className?: string;
}) {
  const first = items[0]?.href ?? '';
  const [active, setActive] = useState(first);
  const key = items.map((item) => item.href).join('|');

  useEffect(() => {
    const applyHash = () => {
      const hash = window.location.hash;
      if (!hash) return;
      if (items.some((item) => item.href === hash)) {
        setActive(hash);
        return;
      }
      const target = aliases?.[hash];
      if (target && items.some((item) => item.href === target)) {
        setActive(target);
        // The panel is un-hidden after React commits; scroll once it is.
        window.setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 80);
      }
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
    // `key` is the item list flattened; it changes only when the tabs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div className={`compact-tabs ${className}`.trim()}>
      <nav className="tab-strip tab-strip-inpage compact-tab-strip" aria-label={label} role="tablist">
        {items.map((item) => {
          const id = item.href.replace(/^#/, '');
          const selected = item.href === active;
          return (
            <button
              key={item.href}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={selected}
              aria-controls={`panel-${id}`}
              tabIndex={selected ? 0 : -1}
              className={selected ? 'tab current' : 'tab'}
              onClick={() => {
                setActive(item.href);
                window.history.replaceState(null, '', item.href);
              }}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
      {items.map((item) => {
        const id = item.href.replace(/^#/, '');
        return (
          <div
            key={item.href}
            role="tabpanel"
            id={`panel-${id}`}
            aria-labelledby={`tab-${id}`}
            className="compact-panel stack"
            hidden={item.href !== active}
          >
            {panels[item.href]}
          </div>
        );
      })}
      <noscript>
        <style>{'.compact-panel[hidden]{display:block}'}</style>
      </noscript>
    </div>
  );
}
