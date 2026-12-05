'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/shared/supabase/server';
import { getProjects, getProject } from '@/features/projects/queries';
import { getLivestockCohorts, getLivestockSites } from './queries';
import { getAnimalRegister, getSlaughterBookings } from './animals-queries';
import { commandFailureState, commandSuccessState } from './idempotency';
import { livestockErrorMessage } from './errors';
import { guidedToday, GUIDED_CURRENCY, GUIDED_DEFAULTS } from './guided-setup';
import {
  cohortRpcArguments,
  herdRpcArguments,
  profileRpcArguments,
  siteRpcArguments,
  transitionRpcArguments,
} from './rpc';
import {
  bookingRpcArguments,
  cancelBookingRpcArguments,
  registerAnimalRpcArguments,
} from './animals-rpc';
import {
  DEMO_ANIMAL_NUMBERS,
  DEMO_BOOKINGS,
  DEMO_CLEAR_REASON,
  DEMO_COHORT_REFERENCE,
  DEMO_COPY,
  DEMO_HEADCOUNT,
  DEMO_HERD_NAME,
  DEMO_HERD_REFERENCE,
  DEMO_HIDDEN_COOKIE,
  DEMO_PROJECT_NAME,
  DEMO_PROJECT_REFERENCE,
  DEMO_SPECIES,
  demoClearSchema,
  demoFillSchema,
  type DemoState,
} from './demo-showcase';

/**
 * Demo showcase commands.
 *
 * Both run through the same database commands the manual screens use, under
 * the signed-in member's own session: no new write path, no elevated key, no
 * migration. The only thing this module decides is *which* project the rows
 * belong to (its own demo project) and *what* the sample content is.
 */

type Rpc = Pick<SupabaseClient, 'rpc'>;

async function call(db: Rpc, name: string, args: Record<string, unknown>): Promise<{ id?: string; error?: string }> {
  const { data, error } = await db.rpc(name, args);
  if (error) return { error: error.message };
  return { id: typeof data === 'string' ? data : undefined };
}

async function hideDemoProject(projectId: string): Promise<void> {
  const jar = await cookies();
  jar.set(DEMO_HIDDEN_COOKIE, projectId, { path: '/', maxAge: 60 * 60 * 24 * 30, sameSite: 'lax' });
}

async function unhideDemoProject(): Promise<void> {
  const jar = await cookies();
  jar.delete(DEMO_HIDDEN_COOKIE);
}

function revalidateDemo(projectId?: string): void {
  revalidatePath('/');
  revalidatePath('/livestock');
  revalidatePath('/projects');
  if (projectId) {
    revalidatePath(`/projects/${projectId}/livestock`);
    revalidatePath(`/projects/${projectId}/livestock/animals`);
  }
}

