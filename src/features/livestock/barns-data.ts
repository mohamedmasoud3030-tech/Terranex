import { getActiveOrganization } from '@/features/organizations/context';
import { getProjects } from '@/features/projects/queries';
import { isSectorEnabled } from '@/features/workspace/edition';

export type BarnContext = Readonly<{
  organizationName: string;
  projectId: string | null;
  projectName: string | null;
}>;

/**
 * The farm the barn screens read: the active organization's livestock project.
 * The barns themselves are the pens the ledger counts heads in, so the screens
 * and the movement command always agree on which project they are talking about.
 */
export async function getBarnContext(): Promise<BarnContext> {
  const { organization } = await getActiveOrganization();
  if (!organization) return { organizationName: '', projectId: null, projectName: null };
  const projects = (await getProjects(organization.id)).filter(
    (project) => project.sector === 'LIVESTOCK' && isSectorEnabled(project.sector),
  );
  const project = projects[0] ?? null;
  return {
    organizationName: organization.name,
    projectId: project?.id ?? null,
    projectName: project?.name ?? null,
  };
}
