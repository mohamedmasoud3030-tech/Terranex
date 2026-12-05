import type { BookingPortion, BookingStatus } from './animals-schema';

/**
 * The head cycle as the farm works it: a head is bought, fattened, becomes
 * ready, is booked, slaughtered, distributed, delivered, and finally carries a
 * profit or a loss. These are the rules behind the screen. The database
 * enforces the same rules; this module is what the interface shows and what the
 * unit tests pin down.
 */

/** A quarter is one share, a half two, a whole four. A head holds four shares. */
export const PORTION_UNITS: Record<BookingPortion, number> = { QUARTER: 1, HALF: 2, WHOLE: 4 };
export const UNITS_PER_HEAD = 4;

export const BOOKING_CYCLE_LABEL: Record<BookingStatus, string> = {
  OPEN: 'مستني الذبح',
  PARTIAL: 'استلم جزء ومستني الباقي',
  ALLOCATED: 'جاهز للتسليم',
  DELIVERED: 'اتسلّم',
  CANCELED: 'ملغي',
};

export const BOOKING_CYCLE_TONE: Record<BookingStatus, 'success' | 'neutral' | 'danger' | 'warning'> = {
  OPEN: 'warning',
  PARTIAL: 'warning',
  ALLOCATED: 'success',
  DELIVERED: 'neutral',
  CANCELED: 'danger',
};

export const READINESS_LABEL = {
  READY: 'جاهز للذبح',
  WITHDRAWAL: 'تحت علاج',
  GROWING: 'لسه بياخد وزن',
  EXITED: 'خرج من المزرعة',
} as const;
export type Readiness = keyof typeof READINESS_LABEL;

const round3 = (value: number) => Math.round(value * 1000) / 1000;

/** What the booking becomes after it receives `units` more shares. */
export function bookingStateAfter(neededUnits: number, allocatedUnits: number): BookingStatus {
  if (allocatedUnits <= 0) return 'OPEN';
  return allocatedUnits >= neededUnits ? 'ALLOCATED' : 'PARTIAL';
}

/** Only a booking that received every share it asked for may be delivered. */
export function canDeliver(booking: Readonly<{ status: BookingStatus; neededUnits: number; allocatedUnits: number | null }>): boolean {
  if (booking.status !== 'ALLOCATED') return false;
  if (booking.allocatedUnits === null) return true;
  return booking.allocatedUnits === booking.neededUnits;
}

export function canCancel(status: BookingStatus): boolean {
  return status !== 'DELIVERED' && status !== 'CANCELED';
}

/** The only moves a booking is allowed to make. */
export function allowedTransitions(status: BookingStatus): BookingStatus[] {
  switch (status) {
    case 'OPEN': return ['PARTIAL', 'ALLOCATED', 'CANCELED'];
    case 'PARTIAL': return ['PARTIAL', 'ALLOCATED', 'CANCELED'];
    case 'ALLOCATED': return ['DELIVERED', 'CANCELED'];
    default: return [];
  }
}

export function isLegalTransition(from: BookingStatus, to: BookingStatus): boolean {
  return from === to || allowedTransitions(from).includes(to);
}

export type AllocatableBooking = Readonly<{
  id: string;
  portion: BookingPortion;
  neededUnits: number;
  allocatedUnits: number;
}>;

export type AllocationLine = Readonly<{
  bookingId: string;
  units: number;
  weightKg: number;
  state: BookingStatus;
}>;

/**
 * Distribution: walk the queue in booking order and give each booking what
 * still fits. The queue never stops because one booking is too big: it takes
 * part now and keeps the rest for the next slaughter.
 */
