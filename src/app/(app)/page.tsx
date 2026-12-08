import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getActiveOrganization } from '@/features/organizations/context';
import { getProjects } from '@/features/projects/queries';
import { getPortfolios } from '@/features/portfolios/queries';
import { SectorCards } from '@/features/assets/sector-cards';
import { getRegisteredAssets, getSectorPerformance } from '@/features/assets/queries';
import { getIntegritySignals, getOrganizationConsolidation } from '@/features/control/queries';
import { getSectorManagementResult } from '@/features/result/queries';
import {
  qualifiedResultViewFromRow,
  presentQualifiedResult,
  unclassifiedCaveatAr,
  RESULT_TERM_AR,
  type QualifiedResultView,
} from '@/features/result/qualified-result';
import { sectorLandingHref } from '@/features/workspace/nav';
import { isLivestockEdition, isSectorEnabled } from '@/features/workspace/edition';
import { PlainIntro } from '@/features/plain-language/plain-intro';
import { FocusHero } from '@/features/mobile-focus/focus-hero';
import { MobileFold } from '@/features/mobile-focus/mobile-fold';
import { SECTOR_LABEL } from '@/features/agriculture/labels';
import { formatMinorUnits } from '@/shared/money';
import { SEVERITY_LABEL, severityTone } from '@/features/projects/labels';
import {
  EmptyState,
  Figure,
  PageHeader,
  SectorChip,
  Section,
  Stat,
  StatGrid,
  StatusBadge,
} from '@/shared/ui';

const FX_STATUS_AR: Record<string, string> = {
  CONSOLIDATED_AT_RATE: 'مجمّع بسعر تحويل العملة مسجل',
  CONSOLIDATION_INCOMPLETE_NO_RATE_SNAPSHOT: 'التجميع غير مكتمل: سعر تحويل العملة مفقود',
  NO_REPORTING_CURRENCY: 'لم تُحدد عملة تقرير للمنظمة',
};

/**
 * Executive home. Decision order, not decoration order:
 *   1. what the organization holds (stat grid)
 *   2. what needs the owner's attention (integrity signals — raised above the
 *      money because an unattended exception invalidates the money)
 *   3. the consolidated financial position, with its FX basis stated
 *   4. sector performance, each row in its own currency
 *   5. the projects themselves
 *
 * Every figure keeps its basis visible. No total is shown without saying what
 * it was computed from and in which currency.
 */
