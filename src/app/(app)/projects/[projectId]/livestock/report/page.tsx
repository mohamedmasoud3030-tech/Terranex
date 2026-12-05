import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyState, PageHeader, Section, Stat, StatGrid } from '@/shared/ui';
import { formatMinorUnits } from '@/shared/money';
import { presentRollup, type CurrencyRollup } from '@/shared/money/by-currency';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { PlainIntro } from '@/features/plain-language/plain-intro';
import {
  LIVESTOCK_COST_CATEGORY_LABEL,
  PURPOSE_LABEL,
  SPECIES_LABEL,
  formatGainStatus,
  formatMetricStatus,
} from '@/features/livestock/labels';
import { COST_PER_KG_STATUS_LABEL } from '@/features/livestock/operations-labels';
import {
  getLivestockCohortIssues,
  getLivestockCohortResults,
  getLivestockCostAttributions,
  getLivestockQuantityEvents,
  getLivestockSaleLines,
  getLivestockSales,
  getLivestockWeightEvents,
} from '@/features/livestock/queries';
import { getFcrMetrics, getFeedCostMetrics, getFeedIssues } from '@/features/livestock/operations-queries';
import {
  buildFarmReport,
  isRangeEmpty,
  readReportRange,
  type BatchReport,
  type FarmReport,
} from '@/features/livestock/report';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { RowLimit, ShowAllRows } from '@/shared/ui/show-all-rows';
import { PrintButton } from './print-button';

export const dynamic = 'force-dynamic';

const NO_VALUE = '—';

/** One money cell: every currency present, never a single cross-currency sum. */
function money(rollups: readonly CurrencyRollup[]): string {
  if (rollups.length === 0) return NO_VALUE;
  return rollups.map(presentRollup).join(' + ');
}

function count(value: number | null): string {
  return value === null ? NO_VALUE : String(value);
}

function percent(value: number | null): string {
  return value === null ? NO_VALUE : `${value}%`;
}

/** A rate is withheld when the batch's own events do not reconcile. */
function mortalityText(batch: BatchReport): string {
  if (batch.hardIssueCodes.length > 0) return 'بيانات غير متسقة';
  return percent(batch.mortalityRatePct);
}

function kg(value: number | null): string {
  return value === null ? NO_VALUE : `${value} كجم`;
}

function gainText(gain: BatchReport['gainInPeriod']): string {
  if (gain.status !== 'AVAILABLE' || gain.kgPerDay === null) return formatGainStatus(gain.status);
  return `${gain.kgPerDay} كجم/يوم`;
}

