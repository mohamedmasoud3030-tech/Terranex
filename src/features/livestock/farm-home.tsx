import Link from 'next/link';
import { getActiveOrganization } from '@/features/organizations/context';
import { Banner, EmptyState, PageHeader, Section, Stat, StatGrid } from '@/shared/ui';
import { loadLivestockDashboardInput } from './dashboard-queries';
import type { DashboardInput } from './dashboard';
import { buildLivestockDashboard, dayOf, type LivestockDashboard } from './dashboard';
import { FARM_ACTIONS, farmActionHref, farmToday } from './farm-today';
import { inventoryAlerts, type InventoryAlert } from './inventory';
import { getInventoryItems } from './inventory-queries';
import { FirstRunCard } from './first-run-card';
import { DemoShowcaseCard } from './demo-showcase-card';
import { isDemoProjectReference } from './demo-showcase';
import { getFirstRunCounts } from './animals-queries';
import { newCommandNonce } from './idempotency';

/**
 * Farm home (livestock edition): today's numbers and the three buttons a
 * farm records every day. It sits at the top of the farm screen; the farm
 * summary renders directly below it, on the same page.
 */
export async function FarmHome({
  data,
}: {
  /** Passed by the farm screen so the read models are loaded once per request. */
  data?: { orgName: string; input: DashboardInput };
} = {}) {
  let orgName = data?.orgName;
  let input = data?.input;
  if (!input) {
    const { organization: org } = await getActiveOrganization();
    if (!org) {
      return (
        <EmptyState
          title="لنبدأ بإنشاء منظمتك"
          description="المنظمة هي الحساب الذي تُسجَّل فيه مزرعتك."
          action={<Link className="button" href="/onboarding">إنشاء منظمة</Link>}
        />
      );
    }
    orgName = org.name;
    input = await loadLivestockDashboardInput(org.id);
  }
  const project = input.projects.at(0);
  if (!project) {
    return (
      <section className="stack-lg">
        <PageHeader eyebrow={orgName} title="مزرعتك اليوم" description="لا يوجد مشروع مزرعة بعد." />
        <EmptyState
          title="ابدأ بإضافة مزرعتك"
          description="أضف مشروع المزرعة مرة واحدة، وبعدها تسجّل البيع والولادة والنفوق بضغطة."
          action={<Link className="button" href="/intake">إضافة المزرعة</Link>}
        />
        <DemoShowcaseCard mode="fill" organizationId={org.id} nonce={newCommandNonce()} />
      </section>
    );
  }
  const today = dayOf(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const dashboard = buildLivestockDashboard(input, { from: today, to: today });
  const numbers = farmToday(dashboard, today);
  let stockAlerts: InventoryAlert[] = [];
  let stockUnreadable = false;
  try {
    stockAlerts = inventoryAlerts(await getInventoryItems(project.id)).slice(0, 3);
  } catch {
    stockUnreadable = true;
  }
  const firstRun = await getFirstRunCounts(project.id)
    .catch(() => ({ animals: 0, bookings: 0, slaughter: 0, delivered: 0 }));
  const isDemo = isDemoProjectReference(project.internal_reference);
  return (
    <section className="stack-lg farm-home">
      <PageHeader
        eyebrow={orgName}
        title="مزرعتك اليوم"
        description={input.projects.length > 1 ? `الأزرار تفتح مشروع «${project.name}». باقي المشاريع من «المشاريع».` : project.name}
      />
      <FirstRunCard projectId={project.id} counts={firstRun} hasBatch={input.cohorts.length > 0} />
      {isDemo ? <DemoShowcaseCard mode="clear" organizationId={org.id} projectId={project.id} nonce={newCommandNonce()} /> : null}
      <StatGrid label="أرقام اليوم">
        <Stat label="عدد الرؤوس الآن" value={numbers.headsNow} />
        <Stat label="مبيعات اليوم" value={numbers.salesToday} />
        <Stat label="ولادات اليوم" value={numbers.birthsToday} tone={numbers.birthsToday > 0 ? 'positive' : 'neutral'} />
        <Stat label="نفوق اليوم" value={numbers.deathsToday} tone={numbers.deathsToday > 0 ? 'negative' : 'neutral'} />
        <Stat label="ذبح اليوم" value={numbers.slaughterToday} href={`/projects/${project.id}/livestock/animals#slaughter`} />
      </StatGrid>
      {stockAlerts.map((alert) => <Banner key={alert.itemId} tone={alert.tone === 'danger' ? 'danger' : 'warning'} role="alert">
        <Link href={`/projects/${project.id}/livestock/inventory`}>{alert.message}</Link>
      </Banner>)}
      {stockUnreadable ? <Banner tone="warning" role="note">تعذّر قراءة تنبيهات المخزون الآن. افتح شاشة المخزون للتأكد.</Banner> : null}
      <Section title="سجّل الآن" description="اضغط على ما حدث اليوم." className="farm-actions-block">
        <div className="farm-actions" role="group" aria-label="التسجيل اليومي">
          {FARM_ACTIONS.map((action) => (
            <Link key={action.id} className={`farm-action farm-action-${action.id}`} href={farmActionHref(project.id, action)}>
              <strong>{action.label}</strong>
              <span>{action.hint}</span>
            </Link>
          ))}
        </div>
        <p className="farm-more-link">
          <Link className="button secondary" href={`/projects/${project.id}/livestock/animals#bookings`}>حجوزات الذبح</Link>
          {' '}
          <Link className="button secondary" href={`/projects/${project.id}/livestock/animals#register`}>سجل الحيوانات</Link>
          {' '}
          <Link className="button secondary" href={`/projects/${project.id}/livestock/inventory`}>مخزون الأعلاف</Link>
          {' '}
          <Link className="button secondary" href={`/projects/${project.id}/livestock/inventory/issue`}>صرف علف</Link>
        </p>
      </Section>
    </section>
  );
}
