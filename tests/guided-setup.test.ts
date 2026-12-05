import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
let failOn: string | null = null;

vi.mock('next/headers', () => ({ cookies: async () => ({ set: vi.fn() }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => { throw new Error(`REDIRECT:${url}`); },
}));
vi.mock('@/shared/supabase/server', () => ({
  createClient: async () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      if (failOn === name) return { data: null, error: { message: 'forbidden' } };
      return { data: `00000000-0000-4000-8000-${String(calls.length).padStart(12, '0')}`, error: null };
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ order: () => ({ limit: async () => ({ data: [{ cash_account_id: 'cash-1' }], error: null }) }) }),
          order: () => ({ limit: async () => ({ data: [{ id: 'site-1' }], error: null }) }),
        }),
      }),
    }),
  }),
}));
vi.mock('@/features/livestock/queries', () => ({
  getLivestockSites: async () => [{ id: '00000000-0000-4000-8000-0000000000aa' }],
}));

import {
  guidedBatchSchema, guidedCohortReference, guidedSaleSchema, guidedStep, guidedToday,
} from '../src/features/livestock/guided-setup';
import { createGuidedBatch, createGuidedSale, startGuidedFarm } from '../src/features/livestock/guided-actions';

const ORG = '11111111-1111-4111-8111-111111111111';
const PRJ = '22222222-2222-4222-8222-222222222222';
const COH = '33333333-3333-4333-8333-333333333333';
const NONCE = 'abcdef12-0000-4000-8000-000000000000';

function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}
async function redirected(promise: Promise<unknown>) {
  try { await promise; } catch (e) { return (e as Error).message; }
  return null;
}

beforeEach(() => { calls.length = 0; failOn = null; });

describe('guided setup', () => {
  it('picks the screen from what exists', () => {
    expect(guidedStep({ hasProject: false, hasCohort: false, hasSale: false })).toBe('farm');
    expect(guidedStep({ hasProject: true, hasCohort: false, hasSale: false })).toBe('batch');
    expect(guidedStep({ hasProject: true, hasCohort: true, hasSale: false })).toBe('sale');
    expect(guidedStep({ hasProject: true, hasCohort: true, hasSale: true })).toBe('done');
  });

  it('uses the farm clock for today and builds stable references', () => {
    expect(guidedToday(new Date('2026-12-05T22:30:00Z'))).toBe('2026-12-06');
    expect(guidedCohortReference('2026-12-05', NONCE)).toBe('B-20261205-ABCDEF');
  });

  it('needs only count and species for a batch; date is optional', () => {
    const ok = guidedBatchSchema.safeParse({ organizationId: ORG, projectId: PRJ, nonce: NONCE, species: 'SHEEP', headcount: '40', originDate: '' });
    expect(ok.success && ok.data.originDate).toBeUndefined();
    expect(guidedBatchSchema.safeParse({ organizationId: ORG, projectId: PRJ, nonce: NONCE, species: 'SHEEP', headcount: '0' }).success).toBe(false);
  });

  it('screen 1 creates farm, project, profile, barn and cash box, then moves on', async () => {
    const result = await redirected(startGuidedFarm({}, form({ farmName: 'مزرعة الواحة', nonce: NONCE })));
    expect(result).toMatch(/^REDIRECT:\/setup\?project=/);
    expect(calls.map((c) => c.name)).toEqual([
      'create_organization', 'create_investment_project', 'create_livestock_profile',
      'create_livestock_site', 'create_project_cash_account',
    ]);
    expect(calls[1].args.p_sector).toBe('LIVESTOCK');
  });

  it('screen 1 keeps finished ids on failure so a retry never repeats them', async () => {
    failOn = 'create_livestock_site';
    const state = await startGuidedFarm({}, form({ farmName: 'مزرعة', nonce: NONCE }));
    expect(state.error).toBeTruthy();
    expect(state.organizationId).toBeTruthy();
    expect(state.projectId).toBeTruthy();
    calls.length = 0; failOn = null;
    await redirected(startGuidedFarm(state, form({ farmName: 'مزرعة', nonce: NONCE, organizationId: state.organizationId!, projectId: state.projectId! })));
    expect(calls.map((c) => c.name)).not.toContain('create_organization');
    expect(calls.map((c) => c.name)).not.toContain('create_investment_project');
  });

  it('screen 2 creates herd, batch and activates it', async () => {
    const result = await redirected(createGuidedBatch({}, form({ organizationId: ORG, projectId: PRJ, nonce: NONCE, species: 'SHEEP', headcount: '40', originDate: '' })));
    expect(result).toMatch(/^REDIRECT:\/setup\?project=.*&cohort=/);
    expect(calls.map((c) => c.name)).toEqual(['create_livestock_herd', 'create_livestock_cohort', 'transition_livestock_cohort']);
    expect(calls[1].args.p_opening_headcount).toBe(40);
    expect(calls[2].args.p_new_state).toBe('ACTIVE');
  });

  it('screen 3 makes buyer then one-step sale with plain defaults', async () => {
    const state = await createGuidedSale({}, form({
      organizationId: ORG, projectId: PRJ, cohortId: COH, nonce: NONCE,
      buyerName: 'أحمد', quantity: '10', unitPrice: '5000', totalWeightKg: '450', paymentMode: 'CASH',
    }));
    expect(state.error).toBeUndefined();
    expect(state.successCount).toBe(1);
    expect(calls.map((c) => c.name)).toEqual(['create_party_with_roles', 'sell_livestock_cohort']);
    expect(calls[0].args.p_roles).toEqual(['CUSTOMER']);
    expect(calls[1].args.p_payment_mode).toBe('CASH');
    expect(calls[1].args.p_cash_account_id).toBe('cash-1');
  });

  it('a partial sale needs the amount already received', async () => {
    const state = await createGuidedSale({}, form({
      organizationId: ORG, projectId: PRJ, cohortId: COH, nonce: NONCE,
      buyerName: 'أحمد', quantity: '10', unitPrice: '5000', totalWeightKg: '450', paymentMode: 'PARTIAL',
    }));
    expect(state.error).toBeTruthy();
    expect(calls).toHaveLength(0);
    expect(guidedSaleSchema.safeParse({}).success).toBe(false);
  });
});