export function allocateFair(
  bookings: readonly AllocatableBooking[],
  capacityUnits: number,
  unitWeightKg: number,
): Readonly<{ lines: AllocationLine[]; leftoverUnits: number }> {
  let left = Math.max(0, Math.trunc(capacityUnits));
  const lines: AllocationLine[] = [];
  for (const booking of bookings) {
    if (left <= 0) break;
    const needed = Math.max(0, booking.neededUnits - booking.allocatedUnits);
    if (needed <= 0) continue;
    const take = Math.min(needed, left);
    lines.push({
      bookingId: booking.id,
      units: take,
      weightKg: round3(unitWeightKg * take),
      state: bookingStateAfter(booking.neededUnits, booking.allocatedUnits + take),
    });
    left -= take;
  }
  return { lines, leftoverUnits: left };
}

/** Live weight in, meat out. The yield is the farm's own setting. */
export function expectedMeatKg(liveWeightKg: number, yieldPct: number): number {
  if (!(liveWeightKg > 0) || !(yieldPct > 0) || yieldPct > 100) return 0;
  return round3((liveWeightKg * yieldPct) / 100);
}

/** What one head is worth so far: cost against what its shares brought in. */
export function headProfit(input: Readonly<{
  purchaseMinor: number;
  transportMinor: number;
  feedMinor: number;
  healthMinor: number;
  slaughterMinor: number;
  revenueMinor: number;
  meatKg: number;
}>): Readonly<{
  totalCostMinor: number;
  marginMinor: number;
  costPerKgMinor: number | null;
  salePerKgMinor: number | null;
  marginPct: number | null;
}> {
  const totalCostMinor = input.purchaseMinor + input.transportMinor + input.feedMinor
    + input.healthMinor + input.slaughterMinor;
  const marginMinor = input.revenueMinor - totalCostMinor;
  const meatKg = input.meatKg > 0 ? input.meatKg : 0;
  return {
    totalCostMinor,
    marginMinor,
    costPerKgMinor: meatKg > 0 ? Math.round(totalCostMinor / meatKg) : null,
    salePerKgMinor: meatKg > 0 ? Math.round(input.revenueMinor / meatKg) : null,
    marginPct: totalCostMinor > 0 ? Math.round((marginMinor / totalCostMinor) * 1000) / 10 : null,
  };
}

/**
 * Whether a head may be slaughtered today. A drug withdrawal always wins over
 * a good weight: the meat cannot be sold while the medicine is still in it.
 */
export function readinessOf(input: Readonly<{
  exited: boolean;
  withdrawalUntil: string | null;
  weightKg: number | null;
  targetWeightKg: number;
  today: string;
}>): Readiness {
  if (input.exited) return 'EXITED';
  if (input.withdrawalUntil && input.withdrawalUntil.slice(0, 10) > input.today) return 'WITHDRAWAL';
  if (input.weightKg !== null && input.weightKg >= input.targetWeightKg) return 'READY';
  return 'GROWING';
}

/** How many heads the waiting bookings still need. */
export function headsToCover(waitingUnits: number): number {
  return Math.ceil(Math.max(0, waitingUnits) / UNITS_PER_HEAD);
}

/** The steps the screen shows, in the order the farm works them. */
export const CYCLE_STEPS = [
  { id: 'entry', title: '١. شراء ودخول', hint: 'رقم الحيوان، وزنه وقت الشراء، وسعر الكيلو.' },
  { id: 'fattening', title: '٢. تسمين', hint: 'وزن كل فترة، وتكلفة العلف والتحصين.' },
  { id: 'readiness', title: '٣. جاهزية', hint: 'الوزن المستهدف، ومفيش علاج ساري.' },
  { id: 'booking', title: '٤. حجز', hint: 'ربع أو نصف أو كامل، بسعر وعربون.' },
  { id: 'slaughter', title: '٥. ذبح وتوزيع', hint: 'وزن حي ونسبة تصافي، والتوزيع بالترتيب.' },
  { id: 'delivery', title: '٦. تسليم', hint: 'الوزن المسلّم، الإجمالي، والمتبقي بعد العربون.' },
  { id: 'surplus', title: '٧. فايض', hint: 'اللحم اللي محدش حجزه بيتسجل للبيع.' },
  { id: 'profit', title: '٨. ربحية الرأس', hint: 'التكلفة مقابل البيع، وهامش واضح.' },
] as const;
