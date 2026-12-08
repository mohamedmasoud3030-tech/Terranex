import Link from 'next/link';
import { isFieldRole } from '@/features/roles';

/**
 * The coherent business-facing project workspace navigation.
 * Sector operations keep their own authoritative roots. Shared project
 * concerns are linked once for every sector. Investor-economics controls are
 * intentionally not navigation targets while BD-003/004/006/008 remain OPEN.
 */

export type WorkspaceSector = 'REAL_ESTATE' | 'AGRICULTURE' | 'LIVESTOCK';

export type WorkspaceSection =
  | 'overview'
  | 'capital'
  | 'property'
  | 'costs-cash'
  | 'revenue'
  | 'close'
  | 'statements'
  | 'opening'
  | 'controls'
  | 'budget'
  | 'integrity'
  | 'governance'
  | 'agriculture'
  | 'land-assets'
  | 'field-activities'
  | 'field-inputs'
  | 'harvest-inventory'
  | 'agriculture-sales'
  | 'agriculture-results'
  | 'livestock'
  | 'livestock-operations'
  | 'livestock-animals'
  | 'livestock-report'
  | 'livestock-bookings'
  | 'livestock-money'
  | 'livestock-batch-money'
  | 'livestock-cycle'
  | 'procurement';

type SectionDef = {
  id: WorkspaceSection;
  label: string;
  description: string;
  href: (projectId: string) => string;
};

const REAL_ESTATE_SECTIONS: ReadonlyArray<SectionDef> = [
  { id: 'overview', label: 'نظرة عامة', description: 'صورة المشروع اليوم: أمواله وأصوله وما يستحق الانتباه', href: (p) => `/projects/${p}/overview` },
  { id: 'capital', label: 'رأس المال', description: 'من وعد بمبلغ ومن دفع حتى الآن، دون حساب حصص أرباح', href: (p) => `/projects/${p}/funding` },
  { id: 'property', label: 'الأصول العقارية', description: 'عقارات المشروع: تسجيلها وتطويرها وحالة كل منها', href: (p) => `/projects/${p}/operations` },
  { id: 'costs-cash', label: 'التكاليف والخزنة', description: 'ما عليك من مصاريف، وما دفعته، ورصيدك النقدي', href: (p) => `/projects/${p}/costs` },
  { id: 'revenue', label: 'الإيراد والبيع', description: 'مبيعات المشروع وما قُبض منها ونتيجتها', href: (p) => `/projects/${p}/revenue` },
  { id: 'close', label: 'الإغلاق المالي', description: 'قفل حسابات كل فترة بشكل صحيح ومراجعة التصحيحات', href: (p) => `/projects/${p}/close` },
  { id: 'statements', label: 'شفافية المشاركين', description: 'من يشارك في المشروع ونص الاتفاق؛ حصص الأرباح لا تُعرض بعد', href: (p) => `/projects/${p}/investors` },
  { id: 'opening', label: 'الاستيراد والمراجعة', description: 'إدخال الأرصدة السابقة والتأكد أنها تطابق مصدرها', href: (p) => `/projects/${p}/pilot` },
  { id: 'controls', label: 'الرقابة والجاهزية', description: 'فحوص تؤكد أن بيانات المشروع سليمة وجاهزة للعمل الحقيقي', href: (p) => `/projects/${p}/controls` },
];

/**
 * The four tabs a working farm actually uses, in the order it uses them:
 * today, the animals, the customers' bookings, the money.
 */
const LIVESTOCK_SECTIONS: ReadonlyArray<SectionDef> = [
  { id: 'livestock', label: 'الرئيسية', description: 'النهاردة: الحجوزات المستنية، الذبح، وأرقام القطيع', href: (p) => `/projects/${p}/livestock` },
  { id: 'livestock-animals', label: 'الحيوانات', description: 'سجل الحيوانات بالأرقام، والعمليات اليومية، والذبح', href: (p) => `/projects/${p}/livestock/animals` },
  { id: 'livestock-bookings', label: 'الحجوزات', description: 'المستني، الناقص، الجاهز للتسليم، واللي اتسلّم', href: (p) => `/projects/${p}/livestock/bookings` },
  { id: 'livestock-money', label: 'الفلوس', description: 'رأس المال والتكاليف والإيراد والإغلاق والشراكات', href: (p) => `/projects/${p}/livestock/money` },
];