/** Fill: a farm, a batch, three numbered animals and two bookings, all in the demo project. */
export async function fillDemoShowcase(prev: DemoState, form: FormData): Promise<DemoState> {
  const parsed = demoFillSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const { organizationId, nonce } = parsed.data;
  const db = await createClient();
  const fail = (message: string) => commandFailureState(prev, livestockErrorMessage(message));
  const today = guidedToday();

  // 1. The demo farm: reuse it when it already exists, so a second press never
  //    creates a second farm.
  const projects = await getProjects(organizationId).catch(() => []);
  let projectId = projects.find((project) => project.internal_reference === DEMO_PROJECT_REFERENCE)?.id;

  if (!projectId) {
    const project = await call(db, 'create_investment_project', {
      p_organization_id: organizationId,
      p_name: DEMO_PROJECT_NAME,
      p_internal_reference: DEMO_PROJECT_REFERENCE,
      p_description: null,
      p_sector: 'LIVESTOCK',
      p_idempotency_key: `demo-project-${nonce}`,
    });
    if (!project.id) return fail(project.error ?? 'failed');
    projectId = project.id;

    const base = { organizationId, projectId };
    const setup: Array<[string, Record<string, unknown>]> = [
      ['create_livestock_profile', profileRpcArguments({ ...base, idempotencyKey: `demo-profile-${nonce}`, notes: null })],
      ['create_livestock_site', siteRpcArguments({
        ...base,
        idempotencyKey: `demo-site-${nonce}`,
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
    for (const [name, args] of setup) {
      const result = await call(db, name, args);
      if (result.error) return fail(result.error);
    }
  }

  // 2. The batch: herd, cohort, activation — the same three commands the
  //    guided first run uses.
  const cohorts = await getLivestockCohorts(projectId).catch(() => []);
  let cohortId = cohorts.find((cohort) => cohort.cohort_reference === DEMO_COHORT_REFERENCE)?.id;

  if (!cohortId) {
    const siteId = (await getLivestockSites(projectId).catch(() => []))[0]?.id;
    if (!siteId) return fail('livestock site not found');
    const base = { organizationId, projectId };

    const herd = await call(db, 'create_livestock_herd', herdRpcArguments({
      ...base,
      idempotencyKey: `demo-herd-${nonce}`,
      name: DEMO_HERD_NAME,
      internalReference: DEMO_HERD_REFERENCE,
      species: DEMO_SPECIES,
      purpose: GUIDED_DEFAULTS.herdPurpose,
      breedDescriptor: null,
    }));
    if (!herd.id) return fail(herd.error ?? 'failed');

    const cohort = await call(db, 'create_livestock_cohort', cohortRpcArguments({
      ...base,
      idempotencyKey: `demo-cohort-${nonce}`,
      herdId: herd.id,
      initialSiteId: siteId,
      cohortReference: DEMO_COHORT_REFERENCE,
      originType: GUIDED_DEFAULTS.cohortOrigin,
      originDate: today,
      openingHeadcount: String(DEMO_HEADCOUNT),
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
      idempotencyKey: `demo-activate-${nonce}`,
      cohortId: cohort.id,
      expectedState: 'PLANNED',
      newState: 'ACTIVE',
      reason: GUIDED_DEFAULTS.activationReason,
      evidenceReference: null,
    }));
    if (activated.error) return fail(activated.error);
    cohortId = cohort.id;
  }

  // 3. Three animals, by the numbers the owner would write on the ear.
  const registered = new Set((await getAnimalRegister(projectId).catch(() => [])).map((row) => row.owner_number));
  for (const number of DEMO_ANIMAL_NUMBERS) {
    if (registered.has(number)) continue;
    const animal = await call(db, 'register_livestock_animal', registerAnimalRpcArguments({
      organizationId,
      projectId,
      cohortId,
      idempotencyKey: `demo-animal-${number}-${nonce}`,
      ownerNumber: number,
      sex: 'UNKNOWN',
      entryDate: today,
      entryWeightKg: null,
      notes: null,
    }));
    if (animal.error) return fail(animal.error);
  }

  // 4. Two bookings with a deposit, only when none is still open — a cleared
  //    showcase keeps its cancelled rows, so a refill books them again.
  const bookings = await getSlaughterBookings(projectId).catch(() => []);
  if (!bookings.some((booking) => booking.status === 'OPEN')) {
    const project = await getProject(projectId);
    if (!project) return fail('project not found');
    for (const booking of DEMO_BOOKINGS) {
      const created = await call(db, 'create_livestock_slaughter_booking', bookingRpcArguments({
        organizationId,
        projectId,
        idempotencyKey: `demo-booking-${booking.portion}-${nonce}`,
        customerName: booking.customerName,
        portion: booking.portion,
        bookedOn: today,
        pricingBasis: 'PER_PORTION',
        price: booking.price,
        deposit: booking.deposit,
        notes: null,
      }, project.reporting_currency));
      if (created.error) return fail(created.error);
    }
  }

  await unhideDemoProject();
  revalidateDemo(projectId);
  return { ...commandSuccessState(prev), message: DEMO_COPY.filled };
}

/** Clear: cancel the open demo bookings, then take the demo farm off the screens. */
export async function clearDemoShowcase(prev: DemoState, form: FormData): Promise<DemoState> {
  const parsed = demoClearSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return commandFailureState(prev, parsed.error.issues[0]?.message ?? 'البيانات غير صحيحة');
  }
  const { organizationId, projectId } = parsed.data;
  const db = await createClient();
  const fail = (message: string) => commandFailureState(prev, livestockErrorMessage(message));

  const project = await getProject(projectId).catch(() => null);
  if (!project || project.organization_id !== organizationId) {
    return fail('forbidden');
  }

  const bookings = await getSlaughterBookings(projectId).catch(() => []);
  for (const booking of bookings.filter((row) => row.status === 'OPEN' || row.status === 'ALLOCATED')) {
    const canceled = await call(db, 'cancel_livestock_slaughter_booking', cancelBookingRpcArguments({
      organizationId,
      projectId,
      idempotencyKey: `demo-clear-${booking.id}`,
      bookingId: booking.id,
      reason: DEMO_CLEAR_REASON,
      // Demo data only: the showcase clears synthetic bookings, so the deposit
      // goes back to the synthetic customer.
      depositDisposition: 'RETURN_TO_CUSTOMER',
      depositNote: 'تنظيف بيانات العرض',
    }));
    if (canceled.error) return fail(canceled.error);
  }

  await hideDemoProject(projectId);
  revalidateDemo(projectId);
  return { ...commandSuccessState(prev), message: DEMO_COPY.cleared };
}
