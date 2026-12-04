import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getActiveOrganization } from '@/features/organizations/context';
import { getProjects } from '@/features/projects/queries';
import { isSectorEnabled } from '@/features/workspace/edition';
import {
  getCustomerInvoiceUsage,
  getObligationUsage,
  getParticipantUsage,
  getParty,
  getPartyRoles,
} from '@/features/parties/queries';
import { buildPartyDirectory, partyRolesAr } from '@/features/parties/directory';
import { PARTY_ACTIVITY_KIND_LABEL, buildPartyActivity } from '@/features/parties/detail';
import { PARTY_ROLE_LABEL, isPartyRole } from '@/features/parties/roles';
import { PartyEditForm } from '@/features/parties/forms';
import { getLivestockPurchases, getLivestockSales } from '@/features/livestock/queries';
import { formatSaleControlState } from '@/features/livestock/labels';
import { getCustomerInvoices } from '@/features/invoices/queries';
import { getOrganizationSupplierInvoices } from '@/features/procurement/queries';
import { formatDate } from '@/features/procurement/labels';
import { PARTY_TYPE_LABEL } from '@/shared/labels';
import { formatMinorUnits } from '@/shared/money';
import { EmptyState, PageHeader, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';

export const dynamic = 'force-dynamic';

/**
 * One party: what it is to the organization, what it has done with us, and
 * what is still open. Every figure comes from the read model that owns it —
 * this page composes, it never recomputes a balance.
 */
export default async function PartyDetailPage({ params }: { params: Promise<{ partyId: string }> }) {
  const { partyId } = await params;
  const { organization: org } = await getActiveOrganization();
  if (!org) {
    return (
      <EmptyState
        title="لنبدأ بإنشاء منظمتك"
        description="صفحة الطرف تعرض تعاملاتك معه، فأنشئ المنظمة أولًا."
        action={<Link className="button" href="/onboarding">إنشاء منظمة</Link>}
      />
    );
  }

  const party = await getParty(org.id, partyId);
  if (!party) notFound();

  const [roles, participants, obligations, customerInvoiceUsage, projects] = await Promise.all([
    getPartyRoles(org.id),
    getParticipantUsage(org.id),
    getObligationUsage(org.id),
    getCustomerInvoiceUsage(org.id),
    getProjects(org.id),
  ]);

  const livestockProjects = projects.filter(
    (project) => project.sector === 'LIVESTOCK' && isSectorEnabled(project.sector),
  );
  const [purchases, sales, customerInvoices, supplierInvoices] = await Promise.all([
    Promise.all(livestockProjects.map((project) => getLivestockPurchases(project.id))).then((pages) => pages.flat()),
    Promise.all(livestockProjects.map((project) => getLivestockSales(project.id))).then((pages) => pages.flat()),
    getCustomerInvoices(org.id),
    getOrganizationSupplierInvoices(org.id),
  ]);

  const row = buildPartyDirectory([party], participants, obligations, customerInvoiceUsage, roles)[0];
  const activity = buildPartyActivity({
    partyId: party.id,
    purchases,
    sales,
    customerInvoices,
    supplierInvoices,
    projectCurrency: new Map(projects.map((project) => [project.id, project.reporting_currency])),
    saleStateLabel: formatSaleControlState,
  });
  const projectName = new Map(projects.map((project) => [project.id, project.name]));
  const investorProjects = [...new Set(participants.filter((p) => p.party_id === party.id).map((p) => p.project_id))];
  const outstanding = Object.entries(row.outstandingByCurrency);

  return (
    <section className="stack-lg">
      <PageHeader
        backHref="/parties"
        backLabel="كل الأطراف"
        eyebrow={org.name}
        title={party.legal_name}
        badge={<StatusBadge tone="neutral">{PARTY_TYPE_LABEL[party.party_type]}</StatusBadge>}
        description={partyRolesAr(row)}
      />

      <StatGrid label="ملخص الطرف">
        <Stat label="معاملات مرتبطة" value={activity.length} hint={activity.length === 0 ? 'لا معاملات مسجّلة بعد' : 'شراء وبيع وفواتير'} />
        <Stat label="مشاريع كمستثمر" value={row.investorProjectCount} />
        <Stat label="فواتير عملاء مفتوحة" value={row.openCustomerInvoiceCount} tone={row.openCustomerInvoiceCount > 0 ? 'negative' : 'neutral'} />
        {outstanding.length > 0
          ? outstanding.map(([currency, total]) => (
              <Stat key={currency} label={`التزامات مفتوحة (${currency})`} value={formatMinorUnits(total, currency)} tone="negative" />
            ))
          : <Stat label="التزامات مفتوحة" value="—" hint="لا التزامات مسجّلة عليه" />}
      </StatGrid>

      <Section
        title="تصنيفه"
        description="ما هو عليه بالنسبة لك. التصنيف وصفي فقط؛ الأرقام في الصفحة تأتي من المعاملات نفسها."
      >
        <div className="row-wrap">
          {row.roles.length > 0
            ? row.roles.map((role) => (
                <StatusBadge key={role} tone="info">{PARTY_ROLE_LABEL[isPartyRole(role) ? role : 'OTHER']}</StatusBadge>
              ))
            : <p className="muted">بلا تصنيف مسجّل بعد. استخدم التعديل بالأسفل لتصنيفه.</p>}
        </div>
        <details>
          <summary><strong>تعديل بيانات الطرف</strong></summary>
          <PartyEditForm
            organizationId={org.id}
            partyId={party.id}
            legalName={party.legal_name}
            partyType={party.party_type}
            roles={row.roles}
          />
        </details>
      </Section>

      <Section
        title="المعاملات المرتبطة"
        description="كل ما سُجّل باسمه: مشتريات ومبيعات الماشية وفواتير العملاء والموردين، الأحدث أولًا."
      >
        {activity.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="لا معاملات مرتبطة بعد"
            description="عندما تسجّل شراءً منه أو بيعًا له أو فاتورة باسمه، تظهر هنا تلقائيًا."
            action={<Link className="button secondary" href="/projects">فتح المشاريع</Link>}
          />
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">
                معاملات الطرف: التاريخ والنوع والمرجع والمشروع والمبلغ والحالة
              </caption>
              <thead>
                <tr>
                  <th scope="col">التاريخ</th>
                  <th scope="col">النوع</th>
                  <th scope="col">المرجع</th>
                  <th scope="col">المشروع</th>
                  <th scope="col" className="num">المبلغ</th>
                  <th scope="col">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {activity.map((entry) => (
                  <tr key={`${entry.kind}-${entry.id}`}>
                    <td data-label="التاريخ">{formatDate(entry.date)}</td>
                    <td data-label="النوع">{PARTY_ACTIVITY_KIND_LABEL[entry.kind]}</td>
                    <td data-label="المرجع">
                      <Link href={entry.href}><strong>{entry.reference}</strong></Link>
                    </td>
                    <td data-label="المشروع">{projectName.get(entry.projectId) ?? 'مشروع'}</td>
                    <td className="num" data-label="المبلغ">
                      {entry.amountMinorUnits && entry.currency
                        ? formatMinorUnits(entry.amountMinorUnits, entry.currency)
                        : <span className="muted">—</span>}
                    </td>
                    <td data-label="الحالة"><StatusBadge tone="neutral">{entry.state}</StatusBadge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="المشاريع" description="المشاريع التي يشارك فيها هذا الطرف.">
        {investorProjects.length === 0 ? (
          <EmptyState
            headingLevel={3}
            title="لا مشاركة في أي مشروع"
            description="يظهر هنا عندما يُضاف كمستثمر أو مشارك في مشروع."
          />
        ) : (
          <ul className="stack">
            {investorProjects.map((projectId) => (
              <li key={projectId}>
                <Link href={`/projects/${projectId}/investors`}>{projectName.get(projectId) ?? 'مشروع'}</Link>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </section>
  );
}
