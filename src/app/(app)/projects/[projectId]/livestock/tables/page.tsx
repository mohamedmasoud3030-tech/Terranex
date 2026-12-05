import { notFound } from 'next/navigation';
import { Banner, EmptyState, Section } from '@/shared/ui';
import { CompactTabs } from '@/shared/ui/compact-tabs';
import { formatMinorUnits } from '@/shared/money';
import { getCurrentMembership } from '@/features/finance/queries';
import { getProject } from '@/features/projects/queries';
import { ForbiddenCard, WorkspaceChrome } from '@/features/workspace/chrome';
import { getAnimalRegister, getSlaughterBookings } from '@/features/livestock/animals-queries';
import {
  getAnimalCosts,
  getAnimalTotals,
  getBatchRevenueVsExpenses,
  getBookingTotals,
  getExpenseCategories,
  getExpenseTotals,
  getHeadCostVsPrice,
  getHeadWeightSeries,
  getPartnerTotals,
  getPartners,
} from '@/features/livestock/tables-queries';
import {
  ANIMAL_SEX_LABEL,
  ANIMAL_STATUS_LABEL,
  BOOKING_STATUS_LABEL,
  PORTION_LABEL,
  SPECIES_LABEL,
} from '@/features/livestock/animals-labels';
import { formatLivestockCostCategory } from '@/features/livestock/labels';
import { BarChart, LineChart } from '@/features/livestock/farm-charts';

export const dynamic = 'force-dynamic';

const ROW_CAP = 50;
const NONE = '—';
const dayMonth = (value: string) => new Date(value).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });

function Capped({ shown, total }: Readonly<{ shown: number; total: number | undefined }>) {
  if (total === undefined || total <= shown) return null;
  return <p className="muted">معروض أول {shown} من {total}. الإجمالي تحت يشمل الكل.</p>;
}

