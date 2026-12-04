/**
 * Party roles — what a party *is* to the organization, stated by the operator.
 *
 * Deliberately separate from the financial role facts: «مورد عليه التزام مفتوح»
 * and «عميل عليه فاتورة مفتوحة» are derived from their authoritative read
 * models, never from this list. A party can be recorded as a vet before it has
 * any transaction, and that is the point: the directory answers "من أتعامل
 * معه" for relationships that have not produced money yet.
 *
 * The stored vocabulary is the CHECK constraint on public.party_roles; this
 * module is the single place that turns it into Arabic.
 */
export const PARTY_ROLES = ['SUPPLIER', 'CUSTOMER', 'VET', 'TRANSPORTER', 'OTHER'] as const;

export type PartyRole = (typeof PARTY_ROLES)[number];

export const PARTY_ROLE_LABEL: Record<PartyRole, string> = {
  SUPPLIER: 'مورد',
  CUSTOMER: 'عميل',
  VET: 'طبيب بيطري',
  TRANSPORTER: 'ناقل',
  OTHER: 'أخرى',
};

/** One line under each role checkbox, so the choice is not a guess. */
export const PARTY_ROLE_HINT: Record<PartyRole, string> = {
  SUPPLIER: 'أعلاف أو أدوية أو مستلزمات تصل من عنده',
  CUSTOMER: 'يشتري منك حيوانات أو إنتاج',
  VET: 'إشراف صحي وتحصينات وعلاج',
  TRANSPORTER: 'ينقل الحيوانات أو الأعلاف',
  OTHER: 'أي علاقة أخرى لا تناسب ما سبق',
};

export function isPartyRole(value: string): value is PartyRole {
  return (PARTY_ROLES as ReadonlyArray<string>).includes(value);
}

/**
 * Turn submitted or stored values into a clean, catalog-ordered set: unknown
 * codes are dropped (the database would reject them anyway), duplicates
 * collapse, and two callers that send the same roles in a different order get
 * the same array — which is what the idempotency hash compares.
 */
export function normalizePartyRoles(values: readonly string[]): PartyRole[] {
  const seen = new Set<string>();
  for (const value of values) {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (isPartyRole(trimmed)) seen.add(trimmed);
  }
  return PARTY_ROLES.filter((role) => seen.has(role));
}

/** Arabic for a stored role; an unrecognised code never reaches the screen raw. */
export function partyRoleLabel(role: string): string {
  return isPartyRole(role) ? PARTY_ROLE_LABEL[role] : PARTY_ROLE_LABEL.OTHER;
}

/** Roles in the order an operator scans them, each with its count. */
export function countPartiesByRole(rows: readonly { roles: readonly string[] }[]): Array<{ role: PartyRole; count: number }> {
  return PARTY_ROLES.map((role) => ({
    role,
    count: rows.filter((row) => row.roles.includes(role)).length,
  }));
}
