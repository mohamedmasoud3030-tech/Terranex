import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { buildPartyDirectory, partyRolesAr, type PartyBase } from '@/features/parties/directory';
import { buildPartyActivity, sortPartyActivity, type PartyActivityRow } from '@/features/parties/detail';
import {
  PARTY_ROLES,
  PARTY_ROLE_LABEL,
  countPartiesByRole,
  normalizePartyRoles,
  partyRoleLabel,
} from '@/features/parties/roles';

const parties: PartyBase[] = [
  { id: 'p1', legal_name: 'شركة أعلاف النيل', party_type: 'ORGANIZATION', created_at: '2026-01-01' },
  { id: 'p2', legal_name: 'د. أحمد البيطري', party_type: 'PERSON', created_at: '2026-01-02' },
  { id: 'p3', legal_name: 'مشتري بلا تصنيف', party_type: 'PERSON', created_at: '2026-01-03' },
];

describe('party role vocabulary', () => {
  it('labels every role the database permits, in Arabic', () => {
    for (const role of PARTY_ROLES) {
      expect(PARTY_ROLE_LABEL[role]).toBeTruthy();
      expect(PARTY_ROLE_LABEL[role]).not.toBe(role);
    }
    expect(PARTY_ROLES).toEqual(['SUPPLIER', 'CUSTOMER', 'VET', 'TRANSPORTER', 'OTHER']);
  });

  it('keeps the migration CHECK constraint and this module in step', () => {
    const sql = readFileSync(
      'supabase/migrations/20261204010000_party_roles_and_directory.sql',
      'utf8',
    );
    const check = sql.match(/role text not null check \(role in \(([^)]*)\)\)/);
    expect(check).not.toBeNull();
    const permitted = (check?.[1] ?? '').split(',').map((value) => value.trim().replaceAll("'", ''));
    expect(permitted).toEqual([...PARTY_ROLES]);
  });

  it('never renders an unknown stored code raw', () => {
    expect(partyRoleLabel('SOMETHING_ELSE')).toBe(PARTY_ROLE_LABEL.OTHER);
    expect(partyRoleLabel('VET')).toBe('طبيب بيطري');
  });

  it('normalizes submitted roles: deduped, catalog-ordered, unknown dropped', () => {
    expect(normalizePartyRoles(['TRANSPORTER', 'SUPPLIER', 'SUPPLIER', 'NOT_A_ROLE', '  VET  ']))
      .toEqual(['SUPPLIER', 'VET', 'TRANSPORTER']);
    expect(normalizePartyRoles([])).toEqual([]);
  });

  it('counts each party once per role even when a role is repeated', () => {
    const rows = [
      { roles: ['SUPPLIER', 'SUPPLIER'] },
      { roles: ['SUPPLIER', 'VET'] },
      { roles: [] },
    ];
    const counts = countPartiesByRole(rows);
    expect(counts.find((entry) => entry.role === 'SUPPLIER')?.count).toBe(2);
    expect(counts.find((entry) => entry.role === 'VET')?.count).toBe(1);
    expect(counts.find((entry) => entry.role === 'OTHER')?.count).toBe(0);
  });
});

describe('party directory with recorded roles', () => {
  const rows = buildPartyDirectory(
    parties,
    [],
    [{ party_id: 'p1', currency: 'EGP', outstanding_minor_units: '4800000', is_posted: true }],
    [],
    [
      { party_id: 'p1', role: 'SUPPLIER' },
      { party_id: 'p1', role: 'TRANSPORTER' },
      { party_id: 'p2', role: 'VET' },
    ],
  );

  it('carries the recorded roles onto the row in catalog order', () => {
    expect(rows.find((row) => row.id === 'p1')?.roles).toEqual(['SUPPLIER', 'TRANSPORTER']);
    expect(rows.find((row) => row.id === 'p2')?.roles).toEqual(['VET']);
    expect(rows.find((row) => row.id === 'p3')?.roles).toEqual([]);
  });

  it('reads the role sentence as classification first, then money facts', () => {
    expect(partyRolesAr(rows.find((row) => row.id === 'p1')!)).toBe(
      'مورد · ناقل · مورد عليه التزام مفتوح',
    );
    expect(partyRolesAr(rows.find((row) => row.id === 'p3')!)).toBe('لم يُستخدم بعد في أي مشروع');
  });

  it('a vet with no transaction still has a role worth showing', () => {
    const vet = rows.find((row) => row.id === 'p2')!;
    expect(vet.roles).toEqual(['VET']);
    expect(vet.openObligationCount).toBe(0);
    expect(partyRolesAr(vet)).toBe('طبيب بيطري');
  });
});

