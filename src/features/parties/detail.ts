/**
 * Party activity — every money-bearing record that names this party, read from
 * the read model that already owns it. Nothing here recomputes an amount: a
 * purchase shows the agreed total the livestock read model published, an
 * invoice shows its own total and outstanding.
 *
 * The party detail page answers "ماذا حدث مع هذا الطرف؟" with one dated list
 * instead of sending the operator to four screens, so the shape is flat and
 * the kind is a label on the row, not a second navigation problem.
 */
export type PartyActivityKind = 'PURCHASE' | 'SALE' | 'CUSTOMER_INVOICE' | 'SUPPLIER_INVOICE';

export interface PartyActivityRow {
  readonly id: string;
  readonly kind: PartyActivityKind;
  readonly reference: string;
  readonly projectId: string;
  readonly date: string;
  readonly amountMinorUnits: string | null;
  readonly currency: string | null;
  readonly state: string;
  readonly href: string;
}

export const PARTY_ACTIVITY_KIND_LABEL: Record<PartyActivityKind, string> = {
  PURCHASE: 'شراء',
  SALE: 'بيع',
  CUSTOMER_INVOICE: 'فاتورة عميل',
  SUPPLIER_INVOICE: 'فاتورة مورد',
};

export interface PartyPurchaseSource {
  readonly purchase_id: string;
  readonly project_id: string;
  readonly supplier_party_id: string;
  readonly purchase_reference: string;
  readonly effective_at: string;
  readonly agreed_total_minor_units: string | null;
}

export interface PartySaleSource {
  readonly sale_id: string;
  readonly project_id: string;
  readonly buyer_party_id: string;
  readonly sale_reference: string;
  readonly sale_date: string;
  readonly currency: string;
  readonly agreed_total_minor_units: string | null;
  readonly control_state: string;
}

export interface PartyCustomerInvoiceSource {
  readonly invoice_id: string;
  readonly project_id: string;
  readonly customer_party_id: string;
  readonly invoice_reference: string;
  readonly invoice_date: string;
  readonly currency: string;
  readonly amount_minor_units: string;
  readonly outstanding_minor_units: string;
  readonly is_reversed: boolean;
}

export interface PartySupplierInvoiceSource {
  readonly id: string;
  readonly project_id: string;
  readonly party_id: string;
  readonly invoice_reference: string;
  readonly invoice_date: string;
  readonly currency: string;
  readonly invoice_total_minor_units: string;
  readonly outstanding_minor_units: string;
  readonly status: string;
  readonly payable_is_reversed: boolean;
}

export interface PartyActivitySources {
  readonly partyId: string;
  readonly purchases: readonly PartyPurchaseSource[];
  readonly sales: readonly PartySaleSource[];
  readonly customerInvoices: readonly PartyCustomerInvoiceSource[];
  readonly supplierInvoices: readonly PartySupplierInvoiceSource[];
  /** A livestock purchase is denominated in its project's reporting currency. */
  readonly projectCurrency: ReadonlyMap<string, string>;
  readonly saleStateLabel: (state: string) => string;
}

function invoiceState(outstandingMinorUnits: string, reversed: boolean): string {
  if (reversed) return 'معكوسة';
  return outstandingMinorUnits === '0' ? 'مسددة بالكامل' : 'قيد التحصيل';
}

/** Newest first; ties break on kind then reference so the list never jitters. */
export function sortPartyActivity(rows: readonly PartyActivityRow[]): PartyActivityRow[] {
  return [...rows].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1;
    return a.reference < b.reference ? -1 : a.reference > b.reference ? 1 : 0;
  });
}

export function buildPartyActivity(sources: PartyActivitySources): PartyActivityRow[] {
  const rows: PartyActivityRow[] = [];

  for (const purchase of sources.purchases) {
    if (purchase.supplier_party_id !== sources.partyId) continue;
    rows.push({
      id: purchase.purchase_id,
      kind: 'PURCHASE',
      reference: purchase.purchase_reference,
      projectId: purchase.project_id,
      date: purchase.effective_at,
      amountMinorUnits: purchase.agreed_total_minor_units,
      currency: sources.projectCurrency.get(purchase.project_id) ?? null,
      state: 'مُسجَّل',
      href: `/projects/${purchase.project_id}/livestock`,
    });
  }

  for (const sale of sources.sales) {
    if (sale.buyer_party_id !== sources.partyId) continue;
    rows.push({
      id: sale.sale_id,
      kind: 'SALE',
      reference: sale.sale_reference,
      projectId: sale.project_id,
      date: sale.sale_date,
      amountMinorUnits: sale.agreed_total_minor_units,
      currency: sale.currency,
      state: sources.saleStateLabel(sale.control_state),
      href: `/projects/${sale.project_id}/livestock`,
    });
  }

  for (const invoice of sources.customerInvoices) {
    if (invoice.customer_party_id !== sources.partyId) continue;
    rows.push({
      id: invoice.invoice_id,
      kind: 'CUSTOMER_INVOICE',
      reference: invoice.invoice_reference,
      projectId: invoice.project_id,
      date: invoice.invoice_date,
      amountMinorUnits: invoice.amount_minor_units,
      currency: invoice.currency,
      state: invoiceState(invoice.outstanding_minor_units, invoice.is_reversed),
      href: '/invoices',
    });
  }

  for (const invoice of sources.supplierInvoices) {
    if (invoice.party_id !== sources.partyId) continue;
    rows.push({
      id: invoice.id,
      kind: 'SUPPLIER_INVOICE',
      reference: invoice.invoice_reference,
      projectId: invoice.project_id,
      date: invoice.invoice_date,
      amountMinorUnits: invoice.invoice_total_minor_units,
      currency: invoice.currency,
      state: invoiceState(invoice.outstanding_minor_units, invoice.payable_is_reversed),
      href: `/projects/${invoice.project_id}/procurement`,
    });
  }

  return sortPartyActivity(rows);
}

/** The role the directory shows for a party with no recorded classification. */
export const NO_ROLE_RECORDED = 'بلا تصنيف مسجَّل';
