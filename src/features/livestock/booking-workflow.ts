import type { BookingStatus } from './animals-schema';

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

export type BookingActions = Readonly<{ deliver: boolean; cancel: boolean }>;

/** What the owner can do with a booking in this state. */
export function bookingActions(status: BookingStatus): BookingActions {
  return {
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
