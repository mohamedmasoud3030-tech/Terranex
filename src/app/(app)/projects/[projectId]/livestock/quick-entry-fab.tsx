'use client';

import { useEffect, useState } from 'react';
import { HeadCostForm, HeadWeightForm } from './cycle/forms';
import type { QuickEntryHead } from '@/features/livestock/quick-entry-queries';

type Kind = 'weight' | 'cost';

const TYPES: ReadonlyArray<{ id: Kind; label: string; hint: string }> = [
  { id: 'weight', label: 'وزن', hint: 'وزن رأس واحد' },
  { id: 'cost', label: 'علف أو علاج أو نقل', hint: 'مصروف على رأس' },
];

/**
 * One small button on every farm screen: the owner is standing in the barn with
 * one hand free, so the fastest entry sits under his thumb. The sheet holds the
 * same forms the screens use — no second way to record the same fact — and the
 * button is all that shows while reading, so nothing covers the content.
 *
 * Closes on the backdrop, on Escape, or on the close button.
 */
export function QuickEntryFab({ organizationId, projectId, today, commandNonce, heads, links }: Readonly<{
  organizationId: string;
  projectId: string;
  today: string;
  commandNonce: string;
  heads: readonly QuickEntryHead[];
  links: readonly { href: string; label: string }[];
}>) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const close = () => {
    setOpen(false);
    setKind(null);
  };

  return <>
    <button
      type="button"
      aria-label="تسجيل سريع"
      aria-expanded={open}
      onClick={() => (open ? close() : setOpen(true))}
      style={{
        position: 'fixed', insetInlineEnd: 16, bottom: 'calc(16px + env(safe-area-inset-bottom))',
        width: 56, height: 56, borderRadius: 28, border: 0, zIndex: 40, cursor: 'pointer',
        fontSize: 26, lineHeight: 1, boxShadow: '0 6px 16px rgba(0,0,0,0.25)',
      }}
    >
      {open ? '×' : '+'}
    </button>
    {open ? <>
      <div
        role="presentation"
        onClick={close}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 41 }}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="تسجيل سريع"
        style={{
          position: 'fixed', insetInline: 8, bottom: 'calc(80px + env(safe-area-inset-bottom))',
          maxHeight: '70vh', overflowY: 'auto', zIndex: 42, padding: 12,
          borderRadius: 16, background: 'var(--surface, #fff)', boxShadow: '0 -6px 24px rgba(0,0,0,0.2)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <strong>تسجيل سريع</strong>
          <button type="button" onClick={close} aria-label="إغلاق التسجيل السريع">إغلاق</button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
          {TYPES.map((type) => <button
            key={type.id}
            type="button"
            aria-pressed={kind === type.id}
            onClick={() => setKind(type.id)}
            style={{ fontWeight: kind === type.id ? 700 : 400 }}
          >
            {type.label}
          </button>)}
        </div>
        {kind === 'weight' ? <HeadWeightForm organizationId={organizationId} projectId={projectId}
          today={today} commandNonce={commandNonce} heads={heads} /> : null}
        {kind === 'cost' ? <HeadCostForm organizationId={organizationId} projectId={projectId}
          today={today} commandNonce={commandNonce} heads={heads} /> : null}
        <p className="muted">باقي الوقائع من شاشاتها:</p>
        <ul>
          {links.map((link) => <li key={link.href}><a href={link.href}>{link.label}</a></li>)}
        </ul>
      </section>
    </> : null}
  </>;
}
