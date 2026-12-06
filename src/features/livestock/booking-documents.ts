import { formatMinorUnits } from '@/shared/money';
import { PORTION_LABEL, PRICING_LABEL } from './animals-labels';
import { formatKg } from './booking-workflow';
import type { BookingRow } from './animals-queries';
import { bookingAmountMinor } from './slaughter-bookings';

/**
 * Customer paper for a slaughter booking: the booking invoice and the delivery
 * receipt. Everything here is derived from the booking row the database
 * already holds. No amount is computed that the database did not fix, except
 * the display-only preview the booking screen already shows for a booking that
 * has not been delivered yet. Nothing is stored, nothing is sent.
 */

export type BookingDocumentType = 'invoice' | 'receipt';

export const isBookingDocumentType = (value: unknown): value is BookingDocumentType =>
  value === 'invoice' || value === 'receipt';

export type BookingDocumentLine = Readonly<{ label: string; value: string; strong?: boolean }>;

export type BookingDocument = Readonly<{
  type: BookingDocumentType;
  title: string;
  reference: string;
  farmName: string;
  customerName: string;
  /**
   * The contact the booking was taken with. The paper prints the row either
   * way: a booking taken over the phone may have no address, and a blank line
   * on the paper is a line the owner can fill in by hand, where the word "null"
   * would be a bug the customer reads.
   */
  customerPhone: string | null;
  customerAddress: string | null;
  dateText: string;
  lines: readonly BookingDocumentLine[];
  /** Short note under the table (an estimate, or what the deposit covers). */
  note: string | null;
  confirmation: string | null;
  whatsappText: string;
}>;

const dateOnly = (value: string) =>
  new Date(`${value.slice(0, 10)}T00:00:00`).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });

/** A short reference that never changes for a booking: TX-20261204-AB12CD (receipt: RC-...). */
export function bookingReference(type: BookingDocumentType, row: Pick<BookingRow, 'id' | 'booked_on' | 'delivered_on'>): string {
  const prefix = type === 'invoice' ? 'TX' : 'RC';
  const day = (type === 'receipt' && row.delivered_on ? row.delivered_on : row.booked_on).slice(0, 10).replaceAll('-', '');
  const tail = row.id.replaceAll('-', '').slice(0, 6).toUpperCase();
  return `${prefix}-${day}-${tail}`;
}

/** Which papers exist for a booking in this state. A canceled booking has none. */
export function availableDocuments(status: BookingRow['status']): readonly BookingDocumentType[] {
  if (status === 'CANCELED') return [];
  return status === 'DELIVERED' ? ['receipt', 'invoice'] : ['invoice'];
}

export function buildBookingDocument(type: BookingDocumentType, row: BookingRow, farmName: string): BookingDocument | null {
  if (!availableDocuments(row.status).includes(type)) return null;
  const currency = row.currency;
  const money = (minor: bigint) => formatMinorUnits(minor, currency);
  const price = BigInt(row.price_minor_units);
  const deposit = BigInt(row.deposit_minor_units);
  const delivered = row.status === 'DELIVERED';
  const weightText = row.pricing_basis === 'PER_KG'
    ? row.delivered_weight_kg ?? row.allocated_weight_kg ?? row.target_weight_kg
    : null;
  const total = row.total_minor_units
    ? BigInt(row.total_minor_units)
    : bookingAmountMinor({ pricingBasis: row.pricing_basis, priceMinor: price, weightKg: weightText });
  const remaining = row.remaining_minor_units
    ? BigInt(row.remaining_minor_units)
    : total === null ? null : total - deposit;
  const reference = bookingReference(type, row);
  const lines: BookingDocumentLine[] = [];
  let note: string | null = null;
  let confirmation: string | null = null;
  let dateText: string;

  if (type === 'invoice') {
    dateText = dateOnly(row.booked_on);
    lines.push({ label: 'الجزء', value: PORTION_LABEL[row.portion] });
    lines.push({
      label: 'السعر',
      value: `${money(price)} ${PRICING_LABEL[row.pricing_basis]}`,
    });
    if (row.pricing_basis === 'PER_KG') {
      lines.push({
        label: 'الإجمالي',
        value: delivered && row.total_minor_units && total !== null
          ? money(total)
          : 'يتحدد بالوزن الفعلي عند التسليم',
      });
    } else {
      lines.push({ label: 'الإجمالي', value: money(price) });
    }
    lines.push({ label: 'العربون', value: money(deposit) });
    lines.push({
      label: 'المتبقي',
      strong: true,
      value: remaining !== null && (row.pricing_basis === 'PER_PORTION' || delivered)
        ? money(remaining)
        : 'يتحدد عند التسليم',
    });
    if (row.pricing_basis === 'PER_KG' && !delivered) {
      note = 'السعر بالكيلو: المبلغ النهائي يتحسب على الوزن الفعلي اللي هيتسلّم.';
    }
  } else {
    dateText = dateOnly(row.delivered_on ?? row.booked_on);
    lines.push({ label: 'الجزء', value: PORTION_LABEL[row.portion] });
    lines.push({ label: 'الوزن المسلّم', value: `${formatKg(row.delivered_weight_kg)} كجم`, strong: true });
    lines.push({ label: 'الإجمالي', value: total === null ? '—' : money(total) });
    lines.push({ label: 'المدفوع (العربون المسجّل)', value: money(deposit) });
    lines.push({ label: 'المتبقي', value: remaining === null ? '—' : money(remaining), strong: true });
    confirmation = `أقرّ أنا ${row.customer_name} باستلام الكمية المذكورة أعلاه.`;
    note = 'المدفوع هنا هو العربون المسجّل على الحجز فقط، ولا يشمل أي دفعة اتسجلت بعد كده في الحسابات.';
  }

  const contact = [
    row.customer_phone ? `الموبايل: ${row.customer_phone}` : null,
    row.customer_address ? `العنوان: ${row.customer_address}` : null,
  ].filter((line): line is string => line !== null);

  const whatsappText = [
    `${type === 'invoice' ? 'فاتورة حجز' : 'إيصال تسليم'} - ${farmName}`,
    `رقم: ${reference}`,
    `العميل: ${row.customer_name}`,
    ...contact,
    `التاريخ: ${dateText}`,
    ...lines.map((line) => `${line.label}: ${line.value}`),
    ...(note && type === 'invoice' ? [note] : []),
    'شكرًا لتعاملكم معنا.',
  ].join('\n');

  return {
    type,
    title: type === 'invoice' ? 'فاتورة حجز' : 'إيصال تسليم',
    reference,
    farmName,
    customerName: row.customer_name,
    customerPhone: row.customer_phone || null,
    customerAddress: row.customer_address || null,
    dateText,
    lines,
    note,
    confirmation,
    whatsappText,
  };
}

/** wa.me link without a number: WhatsApp opens its own chooser, and the owner presses send. */
export const whatsappShareUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
