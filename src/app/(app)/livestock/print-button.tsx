'use client';

/**
 * Print / save-as-PDF for the farm dashboard.
 *
 * A plain `window.print()`: the browser's own print dialog is the one place a
 * PDF is produced, so nothing about the paper layout depends on this button.
 * The button itself lives inside `.page-actions`, which the print stylesheet
 * hides, so it never prints.
 */
export function PrintButton() {
  return (
    <button type="button" className="button secondary" onClick={() => window.print()}>
      طباعة / PDF
    </button>
  );
}
