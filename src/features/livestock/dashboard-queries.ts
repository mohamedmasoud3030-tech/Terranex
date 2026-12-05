// Loads every read model the farm dashboard needs, for every LIVESTOCK
// project in one organization.
//
// The project-scoped read functions stay authoritative: the dashboard asks
// each project for its own rows and concatenates them, rather than growing a
// second, org-scoped query surface with its own filters. Nothing is written
// here, and no figure is computed here — see `./dashboard`.

import { getProjects } from '@/features/projects/queries';
import { getHiddenDemoProjectId } from './demo-visibility';
import { withoutHiddenDemo } from './demo-showcase';
import { isSectorEnabled } from '@/features/workspace/edition';
import {
  getLivestockCohortResults,
  getLivestockCohorts,
  getLivestockCostAttributions,
  getLivestockMovements,
  getLivestockQuantityEvents,
  getLivestockQuantityRollforward,
  getLivestockSales,
  getLivestockWeightEvents,
} from './queries';
import { getFcrMetrics, getFeedIssues } from './operations-queries';
import type { DashboardInput } from './dashboard';

type PerProject = Omit<DashboardInput, 'projects'>;

async function loadProject(projectId: string): Promise<PerProject> {
  const [
    cohorts,
    rollforward,
    quantityEvents,
    weightEvents,
    movements,
    feedIssues,
    fcr,
    costAttributions,
    results,
    sales,
  ] = await Promise.all([
    getLivestockCohorts(projectId),
    getLivestockQuantityRollforward(projectId),
    getLivestockQuantityEvents(projectId),
    getLivestockWeightEvents(projectId),
    getLivestockMovements(projectId),
    getFeedIssues(projectId),
    getFcrMetrics(projectId),
    getLivestockCostAttributions(projectId),
    getLivestockCohortResults(projectId),
    getLivestockSales(projectId),
  ]);
  return {
    cohorts,
    rollforward,
    quantityEvents,
    weightEvents,
    movements,
    feedIssues,
    fcr,
    costAttributions,
    results,
    sales,
  };
}

/**
 * Every livestock project in the organization, with its read-model rows.
 *
 * A farm that lives in one project is the common case; several projects are
 * supported because a breeding herd and a fattening cycle are separate
 * projects in this product, not separate farms.
 *
 * The farm screen loads this once and hands the result to both halves, so a
 * phone never waits on the same read models twice.
 */
export async function loadLivestockDashboardInput(organizationId: string): Promise<DashboardInput> {
  // A demo farm the owner cleared is off the screens, so it must not feed a
  // single number here either: the totals are the real farm's.
  const hiddenDemoProjectId = await getHiddenDemoProjectId();
  const allProjects = withoutHiddenDemo(await getProjects(organizationId), hiddenDemoProjectId);
  const projects = allProjects.filter(
    (project) => project.sector === 'LIVESTOCK' && isSectorEnabled(project.sector),
  );
  const perProject = await Promise.all(projects.map((project) => loadProject(project.id)));

  // One flat row set: each row keeps its own project_id, which is what the
  // builder uses to label the row and to keep its currency.
  const flat = <T,>(pick: (slice: PerProject) => readonly T[]): T[] =>
    perProject.flatMap((slice) => [...pick(slice)]);

  return {
    projects,
    cohorts: flat((slice) => slice.cohorts),
    rollforward: flat((slice) => slice.rollforward),
    quantityEvents: flat((slice) => slice.quantityEvents),
    weightEvents: flat((slice) => slice.weightEvents),
    movements: flat((slice) => slice.movements),
    feedIssues: flat((slice) => slice.feedIssues),
    fcr: flat((slice) => slice.fcr),
    costAttributions: flat((slice) => slice.costAttributions),
    results: flat((slice) => slice.results),
    sales: flat((slice) => slice.sales),
  };
}
