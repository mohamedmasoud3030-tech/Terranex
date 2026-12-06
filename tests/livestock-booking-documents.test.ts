import { describe, expect, it } from 'vitest';
import type { BookingRow } from '@/features/livestock/animals-queries';
import {
  availableDocuments,
  bookingReference,
  buildBookingDocument,
  whatsappShareUrl,
} from '@/features/livestock/booking-documents';

const base: BookingRow = {
  id: 'abcdef12-0000-4000-8000-000000000001', project_id: 'p1', customer_name: 'أحمد محمود', portion: 'HALF',
  booked_on: '2026-12-04', pricing_basis: 'PER_PORTION', price_minor_units: '4500000', deposit_minor_units: '1000000',
  currency: 'EGP', status: 'OPEN', slaughter_event_id: null, target_weight_kg: null, remaining_weight_kg: '0.000',
  allocated_events: 0, allocated_weight_kg: null, allocated_at: null, delivered_on: null, delivered_weight_kg: null,
  total_minor_units: null, remaining_minor_units: null, canceled_on: null, cancel_reason: null,
  deposit_disposition: null, deposit_disposition_note: null, notes: null, created_at: '2026-12-03T10:00:00.000Z',
  customer_phone: '01012345678', customer_address: 'شارع ٩، سموحة، الإسكندرية', wanted_on: null, amendment_count: 0,
};
const delivered: BookingRow = {
  ...base, status: 'DELIVERED', delivered_on: '2026-12-05', delivered_weight_kg: '115.5',
  pricing_basis: 'PER_KG', price_minor_units: '32000', total_minor_units: '3696000', remaining_minor_units: '2696000',
};
const value = (doc: NonNullable<ReturnType<typeof buildBookingDocument>>, label: string) =>
  doc.lines.find((line) => line.label.startsWith(label))?.value;

describe('booking documents', () => {
  it('reference is stable and tied to the booking', () => {
    expect(bookingReference('invoice', base)).toBe('TX-20261204-ABCDEF');
    expect(bookingReference('receipt', delivered)).toBe('RC-20261205-ABCDEF');
  });
  it('canceled bookings have no paper; delivered ones have both', () => {
    expect(availableDocuments('CANCELED')).toEqual([]);
    expect(availableDocuments('OPEN')).toEqual(['invoice']);
    expect(availableDocuments('DELIVERED')).toEqual(['receipt', 'invoice']);
    expect(buildBookingDocument('invoice', { ...base, status: 'CANCELED' }, 'مزرعة')).toBeNull();
    expect(buildBookingDocument('receipt', base, 'مزرعة')).toBeNull();
  });
  it('per-portion invoice shows total, deposit and remaining', () => {
    const doc = buildBookingDocument('invoice', base, 'مزرعة')!;
    expect(value(doc, 'الجزء')).toBe('نصف');
    expect(value(doc, 'الإجمالي')).toBe(value(doc, 'السعر')!.replace(' بالجزء', ''));
    expect(value(doc, 'المتبقي')).not.toBe(value(doc, 'الإجمالي'));
    expect(doc.lines.map((l) => l.label)).toEqual(['الجزء', 'السعر', 'الإجمالي', 'العربون', 'المتبقي']);
    expect(doc.note).toBeNull();
  });
  it('per-kg invoice before delivery does not invent a total', () => {
    const doc = buildBookingDocument('invoice', { ...base, pricing_basis: 'PER_KG', price_minor_units: '32000' }, 'مزرعة')!;
    expect(value(doc, 'الإجمالي')).toContain('يتحدد');
    expect(value(doc, 'المتبقي')).toContain('يتحدد');
    expect(doc.note).toContain('الوزن الفعلي');
  });
  it('receipt uses the delivered weight and the database-fixed amounts', () => {
    const doc = buildBookingDocument('receipt', delivered, 'مزرعة')!;
    expect(value(doc, 'الوزن المسلّم')).toContain('115.5');
    expect(doc.confirmation).toContain('أحمد محمود');
    expect(doc.lines.map((l) => l.label)).toContain('المدفوع (العربون المسجّل)');
  });
  it('prints the contact the booking was taken with, on both papers', () => {
    const invoice = buildBookingDocument('invoice', base, 'مزرعة')!;
    expect(invoice.customerPhone).toBe('01012345678');
    expect(invoice.customerAddress).toContain('سموحة');
    const receipt = buildBookingDocument('receipt', delivered, 'مزرعة')!;
    expect(receipt.customerPhone).toBe('01012345678');
    expect(receipt.customerAddress).toContain('سموحة');
  });

  it('a booking with no address keeps the line empty, never the word null', () => {
    const doc = buildBookingDocument('invoice', { ...base, customer_phone: null, customer_address: null }, 'مزرعة')!;
    expect(doc.customerPhone).toBeNull();
    expect(doc.customerAddress).toBeNull();
    expect(doc.whatsappText).not.toContain('null');
    expect(doc.whatsappText).not.toContain('العنوان');
    expect(doc.whatsappText).not.toContain('الموبايل');
  });

  it('whatsapp share carries the contact when the booking has one', () => {
    const doc = buildBookingDocument('invoice', base, 'مزرعة')!;
    expect(doc.whatsappText).toContain('الموبايل: 01012345678');
    expect(doc.whatsappText).toContain('العنوان: شارع ٩، سموحة، الإسكندرية');
  });

  it('whatsapp share is a plain link with no phone number, so nothing is sent automatically', () => {
    const doc = buildBookingDocument('invoice', base, 'مزرعة')!;
    expect(whatsappShareUrl(doc.whatsappText).startsWith('https://wa.me/?text=')).toBe(true);
    expect(doc.whatsappText).toContain(doc.reference);
  });
});
