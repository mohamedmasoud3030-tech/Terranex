import { dayOf, type LivestockDashboard } from './dashboard';

/**
 * The farm owner's first screen: four counts for today and where the three
 * daily buttons go. Pure: it reads a dashboard that was already built for the
 * range today..today and states nothing the dashboard does not.
 */
export type FarmToday = {
  readonly headsNow: number;
  readonly birthsToday: number;
  readonly deathsToday: number;
  readonly slaughterToday: number;
  readonly salesToday: number;
};

export function farmToday(
  dashboard: Pick<LivestockDashboard, 'headsNow' | 'periodBirthsHeads' | 'periodMortalityHeads' | 'periodSlaughterHeads' | 'activity'>,
  today: string,
): FarmToday {
  return {
    headsNow: dashboard.headsNow,
    birthsToday: dashboard.periodBirthsHeads,
    deathsToday: dashboard.periodMortalityHeads,
    slaughterToday: dashboard.periodSlaughterHeads,
    salesToday: dashboard.activity.filter((item) => item.kind === 'SALE' && dayOf(item.at) === today).length,
  };
}

export type FarmAction = { readonly id: 'sale' | 'birth' | 'death' | 'slaughter'; readonly label: string; readonly hint: string; readonly anchor: string; readonly path?: string };

/** The four things a farm records every day. Anchors are real sections of the project page (slaughter lives on the animals page). */
export const FARM_ACTIONS: ReadonlyArray<FarmAction> = [
  { id: 'sale', label: 'بيع', hint: 'سجّل بيع رؤوس', anchor: '#sales' },
  { id: 'birth', label: 'ولادة', hint: 'سجّل مولودًا جديدًا', anchor: '#births' },
  { id: 'death', label: 'نفوق', hint: 'سجّل رأسًا نفق', anchor: '#deaths' },
  { id: 'slaughter', label: 'ذبح', hint: 'سجّل ذبح رؤوس', anchor: '#slaughter', path: '/livestock/animals' },
];

export function farmActionHref(projectId: string, action: FarmAction): string {
  return `/projects/${projectId}${action.path ?? '/livestock'}${action.anchor}`;
}
