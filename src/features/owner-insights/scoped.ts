import { getProjects } from '@/features/projects/queries';
import { scopeOwnerData } from '@/features/workspace/edition';
import {
  getOwnerBankSuggestions,
  getOwnerCashPositions,
  getOwnerOverdueObligations,
  getOwnerWeeklyCash,
} from './queries';

/** Loads the owner pages' data and narrows it to the active edition. */
export async function loadOwnerScopedData(organizationId: string) {
  const [weeklyCash, overdue, suggestions, cashPositions, allProjects] = await Promise.all([
    getOwnerWeeklyCash(organizationId),
    getOwnerOverdueObligations(organizationId),
    getOwnerBankSuggestions(organizationId),
    getOwnerCashPositions(organizationId),
    getProjects(organizationId),
  ]);
  return {
    weeklyCash,
    ...scopeOwnerData(allProjects, { overdue, suggestions, cashPositions }),
  };
}
