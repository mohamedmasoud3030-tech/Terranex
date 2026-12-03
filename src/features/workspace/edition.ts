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
