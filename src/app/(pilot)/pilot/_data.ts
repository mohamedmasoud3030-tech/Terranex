import { getActiveOrganization } from '@/features/organizations/context';
import { getProjects, type ProjectListItem } from '@/features/projects/queries';
import { getBatchMoney, type BatchMoneyRow } from '@/features/livestock/batch-money-queries';

export type PilotBatch = { project: ProjectListItem; batch: BatchMoneyRow };

/**
 * The one batch the pilot screen is about: the livestock project's first batch
 * that is still open. Nothing else is loaded, so the screens cannot grow a
 * second source of truth for the same number.
 */
export async function loadPilotBatch(): Promise<PilotBatch | null> {
  const { organization } = await getActiveOrganization();
  if (!organization) return null;
  const projects = await getProjects(organization.id);
  const project = projects.find((row) => row.sector === 'LIVESTOCK') ?? projects[0] ?? null;
  if (!project) return null;
  const batches = await getBatchMoney(project.id);
  const batch = batches.find((row) => row.cycle_status !== 'CLOSED') ?? batches[0] ?? null;
  if (!batch) return null;
  return { project, batch };
}
