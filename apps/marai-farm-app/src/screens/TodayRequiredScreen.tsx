import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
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
  formatWeightChangeSummary,
  speciesSingleLabel,
} from '../utils/formatters';

interface TodayRequiredScreenProps {
  refreshTick: number;
  onOpenDailyCheck: (barnId?: string) => void;
  onOpenVaccinations: () => void;
  onOpenAnimal: (animalId: string) => void;
  onOpenFeed: () => void;
  onOpenBreeding: () => void;
  onOpenBarns: () => void;
  onDataChanged: () => void;
  onSavedWithUndo?: (token: UndoToken) => void;
}

export const TodayRequiredScreen: React.FC<TodayRequiredScreenProps> = ({
  refreshTick,
  onOpenDailyCheck,
  onOpenVaccinations,
  onOpenAnimal,
  onOpenFeed,
  onOpenBreeding,
  onOpenBarns,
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
      <div className="space-y-3">
        <div className="h-20 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const today = getTodayIsoDate();
  const hasOverdueVax = summary.dueVaccinations.some((v) => v.vaccination.scheduled_date < today);
  const hasOverdueBirth = summary.upcomingBirths.some((b) => b.isOverdue);

  const handleMarkVaxDone = async (id: string, name: string) => {
    const { undo } = await farmRepo.runWithUndo(`تم تسجيل تحصين: ${name}`, () =>
      farmRepo.markVaccinationDone(id, today),
    );
    if (onSavedWithUndo) onSavedWithUndo(undo);
    else onDataChanged();
  };

  const handleQuickBarnAllOk = async (barnId: string, barnName: string) => {
    const { undo } = await farmRepo.runWithUndo(`تمت جولة "${barnName}" — كله سليم`, () =>
      farmRepo.submitDailyCheck({
        barn_id: barnId,
        check_date: today,
        feed_status: 'normal',
        water_status: 'normal',
        activity_status: 'normal',
        behavior_status: 'normal',
      }),
    );
    if (onSavedWithUndo) onSavedWithUndo(undo);
    else onDataChanged();
  };

  const summaryTiles = [
    {
      label: 'بلاغات',
      count: summary.openAbnormalCases.length,
      tone:
        summary.openAbnormalCases.length > 0
          ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
          : 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]',
      onClick: () => onOpenDailyCheck(summary.openAbnormalCases[0]?.abnormalCase.barn_id),
    },
    {
      label: 'جولات',
      count: summary.uncheckedBarnsToday.length,
      tone:
        summary.uncheckedBarnsToday.length > 0
          ? 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]'
          : 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]',
      onClick: () => onOpenDailyCheck(summary.uncheckedBarnsToday[0]?.id),
    },
    {
      label: 'تحصينات',
      count: summary.dueVaccinations.length,
      tone: hasOverdueVax
        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
        : summary.dueVaccinations.length > 0
          ? 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]'
          : 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]',
      onClick: onOpenVaccinations,
    },
    {
      label: 'ولادات',
      count: summary.upcomingBirths.length,
      tone: hasOverdueBirth
        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
        : summary.upcomingBirths.length > 0
          ? 'bg-[#FFF7ED] border-[#FED7AA] text-[#C2410C]'
          : 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]',
      onClick: onOpenBreeding,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header + 4-Item Clickable Top Summary Strip */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#141C16]">المطلوب اليوم</h2>
            <p className="text-sm font-medium text-[#2F3A32]">
              {formatArabicDate(today)} · القطيع: {formatNumber(summary.totalPresent)} رأس
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[
            { value: summary.bySpecies.sheep, label: 'الأغنام', hint: 'كل الأعمار' },
            { value: summary.calvesCount, label: 'العجول', hint: 'بقر وجاموس أقل من سنة' },
            { value: summary.bornOnFarmCount, label: 'المواليد', hint: 'مولود بالمزرعة' },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-[#E2E6DF] bg-white px-2 py-2.5 flex flex-col items-center justify-center text-center"
            >
              <span className="text-2xl font-extrabold tabular-nums leading-none text-[#141C16]">
                {formatNumber(card.value)}
              </span>
              <span className="text-xs font-bold mt-1.5 text-[#141C16]">{card.label}</span>
              <span className="text-[10px] leading-tight font-medium text-[#526056] mt-0.5">
                {card.hint}
              </span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-4 gap-2">
          {summaryTiles.map((tile) => (
            <button
              key={tile.label}
              type="button"
              onClick={tile.onClick}
              className={`min-h-[68px] rounded-xl border px-2 py-2.5 flex flex-col items-center justify-center text-center transition-transform active:scale-[0.98] ${tile.tone}`}
            >
              <span className="text-2xl font-extrabold tabular-nums leading-none">
                {formatNumber(tile.count)}
              </span>
              <span className="text-xs sm:text-sm font-bold mt-1.5 text-[#141C16]">
                {tile.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Compact Operational Follow-up Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* 1. Daily Checks & Abnormal Cases */}
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
              <ClipboardCheck className="w-5 h-5 text-[#15693E]" />
              <h3>جولات اليوم والبلاغات</h3>
            </div>
            <button
              type="button"
              onClick={() => onOpenDailyCheck()}
              className="text-sm font-bold text-[#15693E]"
            >
              فتح الجولات
            </button>
          </div>

          {summary.totalBarns === 0 ? (
            <div className="rounded-xl bg-[#F7F8F6] border border-dashed border-[#D1D7CF] p-4 text-sm font-medium text-[#2F3A32] space-y-2">
              <p className="font-bold text-[#141C16]">لسه مفيش عنابر في المزرعة.</p>
              <p>ابدأ بإضافة أول عنبر، وبعدها سجّل الرؤوس اللي فيه.</p>
              <button
                type="button"
                onClick={onOpenBarns}
                className="min-h-[44px] px-4 rounded-xl bg-[#15693E] text-white text-sm font-bold"
              >
                إضافة عنبر
              </button>
            </div>
          ) : summary.uncheckedBarnsToday.length === 0 && summary.openAbnormalCases.length === 0 ? (
            <div className="rounded-xl bg-[#F0F7F3] p-3 text-sm font-medium text-[#15693E] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>تمت جولات جميع العنابر ولا توجد بلاغات مفتوحة.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {summary.openAbnormalCases.map(({ abnormalCase, barn, animal }) => (
                <div
                  key={abnormalCase.id}
                  className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#C81E1E] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {abnormalStatusLabel(abnormalCase.status)} · {barn?.name ?? 'عنبر'}
                        {animal ? ` · ${animal.ear_tag}` : ''}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-[#141C16] mt-0.5 line-clamp-2">
                      {abnormalCase.report_notes}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDailyCheck(abnormalCase.barn_id)}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#C81E1E] text-white text-sm font-bold whitespace-nowrap shrink-0"
                  >
                    افتح
                  </button>
                </div>
              ))}

              {summary.uncheckedBarnsToday.map((barn) => (
                <div
                  key={barn.id}
                  className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDailyCheck(barn.id)}
                    className="flex-1 text-right text-sm font-bold text-[#C2410C] py-1"
                  >
                    جولة متبقية: {barn.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleQuickBarnAllOk(barn.id, barn.name)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#15693E] text-white text-sm font-bold flex items-center gap-1 whitespace-nowrap"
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
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
              <Syringe className="w-5 h-5 text-[#C2410C]" />
              <h3>التحصينات المستحقة والقريبة</h3>
            </div>
            <button
              type="button"
              onClick={onOpenVaccinations}
              className="text-sm font-bold text-[#15693E]"
            >
              كل التحصينات
            </button>
          </div>

          {summary.dueVaccinations.length === 0 ? (
            <p className="text-sm font-medium text-[#2F3A32]">
              لا توجد تحصينات مستحقة خلال الأيام القادمة.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {summary.dueVaccinations.map(({ vaccination, barn, animal }) => {
                const isOverdue = vaccination.scheduled_date < today;
                return (
                  <div
                    key={vaccination.id}
                    className="py-2 flex items-center justify-between gap-2.5"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#141C16]">
                        {vaccination.vaccine_name}
                      </div>
                      <div className="text-sm font-medium text-[#2F3A32] mt-0.5">
                        {animal ? `رأس ${animal.ear_tag}` : barn?.name ?? 'المزرعة'} ·{' '}
                        <span
                          className={
                            isOverdue
                              ? 'text-[#C81E1E] font-bold'
                              : 'text-[#C2410C] font-bold'
                          }
                        >
                          {formatArabicDate(vaccination.scheduled_date)}
                          {isOverdue ? ' (متأخر)' : ''}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleMarkVaxDone(vaccination.id, vaccination.vaccine_name)}
                      className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-[#15693E] text-white text-sm font-bold flex items-center gap-1 whitespace-nowrap"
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
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
              <Baby className="w-5 h-5 text-[#C2410C]" />
              <h3>ولادات قريبة</h3>
            </div>
            <button
              type="button"
              onClick={onOpenBreeding}
              className="text-sm font-bold text-[#15693E]"
            >
              الولادات والتربية
            </button>
          </div>

          {summary.upcomingBirths.length === 0 ? (
            <p className="text-sm font-medium text-[#2F3A32]">لا توجد ولادات قريبة حالياً.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {summary.upcomingBirths.map((al) => (
                <button
                  key={al.breeding.id}
                  type="button"
                  onClick={() => onOpenAnimal(al.animal.id)}
                  className="w-full min-h-[44px] py-2 flex items-center justify-between gap-2.5 text-right hover:bg-[#F7F8F6] px-1.5 rounded-lg"
                >
                  <div>
                    <span className="font-mono font-bold text-sm text-[#141C16]">
                      {al.animal.ear_tag}
                    </span>
                    <span className="text-sm font-medium text-[#2F3A32] mr-2">
                      · {speciesSingleLabel(al.animal.species)} ·{' '}
                      {formatArabicDate(al.breeding.expected_birth_date)}
                    </span>
                  </div>
                  <span
                    className={`text-sm font-bold tabular-nums whitespace-nowrap ${
                      al.isOverdue ? 'text-[#C81E1E]' : 'text-[#C2410C]'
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
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
              <Package className="w-5 h-5 text-[#C2410C]" />
              <h3>علف قارب على النفاد</h3>
            </div>
            <button
              type="button"
              onClick={onOpenFeed}
              className="text-sm font-bold text-[#15693E]"
            >
              مخزون العلف
            </button>
          </div>

          {summary.lowFeedAlerts.length === 0 ? (
            <p className="text-sm font-medium text-[#2F3A32]">أرصدة العلف في المخزن آمنة حالياً.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {summary.lowFeedAlerts.map((al) => {
                const isEmpty = al.feedItem.current_stock_kg <= 0;
                return (
                  <button
                    key={al.feedItem.id}
                    type="button"
                    onClick={onOpenFeed}
                    className="w-full min-h-[44px] py-2 flex items-center justify-between gap-2.5 text-right hover:bg-[#FFF7ED] px-1.5 rounded-lg"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#141C16]">{al.feedItem.name}</div>
                      <div className="text-sm font-medium text-[#2F3A32]">
                        حد التنبيه: {formatNumber(al.feedItem.reorder_threshold_kg)} كجم
                        {al.estimatedDaysRemaining !== null
                          ? ` · يكفي ~${formatNumber(al.estimatedDaysRemaining)} يوم`
                          : ''}
                      </div>
                    </div>
                    <span
                      className={`font-bold text-sm tabular-nums whitespace-nowrap ${
                        isEmpty ? 'text-[#C81E1E]' : 'text-[#C2410C]'
                      }`}
                    >
                      {formatNumber(al.feedItem.current_stock_kg)} كجم
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* 5. Stalled Weight Animals */}
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-3.5 sm:p-4 space-y-2.5 lg:col-span-2">
          <div className="flex items-center gap-2 font-bold text-base text-[#141C16]">
            <Scale className="w-5 h-5 text-[#C2410C]" />
            <h3>رؤوس وزنها واقف</h3>
          </div>

          {summary.stalledWeightAlerts.length === 0 ? (
            <p className="text-sm font-medium text-[#2F3A32]">
              جميع الرؤوس الموزونة تزيد بصورة طبيعية.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {summary.stalledWeightAlerts.map((al) => {
                const diffKg = Math.round((al.latestWeightKg - al.previousWeightKg) * 10) / 10;
                const isLoss = diffKg < 0;
                return (
                  <button
                    key={al.animal.id}
                    type="button"
                    onClick={() => onOpenAnimal(al.animal.id)}
                    className={`w-full min-h-[44px] py-2 px-3 rounded-xl border flex items-center justify-between gap-2.5 text-right ${
                      isLoss
                        ? 'border-[#FECACA] bg-[#FEF2F2] hover:bg-[#FEE2E2]/60'
                        : 'border-[#FED7AA] bg-[#FFF7ED] hover:bg-[#FFEDD5]/60'
                    }`}
                  >
                    <div>
                      <span className="font-mono font-bold text-sm text-[#141C16]">
                        {al.animal.ear_tag}
                      </span>
                      <span className="text-sm font-medium text-[#2F3A32] mr-2 tabular-nums">
                        · {formatNumber(al.previousWeightKg)} ← {formatNumber(al.latestWeightKg)} كجم
                      </span>
                    </div>
                    <span
                      className={`text-sm font-bold whitespace-nowrap ${
                        isLoss ? 'text-[#C81E1E]' : 'text-[#C2410C]'
                      }`}
                    >
                      {formatWeightChangeSummary(diffKg, al.daysBetween)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
