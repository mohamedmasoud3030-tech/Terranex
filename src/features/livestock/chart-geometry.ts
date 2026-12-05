// Layout-only helpers for the farm charts. They turn values the database
// already produced into pixel positions and bar widths. They never produce a
// figure that is shown to the reader: labels always print the original string.

export type LinePoint = { x: number; y: number };

const asNumber = (value: string): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Bar width as a whole percent of the widest bar. Zero stays zero; any positive value stays visible. */
export function barPercent(value: string, max: number): number {
  const n = asNumber(value);
  if (n <= 0 || max <= 0) return 0;
  return Math.max(3, Math.min(100, Math.round((n / max) * 100)));
}

export const widest = (values: readonly string[]): number => values.reduce((m, v) => Math.max(m, asNumber(v)), 0);

/** Points for a line that fits a box. One point sits in the middle. The y axis starts a little under the lowest value. */
export function linePoints(values: readonly string[], width: number, height: number, pad = 28): LinePoint[] {
  const nums = values.map(asNumber);
  if (nums.length === 0) return [];
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  const span = hi - lo;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  return nums.map((n, i) => ({
    x: nums.length === 1 ? width / 2 : pad + (innerW * i) / (nums.length - 1),
    y: span === 0 ? height / 2 : pad + innerH - ((n - lo) / span) * innerH,
  }));
}
