'use client';

/**
 * Print control for the farm report.
 *
 * The report is a printable page: the stylesheet already hides the app chrome,
 * the tab strip and `.page-actions` under `@media print`, and cards avoid
 * breaking across pages. The button lives in `.page-actions`, so it disappears
 * from the printed sheet itself.
 */
export function PrintButton({ label = 'طباعة التقرير' }: Readonly<{ label?: string }>) {
  return (
    <button type="button" className="secondary" onClick={() => window.print()}>
      {label}
    </button>
  );
}
