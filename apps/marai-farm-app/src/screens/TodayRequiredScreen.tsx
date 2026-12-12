import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpLeft,
  Baby,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Package,
  Scale,
  Syringe,
} from 'lucide-react';
import { farmRepo, type TodayRequiredSummary, type UndoToken } from '../data/repository';
import { getTodayIsoDate } from '../domain/calculations';
import {
  abnormalStatusLabel,
  formatArabicDate,
  formatNumber,
  speciesSingleLabel,
} from '../utils/formatters';

interface TodayRequiredScreenProps {
  refreshTick: number;
  onOpenDailyCheck: (barnId?: string) => void;
  onOpenAnimal: (animalId: string) => void;
  onOpenFeed: () => void;
  onOpenBreeding: () => void;
  onDataChanged: () => void;
  onSavedWithUndo?: (token: UndoToken) => void;
}

export const TodayRequiredScreen: React.FC<TodayRequiredScreenProps> = ({
  refreshTick,
  onOpenDailyCheck,
  onOpenAnimal,
  onOpenFeed,
  onOpenBreeding,
  onDataChanged,
  onSavedWithUndo,
}) => {
  const [summary, setSummary] = useState<TodayRequiredSummary | null>(null);

  useEffect(() => {
    let active = true;
    farmRepo.getTodayRequiredSummary().then((sum) => {
      if (!active) return;
      setSummary(sum);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  if (!summary) {
    return (
      <div className="space-y-4">
        <div className="h-24 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const totalAlerts =
    summary.uncheckedBarnsToday.length +
    summary.openAbnormalCases.length +
    summary.dueVaccinations.length +
    summary.upcomingBirths.length +
    summary.lowFeedAlerts.length +
    summary.stalledWeightAlerts.length;

  const handleMarkVaxDone = async (id: string, name: string) => {
    const { undo } = await farmRepo.runWithUndo(`تم تسجيل تحصين: ${name}`, () =>
      farmRepo.markVaccinationDone(id, getTodayIsoDate()),
    );
    if (onSavedWithUndo) onSavedWithUndo(undo);
    else onDataChanged();
  };

  const handleQuickBarnAllOk = async (barnId: string, barnName: string) => {
    const { undo } = await farmRepo.runWithUndo(`تمت جولة "${barnName}" — كله سليم`, () =>
      farmRepo.submitDailyCheck({
        barn_id: barnId,
        check_date: getTodayIsoDate(),
        feed_status: 'normal',
        water_status: 'normal',
        activity_status: 'normal',
        behavior_status: 'normal',
      }),
    );
    if (onSavedWithUndo) onSavedWithUndo(undo);
    else onDataChanged();
  };

  return (
    <div className="space-y-6">
      {/* Top Operational KPI Strip (No financial numbers shown) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">المطلوب اليوم</h2>
            <p className="text-sm text-[#526056]">
              {formatArabicDate(getTodayIsoDate())} · بنود المتابعة اليومية:{' '}
              <strong className="text-[#141C16] tabular-nums">{formatNumber(totalAlerts)}</strong>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white border border-[#E2E6DF] p-4">
            <div className="text-xs text-[#526056]">القطيع الموجود</div>
            <div className="text-2xl font-bold text-[#141C16] tabular-nums mt-1">
              {formatNumber(summary.totalPresent)}
            </div>
            <div className="text-xs text-[#526056] mt-1">
              أبقار {formatNumber(summary.bySpecies.cow)} · جاموس {formatNumber(summary.bySpecies.buffalo)} · أغنام {formatNumber(summary.bySpecies.sheep)}
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E2E6DF] p-4">
            <div className="text-xs text-[#526056]">جولات وحالات مفتوحة</div>
            <div className="text-2xl font-bold text-[#B45309] tabular-nums mt-1">
              {formatNumber(summary.uncheckedBarnsToday.length + summary.openAbnormalCases.length)}
            </div>
            <div className="text-xs text-[#526056] mt-1">
              {formatNumber(summary.uncheckedBarnsToday.length)} جولة متبقية ·{' '}
              {formatNumber(summary.openAbnormalCases.length)} حالة مفتوحة
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E2E6DF] p-4">
            <div className="text-xs text-[#526056]">التحصينات والولادات</div>
            <div className="text-2xl font-bold text-[#15693E] tabular-nums mt-1">
              {formatNumber(summary.dueVaccinations.length + summary.upcomingBirths.length)}
            </div>
            <div className="text-xs text-[#526056] mt-1">
              {formatNumber(summary.dueVaccinations.length)} تحصين ·{' '}
              {formatNumber(summary.upcomingBirths.length)} ولادة قريبة
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-[#E2E6DF] p-4">
            <div className="text-xs text-[#526056]">المواليد / النفوق (الشهر)</div>
            <div className="text-2xl font-bold text-[#141C16] tabular-nums mt-1">
              {formatNumber(summary.monthlyBirthsCount)} /{' '}
              <span className={summary.monthlyMortalityCount > 0 ? 'text-[#C81E1E]' : ''}>
                {formatNumber(summary.monthlyMortalityCount)}
              </span>
            </div>
            <div className="text-xs text-[#526056] mt-1">ولادة · نفوق</div>
          </div>
        </div>
      </section>

      {/* 5 Core Operational Follow-up Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. Daily Checks & Abnormal Cases */}
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
              <ClipboardCheck className="w-5 h-5 text-[#15693E]" />
              <h3>جولات اليوم والحالات غير الطبيعية</h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenDailyCheck()}
              className="text-xs font-semibold text-[#15693E]"
            >
              فتح الجولات
            </button>
          </div>

          {summary.uncheckedBarnsToday.length === 0 && summary.openAbnormalCases.length === 0 ? (
            <div className="rounded-xl bg-[#F0F7F3] p-3.5 text-sm text-[#15693E] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تمت جولات جميع العنابر ولا توجد حالات غير طبيعية مفتوحة.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {summary.openAbnormalCases.map(({ abnormalCase, barn, animal }) => (
                <button
                  key={abnormalCase.id}
                  type="button"
                  onClick={() => onOpenDailyCheck(abnormalCase.barn_id)}
                  className="w-full min-h-[52px] rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-right flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold text-[#C81E1E] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {abnormalStatusLabel(abnormalCase.status)} · {barn?.name ?? 'عنبر'}
                        {animal ? ` · ${animal.ear_tag}` : ''}
                      </span>
                    </div>
                    <div className="text-xs text-[#141C16] mt-1">{abnormalCase.report_notes}</div>
                  </div>
                  <ArrowUpLeft className="w-4 h-4 text-[#C81E1E] shrink-0" />
                </button>
              ))}

              {summary.uncheckedBarnsToday.map((barn) => (
                <div
                  key={barn.id}
                  className="w-full min-h-[52px] rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-2 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDailyCheck(barn.id)}
                    className="flex-1 text-right text-sm font-semibold text-[#92400E] py-1"
                  >
                    لم تتم جولة اليوم: {barn.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickBarnAllOk(barn.id, barn.name)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#15693E] text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>كله سليم</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Vaccinations */}
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
            <Syringe className="w-5 h-5 text-[#15693E]" />
            <h3>التحصينات المستحقة والقريبة</h3>
          </div>

          {summary.dueVaccinations.length === 0 ? (
            <p className="text-sm text-[#526056]">لا توجد تحصينات مستحقة خلال الأيام القادمة.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {summary.dueVaccinations.map(({ vaccination, barn, animal }) => {
                const isOverdue = vaccination.scheduled_date < getTodayIsoDate();
                return (
                  <div
                    key={vaccination.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#141C16]">
                        {vaccination.vaccine_name}
                      </div>
                      <div className="text-xs text-[#526056] mt-0.5">
                        {animal ? `رأس ${animal.ear_tag}` : barn?.name ?? 'المزرعة'} ·{' '}
                        <span className={isOverdue ? 'text-[#C81E1E] font-bold' : ''}>
                          {formatArabicDate(vaccination.scheduled_date)}
                          {isOverdue ? ' (متأخر)' : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleMarkVaxDone(vaccination.id, vaccination.vaccine_name)}
                      className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-[#15693E] text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap"
                    >
                      <Check className="w-4 h-4" />
                      <span>تم التحصين</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Upcoming Births */}
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
              <Baby className="w-5 h-5 text-[#15693E]" />
              <h3>ولادات قريبة</h3>
            </div>
            <button
              type="button"
              onClick={onOpenBreeding}
              className="text-xs font-semibold text-[#15693E]"
            >
              الولادات والتربية
            </button>
          </div>

          {summary.upcomingBirths.length === 0 ? (
            <p className="text-sm text-[#526056]">لا توجد ولادات قريبة حالياً.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {summary.upcomingBirths.map((al) => (
                <button
                  key={al.breeding.id}
                  type="button"
                  onClick={() => onOpenAnimal(al.animal.id)}
                  className="w-full min-h-[48px] py-2.5 flex items-center justify-between gap-3 text-right hover:bg-[#F7F8F6] px-2 rounded-lg"
                >
                  <div>
                    <span className="font-mono font-bold text-sm text-[#141C16]">
                      {al.animal.ear_tag}
                    </span>
                    <span className="text-xs text-[#526056] mr-2">
                      · {speciesSingleLabel(al.animal.species)} ·{' '}
                      {formatArabicDate(al.breeding.expected_birth_date)}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-bold tabular-nums ${
                      al.isOverdue || al.daysRemaining <= 7 ? 'text-[#C81E1E]' : 'text-[#B45309]'
                    }`}
                  >
                    {al.isOverdue
                      ? `متأخرة ${formatNumber(Math.abs(al.daysRemaining))} يوم`
                      : `باقي ${formatNumber(al.daysRemaining)} يوم`}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 4. Low Feed Stock */}
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
              <Package className="w-5 h-5 text-[#B45309]" />
              <h3>علف قارب على النفاد</h3>
            </div>
            <button
              type="button"
              onClick={onOpenFeed}
              className="text-xs font-semibold text-[#15693E]"
            >
              مخزون العلف
            </button>
          </div>

          {summary.lowFeedAlerts.length === 0 ? (
            <p className="text-sm text-[#526056]">أرصدة العلف في المخزن آمنة حالياً.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {summary.lowFeedAlerts.map((al) => (
                <button
                  key={al.feedItem.id}
                  type="button"
                  onClick={onOpenFeed}
                  className="w-full min-h-[48px] py-2.5 flex items-center justify-between gap-3 text-right hover:bg-[#FFFBEB] px-2 rounded-lg"
                >
                  <div>
                    <div className="text-sm font-bold text-[#141C16]">{al.feedItem.name}</div>
                    <div className="text-xs text-[#526056]">
                      حد التنبيه: {formatNumber(al.feedItem.reorder_threshold_kg)} كجم
                      {al.estimatedDaysRemaining !== null
                        ? ` · يكفي ~${formatNumber(al.estimatedDaysRemaining)} يوم`
                        : ''}
                    </div>
                  </div>
                  <span className="font-mono font-bold text-sm text-[#C81E1E] tabular-nums">
                    {formatNumber(al.feedItem.current_stock_kg)} كجم
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 5. Stalled Weight Animals */}
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3 lg:col-span-2">
          <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
            <Scale className="w-5 h-5 text-[#C81E1E]" />
            <h3>رؤوس وزنها واقف</h3>
          </div>

          {summary.stalledWeightAlerts.length === 0 ? (
            <p className="text-sm text-[#526056]">جميع الرؤوس الموزونة تحقق معدلات نمو طبيعية.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {summary.stalledWeightAlerts.map((al) => (
                <button
                  key={al.animal.id}
                  type="button"
                  onClick={() => onOpenAnimal(al.animal.id)}
                  className="w-full min-h-[48px] py-2.5 px-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2]/50 flex items-center justify-between gap-3 text-right hover:bg-[#FEF2F2]"
                >
                  <div>
                    <span className="font-mono font-bold text-sm text-[#141C16]">
                      {al.animal.ear_tag}
                    </span>
                    <span className="text-xs text-[#526056] mr-2">
                      · {formatNumber(al.previousWeightKg)} ← {formatNumber(al.latestWeightKg)} كجم
                      خلال {formatNumber(al.daysBetween)} يوم
                    </span>
                  </div>
                  <span className="text-xs font-bold text-[#C81E1E] tabular-nums">
                    {formatNumber(al.adgKgPerDay, 2)} كجم/يوم
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
