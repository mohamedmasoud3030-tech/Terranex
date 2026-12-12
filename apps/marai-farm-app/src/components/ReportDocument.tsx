import React from 'react';
import {
  formatArabicDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  speciesSingleLabel,
} from '../utils/formatters';
import {
  getReportTitle,
  type FarmReportSnapshot,
  type ReportType,
} from '../utils/reportBuilder';

interface ReportDocumentProps {
  snapshot: FarmReportSnapshot;
  reportType: ReportType;
  chunkRows?: boolean;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

const PDF_CHUNK_SIZE = 15;

export const ReportDocument: React.FC<ReportDocumentProps> = ({
  snapshot,
  reportType,
  chunkRows = false,
}) => {
  const showFarm = reportType === 'full' || reportType === 'farm';
  const showProfit = reportType === 'full' || reportType === 'profitability';
  const showWeights = reportType === 'full' || reportType === 'weights';

  const { overview, profitability, weights, currency } = snapshot;

  const profitChunks = chunkRows
    ? chunkArray(profitability.rows, PDF_CHUNK_SIZE)
    : profitability.rows.length > 0
      ? [profitability.rows]
      : [];

  const weightChunks = chunkRows
    ? chunkArray(weights.rows, PDF_CHUNK_SIZE)
    : weights.rows.length > 0
      ? [weights.rows]
      : [];

  return (
    <div
      dir="rtl"
      style={{
        direction: 'rtl',
        fontFamily: '"IBM Plex Sans Arabic", "Cairo", Tahoma, Arial, sans-serif',
        letterSpacing: '0px',
        color: '#141C16',
        backgroundColor: '#FFFFFF',
      }}
      className="space-y-5 text-[13px] leading-relaxed"
    >
      {/* Header Banner */}
      <div
        data-pdf-block="true"
        className="print-block rounded-2xl border border-[#CBE4D4] bg-[#F0F7F3] p-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div>
          <div className="text-xs font-bold text-[#15693E]">
            نظام TerraNex (تيرانكس) لإدارة مزارع المواشي
          </div>
          <h1 className="text-xl font-extrabold text-[#141C16] mt-0.5">
            {getReportTitle(reportType)}
          </h1>
          <div className="text-sm font-semibold text-[#2F3A32] mt-0.5">
            المزرعة: {snapshot.farmName}
          </div>
        </div>

        <div className="text-left sm:text-left space-y-0.5 text-xs text-[#2F3A32]">
          <div>
            <span className="font-bold text-[#141C16]">تاريخ التقرير: </span>
            <span>{formatArabicDate(snapshot.reportDate)}</span>
          </div>
          <div>
            <span className="font-bold text-[#141C16]">وقت الإصدار: </span>
            <span>{formatDateTime(snapshot.generatedAt)}</span>
          </div>
        </div>
      </div>

      {/* SECTION 1: FARM SUMMARY */}
      {showFarm && (
        <section className="space-y-4">
          <div data-pdf-block="true" className="print-block space-y-3">
            <h2 className="text-base font-extrabold text-[#15693E] border-b border-[#E2E6DF] pb-1.5">
              أولاً: ملخص المزرعة والقطيع والعنابر
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">الرؤوس الموجودة</div>
                <div className="text-lg font-extrabold text-[#141C16] mt-0.5">
                  {formatNumber(overview.totalPresent)} رأس
                </div>
                <div className="text-[11px] text-[#2F3A32] mt-0.5">
                  من إجمالي {formatNumber(overview.totalAnimals)} مسجل
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">التوزيع حسب النوع</div>
                <div className="text-xs font-bold text-[#141C16] mt-1 space-y-0.5">
                  <div>
                    {speciesSingleLabel('cow')}: {formatNumber(overview.bySpecies.cow)} ·{' '}
                    {speciesSingleLabel('buffalo')}: {formatNumber(overview.bySpecies.buffalo)}
                  </div>
                  <div>{speciesSingleLabel('sheep')}: {formatNumber(overview.bySpecies.sheep)}</div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">المباع والنافق</div>
                <div className="text-xs font-bold text-[#141C16] mt-1 space-y-0.5">
                  <div>مباع ومذبوح: {formatNumber(overview.soldCount + overview.slaughteredCount)}</div>
                  <div className="text-[#C81E1E]">نافق: {formatNumber(overview.deadCount)}</div>
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">قيمة مخزون العلف</div>
                <div className="text-base font-extrabold text-[#15693E] mt-0.5">
                  {formatMoney(overview.feedTotalValue, currency)}
                </div>
                <div className="text-[11px] text-[#2F3A32] mt-0.5">
                  بلاغات مفتوحة: {formatNumber(overview.alerts.openAbnormalCases)}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E6DF] bg-[#FFFFFF] p-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#2F3A32]">
              <span>
                <strong className="text-[#141C16]">تربية:</strong>{' '}
                {formatNumber(overview.byPurpose.breeding)}
              </span>
              <span>
                <strong className="text-[#141C16]">تسمين:</strong>{' '}
                {formatNumber(overview.byPurpose.fattening)}
              </span>
              <span>
                <strong className="text-[#141C16]">تحصينات مستحقة:</strong>{' '}
                {formatNumber(overview.alerts.dueVaccinations)}
              </span>
              <span>
                <strong className="text-[#141C16]">ولادات قريبة:</strong>{' '}
                {formatNumber(overview.alerts.upcomingBirths)}
              </span>
              <span>
                <strong className="text-[#141C16]">علف قارب على النفاد:</strong>{' '}
                {formatNumber(overview.alerts.lowFeedItems)}
              </span>
            </div>
          </div>

          {/* Barns Table */}
          {overview.barns.length > 0 && (
            <div data-pdf-block="true" className="print-block space-y-2">
              <h3 className="text-sm font-bold text-[#141C16]">توزيع العنابر</h3>
              <div className="overflow-x-auto rounded-xl border border-[#E2E6DF]">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F8F6] text-[#2F3A32] border-b border-[#E2E6DF]">
                      <th className="py-2 px-3 font-bold">العنبر</th>
                      <th className="py-2 px-3 font-bold">التخصص</th>
                      <th className="py-2 px-3 font-bold">الموجود</th>
                      <th className="py-2 px-3 font-bold">السعة</th>
                      <th className="py-2 px-3 font-bold">نسبة الإشغال</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.barns.map((b) => (
                      <tr key={b.id} className="border-b border-[#E2E6DF] last:border-b-0">
                        <td className="py-2 px-3 font-bold text-[#141C16]">{b.name}</td>
                        <td className="py-2 px-3 text-[#2F3A32]">{b.speciesLabel}</td>
                        <td className="py-2 px-3 font-bold text-[#141C16]">
                          {formatNumber(b.presentCount)}
                        </td>
                        <td className="py-2 px-3 text-[#2F3A32]">{formatNumber(b.capacity)}</td>
                        <td className="py-2 px-3 text-[#2F3A32]">{formatNumber(b.utilizationPct)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Feed Inventory Table */}
          {overview.feedSummary.length > 0 && (
            <div data-pdf-block="true" className="print-block space-y-2">
              <h3 className="text-sm font-bold text-[#141C16]">مخزون العلف الحالي</h3>
              <div className="overflow-x-auto rounded-xl border border-[#E2E6DF]">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F8F6] text-[#2F3A32] border-b border-[#E2E6DF]">
                      <th className="py-2 px-3 font-bold">الصنف</th>
                      <th className="py-2 px-3 font-bold">الرصيد الحالي</th>
                      <th className="py-2 px-3 font-bold">متوسط سعر الكيلو</th>
                      <th className="py-2 px-3 font-bold">قيمة المخزون</th>
                      <th className="py-2 px-3 font-bold">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.feedSummary.map((f) => (
                      <tr key={f.id} className="border-b border-[#E2E6DF] last:border-b-0">
                        <td className="py-2 px-3 font-bold text-[#141C16]">{f.name}</td>
                        <td className="py-2 px-3 font-bold text-[#141C16]">
                          {formatNumber(f.currentStockKg)} كجم
                        </td>
                        <td className="py-2 px-3 text-[#2F3A32]">
                          {formatMoney(f.avgCostPerKg, currency)}
                        </td>
                        <td className="py-2 px-3 font-semibold text-[#141C16]">
                          {formatMoney(f.stockValue, currency)}
                        </td>
                        <td className="py-2 px-3">
                          {f.isLow ? (
                            <span className="font-bold text-[#C81E1E]">قارب على النفاد</span>
                          ) : (
                            <span className="font-semibold text-[#15693E]">متوفر</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* SECTION 2: PROFITABILITY & COSTS */}
      {showProfit && (
        <section className="space-y-4">
          <div data-pdf-block="true" className="print-block space-y-3">
            <h2 className="text-base font-extrabold text-[#15693E] border-b border-[#E2E6DF] pb-1.5">
              {reportType === 'full' ? 'ثانياً: ' : ''}تقرير الربحية والتكاليف
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">إجمالي المبيعات المحققة</div>
                <div className="text-base font-extrabold text-[#141C16] mt-0.5">
                  {formatMoney(profitability.closedRevenue, currency)}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">تكلفة الرؤوس الخارجة</div>
                <div className="text-base font-extrabold text-[#141C16] mt-0.5">
                  {formatMoney(profitability.closedCost, currency)}
                </div>
              </div>

              <div
                className={`rounded-xl border p-3 ${
                  profitability.realizedNetProfit >= 0
                    ? 'border-[#CBE4D4] bg-[#F0F7F3]'
                    : 'border-[#F8B4B4] bg-[#FEF2F2]'
                }`}
              >
                <div className="text-xs text-[#2F3A32]">صافي الربح المحقق</div>
                <div
                  className={`text-base font-extrabold mt-0.5 ${
                    profitability.realizedNetProfit >= 0 ? 'text-[#15693E]' : 'text-[#C81E1E]'
                  }`}
                >
                  {formatMoney(profitability.realizedNetProfit, currency)}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">تكلفة القطيع الموجود</div>
                <div className="text-base font-extrabold text-[#141C16] mt-0.5">
                  {formatMoney(profitability.presentCostToDate, currency)}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E6DF] bg-[#FFFFFF] p-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#2F3A32]">
              <span>
                <strong className="text-[#141C16]">مشتريات الرؤوس:</strong>{' '}
                {formatMoney(profitability.totalPurchaseCost, currency)}
              </span>
              <span>
                <strong className="text-[#141C16]">العلف المنصرف:</strong>{' '}
                {formatMoney(profitability.totalFeedCost, currency)}
              </span>
              <span>
                <strong className="text-[#141C16]">مصروفات مباشرة:</strong>{' '}
                {formatMoney(profitability.totalDirectExpenses, currency)}
              </span>
              <span>
                <strong className="text-[#141C16]">مصروفات العنابر:</strong>{' '}
                {formatMoney(profitability.totalBarnExpensesShare, currency)}
              </span>
              {(profitability.totalPayableToTraders > 0 ||
                profitability.totalReceivableFromTraders > 0) && (
                <span>
                  <strong className="text-[#141C16]">للتجار / عند التجار:</strong>{' '}
                  {formatMoney(profitability.totalPayableToTraders, currency)} /{' '}
                  {formatMoney(profitability.totalReceivableFromTraders, currency)}
                </span>
              )}
            </div>
          </div>

          {/* Fattening Cycles Summary (if any) */}
          {profitability.cycles.length > 0 && (
            <div data-pdf-block="true" className="print-block space-y-2">
              <h3 className="text-sm font-bold text-[#141C16]">ربحية دورات التسمين</h3>
              <div className="overflow-x-auto rounded-xl border border-[#E2E6DF]">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F8F6] text-[#2F3A32] border-b border-[#E2E6DF]">
                      <th className="py-2 px-2.5 font-bold">الدورة</th>
                      <th className="py-2 px-2.5 font-bold">الحالة</th>
                      <th className="py-2 px-2.5 font-bold">الرؤوس</th>
                      <th className="py-2 px-2.5 font-bold">زيادة الوزن</th>
                      <th className="py-2 px-2.5 font-bold">تكلفة كيلو الزيادة</th>
                      <th className="py-2 px-2.5 font-bold">التكلفة</th>
                      <th className="py-2 px-2.5 font-bold">المبيعات</th>
                      <th className="py-2 px-2.5 font-bold">الصافي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profitability.cycles.map((c) => (
                      <tr key={c.cycle.id} className="border-b border-[#E2E6DF] last:border-b-0">
                        <td className="py-2 px-2.5 font-bold text-[#141C16]">{c.cycle.name}</td>
                        <td className="py-2 px-2.5 text-[#2F3A32]">
                          {c.cycle.status === 'open' ? 'مفتوحة' : 'مقفولة'}
                        </td>
                        <td className="py-2 px-2.5">{formatNumber(c.animalCount)}</td>
                        <td className="py-2 px-2.5">{formatNumber(c.totalWeightGainKg)} كجم</td>
                        <td className="py-2 px-2.5">
                          {c.costPerKgGain !== null
                            ? formatMoney(c.costPerKgGain, currency)
                            : '—'}
                        </td>
                        <td className="py-2 px-2.5">
                          {formatMoney(c.totalPurchaseCost + c.totalOperatingCost, currency)}
                        </td>
                        <td className="py-2 px-2.5">
                          {formatMoney(c.totalSalesRevenue, currency)}
                        </td>
                        <td
                          className={`py-2 px-2.5 font-bold ${
                            c.netProfit >= 0 ? 'text-[#15693E]' : 'text-[#C81E1E]'
                          }`}
                        >
                          {formatMoney(c.netProfit, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Per-animal Profitability Table (chunked cleanly for PDF pagination) */}
          {profitChunks.map((rows, chunkIdx) => (
            <div key={chunkIdx} data-pdf-block="true" className="print-block space-y-2">
              {chunkIdx === 0 && (
                <h3 className="text-sm font-bold text-[#141C16]">
                  تفاصيل تكلفة وربحية كل رأس ({formatNumber(profitability.rows.length)} رأس)
                </h3>
              )}
              <div className="overflow-x-auto rounded-xl border border-[#E2E6DF]">
                <table className="w-full text-right border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#F7F8F6] text-[#2F3A32] border-b border-[#E2E6DF]">
                      <th className="py-2 px-2 font-bold">الأذن</th>
                      <th className="py-2 px-2 font-bold">النوع</th>
                      <th className="py-2 px-2 font-bold">العنبر</th>
                      <th className="py-2 px-2 font-bold">الحالة</th>
                      <th className="py-2 px-2 font-bold">الشراء</th>
                      <th className="py-2 px-2 font-bold">العلف</th>
                      <th className="py-2 px-2 font-bold">مباشرة وعنبر</th>
                      <th className="py-2 px-2 font-bold">إجمالي التكلفة</th>
                      <th className="py-2 px-2 font-bold">البيع</th>
                      <th className="py-2 px-2 font-bold">الصافي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id} className="border-b border-[#E2E6DF] last:border-b-0">
                        <td className="py-1.5 px-2 font-bold text-[#141C16]">{r.earTag}</td>
                        <td className="py-1.5 px-2 text-[#2F3A32]">{r.speciesLabel}</td>
                        <td className="py-1.5 px-2 text-[#2F3A32]">{r.barnName}</td>
                        <td className="py-1.5 px-2">
                          <span
                            className={`font-semibold ${
                              r.status === 'dead'
                                ? 'text-[#C81E1E]'
                                : r.status === 'present'
                                  ? 'text-[#15693E]'
                                  : 'text-[#2F3A32]'
                            }`}
                          >
                            {r.statusLabel}
                          </span>
                        </td>
                        <td className="py-1.5 px-2">{formatMoney(r.purchasePrice, currency)}</td>
                        <td className="py-1.5 px-2">{formatMoney(r.feedCostShare, currency)}</td>
                        <td className="py-1.5 px-2">
                          {formatMoney(r.directExpenses + r.barnExpensesShare, currency)}
                        </td>
                        <td className="py-1.5 px-2 font-bold text-[#141C16]">
                          {formatMoney(r.totalCostToDate, currency)}
                        </td>
                        <td className="py-1.5 px-2">
                          {r.status === 'present' ? '—' : formatMoney(r.salePrice, currency)}
                        </td>
                        <td className="py-1.5 px-2 font-bold">
                          {r.netProfit === null ? (
                            <span className="text-[#2F3A32]">موجودة</span>
                          ) : (
                            <span
                              className={r.netProfit >= 0 ? 'text-[#15693E]' : 'text-[#C81E1E]'}
                            >
                              {formatMoney(r.netProfit, currency)}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* SECTION 3: WEIGHTS & GROWTH */}
      {showWeights && (
        <section className="space-y-4">
          <div data-pdf-block="true" className="print-block space-y-3">
            <h2 className="text-base font-extrabold text-[#15693E] border-b border-[#E2E6DF] pb-1.5">
              {reportType === 'full' ? 'ثالثاً: ' : ''}تقرير الأوزان ومعدل النمو
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">رؤوس موجودة موزونة</div>
                <div className="text-lg font-extrabold text-[#141C16] mt-0.5">
                  {formatNumber(weights.weighedPresentCount)} رأس
                </div>
                <div className="text-[11px] text-[#2F3A32] mt-0.5">
                  بدون وزن: {formatNumber(weights.unweighedPresentCount)}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">متوسط الوزن الحالي</div>
                <div className="text-lg font-extrabold text-[#141C16] mt-0.5">
                  {weights.averageLatestWeightKg !== null
                    ? `${formatNumber(weights.averageLatestWeightKg, 1)} كجم`
                    : '—'}
                </div>
              </div>

              <div className="rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-3">
                <div className="text-xs text-[#2F3A32]">إجمالي الزيادة المسجلة</div>
                <div className="text-lg font-extrabold text-[#15693E] mt-0.5">
                  {formatNumber(weights.totalTrackedGainKg, 1)} كجم
                </div>
                <div className="text-[11px] text-[#2F3A32] mt-0.5">
                  متوسط الزيادة اليومية:{' '}
                  {weights.averageDailyGainKg !== null
                    ? `${formatNumber(weights.averageDailyGainKg, 2)} كجم`
                    : '—'}
                </div>
              </div>

              <div
                className={`rounded-xl border p-3 ${
                  weights.stalledCount > 0
                    ? 'border-[#FDBA74] bg-[#FFF7ED]'
                    : 'border-[#CBE4D4] bg-[#F0F7F3]'
                }`}
              >
                <div className="text-xs text-[#2F3A32]">رؤوس متوقفة أو نازلة</div>
                <div
                  className={`text-lg font-extrabold mt-0.5 ${
                    weights.stalledCount > 0 ? 'text-[#C2410C]' : 'text-[#15693E]'
                  }`}
                >
                  {formatNumber(weights.stalledCount)} رأس
                </div>
              </div>
            </div>
          </div>

          {weightChunks.length === 0 ? (
            <div
              data-pdf-block="true"
              className="print-block rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] p-4 text-center text-xs text-[#2F3A32]"
            >
              لا توجد أوزان مسجلة حتى الآن.
            </div>
          ) : (
            weightChunks.map((rows, chunkIdx) => (
              <div key={chunkIdx} data-pdf-block="true" className="print-block space-y-2">
                {chunkIdx === 0 && (
                  <h3 className="text-sm font-bold text-[#141C16]">
                    سجل أوزان الرؤوس ({formatNumber(weights.rows.length)} رأس)
                  </h3>
                )}
                <div className="overflow-x-auto rounded-xl border border-[#E2E6DF]">
                  <table className="w-full text-right border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#F7F8F6] text-[#2F3A32] border-b border-[#E2E6DF]">
                        <th className="py-2 px-2 font-bold">الأذن</th>
                        <th className="py-2 px-2 font-bold">النوع والغرض</th>
                        <th className="py-2 px-2 font-bold">العنبر</th>
                        <th className="py-2 px-2 font-bold">الحالة</th>
                        <th className="py-2 px-2 font-bold">أول وزن</th>
                        <th className="py-2 px-2 font-bold">آخر وزن</th>
                        <th className="py-2 px-2 font-bold">تاريخ آخر وزن</th>
                        <th className="py-2 px-2 font-bold">الزيادة</th>
                        <th className="py-2 px-2 font-bold">اليومي</th>
                        <th className="py-2 px-2 font-bold">التقييم</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id} className="border-b border-[#E2E6DF] last:border-b-0">
                          <td className="py-1.5 px-2 font-bold text-[#141C16]">{r.earTag}</td>
                          <td className="py-1.5 px-2 text-[#2F3A32]">
                            {r.speciesLabel} · {r.purposeLabel}
                          </td>
                          <td className="py-1.5 px-2 text-[#2F3A32]">{r.barnName}</td>
                          <td className="py-1.5 px-2 text-[#2F3A32]">{r.statusLabel}</td>
                          <td className="py-1.5 px-2">
                            {r.entryWeightKg !== null
                              ? `${formatNumber(r.entryWeightKg, 1)} كجم`
                              : '—'}
                          </td>
                          <td className="py-1.5 px-2 font-bold text-[#141C16]">
                            {r.latestWeightKg !== null
                              ? `${formatNumber(r.latestWeightKg, 1)} كجم`
                              : 'غير موزون'}
                          </td>
                          <td className="py-1.5 px-2 text-[#2F3A32]">
                            {formatArabicDate(r.latestWeightDate)}
                          </td>
                          <td className="py-1.5 px-2 font-semibold">
                            {r.totalGainKg !== null && r.weightsCount >= 2 ? (
                              <span
                                className={
                                  r.totalGainKg >= 0 ? 'text-[#15693E]' : 'text-[#C81E1E]'
                                }
                              >
                                {r.totalGainKg >= 0 ? '+' : ''}
                                {formatNumber(r.totalGainKg, 1)} كجم
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-1.5 px-2 text-[#2F3A32]">
                            {r.avgDailyGainKg !== null
                              ? `${formatNumber(r.avgDailyGainKg, 2)} كجم`
                              : '—'}
                          </td>
                          <td className="py-1.5 px-2">
                            {r.isStalled ? (
                              <span className="font-bold text-[#C2410C]">
                                {r.stalledNote || 'نمو بطيء'}
                              </span>
                            ) : r.weightsCount >= 2 ? (
                              <span className="font-semibold text-[#15693E]">جيد</span>
                            ) : (
                              <span className="text-[#2F3A32]">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
};
