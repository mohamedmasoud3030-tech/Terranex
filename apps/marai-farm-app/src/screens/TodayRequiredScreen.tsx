import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Package,
  Scale,
  Syringe,
  Plus,
  FileDown,
} from 'lucide-react';
import { farmRepo, type TodayRequiredSummary, type UndoToken } from '../data/repository';
import { getTodayIsoDate } from '../domain/calculations';
import { herdCardColors, barnFocusColor } from '../utils/colors';
import { playAlert } from '../utils/sounds';
import { buildFarmReportSnapshot } from '../utils/reportBuilder';
import type { AnimalFilter } from '../domain/types';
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
  onQuickRegister: (action: 'weight' | 'health' | 'birth' | 'purchase' | 'sale' | 'dead') => void;
  onOpenBarn: (barnId: string) => void;
  onOpenAnimalFilter: (filter: AnimalFilter) => void;
  onOpenQuickRegister: () => void;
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
  onQuickRegister,
  onOpenBarn,
  onOpenAnimalFilter,
  onOpenQuickRegister,
}) => {
  const [summary, setSummary] = useState<TodayRequiredSummary | null>(null);
  const [tomorrowVax, setTomorrowVax] = useState<Array<{ id: string; name: string; target: string }>>([]);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportMsg, setReportMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    farmRepo.getTodayRequiredSummary().then((sum) => {
      if (!active) return;
      setSummary(sum);
      // تنبيه صوتي مرة واحدة في الجلسة لو فيه علف قرب ينفد.
      if (sum.lowFeedAlerts.length > 0) {
        const flag = 'terranex_feed_alerted';
        if (window.sessionStorage.getItem(flag) !== '1') {
          window.sessionStorage.setItem(flag, '1');
          playAlert();
        }
      }
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  // تحصين مستحق بكرة (تنبيه قبل اليوم).
  useEffect(() => {
    let active = true;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const iso = tomorrow.toISOString().slice(0, 10);
    Promise.all([farmRepo.getVaccinations(), farmRepo.getBarns()]).then(([vax, barns]) => {
      if (!active) return;
      const barnName = new Map(barns.map((b) => [b.id, b.name]));
      setTomorrowVax(
        vax
          .filter((v) => v.status === 'scheduled' && v.scheduled_date === iso)
          .map((v) => ({
            id: v.id,
            name: v.vaccine_name,
            target: v.barn_id ? (barnName.get(v.barn_id) ?? 'عنبر') : 'المزرعة',
          })),
      );
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const handleWeeklyReport = async () => {
    setReportBusy(true);
    setReportMsg(null);
    try {
      const snap = await buildFarmReportSnapshot();
      const { exportReportToPdf } = await import('../utils/pdfExport');
      const fileName = await exportReportToPdf(snap, 'full');
      setReportMsg(`تم حفظ تقرير الأسبوع (${fileName})`);
    } catch (err) {
      setReportMsg(err instanceof Error ? err.message : 'تعذر إنشاء التقرير');
    } finally {
      setReportBusy(false);
    }
  };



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

  const pendingRows: Array<{
    key: string;
    title: string;
    subtitle: string;
    tone: 'amber' | 'indigo' | 'rose' | 'green';
    icon: React.ReactNode;
    onClick: () => void;
  }> = [];

  if (summary.dueVaccinations.length > 0) {
    const overdue = summary.dueVaccinations.some((v) => v.vaccination.scheduled_date < today);
    pendingRows.push({
      key: 'vax',
      title: 'تحصين مستحق',
      subtitle: `${formatNumber(summary.dueVaccinations.length)} رأس · ${overdue ? 'متأخر' : 'النهاردة'}`,
      tone: 'amber',
      icon: <Syringe className="w-5 h-5 text-[#C2410C]" />,
      onClick: onOpenVaccinations,
    });
  }
  if (summary.stalledWeightAlerts.length > 0) {
    const days = Math.max(...summary.stalledWeightAlerts.map((a) => a.daysBetween));
    pendingRows.push({
      key: 'stalled',
      title: 'رؤوس واقف وزنها',
      subtitle: `${formatNumber(summary.stalledWeightAlerts.length)} رؤوس · من ${formatNumber(days)} أيام`,
      tone: 'indigo',
      icon: <Scale className="w-5 h-5 text-[#3B4E8C]" />,
      onClick: () => onOpenAnimal(summary.stalledWeightAlerts[0].animal.id),
    });
  }
  if (summary.upcomingBirths.length > 0) {
    pendingRows.push({
      key: 'births',
      title: 'ولادات قريبة',
      subtitle: `${formatNumber(summary.upcomingBirths.length)} · أقربها ${formatArabicDate(summary.upcomingBirths[0].breeding.expected_birth_date)}`,
      tone: 'green',
      icon: <Baby className="w-5 h-5 text-[#15693E]" />,
      onClick: onOpenBreeding,
    });
  }
  if (summary.openAbnormalCases.length > 0) {
    pendingRows.push({
      key: 'abnormal',
      title: 'بلاغات مفتوحة',
      subtitle: `${formatNumber(summary.openAbnormalCases.length)} بلاغ · تحتاج متابعة`,
      tone: 'rose',
      icon: <AlertTriangle className="w-5 h-5 text-[#C81E1E]" />,
      onClick: () => onOpenDailyCheck(),
    });
  }

  const toneClasses: Record<string, { row: string; box: string; edge: string }> = {
    amber: { row: 'bg-[#FFF7ED] border-[#FED7AA]', box: 'bg-white', edge: '#C2410C' },
    indigo: { row: 'bg-[#EEF2FF] border-[#C7D2FE]', box: 'bg-white', edge: '#3F5A6B' },
    green: { row: 'bg-[#F0F7F3] border-[#CBE4D4]', box: 'bg-white', edge: '#15693E' },
    rose: { row: 'bg-[#FEF2F2] border-[#FECACA]', box: 'bg-white', edge: '#C81E1E' },
  };

  const feedDays = summary.feedDaysCover;
  const feedPct = feedDays === null ? 0 : Math.max(4, Math.min(100, (feedDays / 30) * 100));
  const lastCheckTime = summary.lastCheckAt
    ? new Date(summary.lastCheckAt).toLocaleTimeString('ar-EG', {
        hour: 'numeric',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="space-y-4">
      {/* تسجيل سريع + آخر ٣ عمليات بضغطة تعديل */}
      <button
        type="button"
        onClick={onOpenQuickRegister}
        className="btn btn-primary w-full min-h-[56px] text-base"
      >
        <Plus className="w-5 h-5" />
        <span>تسجيل سريع</span>
      </button>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-[#141C16]">آخر العمليات</h3>
          <span className="text-xs font-semibold text-[#526056]">اضغط على العملية لتعديلها</span>
        </div>
        {summary.recentActivity.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E2E6DF] p-3 text-sm font-medium text-[#2F3A32]">
            لسه مفيش عمليات مسجلة.
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF] overflow-hidden">
            {summary.recentActivity.slice(0, 3).map((row) => {
              const tone =
                row.type === 'بلاغ'
                  ? 'bg-[#FEF2F2] text-[#C81E1E]'
                  : row.type === 'ولادة'
                    ? 'bg-[#F0F7F3] text-[#15693E]'
                    : row.type === 'تحصين'
                      ? 'bg-[#FFF7ED] text-[#C2410C]'
                      : row.type === 'جولة'
                        ? 'bg-[#EEF2FF] text-[#3B4E8C]'
                        : 'bg-[#F7F8F6] text-[#2F3A32]';
              const when = new Date(row.at);
              const dateText = Number.isNaN(when.getTime())
                ? row.at.slice(0, 10)
                : when.toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit' });
              const content = (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`text-xs font-bold px-2 py-1 rounded-lg shrink-0 ${tone}`}>
                      {row.type}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#141C16] truncate">{row.title}</div>
                      <div className="text-xs font-medium text-[#526056] truncate">{row.detail}</div>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#526056] tabular-nums whitespace-nowrap shrink-0">
                    {dateText}
                  </span>
                </>
              );
              return row.animal_id ? (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onOpenAnimal(row.animal_id as string)}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2.5 text-right active:bg-[#F7F8F6]"
                >
                  {content}
                </button>
              ) : (
                <div key={row.id} className="px-3 py-2.5 flex items-center justify-between gap-2.5">
                  {content}
                </div>
              );
            })}
          </div>
        )}
      </section>
      {tomorrowVax.length > 0 ? (
        <section className="rounded-2xl bg-[#FFF7ED] border-2 border-[#FED7AA] p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-extrabold text-[#C2410C]">تحصين مستحق بكرة</span>
            <span className="text-xs font-bold text-[#C2410C] tabular-nums">
              {formatNumber(tomorrowVax.length)} تحصين
            </span>
          </div>
          <div className="text-xs font-medium text-[#2F3A32] leading-5">
            {tomorrowVax
              .slice(0, 3)
              .map((v) => `${v.name} — ${v.target}`)
              .join(' · ')}
            {tomorrowVax.length > 3 ? ` +${formatNumber(tomorrowVax.length - 3)}` : ''}
          </div>
        </section>
      ) : null}

      <div className="btn-row">
        <button type="button" onClick={handleWeeklyReport} disabled={reportBusy} className="btn btn-secondary">
          <FileDown className="w-4 h-4 text-[#15693E]" />
          <span>{reportBusy ? 'جاري تجهيز التقرير...' : 'تقرير الأسبوع PDF'}</span>
        </button>
      </div>
      {reportMsg ? (
        <div className="rounded-xl bg-[#F0F7F3] border border-[#CBE4D4] p-2.5 text-xs font-bold text-[#15693E]">
          {reportMsg}
        </div>
      ) : null}

      {/* 1) كارت القطيع الأخضر */}
      <section className="rounded-3xl bg-[#15693E] text-white overflow-hidden shadow-sm">
        <div className="px-3.5 pt-3 pb-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-medium text-white/85">
                {formatArabicDate(today)} · القطيع في المزرعة
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold tabular-nums leading-none">
                  {formatNumber(summary.totalPresent)}
                </span>
                <span className="text-xs font-bold text-white/85">رأس</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">
              {formatNumber(summary.totalBarns)} عنابر
            </span>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {[
              {
                value: summary.calvesBySex.male,
                label: 'عجول ذكور',
                filter: 'calves_male' as const,
                tint: herdCardColors.calvesMale,
              },
              {
                value: summary.calvesBySex.female,
                label: 'عجول إناث',
                filter: 'calves_female' as const,
                tint: herdCardColors.calvesFemale,
              },
              {
                value: summary.sheepBySex.male,
                label: 'خرفان ذكور',
                filter: 'sheep_male' as const,
                tint: herdCardColors.sheepMale,
              },
              {
                value: summary.sheepBySex.female,
                label: 'خرفان إناث',
                filter: 'sheep_female' as const,
                tint: herdCardColors.sheepFemale,
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onOpenAnimalFilter(item.filter)}
                className="min-h-[46px] rounded-xl px-1 py-1.5 flex flex-col items-center justify-center active:opacity-90"
                style={{ background: item.tint }}
                aria-label={`عرض قايمة ${item.label}`}
              >
                <div className="text-base font-extrabold tabular-nums leading-none">
                  {formatNumber(item.value)}
                </div>
                <div className="mt-1 text-[10px] font-bold text-white/85">{item.label}</div>
              </button>
            ))}
            <button
              type="button"
              onClick={() => onOpenAnimalFilter('born')}
              className="col-span-4 min-h-[34px] rounded-xl bg-white/10 px-2.5 flex items-center justify-between active:bg-white/20"
              aria-label="عرض قايمة المواليد"
            >
              <span className="text-[11px] font-bold text-white/85">مواليد المزرعة</span>
              <span className="text-sm font-extrabold tabular-nums leading-none">
                {formatNumber(summary.bornOnFarmCount)}
              </span>
            </button>
          </div>
        </div>

        <div className="bg-[#115433] px-3.5 py-1.5 flex items-center justify-between gap-2 text-xs font-bold">
          {summary.totalBarns === 0 ? (
            <span className="flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4" />
              لسه مفيش عنابر
            </span>
          ) : summary.uncheckedBarnsToday.length > 0 ? (
            <span className="flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4" />
              متبقي {formatNumber(summary.uncheckedBarnsToday.length)} عنبر من{' '}
              {formatNumber(summary.totalBarns)}
            </span>
          ) : (
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              الجولات خلصت
              {lastCheckTime ? ` · آخر جولة ${lastCheckTime}` : ''}
            </span>
          )}
        </div>
      </section>

      {/* 1ب) كروت العنابر */}
      {summary.barnsOverview.length > 0 ? (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-extrabold text-[#141C16]">العنابر</h3>
            <button
              type="button"
              onClick={onOpenBarns}
              className="text-sm font-bold text-[#15693E]"
            >
              كل العنابر
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {summary.barnsOverview.map(({ barn, presentCount, checkedToday, hasAbnormal }) => (
              <button
                key={barn.id}
                type="button"
                onClick={() => onOpenBarn(barn.id)}
                className="rounded-2xl bg-white border-2 p-3 text-right flex flex-col gap-2 active:scale-[0.98] transition-transform"
                style={{ borderColor: barnFocusColor(barn.species_focus) }}
              >
                <span className="text-base font-bold text-[#141C16] truncate">{barn.name}</span>
                <span className="text-sm font-medium text-[#2F3A32] tabular-nums">
                  {formatNumber(presentCount)} / {formatNumber(barn.capacity)} رأس
                </span>
                <span
                  className={`self-start text-xs font-bold px-2 py-1 rounded-lg ${
                    !checkedToday
                      ? 'bg-[#FFF7ED] text-[#C2410C]'
                      : hasAbnormal
                        ? 'bg-[#FEF2F2] text-[#C81E1E]'
                        : 'bg-[#F0F7F3] text-[#15693E]'
                  }`}
                >
                  {!checkedToday ? 'لم تتم جولة اليوم' : hasAbnormal ? 'جولة فيها بلاغ' : 'تمت الجولة'}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* 2) المطلوب منك النهاردة */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-[#141C16]">المطلوب منك النهاردة</h3>
          <span className="min-w-[28px] h-7 px-2 rounded-full bg-[#15693E] text-white text-sm font-bold flex items-center justify-center tabular-nums">
            {formatNumber(pendingRows.length)}
          </span>
        </div>

        {pendingRows.length === 0 ? (
          <div className="rounded-2xl bg-[#F0F7F3] border border-[#CBE4D4] p-3 text-sm font-bold text-[#15693E] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>مفيش حاجة مستحقة النهاردة.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {pendingRows.map((row) => (
              <button
                key={row.key}
                type="button"
                onClick={row.onClick}
                className={`w-full min-h-[68px] rounded-2xl border px-3 py-2.5 flex items-center justify-between gap-2.5 text-right ${toneClasses[row.tone].row}`}
                style={{ boxShadow: `inset -4px 0 0 ${toneClasses[row.tone].edge}` }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${toneClasses[row.tone].box}`}
                  >
                    {row.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-base font-bold text-[#141C16] truncate">{row.title}</div>
                    <div className="text-sm font-medium text-[#2F3A32] truncate">{row.subtitle}</div>
                  </div>
                </div>
                <span className="w-9 h-9 rounded-xl bg-white flex items-center justify-center shrink-0 text-[#2F3A32]">
                  <ChevronRight className="w-4 h-4" />
                </span>
              </button>
            ))}
          </div>
        )}
      </section>


      {/* 4) العلف في المخزن */}
      <section>
        <button
          type="button"
          onClick={onOpenFeed}
          className="w-full rounded-2xl bg-white border border-[#E2E6DF] px-3.5 py-3 flex items-center justify-between gap-3 text-right"
        >
          <span className="w-11 h-11 rounded-xl bg-[#F7F8F6] flex items-center justify-center shrink-0">
            <Package className="w-5 h-5 text-[#C2410C]" />
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-base font-bold text-[#141C16]">العلف في المخزن</span>
              <span className="text-sm font-bold text-[#15693E] tabular-nums whitespace-nowrap">
                {feedDays === null ? 'مفيش معدل استهلاك' : `يكفي ${formatNumber(feedDays)} يوم`}
              </span>
            </div>
            <div className="mt-2 h-2 rounded-full bg-[#E2E6DF] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#15693E]"
                style={{ width: `${feedPct}%` }}
              />
            </div>
          </div>
        </button>
      </section>
    </div>
  );
};
