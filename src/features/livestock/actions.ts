'use server';

import { revalidatePath } from 'next/cache';
import type { ZodType } from 'zod';
import type { ActionState } from '@/features/auth/actions';
import { createClient } from '@/shared/supabase/server';
import { livestockErrorMessage } from './errors';
import { commandFailureState, commandSuccessState } from './idempotency';
import {
  birthRpcArguments,
  cohortRpcArguments,
  herdRpcArguments,
  mergeRpcArguments,
  mortalityRpcArguments,
  movementRpcArguments,
  profileRpcArguments,
  siteRpcArguments,
  splitRpcArguments,
  transitionRpcArguments,
  weightEventRpcArguments,
} from './rpc';
import {
  livestockBirthSchema,
  livestockCohortSchema,
  livestockHerdSchema,
  livestockMergeSchema,
  livestockMortalitySchema,
  livestockMovementSchema,
  livestockProfileSchema,
  livestockSiteSchema,
  livestockSplitSchema,
  livestockTransitionSchema,
  livestockWeightEventSchema,
} from './schema';

async function invoke<T extends { projectId: string }>(
  prev: ActionState,
  schema: ZodType<T>,
  form: FormData,
  rpc: string,
  argumentsFor: (input: T) => Record<string, unknown>,
): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(
      prev,
      parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة',
    );
  }

  const { error } = await (await createClient()).rpc(rpc, argumentsFor(parsed.data));
  if (error) {
    return commandFailureState(prev, livestockErrorMessage(error.message));
  }

  revalidatePath(`/projects/${parsed.data.projectId}/livestock`);
  return commandSuccessState(prev);
}

export async function createLivestockProfile(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(
    prev,
    livestockProfileSchema,
    form,
    'create_livestock_profile',
    profileRpcArguments,
  );
}

export async function createLivestockSite(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(prev, livestockSiteSchema, form, 'create_livestock_site', siteRpcArguments);
}

export async function createLivestockHerd(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(prev, livestockHerdSchema, form, 'create_livestock_herd', herdRpcArguments);
}

/**
 * A batch of N heads arrives numbered. The command creates the cohort, then one
 * animal per head numbered 001..N inside it, so the owner never types them one
 * by one. Numbering never blocks the batch: if it fails the cohort still exists
 * and animals can still be added by hand.
 */
export async function createLivestockCohort(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const parsed = livestockCohortSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(
      prev,
      parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة',
    );
  }
  const input = parsed.data;
  const client = await createClient();
  const { data: cohortId, error } = await client.rpc(
    'create_livestock_cohort',
    cohortRpcArguments(input),
  );
  if (error) {
    return commandFailureState(prev, livestockErrorMessage(error.message));
  }

  const headcount = Number(input.openingHeadcount);
  if (cohortId && Number.isInteger(headcount) && headcount > 0) {
    await client.rpc('register_livestock_animals_auto', {
      p_organization_id: input.organizationId,
      p_project_id: input.projectId,
      p_cohort_id: cohortId,
      p_count: headcount,
      p_prefix: '',
      p_idempotency_key: `${input.idempotencyKey}-animals`,
    });
  }

  if (cohortId) {
    // The company's share of profit is part of the deal told to participants,
    // so it exists from the batch's first day rather than being typed in later.
    await client.rpc('ensure_livestock_company_partner', {
      p_organization_id: input.organizationId,
      p_project_id: input.projectId,
      p_cohort_id: cohortId,
      p_company_name: null,
      p_share_bps: 2000,
    });
  }

  revalidatePath(`/projects/${input.projectId}/livestock`);
  revalidatePath(`/projects/${input.projectId}/livestock/animals`);
  return commandSuccessState(prev);
}

export async function transitionLivestockCohort(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(
    prev,
    livestockTransitionSchema,
    form,
    'transition_livestock_cohort',
    transitionRpcArguments,
  );
}

export async function recordLivestockMovement(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(
    prev,
    livestockMovementSchema,
    form,
    'record_livestock_movement',
    movementRpcArguments,
  );
}

export async function recordLivestockWeightEvent(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(
    prev,
    livestockWeightEventSchema,
    form,
    'record_livestock_weight_event',
    weightEventRpcArguments,
  );
}

