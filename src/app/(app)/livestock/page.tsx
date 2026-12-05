import { Suspense } from 'react';
import Link from 'next/link';
import { getActiveOrganization } from '@/features/organizations/context';
import { EmptyState, PageHeader, PageSkeleton, Section, Stat, StatGrid, StatusBadge } from '@/shared/ui';
import { formatMinorUnits } from '@/shared/money';
import { presentRollup } from '@/shared/money/by-currency';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { RowLimit, ShowAllRows } from '@/shared/ui/show-all-rows';
import { loadLivestockDashboardInput } from '@/features/livestock/dashboard-queries';
import {
  buildLivestockDashboard,
  dayOf,
  describeRange,
  formatRate,
  parseDateRange,
  presetRange,
  shiftDay,
  type LivestockDashboard,
} from '@/features/livestock/dashboard';
import {
  COHORT_STATE_LABEL,
  COMMERCIAL_QUANTITY_EVENT_LABEL,
  DISPOSAL_METHOD_LABEL,
  MORTALITY_CAUSE_LABEL,
  PURPOSE_LABEL,
  QUANTITY_EVENT_LABEL,
  SPECIES_LABEL,
  WEIGHT_MEANING_LABEL,
  WEIGHT_METHOD_LABEL,
  formatMetricStatus,
} from '@/features/livestock/labels';
import { FCR_STATUS_LABEL } from '@/features/livestock/operations-labels';
import { FarmHome } from '@/features/livestock/farm-home';
import { DemoShowcaseCard } from '@/features/livestock/demo-showcase-card';
import { newCommandNonce } from '@/features/livestock/idempotency';
import { PrintButton } from './print-button';

export const dynamic = 'force-dynamic';

const NO_WEIGHT = 'لا يوجد وزن مسجل';
const NOT_AVAILABLE = 'غير متاح';
const WEIGHT_UNIT_AR: Record<string, string> = { KG: 'كجم', LITER: 'لتر' };
const ACTIVITY_KIND_LABEL: Record<string, string> = {
  QUANTITY: 'حركة عدد',
  WEIGHT: 'وزن',
  FEED: 'علف',
  MOVEMENT: 'نقل',
  SALE: 'بيع',
  PURCHASE: 'شراء',
};

function quantityEventLabel(eventType: string, fallback: string): string {
  return QUANTITY_EVENT_LABEL[eventType] ?? COMMERCIAL_QUANTITY_EVENT_LABEL[eventType] ?? fallback;
}

const dateTime = (value: string) => new Date(value).toLocaleString('ar-EG');

function exportHref(dashboard: LivestockDashboard): string {
  const params = new URLSearchParams();
  if (dashboard.range.from) params.set('from', dashboard.range.from);
  if (dashboard.range.to) params.set('to', dashboard.range.to);
  const query = params.toString();
  return `/api/livestock-dashboard/export${query ? `?${query}` : ''}`;
}

function PeriodFilter({ dashboard, today }: Readonly<{ dashboard: LivestockDashboard; today: string }>) {
  const presets = [
    { label: 'آخر 30 يومًا', range: presetRange(30) },
    { label: 'آخر 90 يومًا', range: { from: shiftDay(today, -89), to: today } },
    { label: 'كل الفترة', range: { from: null, to: null } },
  ];
  return (
    <form className="card filter-bar period-filter" method="get" aria-label="ترشيح فترة اللوحة">
      <label>
        <span>من تاريخ</span>
        <input type="date" name="from" defaultValue={dashboard.range.from ?? ''} />
      </label>
      <label>
        <span>إلى تاريخ</span>
        <input type="date" name="to" defaultValue={dashboard.range.to ?? ''} />
      </label>
      <button type="submit" className="button">تطبيق</button>
      <div className="filter-chips">
        {presets.map((preset) => {
          const params = new URLSearchParams();
          if (preset.range.from) params.set('from', preset.range.from);
          if (preset.range.to) params.set('to', preset.range.to);
          const query = params.toString();
          return (
            <Link key={preset.label} className="button secondary sm" href={`/livestock${query ? `?${query}` : ''}`}>
              {preset.label}
            </Link>
          );
        })}
        <span className="muted">
          الفترة المطبقة الآن: {describeRange(dashboard.range)} · التكلفة والعلف والنفوق والحركات تتبعها،
          والأعداد والنتيجة حالة «حتى الآن».
        </span>
      </div>
    </form>
  );
}