describe('party activity', () => {
  const projectCurrency = new Map([
    ['proj-ls', 'EGP'],
    ['proj-other', 'USD'],
  ]);

  it('keeps only records that name the party, and reads amounts as published', () => {
    const rows = buildPartyActivity({
      partyId: 'p1',
      purchases: [
        { purchase_id: 'pu1', project_id: 'proj-ls', supplier_party_id: 'p1', purchase_reference: 'PUR-1', effective_at: '2026-09-12', agreed_total_minor_units: '4800000' },
        { purchase_id: 'pu2', project_id: 'proj-ls', supplier_party_id: 'p9', purchase_reference: 'PUR-2', effective_at: '2026-09-13', agreed_total_minor_units: '100' },
      ],
      sales: [
        { sale_id: 'sa1', project_id: 'proj-ls', buyer_party_id: 'p1', sale_reference: 'SAL-1', sale_date: '2026-10-02', currency: 'EGP', agreed_total_minor_units: '9000000', control_state: 'APPROVED' },
        { sale_id: 'sa2', project_id: 'proj-ls', buyer_party_id: 'p2', sale_reference: 'SAL-2', sale_date: '2026-10-03', currency: 'EGP', agreed_total_minor_units: '500', control_state: 'DRAFT' },
      ],
      customerInvoices: [
        { invoice_id: 'ci1', project_id: 'proj-ls', customer_party_id: 'p1', invoice_reference: 'CINV-1', invoice_date: '2026-10-05', currency: 'EGP', amount_minor_units: '250000', outstanding_minor_units: '0', is_reversed: false },
      ],
      supplierInvoices: [
        { id: 'si1', project_id: 'proj-other', party_id: 'p1', invoice_reference: 'SINV-1', invoice_date: '2026-09-20', currency: 'USD', invoice_total_minor_units: '120000', outstanding_minor_units: '40000', status: 'APPROVED', payable_is_reversed: false },
      ],
      projectCurrency,
      saleStateLabel: (state) => (state === 'APPROVED' ? 'معتمد' : 'مسودة'),
    });

    expect(rows.map((row) => row.reference)).toEqual(['CINV-1', 'SAL-1', 'SINV-1', 'PUR-1']);
    expect(rows.find((row) => row.reference === 'PUR-1')?.currency).toBe('EGP');
    expect(rows.find((row) => row.reference === 'PUR-1')?.amountMinorUnits).toBe('4800000');
    expect(rows.find((row) => row.reference === 'SAL-1')?.state).toBe('معتمد');
    expect(rows.find((row) => row.reference === 'CINV-1')?.state).toBe('مسددة بالكامل');
    expect(rows.find((row) => row.reference === 'SINV-1')?.state).toBe('قيد التحصيل');
  });

  it('states a reversed invoice as reversed rather than open', () => {
    const rows = buildPartyActivity({
      partyId: 'p1',
      purchases: [],
      sales: [],
      customerInvoices: [
        { invoice_id: 'ci1', project_id: 'proj-ls', customer_party_id: 'p1', invoice_reference: 'CINV-1', invoice_date: '2026-10-05', currency: 'EGP', amount_minor_units: '250000', outstanding_minor_units: '250000', is_reversed: true },
      ],
      supplierInvoices: [],
      projectCurrency,
      saleStateLabel: (state) => state,
    });
    expect(rows[0].state).toBe('معكوسة');
  });

  it('orders newest first and is stable on ties', () => {
    const rows: PartyActivityRow[] = [
      { id: 'a', kind: 'SALE', reference: 'B', projectId: 'p', date: '2026-10-01', amountMinorUnits: null, currency: null, state: '', href: '/x' },
      { id: 'b', kind: 'PURCHASE', reference: 'A', projectId: 'p', date: '2026-10-01', amountMinorUnits: null, currency: null, state: '', href: '/x' },
      { id: 'c', kind: 'SALE', reference: 'A', projectId: 'p', date: '2026-11-01', amountMinorUnits: null, currency: null, state: '', href: '/x' },
    ];
    expect(sortPartyActivity(rows).map((row) => row.id)).toEqual(['c', 'b', 'a']);
  });

  it('returns nothing for a party with no transactions', () => {
    expect(buildPartyActivity({
      partyId: 'p2',
      purchases: [],
      sales: [],
      customerInvoices: [],
      supplierInvoices: [],
      projectCurrency,
      saleStateLabel: (state) => state,
    })).toEqual([]);
  });
});
