import type { BookingPortion, BookingStatus } from './animals-schema';

export type BookingLike = Readonly<{
  id: string;
  status: BookingStatus;
  portion: BookingPortion;
  booked_on: string;
  created_at: string;
  delivered_on: string | null;
  canceled_on: string | null;
  allocated_at: string | null;
  remaining_weight_kg?: string | null;
}>;

export type BookingBuckets<T> = Readonly<{
  /** Today: booked today, or meat was allocated to it today, or delivered today. */
  today: T[];
  /** Booked and waiting for the first slaughter. */
  waiting: T[];
  /** Got part of its share and still needs more. */
  partial: T[];
  /** The whole share is on hand, ready to hand over. */
  ready: T[];
  delivered: T[];
  canceled: T[];
}>;

const dayPart = (value: string | null) => (value ? value.slice(0, 10) : null);

/**
 * The lists the owner reads: what happens today, what still waits, what is
 * ready, and what was handed over. A booking can be in "today" and in one of
 * the state lists at once. `today` is a plain date (YYYY-MM-DD) in the farm's
 * own timezone.
 */
export function bucketBookings<T extends BookingLike>(rows: readonly T[], today: string): BookingBuckets<T> {
  const byOrder = (a: T, b: T) =>
    a.booked_on === b.booked_on ? a.created_at.localeCompare(b.created_at) : a.booked_on.localeCompare(b.booked_on);
  const sorted = [...rows].sort(byOrder);
  return {
    today: sorted.filter((row) =>
      row.status !== 'CANCELED' && (
        row.booked_on === today || dayPart(row.delivered_on) === today || localDay(row.allocated_at) === today
      )),
    waiting: sorted.filter((row) => row.status === 'OPEN'),
    partial: sorted.filter((row) => row.status === 'PARTIAL'),
    ready: sorted.filter((row) => row.status === 'ALLOCATED'),
    waiting: sorted.filter((row) => row.status === 'OPEN' || row.status === 'PARTIAL' || row.status === 'ALLOCATED'),    delivered: sorted.filter((row) => row.status === 'DELIVERED').reverse(),
    canceled: sorted.filter((row) => row.status === 'CANCELED').reverse(),
  };
}

function localDay(value: string | null): string | null {
  if (!value) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(value));
}

/** Kilograms the partly served bookings still need from the next slaughters. */
export function neededWeightKg(rows: readonly Pick<BookingLike, 'status' | 'remaining_weight_kg'>[]): number {
  const total = rows
    .filter((row) => row.status === 'PARTIAL')
    .reduce((sum, row) => sum + Number(row.remaining_weight_kg ?? 0), 0);
  return Math.round(total * 1000) / 1000;
/** Shares still waiting for a slaughter, so the owner knows how many heads cover them. */
export function waitingUnits(rows: readonly Pick<BookingLike, 'status' | 'portion'>[]): number {
  return rows
    .filter((row) => row.status === 'OPEN' || row.status === 'PARTIAL')
    .reduce((total, row) => total + PORTION_UNITS[row.portion], 0);
}

export function headsToCover(units: number): number {
  return Math.ceil(units / UNITS_PER_HEAD);}

/**
 * Preview of the amount at delivery, display only: the database fixes the
 * real amount. Per portion the price is the amount; per kg it is price times
 * the weight, rounded half up to the minor unit.
 */
export function bookingAmountMinor(input: {
  pricingBasis: 'PER_PORTION' | 'PER_KG';
  priceMinor: bigint;
  weightKg: string | null;
}): bigint | null {
  if (input.pricingBasis === 'PER_PORTION') return input.priceMinor;
  if (!input.weightKg) return null;
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(input.weightKg);
  if (!match) return null;
  const milli = BigInt(match[1]) * 1000n + BigInt((match[2] ?? '').padEnd(3, '0'));
  return (input.priceMinor * milli + 500n) / 1000n;
}
