'use client';

import { useActionState } from 'react';
import { clearDemoShowcase, fillDemoShowcase } from './demo-actions';
import { DEMO_COPY, type DemoState } from './demo-showcase';

const initial: DemoState = {};

/**
 * The demo showcase card.
 *
 * `fill` sits on an empty farm and creates the sample farm; `clear` sits on
 * the demo farm itself and takes it off the screens. Both go through the
 * server actions, which use the same commands as the manual screens.
 */
export function DemoShowcaseCard({
  mode,
  organizationId,
  projectId,
  nonce,
}: Readonly<{ mode: 'fill' | 'clear'; organizationId: string; projectId?: string; nonce: string }>) {
  const [state, action, pending] = useActionState(
    mode === 'fill' ? fillDemoShowcase : clearDemoShowcase,
    initial,
  );
  const fill = mode === 'fill';
  return (
    <section className={`card stack demo-card demo-card-${mode}`} aria-labelledby={`demo-title-${mode}`}>
      <div>
        <h2 id={`demo-title-${mode}`}>{fill ? DEMO_COPY.fillTitle : DEMO_COPY.clearTitle}</h2>
        <p className="muted">{fill ? DEMO_COPY.fillBody : DEMO_COPY.clearBody}</p>
      </div>
      <form action={action} className="stack">
        <input type="hidden" name="organizationId" value={organizationId} />
        {projectId ? <input type="hidden" name="projectId" value={projectId} /> : null}
        <input type="hidden" name="nonce" value={nonce} />
        {state.error ? <p className="error" role="alert">{state.error}</p> : null}
        {!state.error && state.message ? <output className="status">{state.message}</output> : null}
        <button type="submit" className={fill ? 'button' : 'button secondary'} disabled={pending}>
          {pending ? 'جارٍ التنفيذ…' : fill ? DEMO_COPY.fillButton : DEMO_COPY.clearButton}
        </button>
      </form>
    </section>
  );
}