export async function recordLivestockBirth(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(prev, livestockBirthSchema, form, 'record_livestock_birth', birthRpcArguments);
}

export async function recordLivestockMortality(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(
    prev,
    livestockMortalitySchema,
    form,
    'record_livestock_mortality',
    mortalityRpcArguments,
  );
}

export async function splitLivestockCohort(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return invoke(
    prev,
    livestockSplitSchema,
    form,
    'split_livestock_cohort',
    splitRpcArguments,
  );
}

/**
 * Merge is the only Livestock command with repeated fields: one
 * `sourceCohortIds` / `quantities` pair per merged Cohort. `Object.fromEntries`
 * keeps only the last value of a repeated key, so the two array fields are
 * collected with `getAll` before validation.
 */
export async function mergeLivestockCohorts(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const parsed = livestockMergeSchema.safeParse({
    ...Object.fromEntries(form),
    sourceCohortIds: form.getAll('sourceCohortIds'),
    quantities: form.getAll('quantities'),
  });
  if (!parsed.success) {
    return commandFailureState(
      prev,
      parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة',
    );
  }

  const { error } = await (await createClient()).rpc(
    'merge_livestock_cohorts',
    mergeRpcArguments(parsed.data),
  );
  if (error) {
    return commandFailureState(prev, livestockErrorMessage(error.message));
  }

  revalidatePath(`/projects/${parsed.data.projectId}/livestock`);
  return commandSuccessState(prev);
}

// ---------------------------------------------------------------------------
// GF-024 — Livestock commercial, profitability & closeout.
//
// Purchase and sale carry multi-line JSON (`linesJson`) that the schemas
// normalize into positionally-aligned arrays. Money is parsed to exact minor
// units only inside the RPC argument mappers; the browser never supplies
// authoritative balances, actor, approval outcome, or result figures.
// ---------------------------------------------------------------------------
import {
  livestockCloseoutSchema,
  livestockCostAttributionReversalSchema,
  livestockCostAttributionSchema,
  livestockPurchaseSchema,
  livestockSaleApprovalSchema,
  livestockSaleCollectionSchema,
  livestockSaleRecognitionSchema,
  livestockSaleSchema,
} from './schema';
import {
  closeoutRpcArguments,
  costAttributionReversalRpcArguments,
  costAttributionRpcArguments,
  purchaseRpcArguments,
  saleApprovalRpcArguments,
  saleCollectionRpcArguments,
  saleRecognitionRpcArguments,
  saleRpcArguments,
} from './rpc';

function gf024Invoke<T extends { projectId: string }>(
  prev: ActionState,
  schema: ZodType<T>,
  form: FormData,
  rpc: string,
  argumentsFor: (input: T) => Record<string, unknown>,
): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return Promise.resolve(commandFailureState(
      prev,
      parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة',
    ));
  }
  return (async () => {
    const { error } = await (await createClient()).rpc(rpc, argumentsFor(parsed.data));
    if (error) {
      return commandFailureState(prev, livestockErrorMessage(error.message));
    }
    revalidatePath(`/projects/${parsed.data.projectId}`);
    revalidatePath(`/projects/${parsed.data.projectId}/livestock`);
    return commandSuccessState(prev);
  })();
}

export async function recordLivestockPurchase(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockPurchaseSchema,
    form,
    'record_livestock_purchase',
    purchaseRpcArguments,
  );
}

export async function createLivestockSale(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockSaleSchema,
    form,
    'create_livestock_sale',
    saleRpcArguments,
  );
}

export async function approveLivestockSale(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockSaleApprovalSchema,
    form,
    'approve_livestock_sale',
    saleApprovalRpcArguments,
  );
}

export async function recognizeLivestockSale(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockSaleRecognitionSchema,
    form,
    'recognize_livestock_sale',
    saleRecognitionRpcArguments,
  );
}

export async function collectLivestockSaleReceivable(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockSaleCollectionSchema,
    form,
    'collect_livestock_sale_receivable',
    saleCollectionRpcArguments,
  );
}

export async function attributeLivestockCohortCost(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockCostAttributionSchema,
    form,
    'attribute_livestock_cohort_cost',
    costAttributionRpcArguments,
  );
}

