'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActionState } from '@/features/auth/actions';
import { createClient } from '@/shared/supabase/server';
import { ACTIVE_ORG_COOKIE, ACTIVE_ORG_COOKIE_MAX_AGE } from '@/features/organizations/active-org';
import { commandFailureState, commandSuccessState } from './idempotency';
import { livestockErrorMessage } from './errors';
import { getLivestockSites } from './queries';
import {
  cohortRpcArguments,
  herdRpcArguments,
  profileRpcArguments,
  siteRpcArguments,
  transitionRpcArguments,
} from './rpc';
import { sellCohortRpcArguments } from './sale-flow';
import {
  GUIDED_CURRENCY,
  GUIDED_DEFAULTS,
  guidedCohortReference,
  guidedFarmSchema,
  guidedBatchSchema,
  guidedHerdName,
  guidedHerdReference,
  guidedSaleEvidence,
  guidedSaleReference,
  guidedSaleSchema,
  guidedToday,
} from './guided-setup';

/** Action state that also remembers which steps already finished, so a retry never repeats them. */
export type GuidedState = ActionState & { organizationId?: string; projectId?: string };

type Rpc = Pick<SupabaseClient, 'rpc'>;

async function call(db: Rpc, name: string, args: Record<string, unknown>): Promise<{ id?: string; error?: string }> {
  const { data, error } = await db.rpc(name, args);
  if (error) return { error: error.message };
  return { id: typeof data === 'string' ? data : undefined };
}

const key = (nonce: string, step: string) => `guided-${step}-${nonce}`;

/** Screen 1: the farm. One name; the project, the main barn and the cash box are created with it. */
export async function startGuidedFarm(prev: GuidedState, form: FormData): Promise<GuidedState> {
  const parsed = guidedFarmSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return { ...prev, ...commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة') };
  }
  const input = parsed.data;
  const db = await createClient();
  const fail = (message: string, extra: Partial<GuidedState> = {}): GuidedState => ({
    ...prev,
    ...extra,
    ...commandFailureState(prev, livestockErrorMessage(message)),
  });

  let organizationId = input.organizationId;
  if (!organizationId) {
    const org = await call(db, 'create_organization', { p_name: input.farmName });
    if (!org.id) return fail(org.error ?? 'failed');
    organizationId = org.id;
    const jar = await cookies();
    jar.set(ACTIVE_ORG_COOKIE, organizationId, {
      path: '/',
      maxAge: ACTIVE_ORG_COOKIE_MAX_AGE,
      sameSite: 'lax',
    });
  }
  const progress = { organizationId };

  let projectId = input.projectId;
  if (!projectId) {
    const project = await call(db, 'create_investment_project', {
      p_organization_id: organizationId,
      p_name: input.farmName,
      p_internal_reference: null,
      p_description: null,
      p_sector: 'LIVESTOCK',
      p_idempotency_key: key(input.nonce, 'project'),
    });
    if (!project.id) return fail(project.error ?? 'failed', progress);
    projectId = project.id;
  }
  const withProject = { ...progress, projectId };
  const base = { organizationId, projectId };

  const steps: Array<[string, Record<string, unknown>]> = [
    ['create_livestock_profile', profileRpcArguments({ ...base, idempotencyKey: key(input.nonce, 'profile'), notes: null })],
    ['create_livestock_site', siteRpcArguments({
      ...base,
      idempotencyKey: key(input.nonce, 'site'),
      name: GUIDED_DEFAULTS.siteName,
      internalReference: GUIDED_DEFAULTS.siteReference,
      siteType: GUIDED_DEFAULTS.siteType,
      locationDescription: null,
      notes: null,
    })],
    ['create_project_cash_account', {
      p_organization_id: organizationId,
      p_project_id: projectId,
      p_name: GUIDED_DEFAULTS.cashAccountName,
      p_currency: GUIDED_CURRENCY,
    }],
  ];
  for (const [name, args] of steps) {
    const result = await call(db, name, args);
    if (result.error) return fail(result.error, withProject);
  }

  revalidatePath('/');
  redirect(`/setup?project=${projectId}`);
}

