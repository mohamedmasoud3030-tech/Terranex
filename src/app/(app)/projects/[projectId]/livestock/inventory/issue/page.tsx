import { notFound } from 'next/navigation';
import Link from 'next/link';
import { Banner, Section } from '@/shared/ui';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { newCommandNonce } from '@/features/livestock/idempotency';
import { getLivestockCohorts, getLivestockQuantityRollforward } from '@/features/livestock/queries';
import { getAnimalRegister } from '@/features/livestock/animals-queries';
import { getInventoryItems } from '@/features/livestock/inventory-queries';
import { inventoryAlerts } from '@/features/livestock/inventory';
import { QuickIssueForm } from '../forms';

export const dynamic = 'force-dynamic';

export default async function LivestockQuickIssuePage({ params, searchParams }: Readonly<{
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ item?: string }>;
}>) {
  const { projectId } = await params;
  const { item } = await searchParams;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const [membership, items, cohorts, rollforward, register] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getInventoryItems(projectId),
    getLivestockCohorts(projectId),
    getLivestockQuantityRollforward(projectId),
    getAnimalRegister(projectId),
  ]);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بصرف الأعلاف والأدوية." />;
  }
  const quantity = new Map(rollforward.map((row) => [row.cohort_id, row.current_quantity]));
  const cohortOptions = cohorts
    .filter((cohort) => cohort.lifecycle_state === 'ACTIVE' && cohort.is_operational_as_of_now && (quantity.get(cohort.id) ?? 0) > 0)
    .map((cohort) => ({
      id: cohort.id, reference: cohort.cohort_reference, species: cohort.species, heads: quantity.get(cohort.id) ?? 0,
    }));
  const animalOptions = register
    .filter((row) => row.status === 'ACTIVE')
    .map((row) => ({ id: row.animal_id, cohortId: row.cohort_id, number: row.owner_number }));
  const itemOptions = items.map((row) => ({ id: row.item_id, name: row.name, unit: row.unit, balance: row.balance }));
  const defaultItemId = items.some((row) => row.item_id === item) ? item : undefined;
  const alerts = inventoryAlerts(items).slice(0, 3);
  const context = {
    organizationId: project.organization_id,
    projectId,
    openedAt: new Date().toISOString(),
  };

  return <section className="stack animals-page inventory-page">
    <WorkspaceChrome projectId={projectId} active="livestock-animals" sector="LIVESTOCK"
      title="صرف سريع" subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    {alerts.map((alert) => <Banner key={alert.itemId} tone={alert.tone === 'danger' ? 'danger' : 'warning'} role="alert">
      {alert.message}
    </Banner>)}
    <Section id="issue" title="اصرف من المخزون" description="اختار الصنف والدفعة واكتب الكمية.">
      <QuickIssueForm {...context} commandNonce={newCommandNonce()} items={itemOptions} cohorts={cohortOptions}
        animals={animalOptions} defaultItemId={defaultItemId} />
    </Section>
    <p><Link className="button secondary" href={`/projects/${projectId}/livestock/inventory`}>رجوع للمخزون</Link></p>
  </section>;
}