function MoneyByCurrency({
  rows,
}: Readonly<{ rows: ReadonlyArray<{ label: string; rollups: LivestockDashboard['periodCost']; basis: string }> }>) {
  const flattened = rows.flatMap((row) =>
    row.rollups.map((rollup) => ({ label: row.label, rollup, basis: row.basis })),
  );
  if (flattened.length === 0) {
    return <p className="muted">لا توجد مبالغ مسجلة في هذه الفترة. الغياب ليس صفرًا.</p>;
  }
  return (
    <div className="table-wrap">
      <table className="table-stackable">
        <caption className="sr-only">الإجماليات المالية حسب العملة</caption>
        <thead>
          <tr>
            <th scope="col">البيان</th>
            <th scope="col">العملة</th>
            <th scope="col">المبلغ</th>
            <th scope="col">الأساس</th>
          </tr>
        </thead>
        <tbody>
          {flattened.map((row) => (
            <tr key={`${row.label}-${row.rollup.currency}`}>
              <td data-label="البيان">{row.label}</td>
              <td data-label="العملة">{row.rollup.currency || '—'}</td>
              <td className="num" data-label="المبلغ">{presentRollup(row.rollup)}</td>
              <td className="muted" data-label="الأساس">{row.basis}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function LivestockDashboardPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ from?: string; to?: string }> }>) {
  const query = await searchParams;
  const range = parseDateRange(query.from, query.to);
  const { organization: org } = await getActiveOrganization();
  if (!org) {
    return (
      <EmptyState
        title="لنبدأ بإنشاء منظمتك"
        description="لوحة المزرعة تجمع مشاريع الثروة الحيوانية داخل منظمتك."
        action={<Link className="button" href="/onboarding">إنشاء منظمة</Link>}
      />
    );
  }

  // The shell paints before the read models answer. Everything that needs them
  // streams in behind one skeleton, and it reads them once: the dashboard input
  // is loaded in `FarmScreen` and handed to both halves of the screen.
  return (
    <div className="stack-lg farm-screen">
      <Suspense fallback={<PageSkeleton blocks={4} />}>
        <FarmScreen orgId={org.id} orgName={org.name} range={range} />
      </Suspense>
    </div>
  );
}

/** The whole farm body: today's numbers on top, the period summary below. */
async function FarmScreen({
  orgId,
  orgName,
  range,
}: Readonly<{ orgId: string; orgName: string; range: ReturnType<typeof parseDateRange> }>) {
  const input = await loadLivestockDashboardInput(orgId);
  return (
    <>
      <FarmHome data={{ orgName, input }} />
      <FarmSummary input={input} orgName={orgName} range={range} organizationId={orgId} />
    </>
  );
}

/** Everything below «مزرعتك اليوم»: the period summary and its tabs. */
function FarmSummary({
  input,
  orgName,
  range,
  organizationId,
}: Readonly<{
  input: Awaited<ReturnType<typeof loadLivestockDashboardInput>>;
  orgName: string;
  range: ReturnType<typeof parseDateRange>;
  organizationId: string;
}>) {
  if (input.projects.length === 0) {
    return (
      <section className="stack-lg">
        <PageHeader eyebrow={orgName} title="لوحة المزرعة" description="ملخص واحد لكل مشاريع الثروة الحيوانية." />
        <EmptyState
          title="لا توجد مشاريع ثروة حيوانية بعد"
          description="اللوحة تقرأ من مشاريع الثروة الحيوانية. أنشئ مشروعًا أولًا لتظهر الدفعات والأعداد والنتيجة."
          action={<Link className="button" href="/intake">إدخال مشروع</Link>}
        />
        <DemoShowcaseCard mode="fill" organizationId={organizationId} nonce={newCommandNonce()} />
      </section>
    );
  }

  const dashboard = buildLivestockDashboard(input, range);
  const today = dashboard.range.to ?? dayOf(new Date().toISOString()) ?? new Date().toISOString().slice(0, 10);
  const moneyRows = [
    {
      label: 'التكلفة المنسوبة في الفترة',
      rollups: dashboard.periodCost,
      basis: 'تكلفة منسوبة على الدفعات من تسجيلات منشورة، بعملة كل تسجيل',
    },
    { label: 'منها اقتناء', rollups: dashboard.periodAcquisitionCost, basis: 'تكلفة اقتناء منسوبة' },
    { label: 'منها تشغيل', rollups: dashboard.periodOperatingCost, basis: 'علف وصحة وعمالة ومرافق ونقل' },
    { label: 'الإيراد المعترف به', rollups: dashboard.revenueByCurrency, basis: 'حتى الآن' },
    { label: 'النقد المحصل', rollups: dashboard.collectedByCurrency, basis: 'حتى الآن' },
    { label: 'المستحق على المشترين', rollups: dashboard.receivableByCurrency, basis: 'حتى الآن' },
    {
      label: 'النتيجة التشغيلية حتى الآن',
      rollups: dashboard.resultByCurrency,
      basis: 'إيراد مسجّل ناقص تكلفة تشغيل منسوبة — ليست ربحًا قابلًا للتوزيع',
    },
  ];

  return (
    <section className="stack-lg" aria-labelledby="farm-summary-title">
      <header className="page-header">
        <div className="page-header-main">
          <p className="muted eyebrow">{`${orgName} · ${dashboard.projectCount} مشروع ثروة حيوانية`}</p>
          <div className="page-title-row">
            <h2 id="farm-summary-title">ملخص المزرعة</h2>
          </div>
          <p className="muted page-description">الدفعات المفتوحة والرؤوس والتكلفة والعلف والنفوق والوزن والنتيجة التشغيلية حتى الآن، من قراءات النظام المعتمدة. كل عملة تُعرض منفصلة، ولا يُجمع بين عملتين.</p>
        </div>
        <div className="page-actions">
          <PrintButton />
          <a className="button secondary" href={exportHref(dashboard)}>تصدير CSV</a>
        </div>
      </header>

      <div className="print-only">
        <strong>{orgName} · لوحة المزرعة</strong>
        <p className="muted">الفترة: {describeRange(dashboard.range)}</p>
      </div>

      <PeriodFilter dashboard={dashboard} today={today} />

      <StatGrid label="ملخص المزرعة" density="compact">
        <Stat
          label="الدفعات المفتوحة"
          value={dashboard.openCohortCount}
          hint={`من ${dashboard.cohortCount} دفعة مسجلة`}
        />
        <Stat label="الرؤوس الآن" value={dashboard.headsNow} hint="مجموع أعداد الدفعات المفتوحة" />
        <Stat
          label="معدل النفوق التراكمي"
          value={formatRate(dashboard.cumulativeMortality)}
          hint="النفوق ÷ (الافتتاحي + كل ما دخل)"
        />
        <Stat
          label="النفوق في الفترة"
          value={dashboard.periodMortalityHeads}
          hint={`${dashboard.periodMortalityEvents} واقعة`}
          tone={dashboard.periodMortalityHeads > 0 ? 'negative' : 'neutral'}
        />
        <Stat
          label="الذبح في الفترة"
          value={dashboard.periodSlaughterHeads}
          hint={`${dashboard.periodSlaughterEvents} عملية ذبح · غير محسوب نفوق`}
        />
        <Stat
          label="المواليد في الفترة"
          value={dashboard.periodBirthsHeads}
          hint={`${dashboard.periodBirthEvents} واقعة ولادة`}
          tone={dashboard.periodBirthsHeads > 0 ? 'positive' : 'neutral'}
        />
        <Stat label="علف الفترة (كجم)" value={dashboard.periodFeedKg} hint={`${dashboard.periodFeedIssueCount} واقعة علف`} />
      </StatGrid>

      <div className="stat-grid stat-grid-compact stat-grid-wide" role="group" aria-label="المال حسب العملة">
        {dashboard.periodCost.length === 0 ? (
          <Stat label="التكلفة المنسوبة في الفترة" value="—" hint="لا توجد تكلفة منسوبة مسجلة" />
        ) : (
          dashboard.periodCost.map((rollup) => (
            <Stat
              key={`cost-${rollup.currency}`}
              label={`التكلفة المنسوبة — ${rollup.currency || 'عملة غير معروفة'}`}
              value={presentRollup(rollup)}
              hint="تكلفة الفترة المختارة"
            />
          ))
        )}
        {dashboard.resultByCurrency.length === 0 ? (
          <Stat label="النتيجة التشغيلية حتى الآن" value="—" hint="لا توجد نتيجة مسجلة" />
        ) : (
          dashboard.resultByCurrency.map((rollup) => (
            <Stat
              key={`result-${rollup.currency}`}
              label={`النتيجة التشغيلية حتى الآن — ${rollup.currency || 'عملة غير معروفة'}`}
              value={presentRollup(rollup)}
              hint="ليست ربحًا قابلًا للتوزيع"
              tone={rollup.minorUnits < 0n ? 'negative' : 'positive'}
            />
          ))
        )}
      </div>

      <CompactTabs
        label="تفاصيل لوحة المزرعة"
        items={[
          { href: '#batches', label: 'الدفعات والأعداد' },
          { href: '#weight', label: 'الوزن والتغذية' },
          { href: '#cost', label: 'التكلفة والنتيجة' },
          { href: '#totals', label: 'الإجماليات بالعملة' },
          { href: '#events', label: 'الولادات والنفوق' },
          { href: '#activity', label: 'آخر الحركات' },
          { href: '#limits', label: 'حدود التقرير' },
        ]}
        panels={{
          '#batches': (
            <>
      <Section
              id="batches"
              title="الدفعات والأعداد والنفوق"
              description="الأعداد حالة حالية من حركة الكميات المعتمدة. معدل النفوق تراكمي من الافتتاحي وكل ما دخل الدفعة."
            >
              {dashboard.cohorts.length === 0 ? (
                <EmptyState compact title="لا توجد دفعات بعد" description="سجّل قطيعًا ودفعة لتظهر الأعداد" headingLevel={3} />
              ) : (
                <RowLimit limit={6}>
                  <div className="table-wrap">
                    <table className="table-stackable">
                      <caption className="sr-only">الدفعات المفتوحة وأعدادها ومعدل النفوق</caption>
                    <thead>
                      <tr>
                        <th scope="col">الدفعة</th>
                        <th scope="col">القطيع والنوع</th>
                        <th scope="col">العدد الآن</th>
                        <th scope="col">المواليد التراكمي</th>
                        <th scope="col">النفوق التراكمي</th>
                        <th scope="col">معدل النفوق</th>
                        <th scope="col">نفوق الفترة</th>
                        <th scope="col">مواليد الفترة</th>
                        <th scope="col">الذبح التراكمي</th>
                        <th scope="col">ذبح الفترة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dashboard.cohorts.map((cohort) => (
                        <tr key={cohort.cohortId}>
                          <td data-label="الدفعة">
                            <strong>{cohort.cohortReference}</strong>{' '}
                            {cohort.isOpen ? <StatusBadge tone="success">مفتوحة</StatusBadge> : (
                              <StatusBadge tone="neutral">
                                {COHORT_STATE_LABEL[cohort.lifecycleState] ?? cohort.lifecycleState}
                              </StatusBadge>
                            )}
                            <br />
                            <small className="muted">{cohort.projectName}</small>
                          </td>
                          <td data-label="القطيع والنوع">
                            {cohort.herdName}
                            <br />
                            <small className="muted">
                              {SPECIES_LABEL[cohort.species] ?? cohort.species} · {PURPOSE_LABEL[cohort.purpose] ?? cohort.purpose}
                            </small>
                          </td>
                          <td className="num" data-label="العدد الآن">{cohort.currentQuantity}</td>
                          <td className="num" data-label="المواليد التراكمي">{cohort.births}</td>
                          <td className="num" data-label="النفوق التراكمي">{cohort.mortalityHeads}</td>
                          <td className="num" data-label="معدل النفوق">
                            {formatRate(cohort.mortalityRate)}
                            <br />
                            <small className="muted">
                              {cohort.mortalityRate ? `${cohort.mortalityRate.deaths} من ${cohort.mortalityRate.population}` : 'لا يوجد أساس'}
                            </small>
                          </td>
                          <td className="num" data-label="نفوق الفترة">
                            {cohort.periodMortalityHeads}
                            {cohort.periodMortalityByCause.length > 0 ? (
                              <>
                                <br />
                                <small className="muted">
                                  {cohort.periodMortalityByCause
                                    .map((row) => `${MORTALITY_CAUSE_LABEL[row.cause] ?? row.cause}: ${row.heads}`)
                                    .join(' · ')}
                                </small>
                        </>
                      ) : null}
                    </td>
                    <td className="num" data-label="مواليد الفترة">{cohort.periodBirths}</td>
                    <td className="num" data-label="الذبح التراكمي">{cohort.slaughteredHeads}</td>
                    <td className="num" data-label="ذبح الفترة">{cohort.periodSlaughterHeads}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <ShowAllRows count={dashboard.cohorts.length} limit={6} />
          </RowLimit>
        )}
      </Section>

            </>
          ),
          '#weight': (
            <>
      <Section
              id="weight"
              title="الوزن والتغذية لكل دفعة"
              description="آخر وزن مسجل كما هو، بمعناه وطريقته. العلف مشترى ويُقيَّد تكلفة على الدفعة: الكمية من وقائع العلف، والمبلغ من التقييدات المنسوبة فقط — لا يوجد إنتاج علف ذاتي. الزيادة اليومية تُشتق فقط من زيادة وزن يقبلها معامل التحويل الغذائي، وإلا تبقى غير متاحة."
            >
              <StatGrid label="العلف في الفترة" density="compact">
                <Stat label="علف الفترة (كجم)" value={dashboard.periodFeedKg} hint={`${dashboard.periodFeedIssueCount} واقعة علف`} />
                <Stat label="علف الفترة (لتر)" value={dashboard.periodFeedLiters} hint="كمية لا مبلغ" />
              </StatGrid>
              <div className="table-wrap">
                <table className="table-stackable">
                  <caption className="sr-only">الوزن والزيادة اليومية والعلف لكل دفعة</caption>
                  <thead>
                    <tr>
                      <th scope="col">الدفعة</th>
                      <th scope="col">آخر وزن</th>
                      <th scope="col">الزيادة اليومية</th>
                      <th scope="col">معامل التحويل الغذائي</th>
                      <th scope="col">علف الفترة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.cohorts.map((cohort) => (
                      <tr key={`feed-${cohort.cohortId}`}>
                        <td data-label="الدفعة"><strong>{cohort.cohortReference}</strong></td>
                        <td data-label="آخر وزن">
                          {cohort.latestWeight ? (
                            <>
                              {cohort.latestWeight.value} {WEIGHT_UNIT_AR[cohort.latestWeight.unit] ?? cohort.latestWeight.unit}
                              <br />
                              <small className="muted">
                                {WEIGHT_MEANING_LABEL[cohort.latestWeight.meaning] ?? cohort.latestWeight.meaning}
                                {' · '}
                                {WEIGHT_METHOD_LABEL[cohort.latestWeight.method] ?? cohort.latestWeight.method}
                                {cohort.latestWeight.isEstimate ? ' · تقديري' : ''}
                              </small>
                      </>
                    ) : (
                      <span className="muted">{NO_WEIGHT}</span>
                    )}
                  </td>
                  <td className="num" data-label="الزيادة اليومية">
                    {cohort.dailyGainKg !== null ? (
                      <>
                              {cohort.dailyGainKg} كجم/يوم
                              <br />
                              <small className="muted">
                                {cohort.gainKg} كجم على {cohort.gainDays} يومًا (إجمالي الدفعة)
                              </small>
                      </>
                    ) : (
                      <span className="muted">{NOT_AVAILABLE}</span>
                    )}
                  </td>
                  <td data-label="معامل التحويل الغذائي">
                    {cohort.fcr ?? <span className="muted">{NOT_AVAILABLE}</span>}
                    <br />
                    <small className="muted">{FCR_STATUS_LABEL[cohort.fcrStatus] ?? cohort.fcrStatus}</small>
                  </td>
                  <td className="num" data-label="علف الفترة">
                    {cohort.periodFeedKg} كجم
                    {cohort.periodFeedLiters !== '0' ? <><br />{cohort.periodFeedLiters} لتر</> : null}
                    <br />
                    <small className="muted">{cohort.periodFeedIssueCount} واقعة</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

            </>
          ),
          '#cost': (
            <>
      <Section
              id="cost"
              title="التكلفة والنتيجة لكل دفعة"
              description="النتيجة التشغيلية حتى الآن لكل دفعة بعملتها. لا تُضاف دفعتان بعملتين مختلفتين، ولا تُقدَّر قيمة الرؤوس الحية."
            >
              <div className="table-wrap">
                <table className="table-stackable">
                  <caption className="sr-only">تكلفة الفترة والنتيجة التشغيلية لكل دفعة</caption>
                  <thead>
                    <tr>
                      <th scope="col">الدفعة</th>
                      <th scope="col">تكلفة الفترة</th>
                      <th scope="col">النتيجة حتى الآن</th>
                      <th scope="col">ما لا يُقدَّر</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.cohorts.map((cohort) => (
                      <tr key={`result-${cohort.cohortId}`}>
                        <td data-label="الدفعة">
                          <strong>{cohort.cohortReference}</strong>
                          <br />
                          <small className="muted">{cohort.projectName}</small>
                        </td>
                        <td className="num" data-label="تكلفة الفترة">
                          {cohort.periodCost.length === 0 ? (
                            <span className="muted">لا توجد تكلفة منسوبة في الفترة</span>
                          ) : (
                            cohort.periodCost.map((cost) => (
                              <div key={cost.currency}>{formatMinorUnits(cost.minorUnits, cost.currency)}</div>
                            ))
                          )}
                        </td>
                        <td className="num" data-label="النتيجة حتى الآن">
                          {cohort.result ? (
                            <>
                              <strong>{formatMinorUnits(cohort.result.operatingResultMinorUnits, cohort.result.currency)}</strong>
                              <br />
                              <small className="muted">
                                إيراد {formatMinorUnits(cohort.result.recognizedRevenueMinorUnits, cohort.result.currency)} −
                                تكلفة {formatMinorUnits(cohort.result.operatingCostMinorUnits, cohort.result.currency)}
                              </small>
                      </>
                    ) : (
                      <span className="muted">{NOT_AVAILABLE}</span>
                    )}
                  </td>
                  <td data-label="ما لا يُقدَّر">
                    {cohort.result ? (
                      <small className="muted">
                        {formatMetricStatus(cohort.result.cogsStatus)}
                        <br />
                        تقييم الأصل الحيوي: {formatMetricStatus(cohort.result.biologicalAssetValueStatus)}
                        <br />
                        عدد حي غير مباع: {cohort.result.unsoldLiveQuantity}
                      </small>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

            </>
          ),
          '#totals': (
            <>
      <Section
              id="totals"
              title="الإجماليات حسب العملة"
              description="كل صف بعملته. لا يوجد سعر تحويل العملة في المنتج، فلا يوجد إجمالي واحد عبر العملات."
            >
              <MoneyByCurrency rows={moneyRows} />
            </Section>

            </>
          ),
          '#events': (
            <>
      <Section
              id="events"
              title="الولادات والنفوق في الفترة"
              description="كل واقعة ولادة وكل واقعة نفوق كما سُجلت على دفعة: التاريخ والعدد والسبب وطريقة التخلص والدليل. لا تُختصر في رقم واحد، لأنها العمل اليومي نفسه."
            >
              {(() => {
                const rows = dashboard.quantityLog.filter(
                  (entry) => entry.eventType === 'BIRTH' || entry.eventType === 'MORTALITY',
                );
                if (rows.length === 0) {
                  return (
                    <EmptyState
                      compact
                      title="لا توجد ولادات أو نفوق في هذه الفترة"
                      description="وسّع الفترة لعرض الوقائع المسجلة"
                      headingLevel={3}
                    />
                  );
                }
                return (
                  <div className="table-wrap">
                    <table className="table-stackable">
                      <caption className="sr-only">وقائع الولادة والنفوق في الفترة المختارة</caption>
                      <thead>
                        <tr>
                          <th scope="col">التاريخ</th>
                          <th scope="col">الدفعة</th>
                          <th scope="col">الواقعة</th>
                          <th scope="col">العدد</th>
                          <th scope="col">السبب</th>
                          <th scope="col">طريقة التخلص</th>
                          <th scope="col">الدليل</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((entry) => (
                          <tr key={entry.id}>
                            <td data-label="التاريخ">{dateTime(entry.at)}</td>
                            <td data-label="الدفعة">
                              <strong>{entry.cohortReference}</strong>
                              <br />
                              <small className="muted">{entry.projectName}</small>
                            </td>
                            <td data-label="الواقعة">{quantityEventLabel(entry.eventType, entry.eventLabel)}</td>
                            <td className="num" data-label="العدد">{entry.quantity}</td>
                            <td data-label="السبب">
                              {entry.causeCategory ? (
                                <>
                                  {MORTALITY_CAUSE_LABEL[entry.causeCategory] ?? entry.causeCategory}
                                  {entry.causeDetail ? <><br /><small className="muted">{entry.causeDetail}</small></> : null}
                          </>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td data-label="طريقة التخلص">
                        {entry.disposalMethod ? (
                          DISPOSAL_METHOD_LABEL[entry.disposalMethod] ?? entry.disposalMethod
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td data-label="الدليل">{entry.evidenceReference ?? <span className="muted">بلا دليل مسجل</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
      </Section>

            </>
          ),
          '#activity': (
            <>
      <Section id="activity" title="آخر الحركات" description={`${describeRange(dashboard.range)} · الأحدث أولًا`}>
              {dashboard.activity.length === 0 ? (
                <EmptyState compact title="لا توجد حركات في هذه الفترة" description="وسّع الفترة لعرض الحركات" headingLevel={3} />
              ) : (
                <ol className="stack">
                  {dashboard.activity.map((item, index) => (
                    <li key={`${item.kind}-${item.at}-${item.cohortReference}-${index}`}>
                      <strong>
                        {ACTIVITY_KIND_LABEL[item.kind] ?? item.kind} · {item.cohortReference}
                      </strong>
                      <p>{item.label}</p>
                      <p className="muted">{item.detail}</p>
                      <small className="muted">
                        {item.at} · {item.projectName}
                      </small>
                    </li>
                  ))}
                </ol>
              )}
            </Section>

            </>
          ),
          '#limits': (
            <>
      <Section id="limits" title="ما لا يقوله هذا التقرير" description="حدود صريحة، لأن الرقم الذي لا يعلن أساسه يُقرأ كأنه أوسع مما هو.">
              <ul className="stack">
                {dashboard.disclosures.map((line) => (
                  <li key={line} className="muted">{line}</li>
                ))}
              </ul>
              {dashboard.unparseableAmountRows > 0 ? (
                <p className="error">
                  صفوف مالية غير مقروءة لم تُجمع: {dashboard.unparseableAmountRows}. راجعها قبل الاعتماد على الإجماليات.
                </p>
              ) : null}
            </Section>
            </>
          ),
        }}
      />
    </section>
  );
}
