'use server';

import { revalidatePath } from 'next/cache';
import { getActiveOrganization } from '@/features/organizations/context';
import { getCohortHeads } from '@/features/livestock/batch-money-queries';
import { recordHeadWeight } from '@/features/livestock/head-cycle-actions';
import { getProject } from '@/features/projects/queries';
import { parseMajorUnitsToMinor } from '@/shared/money';
import { guidedToday } from '@/features/livestock/guided-setup';
import { createClient } from '@/shared/supabase/server';

export type PilotRecordState = { error?: string; ok?: string };

/**
 * The pilot sheet records through the app's own commands, never a second path:
 * here the head weight command, addressed by the owner's own head number.
 */
export async function recordPilotWeight(_prev: PilotRecordState, form: FormData): Promise<PilotRecordState> {
  const projectId = String(form.get('projectId') ?? '');
  const cohortId = String(form.get('cohortId') ?? '');
  const number = String(form.get('headNumber') ?? '').trim();
  const weight = String(form.get('weightKg') ?? '').trim().replace('\u066b', '.').replace(',', '.');
  if (!number) return { error: 'اكتب رقم الرأس.' };
  if (!/^\d+(?:\.\d+)?$/.test(weight) || Number(weight) <= 0) return { error: 'اكتب الوزن بالكيلو.' };

  const { organization } = await getActiveOrganization();
  if (!organization) return { error: 'مفيش منظمة محددة.' };

  const heads = await getCohortHeads(projectId, cohortId);
  const head = heads.find((row) => String(row.owner_number ?? '').trim() === number);
  if (!head) return { error: `مفيش رأس بالرقم ${number} في الدفعة. سجّل الرقم الأول من شاشة «الرأس».` };

  const payload = new FormData();
  payload.set('organizationId', organization.id);
  payload.set('projectId', projectId);
  payload.set('animalId', head.animal_id);
  payload.set('weighedOn', new Date().toISOString().slice(0, 10));
  payload.set('weightKg', weight);
  const state = await recordHeadWeight({}, payload);
  if (state.error) return { error: state.error };

  revalidatePath('/pilot');
  revalidatePath('/pilot/head');
  return { ok: `اتسجل وزن ${weight} كجم للرأس ${number}.` };
}


/** The farm categories the expense command accepts (a server file exports only actions). */
const PILOT_EXPENSE_CATEGORIES = [
  { value: 'FEED', label: 'أكل' },
  { value: 'HEALTH', label: 'دوا' },
  { value: 'LABOR', label: 'عمالة' },
  { value: 'TRANSPORT', label: 'نقل' },
  { value: 'OTHER', label: 'تاني' },
] as const;

const EXPENSE_ERRORS: [RegExp, string][] = [
  [/needs an idempotency key/, 'الإرسال اتكرر. اقفل الشيت وافتحه تاني وجرّب.'],
  [/amount must be greater than zero/, 'المبلغ لازم يكون أكبر من صفر.'],
  [/category must be one of/, 'اختار تصنيف من اللي في الشيت.'],
  [/needs a date/, 'اكتب تاريخ المصروف.'],
  [/date cannot be in the future/, 'التاريخ مينفعش يكون في المستقبل.'],
  [/needs a description of 3 to 500/, 'اكتب بيان قصير (٣ حروف على الأقل) — مثال: علف شهر ديسمبر.'],
  [/found several/, 'في أكتر من خزنة على المشروع. المصروف محتاج خزنة واحدة بس.'],
  [/needs a cash account on the project/, 'مفيش خزنة مسجلة على المشروع، سجّل الخزنة الأول.'],
  [/livestock project not found/, 'المشروع مش موجود.'],
  [/authentication required/, 'سجّل الدخول تاني.'],
  [/forbidden/, 'مش مسموح لك تسجل مصروف على المشروع ده.'],
];

/** The command's own refusals, in Arabic; anything else shows the server's text as it came. */
function expenseMessage(message: string): string {
  for (const [pattern, arabic] of EXPENSE_ERRORS) {
    if (pattern.test(message)) return arabic;
  }
  return `التسجيل مرفوض: ${message}`;
}

/**
 * The owner's expense, through the one command that posts the journal line and
 * the batch attribution together: `record_livestock_batch_expense`. Anything
 * recorded another way would never move the money screens he checks.
 */
export async function recordPilotExpense(_prev: PilotRecordState, form: FormData): Promise<PilotRecordState> {
  const projectId = String(form.get('projectId') ?? '');
  const cohortId = String(form.get('cohortId') ?? '');
  const amount = String(form.get('amount') ?? '').trim().replace('\u066b', '.').replace(',', '.');
  const category = String(form.get('category') ?? '').trim().toUpperCase();
  const memo = String(form.get('memo') ?? '').trim();
  const key = String(form.get('idempotencyKey') ?? '').trim();

  // Only an unfinished form stops here: a blank or unreadable field is not a submit.
  // Every business rule (amount above zero, memo length, category) belongs to the
  // command itself, so its own refusal is what the owner sees, not a copy of it.
  if (!amount) return { error: 'اكتب المبلغ بالجنيه (مثال: 1500 أو 1500.50).' };
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) {
    return { error: 'اكتب المبلغ أرقام بس (مثال: 1500 أو 1500.50).' };
  }
  if (!category) return { error: 'اختار تصنيف من اللي في الشيت.' };
  if (!memo) return { error: 'اكتب بيان قصير — مثال: علف شهر ديسمبر.' };
  if (!key) return { error: 'الإرسال اتكرر. اقفل الشيت وافتحه تاني وجرّب.' };

  const project = await getProject(projectId);
  if (!project) return { error: 'المشروع مش موجود.' };

  const { organization } = await getActiveOrganization();
  if (!organization) return { error: 'مفيش منظمة محددة.' };

  // The formatter cannot express zero or an out-of-range figure, so a zero goes to
  // the command as 0 and the command's own rule refuses it. Any other failure is
  // shown as the server said it, never swallowed.
  let minorUnits: string;
  try {
    minorUnits = parseMajorUnitsToMinor(amount, project.reporting_currency);
  } catch (cause) {
    if (Number(amount) === 0) {
      minorUnits = '0';
    } else {
      const reason = cause instanceof Error ? cause.message : String(cause);
      return { error: `التسجيل مرفوض: ${reason}` };
    }
  }

  let error: { message?: string } | null = null;
  try {
    const result = await (await createClient()).rpc('record_livestock_batch_expense', {
      p_organization_id: organization.id,
      p_project_id: projectId,
      p_cohort_id: cohortId,
      p_amount_minor_units: minorUnits,
      p_cost_category: category,
      p_effective_on: guidedToday(),
      p_memo: memo,
      p_idempotency_key: key,
    });
    error = result.error;
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    return { error: `التسجيل مرفوض: ${reason}` };
  }
  if (error) return { error: expenseMessage(error.message ?? '') };

  revalidatePath('/pilot');
  revalidatePath('/pilot/money');
  const label = PILOT_EXPENSE_CATEGORIES.find((item) => item.value === category)?.label ?? category;
  return { ok: `اتسجل مصروف ${amount} (${label}).` };
}
