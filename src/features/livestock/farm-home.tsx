import Link from 'next/link';
import { getActiveOrganization } from '@/features/organizations/context';
import { EmptyState, PageHeader, Section, Stat, StatGrid } from '@/shared/ui';
import { loadLivestockDashboardInput } from './dashboard-queries';
import { buildLivestockDashboard, dayOf } from './dashboard';
import { FARM_ACTIONS, farmActionHref, farmToday } from './farm-today';

/**
 * Farm home (livestock edition): today's numbers and the three buttons a
 * farm records every day. Everything else lives one tap away under "المزيد".
 */
export async function FarmHome() {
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
  const input = await loadLivestockDashboardInput(org.id);
  const project = input.projects.at(0);
  if (!project) {
    return (
      <section className="stack-lg">
        <PageHeader eyebrow={org.name} title="مزرعتك اليوم" description="لا يوجد مشروع مزرعة بعد." />
        <EmptyState
          title="ابدأ بإضافة مزرعتك"
          description="أضف مشروع المزرعة مرة واحدة، وبعدها تسجّل البيع والولادة والنفوق بضغطة."
          action={<Link className="button" href="/intake">إضافة المزرعة</Link>}
        />
      </section>
    );
  }
  const today = dayOf(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const dashboard = buildLivestockDashboard(input, { from: today, to: today });
  const numbers = farmToday(dashboard, today);
  return (
    <section className="stack-lg farm-home">
      <PageHeader
        eyebrow={org.name}
        title="مزرعتك اليوم"
        description={input.projects.length > 1 ? `الأزرار تفتح مشروع «${project.name}». باقي المشاريع من «المشاريع».` : project.name}
      />
      <StatGrid label="أرقام اليوم">
        <Stat label="عدد الرؤوس الآن" value={numbers.headsNow} />
        <Stat label="مبيعات اليوم" value={numbers.salesToday} />
        <Stat label="ولادات اليوم" value={numbers.birthsToday} tone={numbers.birthsToday > 0 ? 'positive' : 'neutral'} />
        <Stat label="نفوق اليوم" value={numbers.deathsToday} tone={numbers.deathsToday > 0 ? 'negative' : 'neutral'} />
      </StatGrid>
      <Section title="سجّل الآن" description="اضغط على ما حدث اليوم.">
        <div className="farm-actions" role="group" aria-label="التسجيل اليومي">
          {FARM_ACTIONS.map((action) => (
            <Link key={action.id} className={`farm-action farm-action-${action.id}`} href={farmActionHref(project.id, action)}>
              <strong>{action.label}</strong>
              <span>{action.hint}</span>
            </Link>
          ))}
        </div>
      </Section>
      <p className="muted">
        <Link href="/livestock">لوحة المزرعة بالتفصيل</Link>
      </p>
    </section>
  );
}
