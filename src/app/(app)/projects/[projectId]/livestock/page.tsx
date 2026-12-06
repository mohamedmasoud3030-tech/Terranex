import Image from 'next/image';
import Link from 'next/link';
import { pickDefaultCohortId } from '@/features/livestock/sale-flow';
import { notFound } from 'next/navigation';
import { formatMinorUnits } from '@/shared/money';
import { getCurrentMembership, getCashAccountPositions } from '@/features/finance/queries';
import { getParties } from '@/features/funding/queries';
import {
  COHORT_STATE_LABEL,
  DISPOSAL_METHOD_LABEL,
  MORTALITY_CAUSE_LABEL,
  OPERATION_TYPE_LABEL,
  ORIGIN_LABEL,
  PLACEMENT_SOURCE_LABEL,
  QUANTITY_EVENT_LABEL,
  PURPOSE_LABEL,
  SITE_TYPE_LABEL,
  SPECIES_LABEL,
  WEIGHT_BASIS_LABEL,
  WEIGHT_CONFIDENCE_LABEL,
  WEIGHT_MEANING_LABEL,
  WEIGHT_METHOD_LABEL,
  formatMetricStatus,
  formatSaleControlState,
  movementChangeLabel,
} from '@/features/livestock/labels';
import {
  type CohortLineageRead,
  type CohortRead,
  type CohortTimelineRead,
  type CurrentPlacementRead,
  type HerdRead,
  type LivestockCohortIssueRead,
  type LivestockCohortResultRead,
  type LivestockPurchaseLineRead,
  type LivestockPurchaseRead,
  type LivestockSaleCollectionRead,
  type LivestockSaleLineRead,
  type LivestockSaleRead,
  type MortalityRateRead,
  type MovementRead,
  type QuantityEventRead,
  type QuantityRollforwardRead,
  type SiteRead,
  type WeightEventRead,
  getLivestockCohortIssues,
  getLivestockCohortLineage,
  getLivestockCohortResults,
  getLivestockCohortTimeline,
  getLivestockCohorts,
  getLivestockCostAttributions,
  getLivestockCostSources,
  getLivestockCurrentPlacements,
  getLivestockHerds,
  getLivestockMortalityRates,
  getLivestockMovements,
  getLivestockPurchaseLines,
  getLivestockPurchases,
  getLivestockQuantityEvents,
  getLivestockQuantityRollforward,
  getLivestockSaleCollections,
  getLivestockSaleLines,
  getLivestockSales,
  getLivestockSites,
  getLivestockWeightEvents,
} from '@/features/livestock/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { Section, Stat, StatGrid, StatusBadge, Banner } from '@/shared/ui';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { RowLimit, ShowAllRows } from '@/shared/ui/show-all-rows';
import { dueAlertText, dueDaysLabel, overdueByCohort, summarizeDueItems } from '@/features/livestock/due';
import { formatMortalityRate, mortalityBlockedShort, mortalityFractionText, mortalityRate, rollupMortalityStatus } from '@/features/livestock/mortality';
import { getHealthDueItems } from '@/features/livestock/operations-queries';
import { HEALTH_DUE_KIND_LABEL } from '@/features/livestock/operations-labels';
import { BarList } from '@/shared/ui/insight';
import { newCommandNonce } from '@/features/livestock/idempotency';
import {
  ActivateForm,
  BirthForm,
  CloseoutForm,
  CohortForm,
  CostAttributionForm,
  CostAttributionReversalForm,
  HerdForm,
  MergeForm,
  MortalityForm,
  MovementForm,
  ProfileForm,
  PurchaseForm,
  SaleApprovalForm,
  SaleCollectionForm,
  SaleForm,
  SaleRecognitionForm,
  QuickSaleForm,
  SiteForm,
  SplitForm,
  WeightEventForm,
} from './forms';
import {
  formatMediaSize,
  isImageMedia,
  livestockMediaTypeLabel,
} from '@/features/livestock/media';
import { type LivestockCohortMediaRead, getLivestockCohortMedia } from '@/features/livestock/media-queries';
import { LivestockMediaForm } from './media-forms';
import { PlainIntro } from '@/features/plain-language/plain-intro';

export const dynamic = 'force-dynamic';

const NO_LOCATION_DESCRIPTION = 'لم يسجل وصف موقع';

function Sites({ sites }: Readonly<{ sites: readonly SiteRead[] }>) {
  if (sites.length === 0) return <p className="muted">لا توجد مواقع تشغيل بعد.</p>;
  return (
    <div className="responsive-grid">
      {sites.map((site) => (
        <article className="card" key={site.id}>
          <h3>{site.name}</h3>
          <p>{site.internal_reference} · {SITE_TYPE_LABEL[site.site_type]}</p>
          <p className="muted">{site.location_description ?? NO_LOCATION_DESCRIPTION}</p>
          <small>موقع تشغيل لا يثبت ملكية الأرض.</small>
        </article>
      ))}
    </div>
  );
}

function Herds({ herds }: Readonly<{ herds: readonly HerdRead[] }>) {
  if (herds.length === 0) return <p className="muted">لا توجد قطعان بعد.</p>;
  return (
    <div className="responsive-grid">
      {herds.map((herd) => (
        <article className="card" key={herd.id}>
          <h3>{herd.name}</h3>
          <p>
            {herd.internal_reference} · {SPECIES_LABEL[herd.species]} ·{' '}
            {PURPOSE_LABEL[herd.purpose]}
          </p>
          <small>مجموعة إدارية غير مرتبطة دائمًا بموقع.</small>
        </article>
      ))}
    </div>
  );
}