/** A range preset, so the operator does not type two dates to see this month. */
function presetHref(projectId: string, from: string, to: string): string {
  const query = new URLSearchParams();
  if (from) query.set('from', from);
  if (to) query.set('to', to);
  const suffix = query.toString();
  return `/projects/${projectId}/livestock/report${suffix ? `?${suffix}` : ''}`;
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function PeriodSummary({ report }: Readonly<{ report: FarmReport }>) {
  const { totals } = report;
  return (
    <>
            <StatGrid label="ملخص الفترة" density="compact">
              <Stat label="العدد الحي الحالي" value={`${totals.headcount} رأس`} hint={`${report.batches.length} دفعة`} />
              <Stat label="الولادات في الفترة" value={`${totals.births} رأس`} />
              <Stat
                label="النفوق في الفترة"
                value={`${totals.deaths} رأس`}
                hint={`معدل النفوق ${percent(totals.mortalityRatePct)}`}
                tone={totals.deaths > 0 ? 'negative' : 'neutral'}
              />
              <Stat label="العلف المصروف" value={kg(totals.feedKg)} hint={totals.nonKgFeedIssueCount > 0 ? `${totals.nonKgFeedIssueCount} صرف بوحدة غير الكيلوجرام لم يُحوَّل` : undefined} />
              <Stat label="الإيراد المعترف به في الفترة" value={money(totals.revenueInPeriod)} />
              <Stat
                label="نتيجة الفترة"
                value={money(totals.resultInPeriod)}
                hint="إيراد الفترة ناقص تكلفة الفترة، بعملتها"
                tone={totals.resultInPeriod.some((row) => row.minorUnits < 0n) ? 'negative' : 'positive'}
              />
            </StatGrid>
            <p className="muted">
              معدل نفوق الدفعة = النفوق ÷ (العدد في بداية الفترة + الولادات + المشتريات + الوارد من تقسيم أو دمج). معدل المزرعة الكلي يستثني الوارد من تقسيم أو دمج لأنه نقل داخلي لا يضيف رأسًا جديدًا للمزرعة.
              يُعرض «{NO_VALUE}» إذا لم تتطابق أحداث إحدى الدفعات مع عددها الحالي، لأن الرقم حينها سيكون مضللًا.
            </p>
    </>
  );
}

function HeadcountByType({ report }: Readonly<{ report: FarmReport }>) {
  if (report.bySpecies.length === 0) return <p className="muted">لا توجد دفعات بعد.</p>;
  return (
    <div className="metrics-grid">
      {report.bySpecies.map((row) => (
        <article key={row.species}>
          <span>{SPECIES_LABEL[row.species] ?? row.species}</span>
          <strong>{row.headcount} رأس</strong>
          <small>
            {row.purposes
              .filter((purpose) => purpose.headcount > 0)
              .map((purpose) => `${PURPOSE_LABEL[purpose.purpose] ?? purpose.purpose} ${purpose.headcount}`)
              .join(' · ')}
          </small>
        </article>
      ))}
    </div>
  );
}

function BatchTable({ report }: Readonly<{ report: FarmReport }>) {
  if (report.batches.length === 0) return <p className="muted">لا توجد دفعات لعرضها.</p>;
  return (
    <RowLimit limit={6}>
    <div className="table-wrap">
      <table className="table-stackable">
        <caption className="muted">
          كل رقم هنا من أحداث مسجلة داخل الفترة المختارة. العدد الافتتاحي مشتق: العدد الحالي مرجوعًا عليه بأحداث الفترة.
        </caption>
        <thead>
          <tr>
            <th scope="col">الدفعة</th>
            <th scope="col">النوع</th>
            <th scope="col">الغرض</th>
            <th scope="col" className="num">افتتاحي</th>
            <th scope="col" className="num">الحالي</th>
            <th scope="col" className="num">ولادات</th>
            <th scope="col" className="num">نفوق</th>
            <th scope="col" className="num">معدل النفوق</th>
            <th scope="col" className="num">علف (كجم)</th>
          </tr>
        </thead>
        <tbody>
          {report.batches.map((batch) => (
            <tr key={batch.cohortId}>
              <th scope="row">{batch.reference}</th>
              <td data-label="النوع">{SPECIES_LABEL[batch.species] ?? batch.species}</td>
              <td data-label="الغرض">{PURPOSE_LABEL[batch.purpose] ?? batch.purpose}</td>
              <td className="num" data-label="افتتاحي">{count(batch.openingHeadcount)}</td>
              <td className="num" data-label="الحالي">{batch.currentHeadcount}</td>
              <td className="num" data-label="ولادات">{batch.births}</td>
              <td className="num" data-label="نفوق">{batch.deaths}</td>
              <td className="num" data-label="معدل النفوق">{mortalityText(batch)}</td>
              <td className="num" data-label="علف (كجم)">{batch.feedKg ?? NO_VALUE}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
      <ShowAllRows count={report.batches.length} limit={6} />
    </RowLimit>
  );
}

function WeightTable({ report }: Readonly<{ report: FarmReport }>) {
  if (report.batches.length === 0) return <p className="muted">لا توجد دفعات لعرضها.</p>;
  return (
    <RowLimit limit={6}>
    <div className="table-wrap">
      <table className="table-stackable">
        <caption className="muted">
          الزيادة اليومية تُحسب فقط من وزنين لإجمالي الدفعة، موثقين، دون تغيّر في العدد بينهما، وبزيادة موجبة.
          الوزن بالعينة أو التقديري لا يُقارن بوزن إجمالي. الرقم كيلوجرامات الدفعة يوميًا، وليس لكل رأس.
        </caption>
        <thead>
          <tr>
            <th scope="col">الدفعة</th>
            <th scope="col">من</th>
            <th scope="col">إلى</th>
            <th scope="col" className="num">المدة (يوم)</th>
            <th scope="col" className="num">الزيادة (كجم)</th>
            <th scope="col" className="num">الزيادة اليومية</th>
            <th scope="col" className="num">حتى الآن</th>
          </tr>
        </thead>
        <tbody>
          {report.batches.map((batch) => (
            <tr key={batch.cohortId}>
              <th scope="row">{batch.reference}</th>
              <td data-label="من">{batch.gainInPeriod.fromDate ?? NO_VALUE}</td>
              <td data-label="إلى">{batch.gainInPeriod.toDate ?? NO_VALUE}</td>
              <td className="num" data-label="المدة (يوم)">{count(batch.gainInPeriod.days)}</td>
              <td className="num" data-label="الزيادة (كجم)">
                {batch.gainInPeriod.gainKg === null ? NO_VALUE : `${batch.gainInPeriod.gainKg} كجم`}
              </td>
              <td className="num" data-label="الزيادة اليومية">{gainText(batch.gainInPeriod)}</td>
              <td className="num" data-label="حتى الآن">{gainText(batch.gainToDate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
      <ShowAllRows count={report.batches.length} limit={6} />
    </RowLimit>
  );
}

function CostTable({ report }: Readonly<{ report: FarmReport }>) {
  if (report.batches.length === 0) return <p className="muted">لا توجد دفعات لعرضها.</p>;
  return (
    <RowLimit limit={6}>
    <div className="table-wrap">
      <table className="table-stackable">
        <caption className="muted">
          التكاليف المحمَّلة على كل دفعة، مقسمة بفئات الصرف المسجلة. شراء الحيوانات (الاقتناء) عمود منفصل، لكنه داخل إجمالي تكلفة الدفعة وداخل نتيجتها.
        </caption>
        <thead>
          <tr>
            <th scope="col">الدفعة</th>
            <th scope="col" className="num">علف</th>
            <th scope="col" className="num">صحة وعلاج</th>
            <th scope="col" className="num">اقتناء (شراء الحيوانات)</th>
            <th scope="col" className="num">عمالة ومرافق ونقل وأخرى</th>
            <th scope="col" className="num">إجمالي تكلفة الفترة</th>
          </tr>
        </thead>
        <tbody>
          {report.batches.map((batch) => (
            <tr key={batch.cohortId}>
              <th scope="row">{batch.reference}</th>
              <td className="num" data-label="علف">{money(batch.feedCost)}</td>
              <td className="num" data-label="صحة وعلاج">{money(batch.healthCost)}</td>
              <td className="num" data-label="اقتناء (شراء الحيوانات)">{money(batch.acquisitionCost)}</td>
              <td className="num" data-label="عمالة ومرافق ونقل وأخرى">{money(batch.otherCost)}</td>
              <td className="num" data-label="إجمالي تكلفة الفترة">{money(batch.costInPeriod)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        الفئات المتاحة: {Object.values(LIVESTOCK_COST_CATEGORY_LABEL).join(' · ')}. كل مبلغ من سطر يومية مرحَّل في
        النواة المالية، ولا يُنشئ هذا التقرير أي تسجيل.
      </p>
    </div>
      <ShowAllRows count={report.batches.length} limit={6} />
    </RowLimit>
  );
}

function FeedCostPerKgGain({ report }: Readonly<{ report: FarmReport }>) {
  if (report.batches.length === 0) return <p className="muted">لا توجد دفعات لعرضها.</p>;
  const farm = report.totals.costPerKgGain;
  return (
    <div className="stack">
      <div className="responsive-grid">
        <article className="card">
          <h4>المزرعة كلها</h4>
          {farm.minorUnitsPerKg !== null
            ? <>
              <p className="status">{formatMinorUnits(String(farm.minorUnitsPerKg), farm.currency)} لكل كجم زيادة وزن</p>
              <p className="muted">
                {formatMinorUnits(String(farm.feedCostMinorUnits ?? 0), farm.currency)} قيمة علف ÷ {farm.weightGainKg} كجم زيادة وزن،
                من {report.totals.costPerKgGainBatchesWithValue} دفعة لديها الرقم.
              </p>
            </>
            : <p className="muted">{COST_PER_KG_STATUS_LABEL[farm.status] ?? 'غير متاح: الأدلة غير كافية'}</p>}
          {report.totals.costPerKgGainBatchesWithoutValue > 0
            ? <p className="muted">{report.totals.costPerKgGainBatchesWithoutValue} دفعة خارج الإجمالي لأن أدلتها غير مكتملة، والسبب مذكور في الجدول.</p>
            : null}
        </article>
      </div>
      <div className="table-wrap">
        <table className="table-stackable">
          <caption className="muted">
            تكلفة العلف لكل كجم زيادة وزن، من نفس نافذة الوزنين المستخدمة في معامل التحويل الغذائي. لو الصرف في النافذة بلا سعر أو بعملة مختلفة أو التحميل معكوس، تظهر الحالة بدل رقم.
          </caption>
          <thead>
            <tr>
              <th scope="col">الدفعة</th>
              <th scope="col">الحالة</th>
              <th scope="col" className="num">قيمة علف الفترة</th>
              <th scope="col" className="num">زيادة الوزن</th>
              <th scope="col" className="num">تكلفة كجم الزيادة</th>
            </tr>
          </thead>
          <tbody>
            {report.batches.map((batch) => (
              <tr key={batch.cohortId}>
                <th scope="row">{batch.reference}</th>
                <td data-label="الحالة">
                  {batch.costPerKgGain.minorUnitsPerKg !== null
                    ? 'متاح من أدلة مكتملة'
                    : (COST_PER_KG_STATUS_LABEL[batch.costPerKgGain.status] ?? 'غير متاح: الأدلة غير كافية')}
                </td>
                <td className="num" data-label="قيمة علف الفترة">
                  {batch.costPerKgGain.feedCostMinorUnits === null
                    ? NO_VALUE
                    : formatMinorUnits(String(batch.costPerKgGain.feedCostMinorUnits), batch.costPerKgGain.currency)}
                </td>
                <td className="num" data-label="زيادة الوزن">
                  {batch.costPerKgGain.weightGainKg === null ? NO_VALUE : `${batch.costPerKgGain.weightGainKg} كجم`}
                </td>
                <td className="num" data-label="تكلفة كجم الزيادة">
                  {batch.costPerKgGain.minorUnitsPerKg === null
                    ? NO_VALUE
                    : formatMinorUnits(String(batch.costPerKgGain.minorUnitsPerKg), batch.costPerKgGain.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ResultTable({ report }: Readonly<{ report: FarmReport }>) {
  if (report.batches.length === 0) return <p className="muted">لا توجد دفعات لعرضها.</p>;
  return (
    <RowLimit limit={6}>
    <div className="table-wrap">
      <table className="table-stackable">
        <caption className="muted">
          الإيراد المعترف به والتكلفة المحمَّلة والنتيجة حتى الآن تأتي كما هي من نموذج نتيجة الدفعة في قاعدة البيانات،
          بدون إعادة حساب. عمود الفترة هو نفس الحقائق مقيّدة بتاريخ الفترة.
        </caption>
        <thead>
          <tr>
            <th scope="col">الدفعة</th>
            <th scope="col">الحالة</th>
            <th scope="col" className="num">إيراد حتى الآن</th>
            <th scope="col" className="num">محصَّل نقدًا</th>
            <th scope="col" className="num">تكلفة حتى الآن</th>
            <th scope="col" className="num">النتيجة حتى الآن</th>
            <th scope="col" className="num">إيراد الفترة</th>
            <th scope="col" className="num">تكلفة الفترة</th>
            <th scope="col" className="num">نتيجة الفترة</th>
          </tr>
        </thead>
        <tbody>
          {report.batches.map((batch) => {
            const negative = Number(batch.resultToDateMinorUnits) < 0;
            return (
              <tr key={batch.cohortId}>
                <th scope="row">{batch.reference}</th>
                <td data-label="الحالة">
                  {batch.closedAt ? `مغلقة · ${batch.closedAt.slice(0, 10)}` : 'مفتوحة'}
                </td>
                <td className="num" data-label="إيراد حتى الآن">
                  {formatMinorUnits(batch.revenueToDateMinorUnits, batch.currency)}
                </td>
                <td className="num" data-label="محصَّل نقدًا">
                  {formatMinorUnits(batch.cashCollectedMinorUnits, batch.currency)}
                </td>
                <td className="num" data-label="تكلفة حتى الآن">
                  {formatMinorUnits(batch.costToDateMinorUnits, batch.currency)}
                </td>
                <td className={`num ${negative ? 'negative' : ''}`.trim()} data-label="النتيجة حتى الآن">
                  <strong>{formatMinorUnits(batch.resultToDateMinorUnits, batch.currency)}</strong>
                </td>
                <td className="num" data-label="إيراد الفترة">{money(batch.revenueInPeriod)}</td>
                <td className="num" data-label="تكلفة الفترة">{money(batch.costInPeriod)}</td>
                <td className="num" data-label="نتيجة الفترة">{money(batch.resultInPeriod)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
      <ShowAllRows count={report.batches.length} limit={6} />
    </RowLimit>
  );
}

function Limits({ report }: Readonly<{ report: FarmReport }>) {
  const statuses = [...new Set(report.batches.map((batch) => batch.cogsStatus))];
  return (
    <ul className="stack">
      <li>
        <strong>لا تكلفة بضاعة مباعة في هذا التقرير.</strong>
        <p className="muted">
          حالة تكلفة البضاعة في النموذج: {statuses.map((status) => formatMetricStatus(status)).join(' · ') || NO_VALUE}.
          النتيجة هنا تشغيلية (إيراد مسجّل ناقص تكلفة محمَّلة)، وليست ربحًا قابلًا للتوزيع.
        </p>
      </li>
      <li>
        <strong>لا تقييم للأصل الحيوي ولا للحي غير المباع.</strong>
        <p className="muted">
          الحالة: {formatMetricStatus(report.batches[0]?.biologicalAssetValueStatus ?? '')} ·{' '}
          {formatMetricStatus(report.batches[0]?.unsoldLiveValueStatus ?? '')}. لا يخمّن التقرير قيمة لم يعترف بها النظام.
        </p>
      </li>
      <li>
        <strong>العملات لا تُجمع معًا.</strong>
        <p className="muted">
          كل مبلغ يظهر بعملته. عند وجود عملتين في نفس الخلية يظهران منفصلين بعلامة +، ولا يوجد سعر تحويل العملة في النظام.
        </p>
      </li>
      <li>
        <strong>لا يوجد إجمالي واحد للربح.</strong>
        <p className="muted">
          الإيراد يخص الدفعة، والتكلفة تُحمَّل على الدفعة بسياسة موثقة. جمع دفعتين في رقم واحد يفقد أثر التحميل.
        </p>
      </li>
    </ul>
  );
}

export default async function LivestockFarmReportPage({
  params,
  searchParams,
}: Readonly<{
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}>) {
  const { projectId } = await params;
  const range = readReportRange(await searchParams);
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();

  const [membership, cohorts, quantityEvents, weightEvents, feedIssues, attributions, sales, saleLines, fcr, issues, feedCost] =
    await Promise.all([
      getCurrentMembership(project.organization_id),
      getLivestockCohortResults(projectId),
      getLivestockQuantityEvents(projectId),
      getLivestockWeightEvents(projectId),
      getFeedIssues(projectId),
      getLivestockCostAttributions(projectId),
      getLivestockSales(projectId),
      getLivestockSaleLines(projectId),
      getFcrMetrics(projectId),
      getLivestockCohortIssues(projectId),
      getFeedCostMetrics(projectId),
    ]);
  if (!membership) {
    return (
      <ForbiddenCard
        projectId={projectId}
        message="لا تسمح عضويتك الحالية بقراءة تقرير المزرعة."
      />
    );
  }

  const recognizedOn = new Map(
    sales
      .filter((sale) => sale.recognition_date)
      .map((sale) => [sale.sale_id, sale.recognition_date as string]),
  );
  const saleCurrency = new Map(sales.map((sale) => [sale.sale_id, sale.currency]));
  const recognizedSaleLines = saleLines
    .filter((line) => recognizedOn.has(line.sale_id))
    .map((line) => ({
      cohort_id: line.cohort_id,
      line_amount_minor_units: line.line_amount_minor_units,
      currency: saleCurrency.get(line.sale_id) ?? project.reporting_currency,
      recognized_on: recognizedOn.get(line.sale_id) as string,
    }));

  const report = buildFarmReport({
    range,
    cohorts,
    quantityEvents,
    weightEvents,
    feedIssues,
    costAttributions: attributions,
    recognizedSaleLines,
    fcrMetrics: fcr,
    feedCostMetrics: feedCost,
    integrityIssues: issues,
  });

  const today = new Date();
  const monthStart = isoDay(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)));
  const last30 = isoDay(new Date(today.getTime() - 29 * 86_400_000));
  const todayDay = isoDay(today);

  return (
    <section className="stack">
      <WorkspaceChrome
        projectId={projectId}
        active="livestock-report"
        sector="LIVESTOCK"
        title="تقرير المزرعة"
        subtitle={`${project.name} · الأعداد والوزن والتكلفة والنتيجة لكل دفعة`}
        internalReference={project.internal_reference}
        lifecycleState={project.lifecycle_state}
        actions={<PrintButton />}
      />
      <PlainIntro page="project-livestock-report" />

      <form
        method="get"
        className="card filter-bar period-filter"
        aria-label="تحديد فترة التقرير"
      >
        <label>
          <span>من تاريخ</span>
          <input type="date" name="from" defaultValue={range.from} />
        </label>
        <label>
          <span>إلى تاريخ</span>
          <input type="date" name="to" defaultValue={range.to} />
        </label>
        <button type="submit" className="button">تطبيق</button>
        <div className="filter-chips">
          <Link className="button secondary sm" href={presetHref(projectId, '', '')}>كل الفترة</Link>
          <Link className="button secondary sm" href={presetHref(projectId, monthStart, todayDay)}>هذا الشهر</Link>
          <Link className="button secondary sm" href={presetHref(projectId, last30, todayDay)}>آخر ٣٠ يومًا</Link>
          <span className="muted">
            {isRangeEmpty(range)
              ? 'تعرض الآن كل الفترة المسجلة.'
              : `تعرض الآن من ${range.from || 'البداية'} إلى ${range.to || 'اليوم'}.`}{' '}
            الأعداد الحالية والنتيجة حتى الآن لا تتأثر بالفترة؛ الذي يتغيّر هو حركة الفترة وتكاليفها وإيرادها.
          </span>
        </div>
      </form>

      {report.batches.length === 0 ? (
        <EmptyState
          title="لا توجد دفعات بعد"
          description="سجّل موقعًا وقطيعًا ودفعة أولًا، ثم عد إلى هنا لترى تقرير المزرعة."
          action={
            <Link className="button" href={`/projects/${projectId}/livestock`}>
              فتح المواقع والقطعان
            </Link>
          }
        />
      ) : (
        <>
                <Section id="summary" title="ملخص الفترة">
                  <PeriodSummary report={report} />
                  {report.negativeBatches > 0 ? (
                    <p className="error">
                      {report.negativeBatches} دفعة نتيجتها حتى الآن سالبة. راجع تكاليفها المحمَّلة وإيرادها في القسم الأخير.
                    </p>
                  ) : null}
                  {report.batches.some((batch) => batch.hardIssueCodes.length > 0) ? (
                    <p className="error">
                      {report.batches.filter((batch) => batch.hardIssueCodes.length > 0).length} دفعة عندها خلل مانع في
                      بياناتها ({[...new Set(report.batches.flatMap((batch) => batch.hardIssueCodes))].join(' · ')}). معدل
                      النفوق لا يُعرض لها حتى تتطابق أحداثها مع عددها؛ راجع سلامة البيانات في مساحة المشروع.
                    </p>
                  ) : null}
                </Section>

                <CompactTabs
                  label="تفاصيل تقرير المزرعة"
                  items={[
                    { href: '#batches', label: 'العدد والحركة' },
                    { href: '#weights', label: 'الوزن والزيادة' },
                    { href: '#costs', label: 'التكاليف' },
                    { href: '#feed-cost-per-kg-gain', label: 'الكيلو المكتسب' },
                    { href: '#results', label: 'النتيجة' },
                    { href: '#limits', label: 'حدود التقرير' },
                  ]}
                  panels={{
                    '#batches': (
                      <>
      <Section
                  id="batches"
                  title="العدد والحركة لكل دفعة"
                  description="العدد الحالي من النموذج، والحركة من الأحداث المسجلة داخل الفترة."
                >
                  <h3>العدد حسب النوع</h3>
                  <HeadcountByType report={report} />
                  <BatchTable report={report} />
                </Section>

                </>
              ),
              '#weights': (
                <>
      <Section
                  id="weights"
                  title="حركة الوزن والزيادة اليومية"
                  description="الزيادة اليومية للدفعة، بشرط قابلية الوزنين للمقارنة."
                >
                  <WeightTable report={report} />
                </Section>

                </>
              ),
              '#costs': (
                <>
      <Section
                  id="costs"
                  title="تكلفة العلف والصحة لكل دفعة"
                  description="من التكاليف المحمَّلة على الدفعة، بفئات الصرف."
                >
                  <StatGrid label="تكاليف الفترة" density="compact">
                    <Stat label="تكلفة العلف في الفترة" value={money(report.totals.feedCost)} />
                    <Stat label="تكلفة الصحة والعلاج في الفترة" value={money(report.totals.healthCost)} />
                    <Stat label="التكلفة المحمَّلة في الفترة" value={money(report.totals.costInPeriod)} />
                  </StatGrid>
                  <CostTable report={report} />
                </Section>

                </>
              ),
              '#feed-cost-per-kg-gain': (
                <>
      <Section
                  id="feed-cost-per-kg-gain"
                  title="تكلفة الكيلو المكتسب"
                  description="قيمة العلف المصروف في نافذة الوزنين ÷ كجم زيادة الوزن، والسبب مذكور لما لا يكفي الدليل."
                >
                  <FeedCostPerKgGain report={report} />
                </Section>

                </>
              ),
              '#results': (
                <>
      <Section
                  id="results"
                  title="النتيجة لكل دفعة حتى الآن وفي الفترة"
                  description="حتى الآن من نموذج نتيجة الدفعة، والفترة من نفس الحقائق مقيّدة بالتاريخ."
                >
                  <ResultTable report={report} />
                </Section>

                </>
              ),
              '#limits': (
                <>
                <Section id="limits" title="ما لا يقوله هذا التقرير">
                  <Limits report={report} />
                </Section>
                </>
              ),
            }}
          />
        </>
      )}
    </section>
  );
}