const PROCUREMENT_SECTION: SectionDef = {
  id: 'procurement',
  label: 'المشتريات',
  description: 'موردوك وما طلبته منهم وما وصل من طلباتك',
  href: (p) => `/projects/${p}/procurement`,
};

const FINANCE_CONTROL_SECTIONS: ReadonlyArray<SectionDef> = [
  { id: 'budget', label: 'الموازنة', description: 'خطتك للصرف وما استُهلك منها والمراجعات عليها', href: (p) => `/projects/${p}/budget` },
  { id: 'integrity', label: 'مركز النزاهة', description: 'تنبيهات تكشف أي خلل في الأرقام لتراجعه مبكرًا', href: (p) => `/projects/${p}/integrity` },
];

const GOVERNANCE_SECTION: SectionDef = {
  id: 'governance',
  label: 'المخاطر والقرارات',
  description: 'مخاطر المشروع وسجل قراراتك الموثقة',
  href: (p) => `/projects/${p}/governance`,
};

const AGRICULTURE_SECTIONS: ReadonlyArray<SectionDef> = [
  { id: 'agriculture', label: 'المزرعة والمحاصيل', description: 'مزارعك وحقولك ومحاصيل كل موسم', href: (p) => `/projects/${p}/agriculture` },
  { id: 'land-assets', label: 'الأراضي والأصول', description: 'الأرض: ملكيتها أو إيجارها وعقدها وربطها بالمزرعة', href: (p) => `/projects/${p}/agriculture#land-assets` },
  { id: 'field-activities', label: 'أنشطة الحقل', description: 'سجّل أعمال الحقل: حرث وري وتسميد وحماية', href: (p) => `/projects/${p}/agriculture#activities` },
  { id: 'field-inputs', label: 'المدخلات والتطبيقات', description: 'البذور والأسمدة والمبيدات المستخدمة في كل نشاط', href: (p) => `/projects/${p}/agriculture#inputs` },
  { id: 'harvest-inventory', label: 'الحصاد والمخزون', description: 'الحصاد وأماكن التخزين وحركة المخزون', href: (p) => `/projects/${p}/agriculture#harvest` },
  { id: 'agriculture-sales', label: 'المبيعات والتحصيل', description: 'مبيعات المحصول وما قُبض منها وما تبقى على المشترين', href: (p) => `/projects/${p}/agriculture#sales` },
  { id: 'agriculture-results', label: 'النتائج والإغلاق', description: 'نتيجة كل موسم وتكاليفه وقفله بأمان', href: (p) => `/projects/${p}/agriculture#results-closeout` },
];

/** Livestock screens that live inside a tab, not in the tab strip. */
const LIVESTOCK_NESTED_SECTIONS: ReadonlyArray<SectionDef> = [
  { id: 'livestock-operations', label: 'العمليات الحيوانية', description: 'العمليات اليومية على القطيع: الصحة والتغذية والتكاثر والأوزان', href: (p) => `/projects/${p}/livestock/operations` },
  { id: 'livestock-batch-money', label: 'فلوس الدفعة والشركاء', description: 'فلوس الشركاء ومصروفات الدفعة وتكلفة الرأس ونصيب كل شريك', href: (p) => `/projects/${p}/livestock/batch-money` },
  { id: 'livestock-cycle', label: 'دورة الرأس', description: 'من شراء الرأس وتسمينه لحد ذبحه وتوزيعه وربحيته', href: (p) => `/projects/${p}/livestock/cycle` },
  { id: 'livestock-report', label: 'تقرير المزرعة', description: 'أعداد القطيع ووزنه وتكلفته ونتيجته في فترة تختارها', href: (p) => `/projects/${p}/livestock/report` },
  ...REAL_ESTATE_SECTIONS.filter((section) =>
    ['capital', 'costs-cash', 'revenue', 'close', 'statements', 'opening', 'controls'].includes(section.id),
  ),
  PROCUREMENT_SECTION,
  ...FINANCE_CONTROL_SECTIONS,
  GOVERNANCE_SECTION,
];