function OpeningWeight({ cohort }: Readonly<{ cohort: CohortRead }>) {
  if (!cohort.opening_weight_value) return <>غير مسجل</>;
  return (
    <>
            {cohort.opening_weight_value} كجم ·{' '}
            {WEIGHT_BASIS_LABEL[cohort.opening_weight_basis ?? '']}
    </>
  );
}

function CohortTimeline({
  cohortId,
  timeline,
}: Readonly<{ cohortId: string; timeline: readonly CohortTimelineRead[] }>) {
  const entries = [...timeline]
    .filter((entry) => entry.cohort_id === cohortId)
    .reverse();
  return (
    <details>
      <summary>سجل دورة الحياة</summary>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id}>{COHORT_STATE_LABEL[entry.new_state]} · {entry.reason}</li>
        ))}
      </ol>
    </details>
  );
}

function CohortCard({
  cohort,
  timeline,
  organizationId,
  projectId,
  commandNonce,
  overdueDue,
}: Readonly<{
  cohort: CohortRead;
  timeline: readonly CohortTimelineRead[];
  organizationId: string;
  projectId: string;
  commandNonce: string;
  overdueDue?: number;
}>) {
  return (
    <article className="card stack">
      <div>
        <h3>{cohort.cohort_reference}</h3>
        <span className="status">{COHORT_STATE_LABEL[cohort.lifecycle_state]}</span>
        {overdueDue ? (
          <StatusBadge tone="danger">{`${overdueDue} موعد صحي متأخر`}</StatusBadge>
        ) : null}
      </div>
      <dl className="facts">
        <div><dt>القطيع الإداري</dt><dd>{cohort.herd_name}</dd></div>
        <div><dt>موقع الوضع الافتتاحي</dt><dd>{cohort.initial_site_name}</dd></div>
        <div>
          <dt>النوع والغرض</dt>
          <dd>{SPECIES_LABEL[cohort.species]} · {PURPOSE_LABEL[cohort.purpose]}</dd>
        </div>
        <div><dt>مصدر الدفعة</dt><dd>{ORIGIN_LABEL[cohort.origin_type]}</dd></div>
        <div>
          <dt>تاريخ المصدر</dt>
          <dd>{new Date(cohort.origin_date).toLocaleDateString('ar-EG')}</dd>
        </div>
        <div><dt>العدد عند بداية الدفعة</dt><dd>{cohort.opening_headcount}</dd></div>
        <div><dt>أساس الوزن الافتتاحي</dt><dd><OpeningWeight cohort={cohort} /></dd></div>
      </dl>
      {cohort.lifecycle_state === 'PLANNED' ? (
        <ActivateForm
          organizationId={organizationId}
          projectId={projectId}
          commandNonce={commandNonce}
          cohort={cohort}
        />
      ) : null}
      <CohortTimeline cohortId={cohort.id} timeline={timeline} />
    </article>
  );
}

function Cohorts({
  cohorts,
  timeline,
  organizationId,
  projectId,
  overdueByCohortId,
}: Readonly<{
  cohorts: readonly CohortRead[];
  timeline: readonly CohortTimelineRead[];
  organizationId: string;
  projectId: string;
  overdueByCohortId?: ReadonlyMap<string, number>;
}>) {
  if (cohorts.length === 0) {
    return <p className="muted">لا توجد دفعات بعد. أنشئ دفعة لتسجيل حقيقة العدد الافتتاحي.</p>;
  }
  return (
    <div className="responsive-grid">
      {cohorts.map((cohort) => (
        <CohortCard
          key={cohort.id}
          cohort={cohort}
          timeline={timeline}
          organizationId={organizationId}
          projectId={projectId}
          commandNonce={newCommandNonce()}
          overdueDue={overdueByCohortId?.get(cohort.id)}
        />
      ))}
    </div>
  );
}


function dateTime(value: string): string {
  return new Date(value).toLocaleString('ar-EG');
}

/** GF-021.B — derived current placement, never editable master data. */
function CurrentPlacements({
  placements,
  sites,
  herds,
  organizationId,
  projectId,
  operationalCohortIds,
}: Readonly<{
  placements: readonly CurrentPlacementRead[];
  sites: readonly SiteRead[];
  herds: readonly HerdRead[];
  organizationId: string;
  projectId: string;
  operationalCohortIds: ReadonlySet<string>;
}>) {
  if (placements.length === 0) {
    return <p className="muted">لا توجد دفعات لعرض موقعها الحالي.</p>;
  }
  return (
    <div className="responsive-grid">
      {placements.map((placement) => (
        <article className="card stack" key={placement.cohort_id}>
          <h3>{placement.cohort_reference}</h3>
          <dl className="facts">
            <div>
              <dt>الموقع الحالي المشتق</dt>
              <dd>{placement.current_site_name}</dd>
            </div>
            <div>
              <dt>القطيع الحالي المشتق</dt>
              <dd>{placement.current_herd_name}</dd>
            </div>
            <div>
              <dt>مصدر الموقع الحالي</dt>
              <dd>{PLACEMENT_SOURCE_LABEL[placement.placement_source]}</dd>
            </div>
            <div>
              <dt>ساري من</dt>
              <dd>{dateTime(placement.effective_from)}</dd>
            </div>
          </dl>
          <small className="muted">
            حقيقة مشتقة من الوضع الافتتاحي وسلسلة الحركات، وليست بيانًا أساسيًا قابلًا للتحرير.
          </small>
          {operationalCohortIds.has(placement.cohort_id) ? (
            <details>
              <summary>نقل الدفعة</summary>
              <MovementForm
                organizationId={organizationId}
                projectId={projectId}
                commandNonce={newCommandNonce()}
                placement={placement}
                sites={sites}
                herds={herds}
              />
            </details>
          ) : (
            <p className="muted">تظهر الدفعة للجدولة، لكن لا يمكن تسجيل حركة قبل بداية تشغيلها المشتقة.</p>
          )}
        </article>
      ))}
    </div>
  );
}

