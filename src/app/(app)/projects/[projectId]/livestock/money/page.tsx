import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Section } from '@/shared/ui';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';

/**
 * الفلوس tab. The farm's money lives in one place: this page is the door to
 * every money screen, and each screen keeps its own numbers. Nothing here
 * repeats a figure that another screen already shows.
 */
const MONEY_GROUPS: ReadonlyArray<{
  id: string;
  title: string;
  description: string;
  links: ReadonlyArray<{ href: (p: string) => string; label: string; description: string }>;
}> = [
  {
    id: 'day-to-day',
    title: 'فلوس المزرعة',
    description: 'اللي دفعته واللي دخل واللي قُفل.',
    links: [
      { href: (p) => `/projects/${p}/costs`, label: 'التكاليف والخزنة', description: 'مصاريف الدفعة ورصيد الخزنة' },
      { href: (p) => `/projects/${p}/revenue`, label: 'الإيراد والبيع', description: 'المبيعات واللي اتحصّل منها' },
      { href: (p) => `/projects/${p}/close`, label: 'الإغلاق المالي', description: 'قفل الفترة ومراجعة التصحيحات' },
    ],
  },
  {
    id: 'partners',
    title: 'الشراكات ورأس المال',
    description: 'مين شارك وبكم، ونص الاتفاق.',
    links: [
      { href: (p) => `/projects/${p}/funding`, label: 'رأس المال', description: 'الوعود والمدفوع من كل مشارك' },
      { href: (p) => `/projects/${p}/investors`, label: 'شفافية المشاركين', description: 'المشاركون ونص الاتفاق' },
    ],
  },
  {
    id: 'control',
    title: 'المراجعة والرقابة',
    description: 'أدوات بتتفتح لما تحتاجها مش كل يوم.',
    links: [
      { href: (p) => `/projects/${p}/budget`, label: 'الموازنة', description: 'خطة الصرف والمنصرف منها' },
      { href: (p) => `/projects/${p}/procurement`, label: 'المشتريات', description: 'الموردين والطلبات والاستلام' },
      { href: (p) => `/projects/${p}/integrity`, label: 'مركز النزاهة', description: 'تنبيهات أي خلل في الأرقام' },
      { href: (p) => `/projects/${p}/governance`, label: 'المخاطر والقرارات', description: 'المخاطر وسجل القرارات' },
      { href: (p) => `/projects/${p}/controls`, label: 'الرقابة والجاهزية', description: 'فحوص جاهزية البيانات' },
      { href: (p) => `/projects/${p}/pilot`, label: 'الاستيراد والمراجعة', description: 'إدخال أرصدة سابقة ومطابقتها' },
    ],
  },
];

export default async function LivestockMoneyPage({ params }: Readonly<{
  params: Promise<{ projectId: string }>;
}>) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const membership = await getCurrentMembership(project.organization_id);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة فلوس المزرعة." />;
  }

  return <section className="stack">
    <WorkspaceChrome projectId={projectId} active="livestock-money" sector="LIVESTOCK"
      title="فلوس المزرعة" subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    {MONEY_GROUPS.map((group) => (
      <Section key={group.id} id={group.id} title={group.title} description={group.description}>
        <ul className="stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {group.links.map((link) => (
            <li key={link.label}>
              <Link href={link.href(projectId)} className="workspace-nav-item">
                <strong>{link.label}</strong>
                <span>{link.description}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    ))}
  </section>;
}
