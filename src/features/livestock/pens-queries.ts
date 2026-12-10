import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';

export type PenRow = Readonly<{
  pen_id: string;
  name: string;
  capacity_heads: number | null;
  note: string | null;
  heads: number;
}>;

export type PenHeadOption = Readonly<{
  animal_id: string;
  owner_number: string;
  cohort_reference: string;
}>;

/** The pens of a project with the number of heads standing in each. */
export async function getPens(projectId: string): Promise<PenRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_pens_read')
    .select('pen_id,name,capacity_heads,note,heads')
    .eq('project_id', projectId)
    .order('name', { ascending: true })
    .limit(200);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as PenRow[];
}

/** Heads that can be moved into a pen: the register, in the owner's own numbers. */
export async function getPenHeadOptions(projectId: string): Promise<PenHeadOption[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_animal_register_read')
    .select('animal_id,owner_number,cohort_reference')
    .eq('project_id', projectId)
    .order('owner_number', { ascending: true })
    .limit(500);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as PenHeadOption[];
}

export type PenHeadRow = Readonly<{
  pen_id: string;
  animal_id: string;
  owner_number: string;
  sex: string;
  species: string;
  pen_since: string | null;
}>;

/**
 * The numbers standing in each barn right now, in the owner's own numbers. They
 * are not a series, so they are shown as written and never renumbered.
 */
export async function getPenHeads(projectId: string): Promise<PenHeadRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_pen_heads_read')
    .select('pen_id,animal_id,owner_number,sex,species,pen_since')
    .eq('project_id', projectId)
    .order('owner_number', { ascending: true })
    .limit(1000);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as PenHeadRow[];
}

export type PenArchiveRow = Readonly<{
  movement_id: string;
  pen_id: string;
  direction: 'IN' | 'OUT';
  animal_id: string;
  owner_number: string;
  reason: string;
  occurred_on: string;
  note: string | null;
  other_pen_name: string | null;
}>;

/**
 * Each barn's own archive: what came in and what went out, with the reason and
 * the other barn's name when the head only changed pens. Newest first.
 */
export async function getPenArchive(projectId: string, limit = 200): Promise<PenArchiveRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_pen_archive_read')
    .select('movement_id,pen_id,direction,animal_id,owner_number,reason,occurred_on,note,other_pen_name')
    .eq('project_id', projectId)
    .order('occurred_on', { ascending: false })
    .order('recorded_at', { ascending: false })
    .limit(limit);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as PenArchiveRow[];
}

export type PenFlowRow = Readonly<{
  pen_id: string;
  direction: 'IN' | 'OUT';
  reason: string;
  heads: number;
}>;

/** Per barn, per direction, per reason: the in and out totals. */
export async function getPenFlow(projectId: string): Promise<PenFlowRow[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_pen_flow_read')
    .select('pen_id,direction,reason,heads')
    .eq('project_id', projectId)
    .limit(500);
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as PenFlowRow[];
}
