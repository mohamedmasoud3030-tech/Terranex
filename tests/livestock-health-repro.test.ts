import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { livestockErrorMessage } from '../src/features/livestock/errors';
import {
  dueAlertText,
  dueDaysLabel,
  dueStatusTone,
  isOpenDue,
  overdueByCohort,
  sortDueItems,
  summarizeDueItems,
} from '../src/features/livestock/due';
import {
  healthDueClosureRpcArguments,
  healthDueRpcArguments,
  reproductionEventRpcArguments,
} from '../src/features/livestock/operations-rpc';
import {
  HEALTH_DUE_KINDS,
  REPRODUCTION_EVENT_TYPES,
  healthDueClosureSchema,
  healthDueSchema,
  reproductionEventSchema,
} from '../src/features/livestock/operations-schema';

const migration = readFileSync(
  'supabase/migrations/20261205010000_livestock_health_repro_cycle.sql',
  'utf8',
);
const sql = migration
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');
const gate = readFileSync('supabase/tests/74a_livestock_health_repro_cycle.sql', 'utf8');
const page = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/operations/page.tsx',
  'utf8',
);
const batchPage = readFileSync('src/app/(app)/projects/[projectId]/livestock/page.tsx', 'utf8');
const forms = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/operations/forms.tsx',
  'utf8',
);

const org = '10000000-0000-4000-8000-000000000001';
const project = '10000000-0000-4000-8000-000000000002';
const cohort = '10000000-0000-4000-8000-000000000003';
const herd = '10000000-0000-4000-8000-000000000004';
const site = '10000000-0000-4000-8000-000000000005';
const product = '10000000-0000-4000-8000-000000000006';
const healthEvent = '10000000-0000-4000-8000-000000000007';
const dueItem = '10000000-0000-4000-8000-000000000008';
const base = { organizationId: org, projectId: project, idempotencyKey: 'gf027-unit-key' };

describe('GF-027 application validation and RPC mapping', () => {
  it('records HEAT as an observation with no birth or service fields', () => {
    expect(REPRODUCTION_EVENT_TYPES).toContain('HEAT');
    const parsed = reproductionEventSchema.parse({
      ...base,
      cohortId: cohort,
      eventType: 'HEAT',
      subjectCount: '3',
      effectiveAt: '2026-12-01T08:00',
      performedByName: 'مشرف التكاثر',
    });
    const args = reproductionEventRpcArguments(parsed);
    expect(args).toMatchObject({ p_event_type: 'HEAT', p_subject_count: 3 });
    expect(args.p_offspring_cohort_reference).toBeNull();
    expect(args.p_offspring_herd_id).toBeNull();
  });

  it('maps an offspring Cohort trio on a birth outcome', () => {
    const parsed = reproductionEventSchema.parse({
      ...base,
      cohortId: cohort,
      eventType: 'BIRTH_OUTCOME',
      subjectCount: '2',
      observedLiveBirthCount: '3',
      stillbirthCount: '0',
      birthQuantityEffect: 'GF022_BIRTH',
      offspringCohortReference: 'مواليد-1',
      offspringHerdId: herd,
      offspringSiteId: site,
      effectiveAt: '2026-12-01T08:00',
      performedByName: 'مشرف الولادة',
    });
    expect(reproductionEventRpcArguments(parsed)).toMatchObject({
      p_offspring_cohort_reference: 'مواليد-1',
      p_offspring_herd_id: herd,
      p_offspring_site_id: site,
      p_observed_live_birth_count: 3,
    });
  });

  it('rejects a partial offspring trio and an offspring Cohort off a birth', () => {
    const birth = {
      ...base,
      cohortId: cohort,
      eventType: 'BIRTH_OUTCOME',
      subjectCount: '1',
      observedLiveBirthCount: '1',
      stillbirthCount: '0',
      birthQuantityEffect: 'GF022_BIRTH',
      effectiveAt: '2026-12-01T08:00',
      performedByName: 'مشرف الولادة',
    };
    expect(reproductionEventSchema.safeParse({ ...birth, offspringCohortReference: 'مواليد-1' }).success).toBe(false);
    expect(reproductionEventSchema.safeParse({
      ...birth,
      eventType: 'HEAT',
      observedLiveBirthCount: null,
      stillbirthCount: null,
      birthQuantityEffect: null,
      offspringCohortReference: 'مواليد-1',
      offspringHerdId: herd,
      offspringSiteId: site,
    }).success).toBe(false);
  });

  it('requires a vaccine product for a vaccination or booster due item', () => {
    expect(HEALTH_DUE_KINDS).toEqual(['VACCINATION', 'BOOSTER', 'DRY_OFF']);
    const valid = {
      ...base,
      cohortId: cohort,
      dueKind: 'VACCINATION',
      dueOn: '2026-12-20',
      medicineProductId: product,
      basisReference: 'بروتوكول التحصين',
    };
    const parsed = healthDueSchema.parse(valid);
    expect(healthDueRpcArguments(parsed)).toMatchObject({
      p_due_kind: 'VACCINATION',
      p_due_on: '2026-12-20',
      p_medicine_product_id: product,
      p_basis_reference: 'بروتوكول التحصين',
    });
    expect(healthDueSchema.safeParse({ ...valid, medicineProductId: null }).success).toBe(false);
    expect(healthDueSchema.safeParse({ ...valid, basisReference: '' }).success).toBe(false);
  });

  it('keeps dry-off an administrative date without a product', () => {
    const dryOff = {
      ...base,
      cohortId: cohort,
      dueKind: 'DRY_OFF',
      dueOn: '2026-12-30',
      basisReference: 'قرار التجفيف قبل الولادة',
    };
    expect(healthDueSchema.safeParse(dryOff).success).toBe(true);
    expect(healthDueSchema.safeParse({ ...dryOff, medicineProductId: product }).success).toBe(false);
    expect(healthDueSchema.safeParse({ ...dryOff, sourceHealthEventId: healthEvent }).success).toBe(false);
  });

  it('closes a due item once, with the vaccination that did it', () => {
    const valid = {
      ...base,
      dueItemId: dueItem,
      closureKind: 'COMPLETED',
      closedOn: '2026-12-10',
      closedByName: 'طبيب بيطري',
      healthEventId: healthEvent,
    };
    expect(healthDueClosureRpcArguments(healthDueClosureSchema.parse(valid))).toMatchObject({
      p_due_item_id: dueItem,
      p_closure_kind: 'COMPLETED',
      p_closed_on: '2026-12-10',
      p_health_event_id: healthEvent,
    });
    expect(healthDueClosureSchema.safeParse({ ...valid, closureKind: 'CANCELED' }).success).toBe(false);
  });
});

