'use server';

import { revalidatePath } from 'next/cache';
import { getActiveOrganization } from '@/features/organizations/context';
import { createClient } from '@/shared/supabase/server';
import { guidedToday } from '@/features/livestock/guided-setup';
import { livestockErrorMessage } from '@/features/livestock/errors';

export type HeadNumbersState = {
  error?: string;
  created?: number;
  skipped?: number;
  total?: number;
};

/** One line, one number: the owner's own numbers, never a series we invent. */
function parseNumbers(raw: string): string[] {
  const seen = new Set<string>();
  const numbers: string[] = [];
  for (const piece of raw.split(/[\n,;\t]+/u)) {
    const value = piece.trim();
    if (!value) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    numbers.push(value);
    if (numbers.length >= 500) break;
  }
  return numbers;
}

function keyPart(value: string): string {
  return value.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60);
}

export async function addHeadNumbers(_prev: HeadNumbersState, form: FormData): Promise<HeadNumbersState> {
  const projectId = String(form.get('projectId') ?? '');
  const cohortId = String(form.get('cohortId') ?? '');
  const numbers = parseNumbers(String(form.get('numbers') ?? ''));
  if (!projectId || !cohortId) return { error: 'مفيش دفعة محددة.' };
  if (numbers.length === 0) return { error: 'اكتب رقم واحد على الأقل.' };

  const { organization } = await getActiveOrganization();
  if (!organization) return { error: 'مفيش منظمة محددة.' };

  const client = await createClient();
  const entryDate = guidedToday();
  let created = 0;
  let skipped = 0;
  let firstError: string | null = null;

  for (const number of numbers) {
    const { error } = await client.rpc('register_livestock_animal', {
      p_organization_id: organization.id,
      p_project_id: projectId,
      p_cohort_id: cohortId,
      p_owner_number: number,
      p_sex: 'UNKNOWN',
      p_entry_date: entryDate,
      p_entry_weight_kg: null,
      p_notes: null,
      p_idempotency_key: `pilot-head-${cohortId.slice(0, 8)}-${keyPart(number)}`,
      p_color: null,
    });
    if (!error) {
      created += 1;
      continue;
    }
    const message = error.message ?? '';
    if (/already exists|duplicate|unique/i.test(message)) {
      skipped += 1;
      continue;
    }
    firstError = firstError ?? livestockErrorMessage(message);
    skipped += 1;
  }

  revalidatePath('/pilot/head');
  revalidatePath('/pilot');

  if (created === 0 && firstError) return { error: firstError, created, skipped, total: numbers.length };
  return { created, skipped, total: numbers.length };
}