/** Screen 2: the first batch. Herd, batch and activation happen together. */
export async function createGuidedBatch(prev: GuidedState, form: FormData): Promise<GuidedState> {
  const parsed = guidedBatchSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return { ...prev, ...commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة') };
  }
  const input = parsed.data;
  const db = await createClient();
  const fail = (message: string): GuidedState => ({
    ...prev,
    ...commandFailureState(prev, livestockErrorMessage(message)),
  });
  const base = { organizationId: input.organizationId, projectId: input.projectId };
  const originDate = input.originDate ?? guidedToday();

  // The main barn was created on screen 1: read it instead of creating another.
  let siteId: string | undefined;
  try {
    siteId = (await getLivestockSites(input.projectId))[0]?.id;
  } catch {
    siteId = undefined;
  }
  if (!siteId) return fail('livestock site not found');

  const herd = await call(db, 'create_livestock_herd', herdRpcArguments({
    ...base,
    idempotencyKey: key(input.nonce, 'herd'),
    name: guidedHerdName(input.species),
    internalReference: guidedHerdReference(input.species),
    species: input.species,
    purpose: GUIDED_DEFAULTS.herdPurpose,
    breedDescriptor: null,
  }));
  if (!herd.id) return fail(herd.error ?? 'failed');

  const cohort = await call(db, 'create_livestock_cohort', cohortRpcArguments({
    ...base,
    idempotencyKey: key(input.nonce, 'cohort'),
    herdId: herd.id,
    initialSiteId: siteId,
    cohortReference: guidedCohortReference(originDate, input.nonce),
    originType: GUIDED_DEFAULTS.cohortOrigin,
    originDate,
    openingHeadcount: input.headcount,
    sexComposition: null,
    breedDescriptor: null,
    openingWeightValue: null,
    openingWeightUnit: null,
    openingWeightBasis: null,
    originEvidenceReference: null,
    notes: null,
  }));
  if (!cohort.id) return fail(cohort.error ?? 'failed');

  const activated = await call(db, 'transition_livestock_cohort', transitionRpcArguments({
    ...base,
    idempotencyKey: key(input.nonce, 'activate'),
    cohortId: cohort.id,
    expectedState: 'PLANNED',
    newState: 'ACTIVE',
    reason: GUIDED_DEFAULTS.activationReason,
    evidenceReference: null,
  }));
  if (activated.error) return fail(activated.error);

  revalidatePath(`/projects/${input.projectId}/livestock`);
  redirect(`/setup?project=${input.projectId}&cohort=${cohort.id}`);
}

/** Screen 3: the first sale. Buyer, cash box and the sale itself in one go. */
export async function createGuidedSale(prev: GuidedState, form: FormData): Promise<GuidedState> {
  const parsed = guidedSaleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return { ...prev, ...commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة') };
  }
  const input = parsed.data;
  const db = await createClient();
  const fail = (message: string): GuidedState => ({
    ...prev,
    ...commandFailureState(prev, livestockErrorMessage(message)),
  });
  const saleDate = input.saleDate ?? guidedToday();

  if (input.paymentMode === 'PARTIAL' && !input.collectedAmount) {
    return fail('اكتب المبلغ اللي استلمته دلوقتي');
  }

  const buyer = await call(db, 'create_party_with_roles', {
    p_organization_id: input.organizationId,
    p_legal_name: input.buyerName,
    p_party_type: 'PERSON',
    p_roles: ['CUSTOMER'],
    p_idempotency_key: key(input.nonce, 'buyer'),
  });
  if (!buyer.id) return fail(buyer.error ?? 'failed');

  let cashAccountId: string | null = null;
  if (input.paymentMode !== 'CREDIT') {
    const { data, error } = await db
      .from('project_cash_position_read')
      .select('cash_account_id,currency')
      .eq('project_id', input.projectId)
      .eq('currency', GUIDED_CURRENCY)
      .order('name')
      .limit(1);
    if (error || !data?.[0]?.cash_account_id) return fail(error?.message ?? 'cash account missing');
    cashAccountId = String(data[0].cash_account_id);
  }

  const sale = await call(db, 'sell_livestock_cohort', sellCohortRpcArguments({
    organizationId: input.organizationId,
    projectId: input.projectId,
    idempotencyKey: key(input.nonce, 'sale'),
    cohortId: input.cohortId,
    buyerPartyId: buyer.id,
    saleReference: guidedSaleReference(saleDate, input.nonce),
    saleDate,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    totalWeightKg: input.totalWeightKg,
    paymentMode: input.paymentMode,
    cashAccountId,
    collectedAmount: input.paymentMode === 'PARTIAL' ? input.collectedAmount : null,
    evidenceReference: guidedSaleEvidence(saleDate),
  }, GUIDED_CURRENCY));
  if (sale.error) return fail(sale.error);

  revalidatePath('/');
  revalidatePath(`/projects/${input.projectId}/livestock`);
  return { ...commandSuccessState(prev), organizationId: input.organizationId, projectId: input.projectId };
}