export const REAL_ESTATE_SECTION_IDS = [
  ...REAL_ESTATE_SECTIONS.map((s) => s.id),
  PROCUREMENT_SECTION.id,
  ...FINANCE_CONTROL_SECTIONS.map((s) => s.id),
  GOVERNANCE_SECTION.id,
];
export const AGRICULTURE_SECTION_IDS = [
  ...AGRICULTURE_SECTIONS.map((s) => s.id),
  PROCUREMENT_SECTION.id,
  ...FINANCE_CONTROL_SECTIONS.map((s) => s.id),
  GOVERNANCE_SECTION.id,
];
export const LIVESTOCK_SECTION_IDS = [
  ...LIVESTOCK_SECTIONS.map((s) => s.id),
  ...LIVESTOCK_NESTED_SECTIONS.map((s) => s.id),
];

/**
 * Explicit group membership per sector.
 *
 * Membership is declared, never derived by exclusion: `sectionsFor` returns
 * the sector's finance sections *inside* its own list, so "everything not
 * claimed by another group" would put all of them in the sector group and
 * duplicate them elsewhere. Each id below appears in exactly one group.
 *
 * Grouping is a presentation of `sectionsFor()`. `sectionGroupsFor` asserts
 * that invariant at runtime and returns the canonical section objects, so a
 * group can never change a label, an href, or which sections a sector may
 * reach. Guarded by tests/workspace-nav-grouping.test.ts.
 */
type GroupSpec = { id: string; label: string; members: ReadonlyArray<WorkspaceSection> };

const GROUP_SPECS: ReadonlyArray<GroupSpec> = [
  {
    id: 'overview',
    label: 'نظرة عامة',
    members: ['overview'],
  },
  {
    id: 'sector',
    label: 'التشغيل',
    members: [
      'property',
      'agriculture',
      'land-assets',
      'field-activities',
      'field-inputs',
      'harvest-inventory',
      'agriculture-sales',
      'agriculture-results',
      'livestock',
      'livestock-operations',
      'livestock-animals',
      'livestock-batch-money',
      'livestock-report',
    ],
  },
  {
    id: 'money',
    label: 'المال',
    members: ['capital', 'costs-cash', 'revenue', 'close'],
  },
  {
    id: 'transparency',
    label: 'الشفافية والاستيراد',
    members: ['statements', 'opening'],
  },
  {
    id: 'control',
    label: 'الرقابة والحوكمة',
    members: ['controls', 'procurement', 'budget', 'integrity', 'governance'],
  },
];

const GROUP_LABEL_OVERRIDE: Record<WorkspaceSector, Record<string, string>> = {
  REAL_ESTATE: { overview: 'نظرة عامة', sector: 'الأصول العقارية' },
  AGRICULTURE: { sector: 'مساحة الزراعة' },
  LIVESTOCK: { sector: 'مساحة الثروة الحيوانية' },
};

export type WorkspaceSectionGroup = {
  id: string;
  label: string;
  sections: ReadonlyArray<SectionDef>;
};

/**
 * Phase one is the farm: set up, follow, control. A section listed here keeps
 * its code, its route and its data; it is only kept out of the farm's tab strip
 * until its own phase starts (bookings is phase two).
 */
const PHASE_ONE_HIDDEN_SECTIONS: ReadonlyArray<WorkspaceSection> = ['livestock-bookings'];

/** True while a section is parked for a later phase: its code, route and data stay. */
export function isHiddenInPhaseOne(id: WorkspaceSection): boolean {
  return PHASE_ONE_HIDDEN_SECTIONS.includes(id);
}