/** GF-021.A — the immutable movement history. */
function Movements({ movements }: Readonly<{ movements: readonly MovementRead[] }>) {
  if (movements.length === 0) {
    return <p className="muted">لا توجد حركات مسجلة بعد. الموقع الحالي لكل دفعة هو وضعها الافتتاحي.</p>;
  }
  return (
    <RowLimit limit={6}>
    <ol className="stack">
      {movements.map((movement) => (
        <li key={movement.id}>
          <strong>{movement.cohort_reference}</strong> ·{' '}
          {movementChangeLabel(movement.site_changed, movement.herd_changed)}
          <p className="muted">
            من {movement.source_site_name} / {movement.source_herd_name} إلى{' '}
            {movement.destination_site_name} / {movement.destination_herd_name} ·{' '}
            {dateTime(movement.effective_at)}
          </p>
          <p className="muted">{movement.reason}</p>
        </li>
      ))}
    </ol>
      <ShowAllRows count={movements.length} limit={6} />
    </RowLimit>
  );
}

/**
 * GF-021.C / GF-022.G — the current operational headcount, derived exactly.
 *
 * The rollforward is shown in full so the operator can read the arithmetic:
 *   عدد افتتاحي + ولادات + وارد من تقسيم/دمج
 *   − نفوق − صادر إلى تقسيم/دمج = العدد الحالي
 *
 * This is an operational headcount, never an inventory valuation.
 */
