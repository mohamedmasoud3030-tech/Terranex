import type { BookingPortion, BookingStatus } from './animals-schema';

/**
 * The booking lifecycle the farm actually follows.
 *
 * OPEN      the customer booked, nothing slaughtered for it yet (مستني الذبح)
 * PARTIAL   part of the share came from one or more slaughters, still short
 * ALLOCATED the whole share is on hand, ready to hand over
 * DELIVERED handed to the customer, the amount is fixed
 * CANCELED  closed before delivery, the meat went back to stock
 *
 * The database enforces exactly these moves (gf030_booking_transition_guard);
 * this map is what the screens use to decide which buttons exist, and the test
 * suite walks it so the two can never drift apart silently.
 */
export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  OPEN: ['PARTIAL', 'ALLOCATED', 'CANCELED'],
  PARTIAL: ['ALLOCATED', 'CANCELED'],
  ALLOCATED: ['DELIVERED', 'CANCELED'],
  DELIVERED: [],
  CANCELED: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  if (from === to) return true;
  return BOOKING_TRANSITIONS[from].includes(to);
}

/** Throws instead of letting an impossible move reach the database. */
export function assertTransition(from: BookingStatus, to: BookingStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`حجز بحالة ${from} مينفعش يتحول لـ ${to}`);
  }
}

export type BookingActions = Readonly<{ amend: boolean; deliver: boolean; cancel: boolean }>;

/**
 * What the owner can do with a booking in this state.
 *
 * amend: only while nothing is allocated to it. The database's status shape
 * makes OPEN exactly that state (an OPEN booking carries no allocated weight,
 * and every allocation writes one), and the amendment command checks the
 * allocation ledger again before it writes. Once a slaughter gave the booking
 * meat the terms freeze; cancel is the only way out.
 */
export function bookingActions(status: BookingStatus): BookingActions {
  return {
    amend: status === 'OPEN',
    deliver: BOOKING_TRANSITIONS[status].includes('DELIVERED'),
    cancel: BOOKING_TRANSITIONS[status].includes('CANCELED'),
  };
}

const kg = (value: string | number | null | undefined): number => {
  if (value === null || value === undefined || value === '') return 0;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Whole kilograms and up to three decimals, no trailing zeros: 12.5, 7, 3.125. */
/**
 * The landing page takes the portion as an Arabic word. This is the one place
 * that word becomes a booking portion, so the two vocabularies cannot drift.
 */
export function landingPortion(word: string): BookingPortion | null {
  const byWord: Record<string, BookingPortion> = { ربع: 'QUARTER', نصف: 'HALF', كامل: 'WHOLE' };
  return byWord[word.trim()] ?? null;
}

export function formatKg(value: string | number | null | undefined): string {
  const parsed = kg(value);
  return parsed.toLocaleString('en-US', { maximumFractionDigits: 3, useGrouping: false });
}

/** What the booking still needs: its share minus what it already took. */
export function remainingWeightKg(
  targetWeightKg: string | number | null | undefined,
  allocatedWeightKg: string | number | null | undefined,
): number {
  return Math.max(Math.round((kg(targetWeightKg) - kg(allocatedWeightKg)) * 1000) / 1000, 0);
}

/**
 * Minor units back to the plain number the edit form shows: 4500000 EGP becomes
 * "45000", 4500050 becomes "45000.50". Nothing is rounded; a value that is not
 * an integer renders empty so the owner types the price again.
 */
export function majorUnitsText(minorUnits: string, decimals: number): string {
  let value: bigint;
  try {
    value = BigInt(minorUnits);
  } catch {
    return '';
  }
  if (decimals <= 0) return value.toString();
  const scale = 10n ** BigInt(decimals);
  const whole = value / scale;
  const fraction = (value % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : whole.toString();
}
