import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';

/**
 * The heads the quick-entry sheet can attach a fact to.
 *
 * Deliberately narrow: the sheet needs a picker, not a head file, so this reads
 * the three fields the picker shows. Exited heads are left out — a head that
 * has left the farm cannot take a new weight or a new cost.
 */
export type QuickEntryHead = Readonly<{
  id: string;
  number: string;
  weightKg: string | null;
  readiness: string;
}>;

export async function listQuickEntryHeads(projectId: string): Promise<QuickEntryHead[]> {
  const client = await createClient();
  const { data, error } = await client
    .from('livestock_head_readiness_read')
    .select('animal_id,owner_number,current_weight_kg,readiness')
    .eq('project_id', projectId)
    .order('owner_number', { ascending: true })
    .limit(500);
  if (error) throwOperatorQuery(error);
  return (data ?? [])
    .filter((row) => row.readiness !== 'EXITED')
    .map((row) => ({
      id: row.animal_id as string,
      number: row.owner_number as string,
      weightKg: (row.current_weight_kg as string | null) ?? null,
      readiness: row.readiness as string,
    }));
}