function QuantityRollforward({
  rows,
  rates,
}: Readonly<{
  rows: readonly QuantityRollforwardRead[];
  rates: ReadonlyMap<string, MortalityRateRead>;
}>) {
  if (rows.length === 0) return <p className="muted">لا توجد دفعات لعرض عددها.</p>;
  const rateCell = (row: QuantityRollforwardRead) => {
    const rate = rates.get(row.cohort_id);
    if (!rate) return <span className="muted">—</span>;
    const result = mortalityRate(rate);
    if (result.ratePct === null) {
      return (
        <span className="muted" title={result.blockedReason}>
          — <small>{mortalityBlockedShort(rate)}</small>
        </span>
      );
    }
    return <span><strong>{formatMortalityRate(rate)}</strong> <small className="muted">({mortalityFractionText(rate)})</small></span>;
  };
  return (
    <div className="table-wrap">
    <table>
      <caption className="muted">
        العدد الحالي المشتق = عدد افتتاحي + أحداث سارية حتى الآن + وارد من تقسيم/دمج − نفوق − صادر إلى تقسيم/دمج.
        الشراء الإضافي والبيع يظهران في قسمَي المشتريات والمبيعات والنتيجة. الأحداث المستقبلية لا تغيّر هذا الرصيد. رصيد تشغيلي بالعدد، وليس تقييمًا ماليًا للمخزون.
      </caption>
      <thead>
        <tr>
          <th scope="col">الدفعة</th>
          <th scope="col">عدد افتتاحي</th>
          <th scope="col">+ ولادات</th>
          <th scope="col">+ وارد من تقسيم</th>
          <th scope="col">+ وارد من دمج</th>
          <th scope="col">− نفوق</th>
          <th scope="col">معدل النفوق</th>
          <th scope="col">− صادر إلى تقسيم</th>
          <th scope="col">− صادر إلى دمج</th>
          <th scope="col">= العدد الحالي المشتق</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.cohort_id}>
            <th scope="row">{row.cohort_reference}</th>
            <td>{row.opening_headcount}</td>
            <td>{row.births}</td>
            <td>{row.split_in}</td>
            <td>{row.merge_in}</td>
            <td>{row.mortality}</td>
            <td className="rate-cell">{rateCell(row)}</td>
            <td>{row.split_out}</td>
            <td>{row.merge_out}</td>
            <td><strong>{row.current_quantity}</strong></td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

/** GF-022 — the immutable quantity event history. */
function QuantityEvents({
  events,
}: Readonly<{ events: readonly QuantityEventRead[] }>) {
  if (events.length === 0) {
    return <p className="muted">لا توجد حركات على العدد بعد.</p>;
  }
  return (
    <ol className="stack">
      {events.map((event) => (
        <li key={event.id}>
          <strong>{event.cohort_reference}</strong> ·{' '}
          {QUANTITY_EVENT_LABEL[event.event_type] ?? event.event_label}
          <p>
            {event.direction > 0 ? '+' : '−'}{event.quantity} رأس ·{' '}
            <span className="muted">{dateTime(event.effective_at)}</span>
            {!event.is_effective_as_of_now ? <span className="status"> مجدول مستقبليًا</span> : null}
          </p>
          {event.cause_category ? (
            <p className="muted">
              السبب: {MORTALITY_CAUSE_LABEL[event.cause_category] ?? event.cause_category}
              {event.cause_detail ? ` — ${event.cause_detail}` : ''}
            </p>
          ) : null}
          {event.disposal_method ? (
            <p className="muted">طريقة التخلص: {DISPOSAL_METHOD_LABEL[event.disposal_method] ?? event.disposal_method}</p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** GF-022 — split/merge lineage, so the two sides can never be read apart. */
function Lineage({ lineage }: Readonly<{ lineage: readonly CohortLineageRead[] }>) {
  if (lineage.length === 0) {
    return <p className="muted">لا توجد عمليات تقسيم أو دمج بعد.</p>;
  }
  return (
    <ol className="stack">
      {lineage.map((entry) => (
        <li key={entry.id}>
          <strong>{OPERATION_TYPE_LABEL[entry.operation_type]}</strong>
          <p>
            {entry.quantity} رأس من {entry.source_cohort_reference} إلى{' '}
            {entry.destination_cohort_reference}
          </p>
          <p className="muted">
            {dateTime(entry.effective_at)} · {entry.reason}
            {!entry.is_effective_as_of_now ? ' · مجدولة مستقبليًا' : ''}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** GF-021.D — the weight log, with each figure's meaning made explicit. */
function WeightLog({ events }: Readonly<{ events: readonly WeightEventRead[] }>) {
  if (events.length === 0) return <p className="muted">لا توجد أوزان مسجلة بعد.</p>;
  return (
    <RowLimit limit={6}>
    <ol className="stack">
      {events.map((event) => (
        <li key={event.id}>
          <strong>{event.cohort_reference}</strong> ·{' '}
          {WEIGHT_METHOD_LABEL[event.method]}
          {event.is_estimate ? <span className="status"> تقديري</span> : null}
          <p>
            {event.weight_value} كجم ·{' '}
            <span className="muted">{WEIGHT_MEANING_LABEL[event.value_meaning]}</span>
          </p>
          {event.sample_size ? (
            <p className="muted">حجم العينة: {event.sample_size} رأس</p>
          ) : null}
          <p className="muted">
            درجة الثقة التشغيلية: {WEIGHT_CONFIDENCE_LABEL[event.confidence_level] ?? event.confidence_level}
            <span className="muted"> (تصنيف نوعي، وليس فاصلًا إحصائيًا)</span>
          </p>
          {event.measured_animal_count ? (
            <p className="muted">عدد الحيوانات المقاسة: {event.measured_animal_count} رأس</p>
          ) : null}
          <p className="muted">{dateTime(event.effective_at)}</p>
        </li>
      ))}
    </ol>
      <ShowAllRows count={events.length} limit={6} />
    </RowLimit>
  );
}

// ---------------------------------------------------------------------------
// GF-024 — commercial, profitability & closeout display components.
// ---------------------------------------------------------------------------

function Purchases({
  purchases,
  lines,
  currency,
}: Readonly<{
  purchases: readonly LivestockPurchaseRead[];
  lines: readonly LivestockPurchaseLineRead[];
  currency: string;
}>) {
  if (purchases.length === 0) return <p className="muted">لا توجد مشتريات إضافية بعد.</p>;
  return (
    <ol className="stack">
      {purchases.map((purchase) => (
        <li key={purchase.purchase_id}>
          <strong>{purchase.purchase_reference}</strong>
          <p>
            المورد: {purchase.supplier_name} ·{' '}
            <span className="muted">{dateTime(purchase.effective_at)}</span>
          </p>
          <ul className="muted">
            {lines
              .filter((line) => line.purchase_id === purchase.purchase_id)
              .map((line) => (
                <li key={line.purchase_line_id}>
                  {line.cohort_reference} · {line.quantity} رأس
                  {line.agreed_amount_minor_units
                    ? <> · لقطة الاتفاق (لا تُرحَّل): {formatMinorUnits(line.agreed_amount_minor_units, currency)}</>
                    : null}
                </li>
              ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}

function Sales({
  sales,
  lines,
  collections,
}: Readonly<{
  sales: readonly LivestockSaleRead[];
  lines: readonly LivestockSaleLineRead[];
  collections: readonly LivestockSaleCollectionRead[];
}>) {
  if (sales.length === 0) return <p className="muted">لا توجد مبيعات بعد.</p>;
  return (
    <ol className="stack">
      {sales.map((sale) => (
        <li key={sale.sale_id}>
          <strong>{sale.sale_reference}</strong>{' '}
          <span className="status">{formatSaleControlState(sale.state)}</span>
          <p>
            المشتري: {sale.buyer_name} · <span className="muted">{sale.sale_date}</span>
          </p>
          <dl className="facts">
            <div><dt>الإيراد المعترف به</dt><dd>{formatMinorUnits(sale.recognized_revenue_minor_units, sale.currency)}</dd></div>
            <div><dt>المحصَّل</dt><dd>{formatMinorUnits(sale.collected_minor_units, sale.currency)}</dd></div>
            <div><dt>المبلغ المتبقي</dt><dd>{formatMinorUnits(sale.outstanding_receivable_minor_units, sale.currency)}</dd></div>
          </dl>
          <ul className="muted">
            {lines
              .filter((line) => line.sale_id === sale.sale_id)
              .map((line) => (
                <li key={line.sale_line_id}>
                  {line.cohort_reference} · {line.quantity} رأس × {formatMinorUnits(line.unit_price_minor_units, sale.currency)}
                </li>
              ))}
          </ul>
          {collections.filter((collection) => collection.sale_id === sale.sale_id).length > 0 ? (
            <details>
              <summary>سجل التحصيل</summary>
              <ul className="muted">
                {collections
                  .filter((collection) => collection.sale_id === sale.sale_id)
                  .map((collection) => (
                    <li key={collection.collection_id}>
                      {collection.collection_date} · {formatMinorUnits(collection.amount_minor_units, collection.currency)} · {collection.cash_account_name}
                    </li>
                  ))}
              </ul>
            </details>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function CohortMedia({ media }: Readonly<{ media: readonly LivestockCohortMediaRead[] }>) {
  if (media.length === 0) return <p className="muted">لم تُرفع صور أو فيديوهات للدفعات بعد.</p>;
  const byCohort = new Map<string, LivestockCohortMediaRead[]>();
  for (const item of media) {
    const items = byCohort.get(item.cohort_reference) ?? [];
    items.push(item);
    byCohort.set(item.cohort_reference, items);
  }
  return (
    <>
      <p className="muted">
        الصور والفيديو دليل مرئي على الدفعة، محفوظ في تخزين خاص. الرابط يفتح لمدة 5 دقائق، والملف لا
        يتغير بعد الرفع. لا يترتب على رفع صورة أي قيد مالي ولا تغيير في العدد.
      </p>
      {[...byCohort.entries()].map(([reference, items]) => (
        <div className="stack" key={reference}>
          <h3>{reference}</h3>
          <div className="media-grid">
            {items.map((item) => (
              <figure className="media-tile" key={item.id}>
                {isImageMedia(item.mime_type) && item.view_url ? (
                  <a href={item.view_url} target="_blank" rel="noreferrer">
                    <Image
                      src={item.view_url}
                      alt={item.title}
                      width={480}
                      height={320}
                      unoptimized
                      style={{ width: '100%', height: 'auto' }}
                    />
                  </a>
                ) : (
                  <div className="media-placeholder">{livestockMediaTypeLabel(item.mime_type)}</div>
                )}
                <figcaption>
                  <strong>{item.title}</strong>
                  <small className="muted">
                    {item.view_url ? (
                      <a href={item.view_url} target="_blank" rel="noreferrer">
                        {isImageMedia(item.mime_type) ? 'فتح الصورة' : 'تشغيل الفيديو'}
                      </a>
                    ) : (
                      'الرابط غير متاح الآن'
                    )}
                  </small>
                  <small className="muted">
                    {formatMediaSize(item.size_bytes)} · {dateTime(item.uploaded_at)}
                  </small>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}

function CohortResults({ results }: Readonly<{ results: readonly LivestockCohortResultRead[] }>) {
  if (results.length === 0) return <p className="muted">لا توجد نتائج لعرضها.</p>;
  return (
    <>
            <p className="muted">
              نتيجة تشغيلية قابلة لإعادة الحساب من حقائق ثابتة. الإيراد المعترف به والمحصَّل والتكلفة المُحمَّلة منفصلة؛
              لا توجد تكلفة بضاعة مباعة ولا تقييم أصل حيوي ولا ربح قابل للتحرير.
            </p>
            <div className="responsive-grid">
              {results.map((row) => (
                <article className="card" key={row.cohort_id}>
                  <h3>{row.cohort_reference}</h3>
                  <dl className="facts">
                    <div><dt>العدد الحي غير المباع</dt><dd>{row.unsold_live_quantity} رأس</dd></div>
                    <div><dt>الكمية المباعة</dt><dd>{row.sale_out} رأس</dd></div>
                    <div><dt>الإيراد المعترف به</dt><dd>{formatMinorUnits(row.recognized_revenue_minor_units, row.currency)}</dd></div>
                    <div><dt>النقد المحصَّل</dt><dd>{formatMinorUnits(row.cash_collected_minor_units, row.currency)}</dd></div>
                    <div><dt>التكلفة التشغيلية المُحمَّلة</dt><dd>{formatMinorUnits(row.attributed_operating_cost_minor_units, row.currency)}</dd></div>
                    <div><dt>النتيجة التشغيلية حتى الآن</dt><dd><strong>{formatMinorUnits(row.operating_result_to_date_minor_units, row.currency)}</strong></dd></div>
                    <div><dt>حالة تكلفة البضاعة</dt><dd className="muted">{formatMetricStatus(row.cogs_status)}</dd></div>
                  </dl>
                </article>
              ))}
            </div>
    </>
  );
}

function CohortIssues({ issues }: Readonly<{ issues: readonly LivestockCohortIssueRead[] }>) {
  if (issues.length === 0) return <p className="muted">لا توجد استثناءات سلامة مفتوحة.</p>;
  return (
    <RowLimit limit={6}>
    <ul className="stack">
      {issues.map((issue) => (
        <li key={`${issue.cohort_id}-${issue.code}`}>
          <span className={issue.severity === 'HARD' ? 'status' : undefined}>
            {issue.severity === 'HARD' ? 'مانع' : 'تنبيه'} · {issue.code}
          </span>
          <p className="muted">{issue.message_ar}</p>
        </li>
      ))}
    </ul>
      <ShowAllRows count={issues.length} limit={6} />
    </RowLimit>
  );
}

export default async function LivestockPage({
  params,
}: Readonly<{ params: Promise<{ projectId: string }> }>) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();

  const [
    membership,
    sites,
    herds,
    cohorts,
    timeline,
    placements,
    movements,
    quantities,
    weightEvents,
    quantityEvents,
    lineage,
    parties,
    cashAccounts,
    purchases,
    purchaseLines,
    sales,
    saleLines,
    collections,
    costSources,
    costAttributions,
    results,
    issues,
    due,
    mortality,
    media,
  ] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getLivestockSites(projectId),
    getLivestockHerds(projectId),
    getLivestockCohorts(projectId),
    getLivestockCohortTimeline(projectId),
    getLivestockCurrentPlacements(projectId),
    getLivestockMovements(projectId),
    getLivestockQuantityRollforward(projectId),
    getLivestockWeightEvents(projectId),
    getLivestockQuantityEvents(projectId),
    getLivestockCohortLineage(projectId),
    getParties(project.organization_id),
    getCashAccountPositions(projectId),
    getLivestockPurchases(projectId),
    getLivestockPurchaseLines(projectId),
    getLivestockSales(projectId),
    getLivestockSaleLines(projectId),
    getLivestockSaleCollections(projectId),
    getLivestockCostSources(projectId),
    getLivestockCostAttributions(projectId),
    getLivestockCohortResults(projectId),
    getLivestockCohortIssues(projectId),
    getHealthDueItems(projectId),
    getLivestockMortalityRates(projectId),
    getLivestockCohortMedia(projectId),
  ]);
  const dueSummary = summarizeDueItems(due);
  const dueAlert = dueAlertText(dueSummary);
  const overdueMap = overdueByCohort(due);
  const dueNow = due.filter((item) => item.due_status === 'OVERDUE' || item.due_status === 'DUE_TODAY');
  // GF-028 — mortality rate per cohort: numerator and basis stay visible, the
  // division happens here, and a cohort whose basis cannot support a rate
  // shows the reason instead of a number.
  const mortalityByCohort = new Map(mortality.map((row) => [row.cohort_id, row]));
  const mortalityTotals = mortality.reduce(
    (acc, row) => ({
      deaths: acc.deaths + row.mortality_quantity,
      basis: acc.basis + row.quantity_basis,
    }),
    { deaths: 0, basis: 0 },
  );
  const projectMortalityRate = mortalityRate({
    cohort_id: '',
    organization_id: project.organization_id,
    project_id: projectId,
    cohort_reference: '',
    opening_headcount: 0,
    births: 0,
    split_in: 0,
    merge_in: 0,
    mortality_quantity: mortalityTotals.deaths,
    quantity_basis: mortalityTotals.basis,
    rate_status: rollupMortalityStatus(mortalityTotals.deaths, mortalityTotals.basis),
  });
  if (!membership) {
    return (
      <ForbiddenCard
        projectId={projectId}
        message="عضويتك الحالية لا تسمح بقراءة مساحة الثروة الحيوانية."
      />
    );
  }

  const context = { organizationId: project.organization_id, projectId };
  // Operational events belong to an ACTIVE Cohort; a PLANNED one has not
  // entered operations yet and the database refuses events against it.
  const activeCohorts = cohorts.filter((cohort) => cohort.lifecycle_state === 'ACTIVE');
  // A row may be created now to schedule a future split/merge, but it is not
  // operational until the database-derived inception boundary is reached.
  const operationalActiveCohorts = activeCohorts.filter(
    (cohort) => cohort.is_operational_as_of_now,
  );
  const operationalCohortIds = new Set(operationalActiveCohorts.map((cohort) => cohort.id));
  const currentQuantityByCohort = new Map(
    quantities.map((row) => [row.cohort_id, row.current_quantity]),
  );
  // Consumption and measurement forms only offer a currently positive Cohort.
  // Birth remains available for an ACTIVE zero Cohort after its inception.
  const positiveQuantityCohorts = operationalActiveCohorts.filter(
    (cohort) => (currentQuantityByCohort.get(cohort.id) ?? 0) > 0,
  );
  // GF-024 commercial projections.
  const partyOptions = parties.map((party) => ({ id: party.id, legal_name: party.legal_name }));
  const cashAccountOptions = cashAccounts.map((account) => ({
    cash_account_id: account.cash_account_id,
    name: account.name,
    currency: account.currency,
  }));
  const draftSales = sales.filter((sale) => sale.control_state === 'DRAFT');
  const approvedSales = sales.filter((sale) => sale.control_state === 'APPROVED');
  const collectableSales = sales.filter(
    (sale) => sale.recognition_id != null && sale.outstanding_receivable_minor_units !== '0',
  );
  const activeAttributions = costAttributions.filter((attribution) => attribution.is_active);
  return (
    <section className="stack">
      <WorkspaceChrome
        projectId={projectId}
        active="livestock"
        sector="LIVESTOCK"
        title="الثروة الحيوانية"
        subtitle={`${project.name} · المواقع والقطعان`}
        internalReference={project.internal_reference}
        lifecycleState={project.lifecycle_state}
      />
      <PlainIntro page="project-livestock" />
      <Section title="الموقف في لمحة" description="أعداد من السجلات المسجلة فقط، بلا تقدير.">
        <StatGrid label="ملخص الثروة الحيوانية" density="compact">
          <Stat label="الدفعات النشطة" value={operationalActiveCohorts.length} hint={`${cohorts.length} دفعة إجمالًا`} href="#batches" />
          <Stat
            label="العدد الحالي (الدفعات النشطة)"
            value={operationalActiveCohorts.reduce((sum, c) => sum + (currentQuantityByCohort.get(c.id) ?? 0), 0)}
            hint="رأس، من سجل حركة العدد"
            href="#headcount"
          />
          <Stat label="القطعان" value={herds.length} href="#herds" />
          <Stat label="مواقع التشغيل" value={sites.length} href="#sites" />
          <Stat
            label="معدل النفوق (كل الدفعات)"
            value={projectMortalityRate.ratePct === null ? '—' : `${projectMortalityRate.ratePct}%`}
            hint={projectMortalityRate.ratePct === null
              ? projectMortalityRate.blockedReason
              : `${mortalityTotals.deaths} من ${mortalityTotals.basis} رأس دخلت الدفعات`}
            href="#headcount"
          />
          <Stat
            label="مواعيد صحية متأخرة"
            value={dueSummary.overdue}
            hint={`${dueSummary.overdue + dueSummary.dueToday + dueSummary.upcoming} موعد مفتوح`}
            href="#health-due"
            tone={dueSummary.overdue > 0 ? 'negative' : 'neutral'}
          />
        </StatGrid>
      </Section>
      <p className="muted">
        المواقع والقطعان والدفعات · تتبع جماعي قابل للعد دون افتراض سجل فردي لكل حيوان.
      </p>
      <CompactTabs
        label="أقسام الثروة الحيوانية"
        aliases={{ '#births': '#headcount', '#deaths': '#headcount', '#sales': '#trade' }}
        items={[
          { href: '#health-due', label: 'المواعيد الصحية' },
          { href: '#setup', label: 'التهيئة والمواقع' },
          { href: '#batches', label: 'الدفعات' },
          { href: '#media', label: 'الصور والفيديو' },
          { href: '#location', label: 'الموقع والحركات' },
          { href: '#headcount', label: 'الأعداد والنفوق' },
          { href: '#count-flow', label: 'حركة العدد' },
          { href: '#lineage', label: 'سلسلة التقسيم' },
          { href: '#weights', label: 'الأوزان' },
          { href: '#trade', label: 'الشراء والبيع' },
          { href: '#profit', label: 'الربحية' },
          { href: '#close', label: 'الإغلاق' },
        ]}
        panels={{
          '#health-due': (
            <>
            <Section
              id="health-due"
              title="المواعيد الصحية القادمة"
              description="مواعيد مسجلة بتاريخ يحدده المنفذ لكل دفعة؛ لا يحسبها النظام من بروتوكول."
            >
              {dueAlert ? (
                <Banner tone="danger" role="alert">
                  {dueAlert} — راجع المواعيد وأغلقها من صفحة العمليات الحيوانية.
                </Banner>
              ) : (
                <p className="status">لا توجد مواعيد متأخرة أو مستحقة اليوم.</p>
              )}
              {dueNow.length === 0 ? (
                <p className="muted">لا توجد مواعيد صحية مستحقة الآن.</p>
              ) : (
                <ol className="stack">
                  {dueNow.slice(0, 8).map((item) => (
                    <li key={item.id}>
                      <strong>{HEALTH_DUE_KIND_LABEL[item.due_kind]} · {item.cohort_reference}</strong>
                      <p className={item.due_status === 'OVERDUE' ? 'error' : 'muted'}>
                        {item.due_on}
                        {item.days_until_due < 0 ? ` · متأخر ${dueDaysLabel(item.days_until_due)}` : ' · اليوم'}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
              <Link href={`/projects/${projectId}/livestock/operations#health-due`}>
                فتح المواعيد والعمليات الحيوانية
              </Link>
            </Section>
            </>
          ),
          '#setup': (
            <>
      <Section id="setup" title="تهيئة القطاع">
              <ProfileForm {...context} commandNonce={newCommandNonce()} />
            </Section>
      <Section id="sites" title="مواقع التشغيل">
              <SiteForm {...context} commandNonce={newCommandNonce()} />
              <Sites sites={sites} />
            </Section>
      <Section id="herds" title="القطعان (المجموعات الإدارية)">
              <HerdForm {...context} commandNonce={newCommandNonce()} />
              <Herds herds={herds} />
            </Section>
            </>
          ),
          '#batches': (
            <>
              <div className="insight-panels">
                <article className="insight-panel">
                  <h3>العدد الحالي لكل دفعة</h3>
                  <BarList
                    items={operationalActiveCohorts.map((c) => ({
                      key: c.id,
                      label: c.cohort_reference,
                      value: currentQuantityByCohort.get(c.id) ?? 0,
                      display: `${currentQuantityByCohort.get(c.id) ?? 0} رأس`,
                      tone: 'rev' as const,
                    }))}
                  />
                  {operationalActiveCohorts.length === 0 ? <p className="muted">لا توجد دفعات نشطة بعد.</p> : null}
                </article>
                <article className="insight-panel">
                  <h3>الدفعات حسب الحالة</h3>
                  <BarList
                    items={Object.entries(COHORT_STATE_LABEL)
                      .map(([state, label]) => ({
                        key: state,
                        label,
                        value: cohorts.filter((c) => c.lifecycle_state === state).length,
                      }))
                      .filter((i) => i.value > 0)}
                  />
                  {cohorts.length === 0 ? <p className="muted">لا توجد دفعات مسجلة.</p> : null}
                </article>
              </div>
      <Section id="batches" title="الدفعات الحيوانية القابلة للعد">
              <CohortForm {...context} herds={herds} sites={sites} commandNonce={newCommandNonce()} />
              <Cohorts
                {...context}
                cohorts={cohorts}
                timeline={timeline}
                overdueByCohortId={overdueMap}
              />
            </Section>
            </>
          ),
          '#media': (
            <>
      <Section id="media" title="صور وفيديو الدفعة">
              <LivestockMediaForm
                organizationId={project.organization_id}
                projectId={projectId}
                cohorts={cohorts.map((cohort) => ({ id: cohort.id, reference: cohort.cohort_reference }))}
                commandNonce={newCommandNonce()}
              />
              <CohortMedia media={media} />
            </Section>
            </>
          ),
          '#location': (
            <>
      <Section
              id="location"
              title="الموقع الحالي"
              description="الموقع الحالي المشتق لكل دفعة، ومنه تُسجَّل حركة النقل. الوضع الافتتاحي يظل ثابتًا في بطاقة الدفعة."
            >
              <CurrentPlacements
                placements={placements}
                sites={sites}
                herds={herds}
                organizationId={project.organization_id}
                projectId={projectId}
                operationalCohortIds={operationalCohortIds}
              />
            </Section>
      <Section id="movements" title="سجل الحركات">
              <Movements movements={movements} />
            </Section>
            </>
          ),
          '#headcount': (
            <>
      <Section id="headcount" title="الرصيد العددي الحالي">
              <QuantityRollforward rows={quantities} rates={mortalityByCohort} />
            </Section>
      <Section id="births" title="تسجيل ولادات">
              <BirthForm {...context} commandNonce={newCommandNonce()} cohorts={operationalActiveCohorts} />
            </Section>
      <Section id="deaths" title="تسجيل نفوق">
              <MortalityForm {...context} commandNonce={newCommandNonce()} cohorts={positiveQuantityCohorts} />
            </Section>
      <Section id="split" title="تقسيم دفعة">
              <SplitForm
                {...context}
                commandNonce={newCommandNonce()}
                cohorts={positiveQuantityCohorts}
                herds={herds}
                sites={sites}
              />
            </Section>
      <Section id="merge" title="دمج دفعات">
              <MergeForm
                {...context}
                commandNonce={newCommandNonce()}
                cohorts={positiveQuantityCohorts}
                herds={herds}
                sites={sites}
              />
            </Section>
            </>
          ),
          '#count-flow': (
            <>
      <Section id="count-flow" title="حركة العدد">
              <QuantityEvents events={quantityEvents} />
            </Section>
            </>
          ),
          '#lineage': (
            <>
      <Section id="lineage" title="سلسلة التقسيم والدمج">
              <Lineage lineage={lineage} />
            </Section>
            </>
          ),
          '#weights': (
            <>
      <Section id="weights" title="تسجيل وزن">
              <WeightEventForm {...context} commandNonce={newCommandNonce()} cohorts={positiveQuantityCohorts} />
            </Section>
      <Section title="سجل الأوزان">
              <WeightLog events={weightEvents} />
            </Section>
            </>
          ),
          '#trade': (
            <>
      <Section id="trade" title="المشتريات والإضافات">
              <PurchaseForm
                {...context}
                commandNonce={newCommandNonce()}
                cohorts={operationalActiveCohorts}
                parties={partyOptions}
              />
              <Purchases purchases={purchases} lines={purchaseLines} currency={project.reporting_currency} />
            </Section>
      <Section id="sales" title="تسجيل بيع">
              <QuickSaleForm
                {...context}
                commandNonce={newCommandNonce()}
                cohorts={positiveQuantityCohorts}
                quantityByCohort={currentQuantityByCohort}
                defaultCohortId={pickDefaultCohortId(positiveQuantityCohorts)}
                parties={partyOptions}
                cashAccounts={cashAccountOptions}
                currency={project.reporting_currency}
              />
              <Sales sales={sales} lines={saleLines} collections={collections} />
            </Section>
      <Section
              title="للمحاسب"
              description="بيع بمسودة، اعتماد البيع، نقل السيطرة وتسجيل الإيراد — خطوات المحاسب، مش محتاجة في البيع اليومي."
              collapsible
            >
      <Section title="بيع بمسودة" headingLevel={3}>
              <SaleForm
                {...context}
                commandNonce={newCommandNonce()}
                cohorts={positiveQuantityCohorts}
                parties={partyOptions}
                currency={project.reporting_currency}
              />
            </Section>
      <Section title="اعتماد البيع" headingLevel={3}>
              <SaleApprovalForm {...context} commandNonce={newCommandNonce()} sales={draftSales} />
            </Section>
      <Section title="نقل السيطرة وتسجيل الإيراد" headingLevel={3}>
              <SaleRecognitionForm {...context} commandNonce={newCommandNonce()} sales={approvedSales} />
            </Section>
            </Section>
      <Section title="التحصيل">
              <SaleCollectionForm
                {...context}
                commandNonce={newCommandNonce()}
                sales={collectableSales}
                cashAccounts={cashAccountOptions}
              />
            </Section>
            </>
          ),
          '#profit': (
            <>
      <Section id="profit" title="الربحية — تحميل التكلفة التشغيلية">
              <CostAttributionForm
                {...context}
                commandNonce={newCommandNonce()}
                cohorts={operationalActiveCohorts}
                sources={costSources}
              />
              <CostAttributionReversalForm
                {...context}
                commandNonce={newCommandNonce()}
                attributions={activeAttributions}
              />
            </Section>
      <Section title="الربحية — نتيجة الدفعة">
              <CohortResults results={results} />
            </Section>
            </>
          ),
          '#close': (
            <>
      <Section id="close" title="الإغلاق">
              <CloseoutForm {...context} commandNonce={newCommandNonce()} cohorts={cohorts} />
              <h3>استثناءات السلامة المفتوحة</h3>
              <CohortIssues issues={issues} />
            </Section>
            </>
          ),
        }}
      />
      <aside className="banner">
        <strong>حدود هذه المرحلة:</strong> الدفعة هي وحدة التتبع الأساسية؛ الهوية الفردية للحيوان (قرط أذن أو شريحة إلكترونية) اختيارية وتُسجَّل من العمليات الحيوانية، مع الصحة والتغذية والتكاثر. الدورة التجارية (شراء، بيع، تحصيل، ربحية، إغلاق تقني) تعمل على الدفعة باستخدام النواة المالية المشتركة. لا تكلفة بضاعة مباعة ولا تقييم مالي للقطيع؛ الأعداد أرصدة تشغيلية مشتقة من أحداث ثابتة، وليست تقييمًا للمخزون ولا أثرًا ماليًا.
      </aside>
    </section>
  );
}
