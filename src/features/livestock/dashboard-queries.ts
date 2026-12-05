// Loads every read model the farm dashboard needs, for every LIVESTOCK
// project in one organization.
//
// One read per view, not one per project: each read is scoped to the
// organization *and* to the ids of its own livestock projects, so a project
// from another organization cannot appear even if an id were wrong, and row
// level security stays in force underneath. Nothing is written here, and no
// figure is computed here — see `./dashboard`.

import { getProjects } from '@/features/projects/queries';
import { getHiddenDemoProjectId } from './demo-visibility';
import { withoutHiddenDemo } from './demo-showcase';
import { isSectorEnabled } from '@/features/workspace/edition';
import {
  getLivestockCohortResultsForProjects,
  getLivestockCohortsForProjects,
  getLivestockCostAttributionsForProjects,
  getLivestockMovementsForProjects,
  getLivestockQuantityEventsForProjects,
  getLivestockQuantityRollforwardForProjects,
  getLivestockSalesForProjects,
  getLivestockWeightEventsForProjects,
} from './queries';
import { getFcrMetricsForProjects, getFeedIssuesForProjects } from './operations-queries';
import type { DashboardInput } from './dashboard';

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
  if (projects.length === 0) {
    return {
      projects,
      cohorts: [],
      rollforward: [],
      quantityEvents: [],
      weightEvents: [],
      movements: [],
      feedIssues: [],
      fcr: [],
      costAttributions: [],
      results: [],
      sales: [],
    };
  }

  const projectIds = projects.map((project) => project.id);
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
    getLivestockCohortsForProjects(organizationId, projectIds),
    getLivestockQuantityRollforwardForProjects(organizationId, projectIds),
    getLivestockQuantityEventsForProjects(organizationId, projectIds),
    getLivestockWeightEventsForProjects(organizationId, projectIds),
    getLivestockMovementsForProjects(organizationId, projectIds),
    getFeedIssuesForProjects(organizationId, projectIds),
    getFcrMetricsForProjects(organizationId, projectIds),
    getLivestockCostAttributionsForProjects(organizationId, projectIds),
    getLivestockCohortResultsForProjects(organizationId, projectIds),
    getLivestockSalesForProjects(organizationId, projectIds),
  ]);

  // Each row keeps its own project_id, which is what the builder uses to
  // label the row and to keep its currency.
  return {
    projects,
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
