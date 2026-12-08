'use server';

import { revalidatePath } from 'next/cache';
import { getActiveOrganization } from '@/features/organizations/context';
import { getCohortHeads } from '@/features/livestock/batch-money-queries';
import { recordHeadWeight } from '@/features/livestock/head-cycle-actions';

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
