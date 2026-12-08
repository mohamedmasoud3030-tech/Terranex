'use server';

import { revalidatePath } from 'next/cache';
import { getActiveOrganization } from '@/features/organizations/context';
import { createClient } from '@/shared/supabase/server';
import { getCohortHeads } from '@/features/livestock/batch-money-queries';
import { guidedToday } from '@/features/livestock/guided-setup';
import { livestockErrorMessage } from '@/features/livestock/errors';
import {
  HEAD_ENTRY_CHUNK,
  chunk,
  headIdempotencyKey,
  normalizeHeadNumber,
  parseHeadNumbers,
} from './numbers';

export type HeadNumbersState = {
  error?: string;
  created?: number;
  existing?: number;
  invalid?: number;
  total?: number;
};

/**
 * Saves the owner's own head numbers.
 *
 * One number in, one head out: the number is stored exactly as he wrote it and
 * never renumbered. A number already on the batch is skipped instead of
 * duplicated, and the numbers go in small parallel rounds so a whole batch of
 * 97 arrives in one save instead of ninety-seven waits.
 */
export async function addHeadNumbers(
  _prev: HeadNumbersState,
  form: FormData,
): Promise<HeadNumbersState> {
  const projectId = String(form.get('projectId') ?? '');
  const cohortId = String(form.get('cohortId') ?? '');
  if (!projectId || !cohortId) return { error: 'مفيش دفعة محددة.' };

  const parsed = parseHeadNumbers(String(form.get('numbers') ?? ''));
  if (parsed.numbers.length === 0) {
    return {
      error: parsed.invalid.length > 0 ? 'الأرقام دي مش صالحة كأرقام رؤوس.' : 'اكتب رقم واحد على الأقل.',
      invalid: parsed.invalid.length,
      total: 0,
    };
  }

  const { organization } = await getActiveOrganization();
  if (!organization) return { error: 'مفيش منظمة محددة.' };

  const current = await getCohortHeads(projectId, cohortId);
  const onBatch = new Set(
    current
      .map((head) => (head.owner_number === null ? '' : normalizeHeadNumber(head.owner_number)))
      .filter((value) => value !== ''),
  );
  const toSave = parsed.numbers.filter((number) => !onBatch.has(normalizeHeadNumber(number)));
  let existing = parsed.numbers.length - toSave.length;
  let created = 0;
  let firstError: string | null = null;

  const client = await createClient();
  const entryDate = guidedToday();
  for (const group of chunk(toSave, HEAD_ENTRY_CHUNK)) {
    const results = await Promise.all(group.map((number) => client.rpc('register_livestock_animal', {
      p_organization_id: organization.id,
      p_project_id: projectId,
      p_cohort_id: cohortId,
      p_owner_number: number,
      p_sex: 'UNKNOWN',
      p_entry_date: entryDate,
      p_entry_weight_kg: null,
      p_notes: null,
      p_idempotency_key: headIdempotencyKey(cohortId, number),
      p_color: null,
    })));
    for (const { error } of results) {
      if (!error) {
        created += 1;
        continue;
      }
      const message = error.message ?? '';
      if (/already exists|duplicate|unique/i.test(message)) {
        existing += 1;
        continue;
      }
      firstError = firstError ?? livestockErrorMessage(message);
    }
  }

  revalidatePath('/pilot/head');
  revalidatePath('/pilot/summary');
  revalidatePath('/pilot');

  const invalid = parsed.invalid.length + parsed.overLimit;
  if (created === 0 && firstError) {
    return { error: firstError, created, existing, invalid, total: parsed.numbers.length };
  }
  return { created, existing, invalid, total: parsed.numbers.length };
}
