'use client';
import type { ReactNode } from 'react';

/**
 * ShowAllRows: a long table shows its first rows and offers the rest.
 *
 * The table itself stays a plain server-rendered `<table className="table-stackable">`
 * inside a `.row-limit` wrapper: every row is in the DOM, and globals.css hides
 * the rows past the limit on screen only. So the page stops being ten screens
 * long, the data is still all there, a printed copy contains every row, and
 * with JavaScript off every row shows.
 *
 * The button flips one attribute on the wrapper — no state, no re-render, and
 * nothing that can disagree with the server's markup.
 */
export function ShowAllRows({
  count,
  limit,
  label = 'عرض كل الصفوف',
}: {
  count: number;
  limit: number;
  label?: string;
}) {
  if (count <= limit) return null;
  return (
    <button
      type="button"
      className="button secondary sm row-limit-toggle"
      aria-expanded="false"
      onClick={(event) => {
        const button = event.currentTarget;
        const box = button.closest('.row-limit');
        if (!box) return;
        const open = box.getAttribute('data-expanded') === 'true';
        box.setAttribute('data-expanded', open ? 'false' : 'true');
        button.setAttribute('aria-expanded', String(!open));
        button.textContent = open ? `${label} (${count})` : 'عرض أقل';
      }}
    >
      {`${label} (${count})`}
    </button>
  );
}

/**
 * The wrapper a table sits in when it is limited. `limit` picks one of the
 * fixed row counts globals.css knows how to hide (4, 5, 6, 8, 10, 12).
 */
export function RowLimit({
  limit = 6,
  children,
}: {
  limit?: number;
  children: ReactNode;
}) {
  return (
    <div className="row-limit" data-limit={limit}>
      {children}
    </div>
  );
}