export default async function Home({
  searchParams,
}: Readonly<{ searchParams: Promise<{ full?: string }> }>) {
  // Livestock edition: home and the farm dashboard are one screen, so
  // «الرئيسية» lands on it. The executive dashboard stays at /?full=1 under
  // "المزيد".
  if (isLivestockEdition() && (await searchParams).full !== '1') redirect('/livestock');
  const { organization: org } = await getActiveOrganization();
  if (!org) {
    return (
      <EmptyState
        title="لنبدأ بإنشاء منظمتك"
        description="المنظمة هي الحدود الآمنة لبيانات الاستثمار الخاصة بفريقك."
        action={<Link className="button" href={isLivestockEdition() ? '/setup' : '/onboarding'}>{isLivestockEdition() ? 'ابدأ' : 'إنشاء منظمة'}</Link>}
      />
    );
  }
  // Portfolios stay in the product (routes, data, screens) but the workspace is a
  // single company: the dashboard no longer opens them.
  const [allProjects, , allAssets, allSectorPerformance, allSectorResultRows, consolidation, allIntegritySignals] =
    await Promise.all([
      getProjects(org.id),
      getPortfolios(org.id),
      getRegisteredAssets(org.id),
      getSectorPerformance(org.id),
      getSectorManagementResult(org.id),
      getOrganizationConsolidation(org.id),
      getIntegritySignals(org.id),
    ]);

  const projects = allProjects.filter((p) => isSectorEnabled(p.sector));
  const assets = allAssets.filter((a) => isSectorEnabled(a.project_sector));
  const sectorPerformance = allSectorPerformance.filter((r) => isSectorEnabled(r.sector));
  const sectorResultRows = allSectorResultRows.filter((r) => isSectorEnabled(r.sector));

  const resultBySector = new Map<string, QualifiedResultView>();
  const resultRowBySector = new Map(
    sectorResultRows.map((row) => [`${row.sector}-${row.currency}`, row]),
  );
  let resultContractError: string | null = null;
  for (const row of sectorResultRows) {
    try {
      resultBySector.set(`${row.sector}-${row.currency}`, qualifiedResultViewFromRow(row));
    } catch (error) {
      resultContractError = error instanceof Error ? error.message : String(error);
    }
  }

  // The organization-wide consolidation is computed in the database across ALL
  // sectors and cannot be split by sector. In a single-sector edition it would
  // include money from sectors the user cannot see, so it is not shown; the
  // per-sector rows below stay.
  const consolidated = isLivestockEdition()
    ? null
    : (consolidation.find((row) => row.level === 'CONSOLIDATED') ?? null);
  const visibleProjectIds = new Set(projects.map((p) => p.id));
  const integritySignals = isLivestockEdition()
    ? allIntegritySignals.filter((s) => s.project_id !== null && visibleProjectIds.has(s.project_id))
    : allIntegritySignals;
  const canShowConsolidatedMoney =
    consolidated?.fx_status === 'CONSOLIDATED_AT_RATE' &&
    consolidated.org_reporting_currency !== null;
  const reportingCurrency = consolidated?.org_reporting_currency ?? null;
  const integritySubjects = integritySignals.reduce((sum, signal) => sum + signal.subject_count, 0);
  const criticalSignals = integritySignals.filter((signal) => signal.severity === 'CRITICAL');

  const firstProject = projects.at(0);
  // Livestock edition: cash is the sum of the visible (livestock) sector rows,
  // one line per currency. Never added across currencies.
  const cashLines = isLivestockEdition()
    ? sectorPerformance.map((r) => ({ key: `${r.sector}-${r.currency}`, currency: r.currency, value: formatMinorUnits(r.cash_balance_minor_units, r.currency) }))
    : [];
  const focusCash =
    cashLines.length === 1
      ? cashLines[0].value
      : cashLines.length > 1
        ? cashLines.map((l) => l.value).join(' · ')
        : consolidated &&
    canShowConsolidatedMoney &&
    reportingCurrency &&
    consolidated.converted_cash_balance_minor_units !== null
      ? formatMinorUnits(consolidated.converted_cash_balance_minor_units, reportingCurrency)
      : '—';
  const focusAction = firstProject
    ? { href: sectorLandingHref(firstProject.sector, firstProject.id), label: 'افتح مشروعك' }
    : { href: '/intake', label: 'ابدأ إدخال أول مشروع' };

  return (
    <section className="stack-lg dash-grid">
      <PlainIntro page="home" />
      <FocusHero
        orgName={org.name}
        numbers={[
          { label: 'مشاريع', value: projects.length },
          { label: 'أصول مسجلة', value: assets.length },
          { label: 'الخزنة', value: focusCash },
        ]}
        action={focusAction}
      />
      <PageHeader
        eyebrow={org.name}
        title="لوحة الإدارة التنفيذية"
        description="ملخص تشغيلي ومالي من الحقائق المسجلة فقط، بدون أرقام تقديرية أو تجميع عملات غير مكتمل."
        actions={
          <>
            <Link className="button" href="/projects/new">مشروع جديد</Link>
            <Link className="button secondary" href="/intake">إدخال مشروع حقيقي (مسار موجّه)</Link>
          </>
        }
      />

      <StatGrid label="ملخص المحفظة التشغيلية">
        <Stat label="المشاريع" value={projects.length} hint="فتح المشاريع" href="/projects" />
        <Stat label="الأصول المسجلة عبر القطاعات" value={assets.length} hint="فتح سجل الأصول" href="/assets" />
        <Stat
          label="موضوعات سلامة البيانات المفتوحة"
          value={integritySubjects}
          tone={criticalSignals.length ? 'negative' : undefined}
          hint={criticalSignals.length ? `${criticalSignals.length} إشارات حرجة` : 'لا توجد إشارة حرجة مسجلة'}
        />
      </StatGrid>

      {/* Attention before money: an unresolved exception means the figures
          below may not be trustworthy yet. */}
      {integritySignals.length ? (
        <Section
          title="يحتاج انتباهك — إشارات السلامة والاستثناءات"
          description="إشارات رقابية مبنية على السجلات المالية المسجلة، وليست تنبؤات."
        >
          <div className="milestones">
            {integritySignals.slice(0, 8).map((signal) => (
              <div className="milestone" key={`${signal.signal_code}-${signal.project_id ?? 'org'}-${signal.currency ?? 'none'}`}>
                <div>
                  <strong>{signal.signal_label_ar}</strong>
                  <p className="muted">
                    <span title={signal.signal_code}>{signal.currency ?? 'كل العملات'}</span>
                  </p>
                </div>
                <div>
                  <StatusBadge tone={severityTone(signal.severity)}>
                    {SEVERITY_LABEL[signal.severity] ?? signal.severity}
                  </StatusBadge>
                  <p>{signal.subject_count} موضوع</p>
                </div>
              </div>
            ))}
          </div>
          {integritySignals.length > 8 ? (
            <p className="muted">
              معروض أول 8 إشارات من {integritySignals.length}.{' '}
              <Link href="/projects">افتح المشروع المعني لعرض كل الإشارات</Link>.
            </p>
          ) : null}
        </Section>
      ) : null}

      {cashLines.length ? (
        <Section title="خزنة المزرعة" description="من حركات الخزنة المسجلة لمشاريع الثروة الحيوانية فقط. كل عملة في سطر مستقل.">
          <StatGrid>
            {cashLines.map((l) => (
              <Stat key={l.key} label={`الخزنة (${l.currency})`} value={l.value} />
            ))}
          </StatGrid>
        </Section>
      ) : null}

      {consolidated ? (
        <MobileFold
          title="الموقف المالي على مستوى المنظمة"
          description={`${FX_STATUS_AR[consolidated.fx_status] ?? consolidated.fx_status}${
            reportingCurrency ? ` · عملة التقرير ${reportingCurrency}` : ''
          }`}
        >
          {canShowConsolidatedMoney && reportingCurrency ? (
            <div className="overview-kpis">
              <Figure
                basis="الخزنة"
                value={consolidated.converted_cash_balance_minor_units === null ? '—' : formatMinorUnits(consolidated.converted_cash_balance_minor_units, reportingCurrency)}
                asOf="بعد التحويل المعتمد"
              />
              <Figure
                basis="الموردون / المستحقات المفتوحة"
                value={consolidated.converted_payable_open_minor_units === null ? '—' : formatMinorUnits(consolidated.converted_payable_open_minor_units, reportingCurrency)}
                asOf={`${consolidated.overdue_obligations} مستحقات متأخرة`}
                negative={consolidated.overdue_obligations > 0}
              />
              <Figure
                basis="المدفوع"
                value={consolidated.converted_paid_minor_units === null ? '—' : formatMinorUnits(consolidated.converted_paid_minor_units, reportingCurrency)}
                asOf="إجمالي مدفوع محوّل"
              />
              <Figure
                basis="مشاريع داخلة في التجميع"
                value={consolidated.project_count}
                asOf="من حقيقة المشروع إلى المنظمة"
              />
            </div>
          ) : (
            <div className="banner info">
              لا نعرض إجماليًا نقديًا موحدًا حتى تتوفر عملة تقرير وسعر تحويل العملة صالح لكل مشروع مطلوب تحويله. التفاصيل حسب العملة والقطاع ظاهرة أدناه.
            </div>
          )}
        </MobileFold>
      ) : null}

      <MobileFold
        title="القطاعات في لمحة"
        description="مقارنة بصرية داخل كل قطاع وبعملته فقط؛ لا تُقارن العملات ببعضها."
      >
        <SectorCards rows={sectorPerformance} />
      </MobileFold>

      <MobileFold
        id="sector-performance-heading"
        title="أداء القطاعات"
        description={`كل صف يحتفظ بعملته الأصلية. ${RESULT_TERM_AR} تظهر بأساسها القطاعي وحالة تصنيف تكلفتها؛ لا يُعرض رقم بلا أساس.`}
        actions={<Link className="button secondary sm" href="/assets">الأصول والأداء</Link>}
      >
        {resultContractError ? (
          <div className="banner info">
            تعذّر قراءة عقد النتيجة المؤهَّلة لأحد القطاعات، ولم نعرض رقمًا بديلًا: {resultContractError}
          </div>
        ) : null}
        {sectorPerformance.length === 0 ? (
          <p className="muted">لا توجد حقائق مالية قطاعية مسجلة بعد.</p>
        ) : (
          <div className="table-wrap">
            <table className="table-stackable">
              <caption className="sr-only">
                أداء القطاعات: عدد المشاريع والأصول والخزنة والإيراد المعترف به وتكلفة المبيعات والمصروفات والنتيجة المحققة، لكل قطاع بعملته الأصلية
              </caption>
              <thead>
                <tr>
                  <th scope="col">القطاع</th>
                  <th scope="col" className="num">المشاريع</th>
                  <th scope="col" className="num">الأصول</th>
                  <th scope="col" className="num">الخزنة</th>
                  <th scope="col" className="num">الإيراد المعترف به</th>
                  <th scope="col" className="num">التكلفة المخصومة في النتيجة</th>
                  <th scope="col" className="num">تكلفة تشغيل غير مُصنَّفة</th>
                  <th scope="col" className="num">{RESULT_TERM_AR}</th>
                </tr>
              </thead>
              <tbody>
                {sectorPerformance.map((row) => {
                  const key = `${row.sector}-${row.currency}`;
                  const sectorResult = resultBySector.get(key);
                  const presentation = sectorResult ? presentQualifiedResult(sectorResult) : null;
                  const caveat = sectorResult ? unclassifiedCaveatAr(sectorResult) : null;
                  return (
                    <tr key={key}>
                      <td data-label="القطاع">
                        <SectorChip sector={row.sector} label={SECTOR_LABEL[row.sector] ?? row.sector} />
                        <br />
                        <small className="muted">{row.currency}</small>
                      </td>
                      <td className="num" data-label="المشاريع">{row.project_count}</td>
                      <td className="num" data-label="الأصول">{row.asset_count}</td>
                      <td className="num" data-label="الخزنة">{formatMinorUnits(row.cash_balance_minor_units, row.currency)}</td>
                      <td className="num" data-label="الإيراد المعترف به">{formatMinorUnits(row.revenue_recognized_minor_units, row.currency)}</td>
                      <td className="num" data-label="التكلفة المخصومة في النتيجة">
                        {(() => {
                          // `sectorResult` and this row come from the same
                          // `sectorResultRows` list under the same
                          // `sector:currency` key, so the lookup cannot miss
                          // while `sectorResult` is set. If it ever does, the
                          // answer is "not available", never `0.00`: a
                          // manufactured zero would read as "nothing was
                          // deducted from the result".
                          const deducted = resultRowBySector.get(key)?.result_deducted_cost_minor_units;
                          if (!sectorResult || deducted === undefined) return '—';
                          return formatMinorUnits(deducted, sectorResult.currency);
                        })()}
                      </td>
                      <td
                        className={
                          sectorResult?.unclassifiedMinorUnits &&
                          /^[1-9]/.test(sectorResult.unclassifiedMinorUnits)
                            ? 'num unclassified-cost'
                            : 'num'
                        }
                        data-label="تكلفة تشغيل غير مُصنَّفة"
                      >
                        {sectorResult?.unclassifiedMinorUnits
                          ? formatMinorUnits(sectorResult.unclassifiedMinorUnits, sectorResult.currency)
                          : '—'}
                      </td>
                      <td className="num" data-label={RESULT_TERM_AR}>
                        {presentation === null ? (
                          <span className="muted">—</span>
                        ) : presentation.kind === 'SUPPRESSED' ? (
                          <>
                            <strong className="result-suppressed">لا نعرض نتيجة</strong>
                            <p className="muted">{presentation.reasonAr}</p>
                            <p className="muted">{presentation.captionAr}</p>
                          </>
                        ) : (
                          <>
                            <strong className={presentation.tone === 'caution' ? 'result-caution' : undefined}>
                              {presentation.amountText}
                            </strong>
                            <p className="muted">{presentation.captionAr}</p>
                            {caveat ? <p className="unclassified-note">{caveat}</p> : null}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted">
          {RESULT_TERM_AR} مقياس إداري{isLivestockEdition()
            ? ': إيراد بيع الحيوانات − التكلفة المنسوبة للدفعات (شراء الحيوانات والعلف والصحة والعمالة وغيرها) − المصروف المُعلن.'
            : ' على أساس قطاعي معلن: العقار = نتيجة التصرفات المحققة + الإيجار − التكلفة المنسوبة للأصل (عدا تكاليف البيع المخصومة داخل نتيجة التصرف) − المصروف المُعلن؛ الزراعة والماشية = إيراد البيع − التكلفة المنسوبة للدورات أو القطعان − المصروف المُعلن.'}
          {' '}ليست ربحًا ولا عائدًا للمستثمر، ولا تتضمن تقييمًا أو مضاعفات.
        </p>
        {isLivestockEdition() ? null : (
          <p className="muted">
            الرقم القديم «النتيجة المحققة» كان يخصم تكلفة المبيعات للعقار فقط، فيظهر إيراد الزراعة
            والماشية وكأنه نتيجة صافية. أُزيل من المقارنة ولم يُعتمد عليه.
          </p>
        )}
      </MobileFold>

      <MobileFold
        title="المشاريع الاستثمارية"
        className="dash-wide"
        description="كل مشروع يحتفظ بدورته وأصوله ودفتره المالي بشكل مستقل."
        actions={<Link className="button secondary sm" href="/projects">كل المشاريع</Link>}
      >
        {projects.length === 0 ? (
          <EmptyState
            title="لا توجد مشاريع بعد"
            description="أدخل أول مشروع عبر المسار الموجّه. لن نعرض أرقامًا أو بيانات تجريبية."
            action={<Link className="button" href="/intake">بدء إدخال المشروع</Link>}
          />
        ) : (
          <ul className="link-list" aria-label="أحدث المشاريع">
            {projects.slice(0, 6).map((project) => (
              <li key={project.id}>
                <Link href={sectorLandingHref(project.sector, project.id)}>
                  <strong>{project.name}</strong>
                  <span className="muted">{project.internal_reference || 'بدون مرجع داخلي'}</span>
                  <SectorChip sector={project.sector} label={SECTOR_LABEL[project.sector] ?? project.sector} />
                  <span className="status">{project.reporting_currency}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </MobileFold>
    </section>
  );
}
