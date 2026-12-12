import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, X } from 'lucide-react';
import { farmRepo, type UndoToken } from '../data/repository';
import { getTodayIsoDate } from '../domain/calculations';
import type { AbnormalCase, AbnormalCaseStatus, Animal, Barn, CheckItemStatus, DailyCheck } from '../domain/types';
import { abnormalStatusLabel, formatArabicDate, speciesSingleLabel } from '../utils/formatters';

interface DailyCheckScreenProps {
  preselectedBarnId: string | null;
  refreshTick: number;
  onDataChanged: () => void;
  onSavedWithUndo?: (token: UndoToken) => void;
  onOpenAnimal: (animalId: string) => void;
}

export const DailyCheckScreen: React.FC<DailyCheckScreenProps> = ({
  preselectedBarnId,
  refreshTick,
  onDataChanged,
  onSavedWithUndo,
  onOpenAnimal,
}) => {
  const [barns, setBarns] = useState<Barn[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [checksToday, setChecksToday] = useState<DailyCheck[]>([]);
  const [abnormalCases, setAbnormalCases] = useState<AbnormalCase[]>([]);
  const [activeBarnId, setActiveBarnId] = useState<string | null>(preselectedBarnId);
  const [isEditingAbnormal, setIsEditingAbnormal] = useState(false);

  const [feedStatus, setFeedStatus] = useState<CheckItemStatus>('normal');
  const [waterStatus, setWaterStatus] = useState<CheckItemStatus>('normal');
  const [activityStatus, setActivityStatus] = useState<CheckItemStatus>('normal');
  const [behaviorStatus, setBehaviorStatus] = useState<CheckItemStatus>('normal');
  const [notes, setNotes] = useState('');
  const [flaggedAnimalId, setFlaggedAnimalId] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Case advancement modal
  const [advancingCase, setAdvancingCase] = useState<AbnormalCase | null>(null);
  const [nextCaseStatus, setNextCaseStatus] = useState<AbnormalCaseStatus>('treated');
  const [caseNotes, setCaseNotes] = useState('');
  const [treatmentName, setTreatmentName] = useState('');
  const [withdrawalDays, setWithdrawalDays] = useState('0');
  const [treatmentCost, setTreatmentCost] = useState('');

  const today = getTodayIsoDate();

  useEffect(() => {
    let active = true;
    Promise.all([
      farmRepo.getBarns(),
      farmRepo.getAnimals(),
      farmRepo.getDailyChecks(today),
      farmRepo.getAbnormalCases(),
    ]).then(([b, a, c, ac]) => {
      if (!active) return;
      setBarns(b);
      setAnimals(a);
      setChecksToday(c);
      setAbnormalCases(ac.sort((x, y) => y.created_at.localeCompare(x.created_at)));
      if (preselectedBarnId) {
        setActiveBarnId(preselectedBarnId);
      } else if (!activeBarnId && b.length > 0) {
        const firstUnchecked = b.find((barn) => !c.some((chk) => chk.barn_id === barn.id));
        setActiveBarnId((firstUnchecked ?? b[0]).id);
      }
    });
    return () => {
      active = false;
    };
  }, [refreshTick, preselectedBarnId, today]);

  const activeBarn = barns.find((b) => b.id === activeBarnId) ?? null;
  const barnAnimals = animals.filter((a) => a.barn_id === activeBarnId && a.status === 'present');

  const resetForm = () => {
    setFeedStatus('normal');
    setWaterStatus('normal');
    setActivityStatus('normal');
    setBehaviorStatus('normal');
    setNotes('');
    setFlaggedAnimalId('');
    setIsEditingAbnormal(false);
  };

  const handleAllOkQuickSave = async () => {
    if (!activeBarnId) return;
    setFeedback(null);
    const { undo } = await farmRepo.runWithUndo(
      `تمت جولة "${activeBarn?.name}" — كله سليم`,
      () =>
        farmRepo.submitDailyCheck({
          barn_id: activeBarnId,
          check_date: today,
          feed_status: 'normal',
          water_status: 'normal',
          activity_status: 'normal',
          behavior_status: 'normal',
        }),
    );
    resetForm();
    setFeedback({ type: 'ok', text: `تم حفظ جولة "${activeBarn?.name}" — كله سليم.` });
    if (onSavedWithUndo) onSavedWithUndo(undo);
    else onDataChanged();
  };

  const handleAbnormalSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBarnId) return;
    setFeedback(null);
    try {
      const { undo } = await farmRepo.runWithUndo(
        `تم فتح بلاغ في "${activeBarn?.name}"`,
        () =>
          farmRepo.submitDailyCheck({
            barn_id: activeBarnId,
            check_date: today,
            feed_status: feedStatus,
            water_status: waterStatus,
            activity_status: activityStatus,
            behavior_status: behaviorStatus,
            notes,
            flagged_animal_id: flaggedAnimalId || null,
          }),
      );
      resetForm();
      setFeedback({ type: 'ok', text: `تم فتح بلاغ حالة غير طبيعية في "${activeBarn?.name}".` });
      if (onSavedWithUndo) onSavedWithUndo(undo);
      else onDataChanged();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'تعذر الحفظ' });
    }
  };

  const handleAdvanceCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advancingCase) return;
    await farmRepo.advanceAbnormalCase({
      case_id: advancingCase.id,
      next_status: nextCaseStatus,
      notes: caseNotes,
      date: today,
      treatment_name: nextCaseStatus === 'treated' ? treatmentName : undefined,
      withdrawal_days: nextCaseStatus === 'treated' ? Number(withdrawalDays) || 0 : undefined,
      cost: nextCaseStatus === 'treated' && treatmentCost ? Number(treatmentCost) : null,
    });
    setAdvancingCase(null);
    setCaseNotes('');
    setTreatmentName('');
    setWithdrawalDays('0');
    setTreatmentCost('');
    onDataChanged();
  };

  const hasAnyAbnormal =
    feedStatus === 'abnormal' ||
    waterStatus === 'abnormal' ||
    activityStatus === 'abnormal' ||
    behaviorStatus === 'abnormal';

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">الجولة اليومية والحالات غير الطبيعية</h2>
        <p className="text-sm text-[#526056] mt-0.5">
          {formatArabicDate(today)} · مسار الحالة: بلاغ ← علاج ← متابعة ← إغلاق
        </p>
      </div>

      {/* Barns strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {barns.map((barn) => {
          const barnChecks = checksToday.filter((c) => c.barn_id === barn.id);
          const done = barnChecks.length > 0;
          const abnormal = barnChecks.some((c) => !c.is_all_ok);
          const selected = barn.id === activeBarnId;

          return (
            <button
              key={barn.id}
              type="button"
              onClick={() => {
                setActiveBarnId(barn.id);
                resetForm();
                setFeedback(null);
              }}
              className={`min-h-[76px] p-3.5 rounded-2xl border text-right flex flex-col justify-between ${
                selected
                  ? 'border-[#15693E] bg-[#15693E]/5 ring-2 ring-[#15693E]/20'
                  : !done
                    ? 'border-[#F59E0B] bg-[#FFFBEB]'
                    : 'border-[#E2E6DF] bg-white'
              }`}
            >
              <span className="font-bold text-sm text-[#141C16]">{barn.name}</span>
              <span
                className={`text-xs font-semibold mt-2 flex items-center gap-1 ${
                  !done ? 'text-[#B45309]' : abnormal ? 'text-[#C81E1E]' : 'text-[#15693E]'
                }`}
              >
                {!done ? (
                  <>
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>لم تتم الجولة</span>
                  </>
                ) : abnormal ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>ملاحظة مسجلة</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>تمت · سليم</span>
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className={`rounded-xl p-4 text-sm font-semibold ${feedback.type === 'ok' ? 'bg-[#F0F7F3] text-[#15693E]' : 'bg-[#FEF2F2] text-[#C81E1E]'}`}>
          {feedback.text}
        </div>
      )}

      {/* One-handed check form */}
      {activeBarn && (
        <div className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-4">
          <h3 className="text-lg font-bold text-[#141C16]">{activeBarn.name}</h3>

          {!isEditingAbnormal ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleAllOkQuickSave}
                className="w-full min-h-[64px] rounded-2xl bg-[#15693E] text-white text-lg font-bold flex items-center justify-center gap-3"
              >
                <CheckCircle2 className="w-6 h-6" />
                <span>كله سليم — حفظ الجولة</span>
              </button>
              <button
                type="button"
                onClick={() => setIsEditingAbnormal(true)}
                className="w-full min-h-[52px] rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-base font-semibold"
              >
                تسجيل بلاغ حالة غير طبيعية
              </button>
            </div>
          ) : (
            <form onSubmit={handleAbnormalSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <CheckItemToggle label="الأكل" value={feedStatus} onChange={setFeedStatus} />
                <CheckItemToggle label="الماء" value={waterStatus} onChange={setWaterStatus} />
                <CheckItemToggle label="النشاط" value={activityStatus} onChange={setActivityStatus} />
                <CheckItemToggle label="السلوك" value={behaviorStatus} onChange={setBehaviorStatus} />
              </div>

              <select
                value={flaggedAnimalId}
                onChange={(e) => setFlaggedAnimalId(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              >
                <option value="">عام على العنبر بالكامل</option>
                {barnAnimals.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.ear_tag} · {speciesSingleLabel(a.species)}
                  </option>
                ))}
              </select>

              <textarea
                required={hasAnyAbnormal}
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="وصف الحالة (مطلوب)..."
                className="w-full p-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />

              <div className="flex gap-3">
                <button
                  type="submit"
                  className="flex-1 min-h-[52px] rounded-xl bg-[#C81E1E] text-white font-bold"
                >
                  حفظ وفتح بلاغ
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[52px] px-5 rounded-xl border border-[#E2E6DF] font-semibold"
                >
                  إلغاء
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Abnormal Cases Workflow List */}
      <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
        <h3 className="text-base font-bold text-[#141C16]">متابعة الحالات غير الطبيعية (بلاغ ← علاج ← متابعة ← إغلاق)</h3>
        {abnormalCases.length === 0 ? (
          <p className="text-sm text-[#526056]">لا توجد حالات غير طبيعية مسجلة.</p>
        ) : (
          <div className="divide-y divide-[#E2E6DF]">
            {abnormalCases.map((ac) => {
              const barnName = barns.find((b) => b.id === ac.barn_id)?.name ?? 'عنبر';
              const animal = ac.animal_id ? animals.find((a) => a.id === ac.animal_id) : null;
              return (
                <div key={ac.id} className="py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold ${
                          ac.status === 'closed' ? 'text-[#15693E]' : 'text-[#C81E1E]'
                        }`}
                      >
                        {abnormalStatusLabel(ac.status)}
                      </span>
                      <span className="text-[#526056]">·</span>
                      <span className="font-bold text-sm">{barnName}</span>
                      {animal && (
                        <button
                          type="button"
                          onClick={() => onOpenAnimal(animal.id)}
                          className="font-mono text-xs font-bold text-[#15693E] underline"
                        >
                          {animal.ear_tag}
                        </button>
                      )}
                    </div>

                    {ac.status !== 'closed' && (
                      <div className="flex items-center gap-2">
                        {ac.status === 'reported' && (
                          <button
                            type="button"
                            onClick={() => {
                              setAdvancingCase(ac);
                              setNextCaseStatus('treated');
                            }}
                            className="min-h-[38px] px-3 py-1 rounded-xl bg-[#15693E] text-white text-xs font-semibold"
                          >
                            تسجيل علاج
                          </button>
                        )}
                        {(ac.status === 'reported' || ac.status === 'treated') && (
                          <button
                            type="button"
                            onClick={() => {
                              setAdvancingCase(ac);
                              setNextCaseStatus('follow_up');
                            }}
                            className="min-h-[38px] px-3 py-1 rounded-xl border border-[#E2E6DF] text-xs font-semibold"
                          >
                            متابعة
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAdvancingCase(ac);
                            setNextCaseStatus('closed');
                          }}
                          className="min-h-[38px] px-3 py-1 rounded-xl bg-[#141C16] text-white text-xs font-semibold"
                        >
                          إغلاق الحالة
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="text-sm text-[#141C16]">
                    بلاغ ({formatArabicDate(ac.reported_at)}): {ac.report_notes}
                  </div>
                  {ac.treatment_notes && (
                    <div className="text-xs text-[#15693E]">
                      علاج ({formatArabicDate(ac.treated_at)}): {ac.treatment_notes}
                    </div>
                  )}
                  {ac.follow_up_notes && (
                    <div className="text-xs text-[#526056]">
                      متابعة ({formatArabicDate(ac.follow_up_at)}): {ac.follow_up_notes}
                    </div>
                  )}
                  {ac.closed_at && (
                    <div className="text-xs font-semibold text-[#15693E]">
                      أُغلقت بتاريخ {formatArabicDate(ac.closed_at)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {advancingCase && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleAdvanceCase}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">
                {nextCaseStatus === 'treated' && 'تسجيل علاج الحالة'}
                {nextCaseStatus === 'follow_up' && 'تسجيل ملاحظة متابعة'}
                {nextCaseStatus === 'closed' && 'إغلاق الحالة بعد الشفاء'}
              </h3>
              <button type="button" onClick={() => setAdvancingCase(null)} className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>

            {nextCaseStatus === 'treated' && (
              <>
                <input
                  required
                  type="text"
                  placeholder="اسم العلاج / الدواء *"
                  value={treatmentName}
                  onChange={(e) => setTreatmentName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                />
                <div>
                  <label className="block text-xs text-[#526056] mb-1">فترة السحب (يوم)</label>
                  <input
                    type="number"
                    min="0"
                    value={withdrawalDays}
                    onChange={(e) => setWithdrawalDays(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm tabular-nums"
                  />
                </div>
              </>
            )}

            <textarea
              required
              rows={3}
              value={caseNotes}
              onChange={(e) => setCaseNotes(e.target.value)}
              placeholder="ملاحظات الإجراء..."
              className="w-full p-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
            />
            <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold">
              حفظ التحديث
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

const CheckItemToggle: React.FC<{
  label: string;
  value: CheckItemStatus;
  onChange: (val: CheckItemStatus) => void;
}> = ({ label, value, onChange }) => {
  const isAbnormal = value === 'abnormal';
  return (
    <button
      type="button"
      onClick={() => onChange(isAbnormal ? 'normal' : 'abnormal')}
      className={`min-h-[56px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 ${
        isAbnormal
          ? 'bg-[#FEF2F2] border-[#C81E1E] text-[#C81E1E]'
          : 'bg-[#F0F7F3] border-[#BBF7D0] text-[#15693E]'
      }`}
    >
      <span className="font-bold text-base">{label}</span>
      <span className="text-sm font-bold">{isAbnormal ? 'غير طبيعي' : 'سليم'}</span>
    </button>
  );
};
