import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261129010000_project_investor_split_draft.sql',
  'utf8',
);
const decisions = readFileSync('docs/OPEN_BUSINESS_DECISIONS.md', 'utf8');

// These fixtures replay migrations into a pre-livestock database that has no
// project result view yet, so a later read model must stay out of them.
const FORWARD_UPGRADE_FIXTURES = [
  'supabase/tests/43_gf014_field_activity_forward_upgrade.sh',
  'supabase/tests/45_gf015_input_application_forward_upgrade.sh',
  'supabase/tests/49_gf016_harvest_inventory_forward_upgrade.sh',
];

/**
 * The draft split is a proposal, not a policy. These assertions exist so that
 * nobody can quietly turn it into one: the moment the migration writes a policy
 * row, creates a command, or stops carrying the assumption label, this fails.
 */
describe('draft investor split (working assumption, not a policy)', () => {
  it('is one read-only view scoped to the caller', () => {
    expect(migration).toContain(
      'create view public.project_investor_split_draft_read with (security_invoker=on)',
    );
    expect(migration).toContain('revoke all on public.project_investor_split_draft_read from public, anon');
    expect(migration).toContain('grant select on public.project_investor_split_draft_read to authenticated');
  });

  it('creates no command, no policy row and no allocation or distribution fact', () => {
    expect(migration).not.toMatch(/create (or replace )?function/i);
    expect(migration).not.toMatch(/insert into public\.policy_authority/i);
    expect(migration).not.toMatch(/insert into public\.s5_/i);
    expect(migration).not.toMatch(/insert into public\.journal_/i);
    expect(migration).not.toMatch(/update public\./i);
    expect(migration).not.toMatch(/create table/i);
  });

  it('splits exactly the project management result by contributed capital', () => {
    expect(migration).toContain("r.management_result->>'amount_minor_units'");
    expect(migration).toContain('sum(c.contribution_minor_units)::bigint as contributed_minor_units');
    expect(migration).toContain('/ t.total_contributed_minor_units::numeric as share_ratio');
    expect(migration).toContain('round(s.share_ratio * s.operating_result_minor_units::numeric)');
    // Exact proportion in millionths, never a float percentage.
    expect(migration).toContain('1000000');
  });

  it('publishes the rounding difference instead of inventing who absorbs it', () => {
    expect(migration).toContain('rounding_residual_minor_units');
    expect(migration).toContain(') over (partition by s.organization_id, s.project_id, s.currency) as rounding_residual_minor_units');
  });

  it('labels itself as an assumption and carries the entitlement block forward', () => {
    expect(migration).toContain("'WORKING_ASSUMPTION_NOT_APPROVED'::text as assumption_status");
    expect(migration).toContain("'CONTRIBUTED_CAPITAL'::text as split_basis");
    expect(migration).toContain("r.management_result->'policy_availability'");
  });

  it('stays out of the pre-livestock forward-upgrade fixtures', () => {
    for (const fixture of FORWARD_UPGRADE_FIXTURES) {
      expect(readFileSync(fixture, 'utf8'), `${fixture} would replay the draft view early`)
        .toContain('20261129*.sql');
    }
  });

  it('leaves the owner decisions open in the register', () => {
    for (const id of ['BD-003', 'BD-004', 'BD-006']) {
      expect(decisions).toMatch(new RegExp(`\\| ${id} \\| OPEN \\|`));
    }
  });
});
