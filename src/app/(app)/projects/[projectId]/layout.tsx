import { notFound } from 'next/navigation';
import { isSectorEnabled } from '@/features/workspace/edition';
import { getProject } from '@/features/projects/queries';
import { sidebarGroupsFor } from '@/features/workspace/nav';
import { ProjectSideNav } from '@/shared/ui/project-side-nav';
import { QuickEntry } from './livestock/quick-entry';

/** Adds the project's sections to the app sidebar. Pages are unchanged. */
export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (project && !isSectorEnabled(project.sector)) notFound();
  const toNav = (group: { id: string; label: string; sections: ReadonlyArray<{ id: string; label: string; href: (p: string) => string }> }) => ({
    id: group.id,
    label: group.label,
    items: group.sections.map((section) => ({ id: section.id, label: section.label, href: section.href(projectId) })),
  });
  const sidebar = project ? sidebarGroupsFor(project.sector) : { primary: [], more: [] };
  const groups = project
    ? [
        { id: 'home', label: 'المشروع', items: [{ id: 'project-home', label: 'ملخص المشروع', href: `/projects/${projectId}` }] },
        ...sidebar.primary.map(toNav),
      ]
    : [];
  const moreGroups = sidebar.more.map(toNav);
  return (
    <>
      {project ? <ProjectSideNav title={project.name} groups={groups} moreGroups={moreGroups} /> : null}
      {children}
      {project?.sector === 'LIVESTOCK' ? (
        <QuickEntry organizationId={project.organization_id} projectId={projectId} />
      ) : null}
    </>
  );
}