export async function reverseLivestockCohortCostAttribution(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockCostAttributionReversalSchema,
    form,
    'reverse_livestock_cohort_cost_attribution',
    costAttributionReversalRpcArguments,
  );
}

export async function closeLivestockCohort(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockCloseoutSchema,
    form,
    'close_livestock_cohort',
    closeoutRpcArguments,
  );
}

// One-step sale from the Cohort screen: weight, sale, buyer receivable and
// optional collection post atomically in `sell_livestock_cohort`.
import { livestockSellCohortSchema } from './schema';
import { sellCohortRpcArguments } from './sale-flow';

export async function sellLivestockCohort(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  return gf024Invoke(
    prev,
    livestockSellCohortSchema,
    form,
    'sell_livestock_cohort',
    (input) => sellCohortRpcArguments(input, input.currency),
  );
}

// One-screen sale: the owner gives heads, price, weight and what was received.
// Reference, date (Cairo), buyer and cash box are filled here, then the same
// atomic `sell_livestock_cohort` command runs.
import { livestockQuickSaleSchema } from './schema';
import { QUICK_DEFAULT_BUYER_NAME, QUICK_RECEIVED_TO_MODE } from './sale-flow';
import { guidedSaleEvidence, guidedSaleReference, guidedToday } from './guided-setup';

export async function sellLivestockQuick(
  prev: ActionState,
  form: FormData,
): Promise<ActionState> {
  const parsed = livestockQuickSaleSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const input = parsed.data;
  const db = await createClient();
  const mode = QUICK_RECEIVED_TO_MODE[input.received];
  const saleDate = input.saleDate ?? guidedToday();

  let buyerPartyId = input.buyerPartyId;
  if (!buyerPartyId) {
    const { data: existing } = await db
      .from('parties')
      .select('id')
      .eq('organization_id', input.organizationId)
      .limit(1);
    buyerPartyId = existing?.[0]?.id ? String(existing[0].id) : undefined;
  }
  if (!buyerPartyId) {
    const { data, error } = await db.rpc('create_party_with_roles', {
      p_organization_id: input.organizationId,
      p_legal_name: QUICK_DEFAULT_BUYER_NAME,
      p_party_type: 'PERSON',
      p_roles: ['CUSTOMER'],
      p_idempotency_key: `quick-buyer-${input.idempotencyKey}`,
    });
    if (error || typeof data !== 'string') {
      return commandFailureState(prev, livestockErrorMessage(error?.message ?? 'failed'));
    }
    buyerPartyId = data;
  }

  let cashAccountId = input.cashAccountId ?? null;
  if (mode !== 'CREDIT' && !cashAccountId) {
    const { data, error } = await db
      .from('project_cash_position_read')
      .select('cash_account_id')
      .eq('project_id', input.projectId)
      .eq('currency', input.currency)
      .order('name')
      .limit(1);
    if (error || !data?.[0]?.cash_account_id) {
      return commandFailureState(prev, 'مفيش خزينة للمزرعة. اختر "لسه ما استلمتش" أو أضف خزينة.');
    }
    cashAccountId = String(data[0].cash_account_id);
  }

  const { error } = await db.rpc('sell_livestock_cohort', sellCohortRpcArguments({
    organizationId: input.organizationId,
    projectId: input.projectId,
    idempotencyKey: input.idempotencyKey,
    cohortId: input.cohortId,
    buyerPartyId,
    saleReference: input.saleReference ?? guidedSaleReference(saleDate, input.idempotencyKey),
    saleDate,
    quantity: input.quantity,
    unitPrice: input.unitPrice,
    totalWeightKg: input.totalWeightKg,
    paymentMode: mode,
    cashAccountId,
    collectedAmount: mode === 'PARTIAL' ? input.collectedAmount : null,
    evidenceReference: input.evidenceReference ?? guidedSaleEvidence(saleDate),
  }, input.currency));
  if (error) return commandFailureState(prev, livestockErrorMessage(error.message));
  revalidatePath('/');
  revalidatePath(`/projects/${input.projectId}`);
  revalidatePath(`/projects/${input.projectId}/livestock`);
  return commandSuccessState(prev);
}
