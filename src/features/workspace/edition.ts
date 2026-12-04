/**
 * Product edition. One codebase, two editions, chosen at build time by
 * NEXT_PUBLIC_EDITION. Unset or any other value means the full product.
 * `livestock` limits the product to the livestock sector: the other sectors
 * are hidden from creation, lists and project pages. No data is touched.
 */
export type EditionSector = 'REAL_ESTATE' | 'AGRICULTURE' | 'LIVESTOCK';

const ALL: ReadonlyArray<EditionSector> = ['REAL_ESTATE', 'AGRICULTURE', 'LIVESTOCK'];

export function enabledSectors(edition: string | undefined = process.env.NEXT_PUBLIC_EDITION): ReadonlyArray<EditionSector> {
  return edition === 'livestock' ? ['LIVESTOCK'] : ALL;
}

export function isSectorEnabled(sector: string, edition?: string): boolean {
  return (enabledSectors(edition) as ReadonlyArray<string>).includes(sector);
}

export function isLivestockEdition(edition: string | undefined = process.env.NEXT_PUBLIC_EDITION): boolean {
  return edition === 'livestock';
}

/** Projects whose sector the current edition shows. Full product: all of them. */
export function projectsInEdition<T extends { sector: string }>(
  projects: ReadonlyArray<T>,
  edition: string | undefined = process.env.NEXT_PUBLIC_EDITION,
): T[] {
  return projects.filter((project) => isSectorEnabled(project.sector, edition));
}

/**
 * Rows of an organization-wide read model, kept only when they belong to a
 * project the edition shows. Rows with no project (organization level) stay.
 * Full product: rows come back untouched.
 */
export function rowsInEdition<R extends { project_id?: string | null }>(
  rows: ReadonlyArray<R>,
  allProjects: ReadonlyArray<{ id: string; sector: string }>,
  edition: string | undefined = process.env.NEXT_PUBLIC_EDITION,
): R[] {
  if (!isLivestockEdition(edition)) return [...rows];
  const visible = new Set(projectsInEdition(allProjects, edition).map((project) => project.id));
  return rows.filter((row) => row.project_id == null || visible.has(row.project_id));
}

/**
 * Narrows the owner pages' org-wide rows to the projects visible in the
 * active edition, and reports whether anything was hidden.
 */
export function scopeOwnerData<
  P extends { id: string; sector: string },
  O extends { project_id?: string | null },
  S extends { project_id?: string | null },
  C extends { project_id?: string | null },
>(
  allProjects: ReadonlyArray<P>,
  rows: { overdue: ReadonlyArray<O>; suggestions: ReadonlyArray<S>; cashPositions: ReadonlyArray<C> },
) {
  const projects = projectsInEdition(allProjects);
  return {
    projects,
    overdue: rowsInEdition(rows.overdue, allProjects),
    suggestions: rowsInEdition(rows.suggestions, allProjects),
    cashPositions: rowsInEdition(rows.cashPositions, allProjects),
    hiddenSectorProjects: projects.length !== allProjects.length,
  };
}
