import Link from 'next/link';
import {
  FIRST_RUN_SUBTITLE,
  FIRST_RUN_TITLE,
  firstRunHref,
  firstRunProgress,
  firstRunProgressLabel,
  type FirstRunCounts,
} from './first-run';

/**
 * The first-run card: what is still missing before this farm has produced its
 * first animal, first booking and first slaughter.
 *
 * Server-rendered and read-only — it never writes and never duplicates a
 * command. Each row links to the screen that owns the form. It disappears
 * once the three are done, so a working farm never carries onboarding chrome.
 */
export function FirstRunCard({
  projectId,
  counts,
  hasBatch,
}: Readonly<{ projectId: string; counts: FirstRunCounts; hasBatch: boolean }>) {
  const progress = firstRunProgress(counts);
  if (progress.complete) return null;

  return (
    <section className="card stack first-run" aria-labelledby="first-run-title">
      <div className="first-run-head">
        <div>
          <h2 id="first-run-title">{FIRST_RUN_TITLE}</h2>
          <p className="muted">{FIRST_RUN_SUBTITLE}</p>
        </div>
        <span className="first-run-progress">{firstRunProgressLabel(progress)}</span>
      </div>

      {hasBatch ? null : (
        <p className="first-run-prereq">
          محتاج الأول تسجّل المزرعة والدفعة.{' '}
          <Link href={`/setup?project=${projectId}`}>افتح الخطوات الأولى</Link>
        </p>
      )}

      <ol className="first-run-steps">
        {progress.steps.map((step) => {
          const isNext = progress.next?.id === step.id;
          return (
            <li
              key={step.id}
              className={`first-run-step${step.done ? ' is-done' : ''}${isNext ? ' is-next' : ''}`}
            >
              <span className="first-run-num" aria-hidden="true">{step.done ? '✓' : step.number}</span>
              <div className="first-run-body">
                <strong>{step.title}</strong>
                <p className="muted">{step.hint}</p>
              </div>
              <Link
                className={`button${step.done ? ' ghost' : ''}`}
                href={firstRunHref(projectId, step.anchor)}
                aria-label={`${step.done ? 'افتح' : 'سجّل'}: ${step.title}`}
              >
                {step.done ? 'افتح' : 'سجّل'}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