describe('GF-027 due status helpers', () => {
  const items = [
    { cohort_id: cohort, due_status: 'UPCOMING', due_on: '2026-12-20' },
    { cohort_id: cohort, due_status: 'OVERDUE', due_on: '2026-12-01' },
    { cohort_id: herd, due_status: 'DUE_TODAY', due_on: '2026-12-05' },
    { cohort_id: herd, due_status: 'COMPLETED', due_on: '2026-11-01' },
    { cohort_id: cohort, due_status: 'CANCELED', due_on: '2026-11-02' },
  ];

  it('counts each status and keeps the soonest open date', () => {
    const summary = summarizeDueItems(items);
    expect(summary).toMatchObject({
      total: 5,
      overdue: 1,
      dueToday: 1,
      upcoming: 1,
      completed: 1,
      canceled: 1,
      nextDueOn: '2026-12-01',
    });
  });

  it('phrases the alert from facts only', () => {
    expect(dueAlertText(summarizeDueItems(items))).toBe('1 موعد متأخر · 1 مستحق اليوم');
    expect(dueAlertText(summarizeDueItems(items.filter((item) => !isOpenDue(item.due_status))))).toBeNull();
  });

  it('sorts open items first by due date and counts overdue per Cohort', () => {
    const sorted = sortDueItems(items);
    expect(sorted.slice(0, 3).map((item) => item.due_status)).toEqual(['OVERDUE', 'DUE_TODAY', 'UPCOMING']);
    expect(overdueByCohort(items).get(cohort)).toBe(1);
    expect(overdueByCohort(items).get(herd)).toBeUndefined();
    expect(dueStatusTone('OVERDUE')).toBe('danger');
    expect(dueStatusTone('COMPLETED')).toBe('success');
  });
});