export function sectionGroupsFor(sector: WorkspaceSector): ReadonlyArray<WorkspaceSectionGroup> {
  if (sector === 'LIVESTOCK') {
    // The farm's tab strip is exactly these tabs. Everything else is reached
    // from inside the tab that owns it, so no screen appears twice.
    return LIVESTOCK_SECTIONS.filter(
      (section) => !PHASE_ONE_HIDDEN_SECTIONS.includes(section.id),
    ).map((section) => ({
      id: `tab-${section.id}`,
      label: section.label,
      sections: [section],
    }));
  }
  const allowed = sectionsFor(sector);
  const resolve = (id: WorkspaceSection) => allowed.find((section) => section.id === id);

  return GROUP_SPECS.map((spec) => ({
    id: spec.id,
    label: GROUP_LABEL_OVERRIDE[sector][spec.id] ?? spec.label,
    sections: spec.members
      .map(resolve)
      .filter((section): section is SectionDef => Boolean(section)),
  })).filter((group) => group.sections.length > 0);
}

/**
 * Sidebar view of the grouping. Livestock is a working farm, not an
 * accounting desk: its daily groups stay in the open and every other group
 * (procurement, budget, integrity, governance) folds under one "المزيد"
 * entry. Other sectors keep every group visible. Same sections, same hrefs:
 * this only decides what is folded.
 */
export function sidebarGroupsFor(sector: WorkspaceSector): {
  primary: ReadonlyArray<WorkspaceSectionGroup>;
  more: ReadonlyArray<WorkspaceSectionGroup>;
} {
  const groups = sectionGroupsFor(sector);
  // The livestock sector is already four tabs; nothing is left to fold.
  return { primary: groups, more: [] };
}

/** Every section must be claimed by exactly one group, for every sector. A
 * section in two groups renders twice; in none, it disappears. */
export function assertSectionGroupingIsExact(sector: WorkspaceSector): void {
  const nested = sector === 'LIVESTOCK' ? LIVESTOCK_NESTED_SECTIONS.map((s) => s.id) : [];
  const allowed = sectionsFor(sector)
    .map((section) => section.id)
    .filter((id) => !nested.includes(id))
    .filter((id) => !(sector === 'LIVESTOCK' && PHASE_ONE_HIDDEN_SECTIONS.includes(id)));
  const grouped = sectionGroupsFor(sector).flatMap((group) =>
    group.sections.map((section) => section.id),
  );
  const missing = allowed.filter((id) => !grouped.includes(id));
  const duplicated = grouped.filter((id, index) => grouped.indexOf(id) !== index);
  const invented = grouped.filter((id) => !allowed.includes(id));
  if (missing.length || duplicated.length || invented.length) {
    throw new Error(
      `workspace nav grouping is not exact for ${sector}: ` +
        `missing=${missing.join(',') || '-'} ` +
        `duplicated=${duplicated.join(',') || '-'} ` +
        `invented=${invented.join(',') || '-'}`,
    );
  }
}

export function sectionsFor(sector: WorkspaceSector): ReadonlyArray<SectionDef> {
  const shared = [PROCUREMENT_SECTION, ...FINANCE_CONTROL_SECTIONS, GOVERNANCE_SECTION];
  if (sector === 'AGRICULTURE') return [...AGRICULTURE_SECTIONS, ...shared];
  if (sector === 'LIVESTOCK') return [...LIVESTOCK_SECTIONS, ...LIVESTOCK_NESTED_SECTIONS];
  return [...REAL_ESTATE_SECTIONS, ...shared];
}

/**
 * The sections a role may open in a project workspace. A farm worker or a vet
 * works the herd, not the books: they see the livestock sections only, and the
 * money, transparency and control sections stay out of their navigation. The
 * database enforces the same boundary, so this is not the only defence.
 */
