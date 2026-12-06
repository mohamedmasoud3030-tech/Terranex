import { describe, expect, it } from 'vitest';
import { landingPortion } from '@/features/livestock/booking-workflow';
import { bookingSchema, convertLandingBookingSchema } from '@/features/livestock/animals-schema';

const ORG = '00000000-0000-4000-8000-000000000001';
const PROJECT = '00000000-0000-4000-8000-000000000002';
const LANDING = '00000000-0000-4000-8000-000000000003';
const base = {
  organizationId: ORG, projectId: PROJECT, idempotencyKey: 'landing-convert-0001',
  customerName: 'أحمد محمود', portion: 'HALF', bookedOn: '2026-12-06',
  pricingBasis: 'PER_PORTION', price: '4500', deposit: '1000',
  wantedOn: '2026-12-20', customerPhone: '01012345678', customerAddress: 'شارع الجيش، المنصورة',
};

describe('the landing page portion word', () => {
  it('maps the three words the landing writes', () => {
    expect(landingPortion('ربع')).toBe('QUARTER');
    expect(landingPortion('نصف')).toBe('HALF');
    expect(landingPortion('كامل')).toBe('WHOLE');
  });
  it('returns nothing for a word it does not know, instead of guessing', () => {
    expect(landingPortion('تلت')).toBeNull();
    expect(landingPortion('')).toBeNull();
  });
});

describe('converting a landing request', () => {
  it('obeys exactly the booking rules, plus the request it answers', () => {
    const converted = convertLandingBookingSchema.safeParse({ ...base, landingBookingId: LANDING });
    expect(converted.success).toBe(true);
    expect(convertLandingBookingSchema.safeParse(base).success).toBe(false);
  });

  it('rejects a phone the booking rules reject, the same way a typed booking does', () => {
    const typed = bookingSchema.safeParse({ ...base, customerPhone: '12345' });
    const converted = convertLandingBookingSchema.safeParse({ ...base, customerPhone: '12345', landingBookingId: LANDING });
    expect(typed.success).toBe(false);
    expect(converted.success).toBe(false);
  });

  it('refuses a delivery date before the booking date, whichever door it came through', () => {
    const converted = convertLandingBookingSchema.safeParse({ ...base, wantedOn: '2026-12-01', landingBookingId: LANDING });
    expect(converted.success).toBe(false);
  });
});