export default async function LivestockTablesPage({ params }: Readonly<{ params: Promise<{ projectId: string }> }>) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (project?.sector !== 'LIVESTOCK') notFound();
  const currency = project.reporting_currency;
  const [membership, register, costs, animalTotals, bookings, bookingTotals, partners, partnerTotals,
    categories, expenseTotals, weights, costVsPrice, batchMoney] = await Promise.all([
    getCurrentMembership(project.organization_id),
    getAnimalRegister(projectId),
    getAnimalCosts(projectId),
    getAnimalTotals(projectId),
    getSlaughterBookings(projectId),
    getBookingTotals(projectId, currency),
    getPartners(projectId, currency),
    getPartnerTotals(projectId, currency),
    getExpenseCategories(projectId, currency),
    getExpenseTotals(projectId, currency),
    getHeadWeightSeries(projectId),
    getHeadCostVsPrice(projectId, currency),
    getBatchRevenueVsExpenses(projectId, currency),
  ]);
  if (!membership) {
    return <ForbiddenCard projectId={projectId} message="لا تسمح عضويتك الحالية بقراءة الجداول والرسوم." />;
  }

  const money = (value: string | null | undefined) => (value == null ? NONE : formatMinorUnits(value, currency));
  const headCost = new Map(costs.map((row) => [row.animal_id, row.head_cost_minor_units]));
  const activeBookings = bookings.filter((row) => row.status !== 'CANCELED');
  const sortedCategories = [...categories].sort((a, b) => {
    const x = BigInt(a.amount_minor_units);
    const y = BigInt(b.amount_minor_units);
    return x === y ? 0 : x > y ? -1 : 1;
  });

  return <section className="stack animals-page farm-tables">
    <WorkspaceChrome projectId={projectId} active="livestock-animals" sector="LIVESTOCK"
      title="الجداول والرسوم" subtitle={project.name}
      internalReference={project.internal_reference} lifecycleState={project.lifecycle_state} />
    <Banner tone="info" role="note">
      الأرقام هنا مقروءة من قاعدة البيانات زي ما هي، بالعملة {currency}. مفيش رقم بيتحسب في الشاشة.
    </Banner>
    <CompactTabs
      label="الجداول والرسوم"
      items={[
        { href: '#animals', label: 'الحيوانات' },
        { href: '#bookings', label: 'الحجوزات' },
        { href: '#partners', label: 'الشركاء' },
        { href: '#expenses', label: 'المصاريف' },
        { href: '#charts', label: 'الرسوم' },
      ]}
      panels={{
        '#animals': <Section id="animals" title="الحيوانات" description="رقم الحيوان وحالته وتكلفة الرأس.">
          {register.length === 0 ? <EmptyState compact title="لسه مفيش حيوانات مسجلة" /> : <>
            <table className="farm-table">
              <caption className="sr-only">الحيوانات</caption>
              <thead><tr><th scope="col">الرقم</th><th scope="col">النوع</th><th scope="col">الحالة</th><th scope="col">تكلفة الرأس</th></tr></thead>
              <tbody>
                {register.slice(0, ROW_CAP).map((row) => <tr key={row.animal_id}>
                  <th scope="row">{row.owner_number}</th>
                  <td>{SPECIES_LABEL[row.species] ?? row.species} {ANIMAL_SEX_LABEL[row.sex] ?? ''}</td>
                  <td>{ANIMAL_STATUS_LABEL[row.status]}</td>
                  <td>{money(headCost.get(row.animal_id))}</td>
                </tr>)}
              </tbody>
              {animalTotals ? <tfoot><tr>
                <th scope="row">الإجمالي {animalTotals.total_animals}</th>
                <td colSpan={3}>
                  نشط {animalTotals.active_animals} · مباع {animalTotals.sold_animals} · مذبوح {animalTotals.slaughtered_animals} · نافق {animalTotals.dead_animals}
                </td>
              </tr></tfoot> : null}
            </table>
            <Capped shown={ROW_CAP} total={animalTotals?.total_animals} />
          </>}
        </Section>,
        '#bookings': <Section id="bookings" title="الحجوزات" description="العميل والجزء والإجمالي والمتبقي. الإجمالي بعد التسليم بس.">
          {activeBookings.length === 0 ? <EmptyState compact title="لسه مفيش حجوزات" /> : <>
            <table className="farm-table">
              <caption className="sr-only">الحجوزات</caption>
              <thead><tr><th scope="col">العميل</th><th scope="col">الجزء</th><th scope="col">الإجمالي</th><th scope="col">المتبقي</th></tr></thead>
              <tbody>
                {activeBookings.slice(0, ROW_CAP).map((row) => <tr key={row.id}>
                  <th scope="row">{row.customer_name}<small>{BOOKING_STATUS_LABEL[row.status]}</small></th>
                  <td>{PORTION_LABEL[row.portion]}</td>
                  <td>{row.currency === currency ? money(row.total_minor_units) : NONE}</td>
                  <td>{row.currency === currency ? money(row.remaining_minor_units) : NONE}</td>
                </tr>)}
              </tbody>
              {bookingTotals ? <tfoot><tr>
                <th scope="row">الإجمالي {bookingTotals.booking_count}</th>
                <td>عربون {money(bookingTotals.deposit_minor_units)}</td>
                <td>{money(bookingTotals.delivered_total_minor_units)}</td>
                <td>{money(bookingTotals.delivered_remaining_minor_units)}</td>
              </tr></tfoot> : null}
            </table>
            <Capped shown={ROW_CAP} total={bookingTotals?.booking_count} />
          </>}
        </Section>,
        '#partners': <Section id="partners" title="الشركاء" description="اللي دفعه كل شريك واللي سحبه ونصيبه عند الإقفال.">
          {partners.length === 0 ? <EmptyState compact title="لسه مفيش شركاء" /> : <>
            <table className="farm-table">
              <caption className="sr-only">الشركاء</caption>
              <thead><tr><th scope="col">الشريك</th><th scope="col">دفع</th><th scope="col">سحب</th><th scope="col">النصيب</th></tr></thead>
              <tbody>
                {partners.slice(0, ROW_CAP).map((row) => <tr key={`${row.partner_id}-${row.currency}`}>
                  <th scope="row">{row.legal_name}</th>
                  <td>{money(row.paid_in_minor_units)}</td>
                  <td>{money(row.drawn_minor_units)}</td>
                  <td>{money(row.share_minor_units)}</td>
                </tr>)}
              </tbody>
              {partnerTotals ? <tfoot><tr>
                <th scope="row">الإجمالي {partnerTotals.partner_count}</th>
                <td>{money(partnerTotals.paid_in_minor_units)}</td>
                <td>{money(partnerTotals.drawn_minor_units)}</td>
                <td>{money(partnerTotals.share_minor_units)}</td>
              </tr></tfoot> : null}
            </table>
          </>}
        </Section>,
        '#expenses': <Section id="expenses" title="المصاريف" description="مصاريف الدفعات حسب الفئة. المبالغ في الجدول.">
          {sortedCategories.length === 0 ? <EmptyState compact title="لسه مفيش مصاريف مسجلة" /> : <>
            <BarChart title="توزيع المصاريف بالفئة" empty="" seriesNames={['المصاريف']}
              groups={sortedCategories.slice(0, 4).map((row) => ({
                label: formatLivestockCostCategory(row.cost_category),
                series: [{ name: 'المصاريف', value: row.amount_minor_units }],
              }))} />
            <p className="muted">الرسم لأكبر 4 فئات. الجدول فيه كل الفئات.</p>
            <table className="farm-table">
              <caption className="sr-only">المصاريف بالفئة</caption>
              <thead><tr><th scope="col">الفئة</th><th scope="col">عدد القيود</th><th scope="col">المبلغ</th></tr></thead>
              <tbody>
                {sortedCategories.map((row) => <tr key={row.cost_category}>
                  <th scope="row">{formatLivestockCostCategory(row.cost_category)}</th>
                  <td>{row.entry_count}</td>
                  <td>{money(row.amount_minor_units)}</td>
                </tr>)}
              </tbody>
              {expenseTotals ? <tfoot><tr>
                <th scope="row">الإجمالي</th>
                <td>{expenseTotals.entry_count}</td>
                <td>{money(expenseTotals.total_minor_units)}</td>
              </tr></tfoot> : null}
            </table>
          </>}
        </Section>,
        '#charts': <Section id="charts" title="الرسوم" description="آخر الأرقام المسجلة، بأقل عدد نقاط.">
          <div className="stack-lg">
            <LineChart title="وزن الرأس عبر الوقت" unit="كجم للرأس، آخر 6 وزنات"
              empty="لسه مفيش وزنات مسجلة بعدد رؤوس."
              points={weights.map((p) => ({ label: dayMonth(p.effective_at), value: p.head_weight_kg }))} />
            <BarChart title="تكلفة الرأس مقابل سعر البيع" empty="لسه مفيش دفعة اتباعت منها."
              seriesNames={['تكلفة الرأس', 'سعر البيع']}
              groups={costVsPrice.map((row) => ({
                label: row.cohort_reference,
                series: [
                  { name: 'تكلفة الرأس', value: row.head_cost_minor_units, display: money(row.head_cost_minor_units) },
                  { name: 'سعر البيع', value: row.sale_price_minor_units, display: money(row.sale_price_minor_units) },
                ],
              }))} />
            <BarChart title="إيراد الدفعة مقابل مصاريفها" empty="لسه مفيش دفعات."
              seriesNames={['الإيراد', 'المصاريف']}
              groups={batchMoney.map((row) => ({
                label: row.cohort_reference,
                series: [
                  { name: 'الإيراد', value: row.revenue_recognized_minor_units, display: money(row.revenue_recognized_minor_units) },
                  { name: 'المصاريف', value: row.expenses_minor_units, display: money(row.expenses_minor_units) },
                ],
              }))} />
            <p className="muted">توزيع المصاريف بالفئة موجود في تبويب المصاريف.</p>
          </div>
        </Section>,
      }}
      aliases={{}}
    />
  </section>;
}