export function sectionsForRole(
  sector: WorkspaceSector,
  role: string | null | undefined,
): ReadonlyArray<SectionDef> {
  const allowed = sectionsFor(sector);
  if (!isFieldRole(role)) return allowed;
  const fieldSections: ReadonlyArray<WorkspaceSection> = ['livestock', 'livestock-operations'];
  return allowed.filter((section) => fieldSections.includes(section.id));
}

/** Grouping for a role: the same presentation rule, over the role's sections. */
export function sectionGroupsForRole(
  sector: WorkspaceSector,
  role: string | null | undefined,
): ReadonlyArray<WorkspaceSectionGroup> {
  if (!isFieldRole(role)) return sectionGroupsFor(sector);
  const allowed = sectionsForRole(sector, role);
  const resolve = (id: WorkspaceSection) => allowed.find((section) => section.id === id);
  return GROUP_SPECS.map((spec) => ({
    id: spec.id,
    label: GROUP_LABEL_OVERRIDE[sector][spec.id] ?? spec.label,
    sections: spec.members
      .map(resolve)
      .filter((section): section is SectionDef => Boolean(section)),
  })).filter((group) => group.sections.length > 0);
}

export function sectionHref(section: WorkspaceSection, projectId: string): string {
  const def = [
    ...REAL_ESTATE_SECTIONS,
    ...AGRICULTURE_SECTIONS,
    ...LIVESTOCK_SECTIONS,
    ...LIVESTOCK_NESTED_SECTIONS,
    PROCUREMENT_SECTION,
    ...FINANCE_CONTROL_SECTIONS,
    GOVERNANCE_SECTION,
  ].find((s) => s.id === section);
  return def ? def.href(projectId) : `/projects/${projectId}`;
}

export function sectorLandingHref(sector: WorkspaceSector, projectId: string): string {
  if (sector === 'AGRICULTURE') return `/projects/${projectId}/agriculture`;
  if (sector === 'LIVESTOCK') return `/projects/${projectId}/livestock`;
  return `/projects/${projectId}/operations`;
}

/**
 * Grouped workspace navigation. Each group is its own scrollable strip with a
 * visible name, so the operator can locate a section by concern (sector work,
 * money, transparency, control) instead of scanning one undifferentiated row.
 * Falls back to the flat strip when a section is active but ungrouped.
 */
export function WorkspaceNavGrouped({
  projectId,
  active,
  sector,
  role,
}: {
  projectId: string;
  active: WorkspaceSection;
  sector: WorkspaceSector;
  role?: string | null;
}) {
  const groups = sectionGroupsForRole(sector, role);
  return (
    <div className="workspace-nav-grouped">
      {groups.map((group) => (
        <nav key={group.id} className="workspace-nav-group" aria-label={group.label}>
          {group.sections.length > 1 ? (
            <span className="workspace-nav-group-label">{group.label}</span>
          ) : null}
          <div className="workspace-nav tab-strip">
            {group.sections.map((section) => {
              const current = section.id === active;
              return (
                <Link
                  key={section.id}
                  href={section.href(projectId)}
                  aria-current={current ? 'page' : undefined}
                  title={section.description}
                  className={current ? 'workspace-nav-item current' : 'workspace-nav-item'}
                >
                  <strong>{section.label}</strong>
                  <span>{section.description}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      ))}
    </div>
  );
}

export function WorkspaceNav({
  projectId,
  active,
  sector,
}: {
  projectId: string;
  active: WorkspaceSection;
  sector: WorkspaceSector;
}) {
  const sections = sectionsFor(sector);
  return (
    <nav className="workspace-nav tab-strip" aria-label="مساحة عمل المشروع">
      {sections.map((section) => {
        const current = section.id === active;
        return (
          <Link
            key={section.id}
            href={section.href(projectId)}
            aria-current={current ? 'page' : undefined}
            title={section.description}
            className={current ? 'workspace-nav-item current' : 'workspace-nav-item'}
          >
            <strong>{section.label}</strong>
            <span>{section.description}</span>
          </Link>
        );
      })}
    </nav>
  );
}
