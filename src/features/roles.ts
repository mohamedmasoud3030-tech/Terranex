/**
 * Organization roles and what each may use.
 *
 * The database is the authority: `supabase/migrations/20261208150000_
 * organization_roles_and_permissions.sql` refuses money reads and farm writes
 * a role does not own. This module mirrors those rules for the interface, so a
 * farm worker is never shown a screen the database would answer with nothing.
 *
 *   OWNER        everything: money, profit, settings, people.
 *   MEMBER       office work: money and reports, no owner-only command.
 *   FARM_WORKER  weight, feed, vaccination, birth, mortality, movement.
 *                No money and no profit.
 *   VET          vaccination, treatment and withdrawal only.
 */
export type OrgRole = 'OWNER' | 'MEMBER' | 'FARM_WORKER' | 'VET';

export const ORG_ROLES: ReadonlyArray<OrgRole> = ['OWNER', 'MEMBER', 'FARM_WORKER', 'VET'];

/** Roles an owner may hand out; OWNER itself is not inviteable. */
export const INVITABLE_ROLES: ReadonlyArray<OrgRole> = ['MEMBER', 'FARM_WORKER', 'VET'];

const ROLE_LABEL: Record<OrgRole, string> = {
  OWNER: 'مالك',
  MEMBER: 'مكتب',
  FARM_WORKER: 'عامل مزرعة',
  VET: 'طبيب بيطري',
};

const ROLE_DESCRIPTION: Record<OrgRole, string> = {
  OWNER: 'كل حاجة: الفلوس والأرباح والإعدادات وإضافة المستخدمين',
  MEMBER: 'شغل المكتب: الفلوس والتقارير، من غير أوامر المالك',
  FARM_WORKER: 'الوزن والعلف والتحصين والذبح. من غير فلوس ولا أرباح',
  VET: 'تحصين وعلاج وفترة سحب بس',
};

export function isOrgRole(value: string | null | undefined): value is OrgRole {
  return value != null && (ORG_ROLES as ReadonlyArray<string>).includes(value);
}

export function roleLabel(role: string | null | undefined): string {
  return isOrgRole(role) ? ROLE_LABEL[role] : (role ?? '—');
}

export function roleDescription(role: string | null | undefined): string {
  return isOrgRole(role) ? ROLE_DESCRIPTION[role] : '';
}

/** Money, invoices, capital, cash and profit. */
export function canViewMoney(role: string | null | undefined): boolean {
  return role === 'OWNER' || role === 'MEMBER';
}

/** Daily farm work: weight, feed, births, mortality, movement. */
export function canOperateLivestock(role: string | null | undefined): boolean {
  return canViewMoney(role) || role === 'FARM_WORKER';
}

/** Health records: vaccination, treatment, withdrawal. */
export function canRecordHealth(role: string | null | undefined): boolean {
  return canOperateLivestock(role) || role === 'VET';
}

/** A role that works the farm rather than the office. */
export function isFieldRole(role: string | null | undefined): boolean {
  return role === 'FARM_WORKER' || role === 'VET';
}