describe('GF-027 database architecture contract', () => {
  it('enforces default-deny RLS on both due tables', () => {
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('force row level security');
    expect(sql).toContain("'livestock_health_due_items', 'livestock_health_due_closures'");
    expect(sql).toContain('is_active_member(organization_id)');
    expect(sql).toContain('revoke all on public.livestock_health_due_items_read from public, anon');
  });

  it('makes both due tables append-only and closes a due item once', () => {
    expect(sql).toContain('unique (due_item_id)');
    expect(sql).toContain('gf021_immutable()');
    expect(sql).toContain("t || '_no_change'");
    expect(sql).toContain('gf020_sector_guard()');
  });

  it('derives due status from recorded dates and closures, never a plan', () => {
    expect(sql).toContain("when cl.closure_kind = 'CANCELED' then 'CANCELED'");
    expect(sql).toContain("when d.due_on < current_date then 'OVERDUE'");
    expect(sql).toContain('(d.due_on - current_date) as days_until_due');
  });

  it('adds HEAT and the offspring Cohort without a second quantity ledger', () => {
    expect(sql).toContain("check (event_type in ('HEAT', 'BREEDING_SERVICE'");
    expect(sql).toContain('offspring_cohort_id');
    expect(sql).toContain('offspring_birth_event_id');
    expect(sql).toContain('livestock_reproduction_offspring_birth_fkey');
    // The only birth quantity path stays the GF-022 command.
    expect(sql).toContain('public.record_livestock_birth(');
    expect(sql).toContain('public.gf022_create_derived_cohort(');
    expect(sql).not.toContain('insert into public.livestock_quantity_events');
  });

  it('supersedes the 19-argument reproduction command instead of forking it', () => {
    expect(sql).toContain('drop function if exists public.record_livestock_reproduction_event(');
    const definitions = sql.match(/create function public\.record_livestock_reproduction_event\(/g) ?? [];
    expect(definitions).toHaveLength(1);
  });

  it('keeps money and quantities exact', () => {
    expect(sql).not.toMatch(/double precision|float8|money\b/);
    expect(sql).toContain('opening_headcount >= 0');
  });

  it('ships a database gate for the dangerous paths', () => {
    for (const expected of [
      'dam_cohort_quantity_untouched',
      'offspring_cohort_holds_the_live_births',
      'offspring_trio_is_all_or_none',
      'completion_requires_vaccination_event',
      'second_closure_rejected',
      'due_tables_are_read_only',
      'birth_replay_creates_nothing',
    ]) {
      expect(gate).toContain(expected);
    }
  });
});

describe('GF-027 interface wiring', () => {
  it('renders the due register and its overdue alert on the operations page', () => {
    expect(page).toContain('id="health-due"');
    expect(page).toContain('المواعيد القادمة والمتأخرات');
    expect(page).toContain('HealthDueCloseForm');
    expect(page).toContain('dueAlertText');
  });

  it('surfaces overdue items on the batch page, per cohort', () => {
    expect(batchPage).toContain('health-due');
    expect(batchPage).toContain('مواعيد صحية متأخرة');
    expect(batchPage).toContain('overdueByCohortId');
  });

  it('offers the birth offspring Cohort fields and the due forms', () => {
    expect(forms).toContain('offspringCohortReference');
    expect(forms).toContain('offspringHerdId');
    expect(forms).toContain('scheduleHealthDue');
    expect(forms).toContain('closeHealthDue');
  });

  it('translates the new database failures', () => {
    expect(livestockErrorMessage('a vaccination or booster due item requires a vaccine product'))
      .toContain('منتج لقاح');
    expect(livestockErrorMessage('livestock due item is already closed')).toContain('مغلق بالفعل');
    expect(livestockErrorMessage('an offspring Cohort requires reference, herd and site together'))
      .toContain('المرجع والقطيع والموقع');
  });
});

describe('dueDaysLabel (Arabic day agreement)', () => {
  it('uses the singular, dual, plural and tamyiz forms', () => {
    expect(dueDaysLabel(1)).toBe('يوم');
    expect(dueDaysLabel(-1)).toBe('يوم');
    expect(dueDaysLabel(2)).toBe('يومين');
    expect(dueDaysLabel(6)).toBe('6 أيام');
    expect(dueDaysLabel(-10)).toBe('10 أيام');
    expect(dueDaysLabel(11)).toBe('11 يومًا');
    expect(dueDaysLabel(161)).toBe('161 يومًا');
  });
});

