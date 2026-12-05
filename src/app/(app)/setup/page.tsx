import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getActiveOrganization } from '@/features/organizations/context';
import { getProject } from '@/features/projects/queries';
import { isLivestockEdition } from '@/features/workspace/edition';
import { newCommandNonce } from '@/shared/idempotency';
import { getLivestockCohorts } from '@/features/livestock/queries';
import { guidedStep } from '@/features/livestock/guided-setup';
import { BatchStep, FarmStep, SaleStep } from './guided-forms';

export const dynamic = 'force-dynamic';

const STEPS = [
  { id: 'farm', title: 'المزرعة', plain: 'اسم مزرعتك' },
  { id: 'batch', title: 'أول دفعة', plain: 'النوع والعدد' },
  { id: 'sale', title: 'أول بيع', plain: 'المشتري والسعر' },
] as const;

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Guided first run for the livestock edition: farm, first batch, first sale.
 * The step is read from what already exists, so refreshing or coming back
 * later always lands on the right screen. Other editions keep the full flow.
 */
export default async function GuidedSetup({
  searchParams,
}: Readonly<{ searchParams: Promise<{ project?: string; cohort?: string }> }>) {
  if (!isLivestockEdition()) redirect('/onboarding');
  const params = await searchParams;
  const { organization } = await getActiveOrganization();

  const projectId = params.project && UUID.test(params.project) ? params.project : null;
  const project = organization && projectId ? await getProject(projectId).catch(() => null) : null;
  const validProject = project && project.organization_id === organization?.id ? project : null;

  const cohortId = validProject && params.cohort && UUID.test(params.cohort) ? params.cohort : null;
  let headcount: number | null = null;
  if (cohortId) {
    const cohorts = await getLivestockCohorts(validProject!.id).catch(() => []);
    headcount = cohorts.find((cohort) => cohort.id === cohortId)?.opening_headcount ?? null;
  }

  const step = guidedStep({
    hasProject: Boolean(validProject),
    hasCohort: Boolean(cohortId),
    hasSale: false,
  });
  const current = step === 'farm' ? 1 : step === 'batch' ? 2 : 3;
  const nonce = newCommandNonce();

  return (
    <section className="card stack shell-form">
      <nav className="journey-steps" aria-label="خطوات البدء">
        {STEPS.map((item, index) => {
          const position = index + 1;
          const state = position < current ? 'done' : position === current ? 'current' : 'todo';
          return (
            <div
              key={item.id}
              className={`journey-step journey-step-${state}`}
              aria-current={position === current ? 'step' : undefined}
            >
              <span className="journey-step-num" aria-hidden="true">{position < current ? '✓' : position}</span>
              <div className="journey-step-body">
                <strong>{item.title}</strong>
                <p className="muted">{item.plain}</p>
              </div>
            </div>
          );
        })}
      </nav>
      {step === 'farm' && (
        <>
          <div>
            <h1>أهلًا بيك في تيرانكس</h1>
            <p className="muted">3 خطوات بس: مزرعتك، أول دفعة، أول بيع.</p>
          </div>
          <FarmStep nonce={nonce} />
        </>
      )}
      {step === 'batch' && validProject && organization && (
        <>
          <div>
            <h1>أول دفعة</h1>
            <p className="muted">{validProject.name}: اختار النوع واكتب العدد.</p>
          </div>
          <BatchStep nonce={nonce} organizationId={organization.id} projectId={validProject.id} />
        </>
      )}
      {step === 'sale' && validProject && organization && cohortId && (
        <>
          <div>
            <h1>أول بيع</h1>
            <p className="muted">اكتب بيعة واحدة وهنرتب الباقي. تقدر تسيبها وترجع لها بعدين.</p>
          </div>
          <SaleStep
            nonce={nonce}
            organizationId={organization.id}
            projectId={validProject.id}
            cohortId={cohortId}
            headcount={headcount}
          />
          <Link className="muted" href="/">أكمل بعدين</Link>
        </>
      )}
    </section>
  );
}
