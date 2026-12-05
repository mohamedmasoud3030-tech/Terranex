/**
 * First run for a new farm: the three things that produce the first animal,
 * the first booking and the first slaughter.
 *
 * Pure data and derivation only. Every step points at the screen that already
 * owns its command, so the guide never invents a second write path; it only
 * says what is still missing and where to do it.
 */

export type FirstRunStepId = 'animal' | 'booking' | 'slaughter' | 'deliver';

export type FirstRunCounts = Readonly<{
  animals: number;
  bookings: number;
  slaughter: number;
  /** Bookings already handed to the customer — the step that ends at the money. */
  delivered: number;
}>;

export type FirstRunStep = Readonly<{
  id: FirstRunStepId;
  number: number;
  title: string;
  hint: string;
  /** Anchor on the animals screen where the command lives. */
  anchor: 'register' | 'bookings' | 'slaughter';
  done: boolean;
}>;

type StepDefinition = Readonly<{
  id: FirstRunStepId;
  title: string;
  hint: string;
  anchor: FirstRunStep['anchor'];
}>;

/**
 * Plain words on purpose: no accounting terms, no internal codes. The owner
 * reads this on a phone in the barn, not in an office.
 */
export const FIRST_RUN_DEFINITIONS: ReadonlyArray<StepDefinition> = [
  {
    id: 'animal',
    title: 'سجّل أول حيوان',
    hint: 'اكتب الرقم اللي على ودن الحيوان.',
    anchor: 'register',
  },
  {
    id: 'booking',
    title: 'سجّل أول حجز',
    hint: 'اسم العميل والجزء اللي حجزه: ربع أو نص أو كامل.',
    anchor: 'bookings',
  },
  {
    id: 'slaughter',
    title: 'سجّل أول ذبح',
    hint: 'الذبح بيوزّع الحجوزات على نصيب كل عميل.',
    anchor: 'slaughter',
  },
  {
    id: 'deliver',
    title: 'سلّم الحجز',
    hint: 'لما العميل ياخد نصيبه، سجّل التسليم ويتحسب المتبقي عليه.',
    anchor: 'bookings',
  },
];

export const FIRST_RUN_TITLE = 'الخطوات الأولى';
export const FIRST_RUN_SUBTITLE = '4 خطوات: أول حيوان، أول حجز، أول ذبح، وتسليم العميل.';

const DONE: Record<FirstRunStepId, (counts: FirstRunCounts) => boolean> = {
  animal: (counts) => counts.animals > 0,
  booking: (counts) => counts.bookings > 0,
  slaughter: (counts) => counts.slaughter > 0,
  deliver: (counts) => counts.delivered > 0,
};

/** The three steps in order, each marked done from what the farm already has. */
export function firstRunSteps(counts: FirstRunCounts): FirstRunStep[] {
  return FIRST_RUN_DEFINITIONS.map((definition, index) => ({
    ...definition,
    number: index + 1,
    done: DONE[definition.id](counts),
  }));
}

export type FirstRunProgress = Readonly<{
  steps: FirstRunStep[];
  done: number;
  total: number;
  /** The first step still missing, or null when the three are done. */
  next: FirstRunStep | null;
  complete: boolean;
}>;

export function firstRunProgress(counts: FirstRunCounts): FirstRunProgress {
  const steps = firstRunSteps(counts);
  const done = steps.filter((step) => step.done).length;
  return {
    steps,
    done,
    total: steps.length,
    next: steps.find((step) => !step.done) ?? null,
    complete: done === steps.length,
  };
}

/** Where a step is done: the animals screen, at the section that owns the form. */
export function firstRunHref(projectId: string, anchor: FirstRunStep['anchor']): string {
  return `/projects/${projectId}/livestock/animals#${anchor}`;
}

/** "1 من 3" — same Latin digits the farm counters use. */
export function firstRunProgressLabel(progress: FirstRunProgress): string {
  return `${progress.done} من ${progress.total}`;
}
