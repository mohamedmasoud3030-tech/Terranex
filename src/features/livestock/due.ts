/**
 * Pure helpers for the livestock health due register.
 *
 * The database view already decides a status from recorded dates and closures;
 * this module only counts, sorts and phrases those facts for the interface. It
 * never derives a due date and never invents a protocol interval.
 */
export type DueStatus = 'OVERDUE' | 'DUE_TODAY' | 'UPCOMING' | 'COMPLETED' | 'CANCELED';

export type DueLike = {
  cohort_id?: string;
  cohort_reference?: string;
  due_status: string;
  due_on: string;
};

export type DueSummary = {
  total: number;
  overdue: number;
  dueToday: number;
  upcoming: number;
  completed: number;
  canceled: number;
  nextDueOn: string | null;
};

const OPEN_STATUSES: ReadonlyArray<string> = ['OVERDUE', 'DUE_TODAY', 'UPCOMING'];

export function isOpenDue(status: string): boolean {
  return OPEN_STATUSES.includes(status);
}

export function summarizeDueItems(items: readonly DueLike[]): DueSummary {
  const summary: DueSummary = {
    total: items.length,
    overdue: 0,
    dueToday: 0,
    upcoming: 0,
    completed: 0,
    canceled: 0,
    nextDueOn: null,
  };
  for (const item of items) {
    if (item.due_status === 'OVERDUE') summary.overdue += 1;
    else if (item.due_status === 'DUE_TODAY') summary.dueToday += 1;
    else if (item.due_status === 'UPCOMING') summary.upcoming += 1;
    else if (item.due_status === 'COMPLETED') summary.completed += 1;
    else if (item.due_status === 'CANCELED') summary.canceled += 1;
    if (isOpenDue(item.due_status) && (summary.nextDueOn === null || item.due_on < summary.nextDueOn)) {
      summary.nextDueOn = item.due_on;
    }
  }
  return summary;
}

export function dueAlertText(summary: DueSummary): string | null {
  const parts: string[] = [];
  if (summary.overdue > 0) parts.push(`${summary.overdue} موعد متأخر`);
  if (summary.dueToday > 0) parts.push(`${summary.dueToday} مستحق اليوم`);
  return parts.length === 0 ? null : parts.join(' · ');
}

/** Arabic day-unit agreement for "overdue by N days" / "due in N days". */
export function dueDaysLabel(days: number): string {
  const n = Math.abs(days);
  if (n === 1) return 'يوم';
  if (n === 2) return 'يومين';
  if (n >= 3 && n <= 10) return `${n} أيام`;
  return `${n} يومًا`;
}

export function dueStatusTone(status: string): 'danger' | 'warning' | 'success' | 'neutral' {
  if (status === 'OVERDUE') return 'danger';
  if (status === 'DUE_TODAY') return 'warning';
  if (status === 'COMPLETED') return 'success';
  return 'neutral';
}

/** Open items first, soonest due date first; closed items keep their place after. */
export function sortDueItems<T extends DueLike>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const aOpen = isOpenDue(a.due_status) ? 0 : 1;
    const bOpen = isOpenDue(b.due_status) ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return a.due_on < b.due_on ? -1 : a.due_on > b.due_on ? 1 : 0;
  });
}

/** Overdue counts per Cohort, for the batch list badge. */
export function overdueByCohort(items: readonly DueLike[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.due_status !== 'OVERDUE' || !item.cohort_id) continue;
    counts.set(item.cohort_id, (counts.get(item.cohort_id) ?? 0) + 1);
  }
  return counts;
}
