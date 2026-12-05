import { createClient } from '@/shared/supabase/server';
import { throwOperatorQuery } from '@/shared/supabase/errors';

/**
 * The scope of a read: one project, or every project of one organization.
 *
 * The organization form exists so a screen that shows several projects (the
 * farm dashboard) reads each view once instead of once per project. It is not
 * a second query surface: the view, the columns and the ordering are the same
 * strings the per-project reads use, and the filter is the organization *plus*
 * the ids of that organization's own projects, so a project of another
 * organization can never come back through it even if an id were passed by
 * mistake. Row level security stays in force underneath.
 */
export type ProjectScope = string | { organizationId: string; projectIds: readonly string[] };

export async function manyRead<T>(
  view: string,
  columns: string,
  scope: ProjectScope,
  order = 'created_at',
): Promise<T[]> {
  const client = await createClient();
  let query = client.from(view).select(columns);
  if (typeof scope === 'string') {
    query = query.eq('project_id', scope);
  } else {
    if (scope.projectIds.length === 0) return [];
    query = query.eq('organization_id', scope.organizationId).in('project_id', [...scope.projectIds]);
  }
  const { data, error } = await query.order(order, { ascending: false });
  if (error) throwOperatorQuery(error);
  return (data ?? []) as unknown as T[];
}
