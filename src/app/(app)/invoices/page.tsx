import Link from 'next/link';
import { EmptyState, PageHeader, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { BarList } from '@/shared/ui/insight';
import { EntryLinks } from '@/features/workspace/entry-links';
import { getActiveOrganization } from '@/features/organizations/context';
import { getProjects } from '@/features/projects/queries';
import { projectsInEdition, rowsInEdition, isLivestockEdition } from '@/features/workspace/edition';
import { getOrganizationSupplierInvoices } from '@/features/procurement/queries';
import { formatDate, formatPaymentState } from '@/features/procurement/labels';
import { formatMinorUnits } from '@/shared/money';
import { presentRollup, totalsByCurrency } from '@/shared/money/by-currency';
import { PlainIntro } from '@/features/plain-language/plain-intro';
import { newCommandNonce } from '@/shared/idempotency';
import { getParties } from '@/features/funding/queries';
import { getCashAccountPositions } from '@/features/finance/queries';
import { getCustomerInvoices } from '@/features/invoices/queries';
import { customerInvoiceState } from '@/features/invoices/labels';
import {
  CollectCustomerInvoiceForm,
  CreateCustomerPartyForm,
  IssueCustomerInvoiceForm,
} from '@/features/invoices/forms';

export const dynamic = 'force-dynamic';

/**
 * فواتير الموردين عبر كل مشاريع المنظمة (قراءة فقط: الإدخال والاعتماد من صفحة
 * المشتريات داخل كل مشروع)، وفواتير العملاء المستقلة التي تُصدر وتُحصَّل من هنا.
 */
export default async function InvoicesPage() {
  const { organization: org } = await getActiveOrganization();
  if (!org) {
    return (
      <EmptyState
        title="لنبدأ بإنشاء منظمتك"
        description="الفواتير تظهر بعد إنشاء المنظمة وتسجيل فواتير الموردين."
        action={<Link className="button" href="/onboarding">إنشاء منظمة</Link>}
      />
    );
  }
  const [allInvoices, allProjects, allCustomerInvoices, parties] = await Promise.all([
    getOrganizationSupplierInvoices(org.id),
    getProjects(org.id),
    getCustomerInvoices(org.id),
    getParties(org.id),
  ]);
  const projects = projectsInEdition(allProjects);
  const invoices = rowsInEdition(allInvoices, allProjects);
  const customerInvoices = rowsInEdition(allCustomerInvoices, allProjects);
  const cashAccounts = (
    await Promise.all(projects.map((p) => getCashAccountPositions(p.id)))
  ).flat();
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const total = totalsByCurrency(invoices, (i) => i.currency, (i) => i.invoice_total_minor_units);
  const paid = totalsByCurrency(invoices, (i) => i.currency, (i) => i.paid_minor_units);
  const open = totalsByCurrency(invoices, (i) => i.currency, (i) => i.outstanding_minor_units);
  const submitted = invoices.filter((i) => i.status === 'SUBMITTED').length;

  return (
    <section className="stack-lg">
      <PlainIntro page="invoices" />
      <PageHeader
        eyebrow={org.name}
        title="الفواتير"
        description="فواتير الموردين عبر المشاريع (قراءة فقط)، وفواتير العملاء المستقلة التي تُصدر وتُحصَّل من هذه الصفحة."
      />
      <Section
        title="فواتير العملاء"
        description={isLivestockEdition() ? "فواتير مبيعات مستقلة لا ترتبط بدفعة حيوانات: تُتسجيل إيراد مبيعات ومبلغ مستحق على العميل على العميل، وتُحصَّل إلى حساب نقدي بالمشروع. بيع الحيوانات نفسه يُسجَّل على الدفعة من مساحة القطيع." : "فواتير مبيعات مستقلة لا ترتبط بأصل أو محصول: تُتسجيل إيراد مبيعات ومبلغ مستحق على العميل على العميل، وتُحصَّل إلى حساب نقدي بالمشروع."}
      >
        {customerInvoices.length === 0 ? (
          <EmptyState
            title="لا توجد فواتير عملاء بعد"
            description="أضف العميل ثم أصدر أول فاتورة؛ تظهر هنا مع حالة التحصيل."
          />
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">فواتير العملاء: الرقم والعميل والمشروع والتاريخ والمبلغ والمحصَّل والمتبقي والحالة</caption>
              <thead>
                <tr>
                  <th scope="col">الفاتورة</th>
                  <th scope="col">العميل</th>
                  <th scope="col">المشروع</th>
                  <th scope="col">التاريخ</th>
                  <th scope="col" className="num">المبلغ</th>
                  <th scope="col" className="num">المتبقي</th>
                  <th scope="col">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {customerInvoices.map((i) => {
                  const state = customerInvoiceState(i.outstanding_minor_units, i.is_reversed);
                  return (
                    <tr key={i.invoice_id}>
                      <td data-label="الفاتورة">
                        <strong>{i.invoice_reference}</strong>
                        {i.description ? <><br /><small className="muted">{i.description}</small></> : null}
                      </td>
                      <td data-label="العميل">{i.customer_name}</td>
                      <td data-label="المشروع">{projectName.get(i.project_id) ?? 'مشروع'}</td>
                      <td data-label="التاريخ">{formatDate(i.invoice_date)}</td>
                      <td data-label="المبلغ" className="num">{formatMinorUnits(i.amount_minor_units, i.currency)}</td>
                      <td data-label="المتبقي" className="num">{formatMinorUnits(i.outstanding_minor_units, i.currency)}</td>
                      <td data-label="الحالة">
                        <StatusBadge tone={state.key === 'SETTLED' ? 'success' : state.key === 'REVERSED' ? 'neutral' : 'warning'}>
                          {state.label}
                        </StatusBadge>
                        {state.key === 'OPEN' ? (
                          <details>
                            <summary className="muted">تسجيل تحصيل</summary>
                            <CollectCustomerInvoiceForm
                              organizationId={org.id}
                              invoiceId={i.invoice_id}
                              projectId={i.project_id}
                              currency={i.currency}
                              outstandingMajorHint={formatMinorUnits(i.outstanding_minor_units, i.currency)}
                              cashAccounts={cashAccounts}
                              commandNonce={newCommandNonce()}
                            />
                          </details>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <details>
          <summary><strong>إصدار فاتورة عميل</strong></summary>
          {projects.length === 0 ? (
            <p className="muted">تحتاج الفاتورة إلى مشروع؛ أنشئ مشروعًا أولًا.</p>
          ) : parties.length === 0 ? (
            <p className="muted">أضف العميل أولًا من نموذج «إضافة عميل» بالأسفل.</p>
          ) : (
            <IssueCustomerInvoiceForm
              organizationId={org.id}
              projects={projects}
              parties={parties}
              commandNonce={newCommandNonce()}
            />
          )}
        </details>
        <details>
          <summary><strong>إضافة عميل</strong></summary>
          <CreateCustomerPartyForm organizationId={org.id} commandNonce={newCommandNonce()} />
        </details>
      </Section>

      <Section title="فواتير الموردين" description="قراءة فقط؛ التسجيل والاعتماد من صفحة المشتريات في المشروع.">
      <StatGrid label="ملخص الفواتير">
        <Stat label="عدد الفواتير" value={invoices.length} hint={`${submitted} بانتظار الاعتماد`} />
        {total.totals.map((t) => (
          <Stat key={`t-${t.currency}`} label={`إجمالي الفواتير (${t.currency})`} value={presentRollup(t)} hint={`${t.rowCount} فاتورة`} />
        ))}
        {open.totals.map((t) => (
          <Stat key={`o-${t.currency}`} label={`المتبقي للدفع (${t.currency})`} value={presentRollup(t)} tone={t.minorUnits > 0n ? 'negative' : 'neutral'} />
        ))}
        {paid.totals.map((t) => (
          <Stat key={`p-${t.currency}`} label={`المدفوع (${t.currency})`} value={presentRollup(t)} />
        ))}
      </StatGrid>

      <EntryLinks title="تسجيل فاتورة مورد" projects={projects} label="المشتريات" hrefFor={(p) => `/projects/${p.id}/procurement`} />

      {invoices.length === 0 ? (
        <EmptyState
          title="لا توجد فواتير موردين بعد"
          description="تُسجَّل الفاتورة من صفحة المشتريات داخل المشروع بعد استلام البضاعة."
          action={<Link className="button" href="/projects">فتح المشاريع</Link>}
        />
      ) : (
        <Section title="الفواتير" description={`${invoices.length} فاتورة، الأحدث أولًا.`}>
          {total.totals.length === 1 ? (
            <BarList
              caption={`حالة السداد (${total.totals[0].currency})`}
              items={(['UNPAID', 'PARTIALLY_PAID', 'FULLY_PAID'] as const).map((state) => ({
                key: state,
                label: formatPaymentState(state),
                value: invoices.filter((i) => i.payment_state === state).length,
                tone: state === 'FULLY_PAID' ? ('cash' as const) : ('exp' as const),
              }))}
            />
          ) : null}
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">فواتير الموردين: المرجع والمورد والمشروع والتاريخ والمبلغ والمتبقي والحالة</caption>
              <thead>
                <tr>
                  <th scope="col">الفاتورة</th>
                  <th scope="col">المورد</th>
                  <th scope="col">المشروع</th>
                  <th scope="col">التاريخ</th>
                  <th scope="col" className="num">المبلغ</th>
                  <th scope="col" className="num">المتبقي</th>
                  <th scope="col">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td data-label="الفاتورة"><strong>{i.invoice_reference}</strong><br /><small className="muted">أمر الشراء {i.purchase_order_reference}</small></td>
                    <td data-label="المورد">{i.supplier_name}</td>
                    <td data-label="المشروع"><Link href={`/projects/${i.project_id}/procurement`}>{projectName.get(i.project_id) ?? 'مشروع'}</Link></td>
                    <td data-label="التاريخ">{formatDate(i.invoice_date)}</td>
                    <td data-label="المبلغ" className="num">{formatMinorUnits(i.invoice_total_minor_units, i.currency)}</td>
                    <td data-label="المتبقي" className="num">{formatMinorUnits(i.outstanding_minor_units, i.currency)}</td>
                    <td data-label="الحالة">
                      <StatusBadge tone={i.status === 'APPROVED' ? 'success' : 'warning'}>{i.status === 'APPROVED' ? 'معتمدة' : 'بانتظار الاعتماد'}</StatusBadge>{' '}
                      <small className="muted">{formatPaymentState(i.payment_state)}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
      </Section>
    </section>
  );
}
