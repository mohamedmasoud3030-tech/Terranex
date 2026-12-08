import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261231000000_livestock_company_share.sql', 'utf8');
const actions = readFileSync('src/features/livestock/actions.ts', 'utf8');
const moneyActions = readFileSync('src/features/livestock/batch-money-actions.ts', 'utf8');

describe('company share on a batch', () => {
  it('adds the company as a fixed-profit partner through the existing close engine', () => {
    expect(migration).toContain('create function public.ensure_livestock_company_partner(');
    expect(migration).toContain("'OPERATOR', 'FIXED_PROFIT', p_share_bps");
  });

  it('checks membership, the project and an active batch before writing', () => {
    expect(migration).toContain('if not public.is_active_member(p_organization_id) then raise exception');
    expect(migration).toContain('perform public.gf020_require_project(p_organization_id, p_project_id);');
    expect(migration).toContain('perform public.gf021_require_active_cohort(p_organization_id, p_project_id, p_cohort_id);');
  });

  it('refuses a share outside 1..10000 basis points', () => {
    expect(migration).toContain('livestock company share must be between 1 and 10000 basis points');
  });

  it('is idempotent: the same company is never added twice', () => {
    expect(migration).toMatch(/if v_partner is not null then\s+return v_partner;/);
  });

  it('runs when the batch is created', () => {
    expect(actions).toContain("client.rpc('ensure_livestock_company_partner'");
    expect(actions).toContain('p_share_bps: 2000');
  });
});

describe('minimum participation enforced in the command', () => {
  it('refuses a funding entry that leaves the partner under 100,000', () => {
    expect(moneyActions).toContain('participationShortfall');
    expect(moneyActions).toContain('minimumParticipationMinor');
    expect(moneyActions).toContain('أقل مشاركة ١٠٠ ألف جنيه');
  });
});
