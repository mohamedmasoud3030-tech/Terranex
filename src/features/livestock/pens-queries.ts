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
