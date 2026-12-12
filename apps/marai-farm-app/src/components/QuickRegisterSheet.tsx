import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Baby,
  Delete,
  HeartPulse,
  Scale,
  ShoppingBag,
  Skull,
  Tag,
  X,
} from 'lucide-react';
import { farmRepo, type UndoToken } from '../data/repository';
import { getActiveWithdrawalWarning, getTodayIsoDate } from '../domain/calculations';
import type {
  Animal,
  AnimalSex,
  Barn,
  HealthEvent,
  IsolationRecord,
  SalePricingMode,
  Species,
} from '../domain/types';
import { formatArabicDate, sexLabel, speciesSingleLabel } from '../utils/formatters';

export type QuickActionType = 'weight' | 'health' | 'birth' | 'purchase' | 'sale' | 'dead';

interface QuickRegisterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (undo: UndoToken) => void;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'مسح', '0', 'حذف'] as const;

export const QuickRegisterSheet: React.FC<QuickRegisterSheetProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const [step, setStep] = useState<'choose' | 'pick_animal' | 'form'>('choose');
  const [action, setAction] = useState<QuickActionType | null>(null);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [isolations, setIsolations] = useState<IsolationRecord[]>([]);
  const [healthEvents, setHealthEvents] = useState<HealthEvent[]>([]);
  const [latestWeights, setLatestWeights] = useState<Map<string, number>>(new Map());

  const [earDigits, setEarDigits] = useState('');
  const [selectedAnimal, setSelectedAnimal] = useState<Animal | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Action-specific minimal state (Date is automatically today)
  const [weightKg, setWeightKg] = useState('');
  const [treatmentName, setTreatmentName] = useState('');
  const [healthDesc, setHealthDesc] = useState('');
  const [withdrawalDays, setWithdrawalDays] = useState('0');

  const [newbornEarTag, setNewbornEarTag] = useState('');
  const [newbornSex, setNewbornSex] = useState<AnimalSex>('female');
  const [newbornWeight, setNewbornWeight] = useState('');

  const [buyEarTag, setBuyEarTag] = useState('');
  const [buySpecies, setBuySpecies] = useState<Species>('cow');
  const [buySex, setBuySex] = useState<AnimalSex>('male');
  const [buyBarnId, setBuyBarnId] = useState('');
  const [buyPrice, setBuyPrice] = useState('');

  const [saleMode, setSaleMode] = useState<SalePricingMode>('per_kg');
  const [saleWeightKg, setSaleWeightKg] = useState('');
  const [salePricePerKg, setSalePricePerKg] = useState('');
  const [saleHeadPrice, setSaleHeadPrice] = useState('');

  const [deadNotes, setDeadNotes] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setStep('choose');
    setAction(null);
    setEarDigits('');
    setSelectedAnimal(null);
    setErrorMsg(null);
    setWeightKg('');
    setTreatmentName('');
    setHealthDesc('');
    setWithdrawalDays('0');
    setNewbornEarTag('');
    setNewbornSex('female');
    setNewbornWeight('');
    setBuyEarTag('');
    setBuySpecies('cow');
    setBuySex('male');
    setBuyPrice('');
    setSaleMode('per_kg');
    setSaleWeightKg('');
    setSalePricePerKg('');
    setSaleHeadPrice('');
    setDeadNotes('');

    Promise.all([
      farmRepo.getAnimals(),
      farmRepo.getBarns(),
      farmRepo.getIsolations(),
      farmRepo.getHealthEventsAll(),
      farmRepo.getLatestWeightsMap(),
    ]).then(([a, b, iso, he, lw]) => {
      setAnimals(a.filter((item) => item.status === 'present'));
      setBarns(b);
      setIsolations(iso.filter((i) => !i.exit_date));
      setHealthEvents(he);
      setLatestWeights(lw);
      if (b.length > 0) setBuyBarnId(b[0].id);
    });
  }, [isOpen]);

  const barnMap = useMemo(() => new Map(barns.map((b) => [b.id, b.name])), [barns]);
  const isolatedSet = useMemo(() => new Set(isolations.map((i) => i.animal_id)), [isolations]);

  const matchingAnimals = useMemo(() => {
    const base =
      action === 'birth' ? animals.filter((a) => a.sex === 'female') : animals;
    const clean = earDigits.trim().toLowerCase();
    const filtered = clean
      ? base.filter((a) => a.ear_tag.toLowerCase().includes(clean))
      : base;
    return filtered.slice(0, 8);
  }, [animals, action, earDigits]);

  const selectedWithdrawal = useMemo(() => {
    if (!selectedAnimal || action !== 'sale') return null;
    return getActiveWithdrawalWarning(healthEvents, selectedAnimal.id, getTodayIsoDate());
  }, [selectedAnimal, action, healthEvents]);

  if (!isOpen) return null;

  const chooseAction = (nextAction: QuickActionType) => {
    setAction(nextAction);
    setErrorMsg(null);
    setEarDigits('');
    setSelectedAnimal(null);
    if (nextAction === 'purchase') {
      setStep('form');
    } else {
      setStep('pick_animal');
    }
  };

  const handlePickAnimal = (animal: Animal) => {
    setSelectedAnimal(animal);
    setErrorMsg(null);
    const lastW = latestWeights.get(animal.id);
    if (action === 'weight' && lastW) {
      setWeightKg(String(lastW));
    }
    if (action === 'sale' && lastW) {
      setSaleWeightKg(String(lastW));
    }
    setStep('form');
  };

  const handleKeypadPress = (key: (typeof KEYPAD_KEYS)[number]) => {
    if (key === 'مسح') {
      setEarDigits('');
    } else if (key === 'حذف') {
      setEarDigits((prev) => prev.slice(0, -1));
    } else {
      setEarDigits((prev) => (prev.length < 10 ? prev + key : prev));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!action) return;
    setErrorMsg(null);
    setSaving(true);
    const today = getTodayIsoDate();

    try {
      if (action === 'weight' && selectedAnimal) {
        const w = Number(weightKg);
        if (!(w > 0)) throw new Error('اكتب الوزن بالكيلو');
        const { undo } = await farmRepo.runWithUndo(
          `تم تسجيل وزن ${selectedAnimal.ear_tag} (${w} كجم)`,
          () =>
            farmRepo.addWeight({
              animal_id: selectedAnimal.id,
              weight_kg: w,
              measured_at: today,
            }),
        );
        onSaved(undo);
        onClose();
      } else if (action === 'health' && selectedAnimal) {
        if (!treatmentName.trim()) throw new Error('اكتب اسم الدواء أو العلاج');
        const { undo } = await farmRepo.runWithUndo(
          `تم تسجيل علاج الرأس ${selectedAnimal.ear_tag}`,
          () =>
            farmRepo.addHealthEvent({
              animal_id: selectedAnimal.id,
              event_date: today,
              description: healthDesc.trim() || treatmentName.trim(),
              treatment: treatmentName.trim(),
              withdrawal_days: Number(withdrawalDays) || 0,
            }),
        );
        onSaved(undo);
        onClose();
      } else if (action === 'birth' && selectedAnimal) {
        if (!newbornEarTag.trim()) throw new Error('اكتب رقم أذن المولود');
        const { undo } = await farmRepo.runWithUndo(
          `تم تسجيل مولود ${newbornEarTag.trim()} للأم ${selectedAnimal.ear_tag}`,
          () =>
            farmRepo.recordQuickBirth({
              mother_id: selectedAnimal.id,
              birth_date: today,
              newborns: [
                {
                  ear_tag: newbornEarTag.trim(),
                  sex: newbornSex,
                  birth_weight_kg: newbornWeight ? Number(newbornWeight) : null,
                },
              ],
            }),
        );
        onSaved(undo);
        onClose();
      } else if (action === 'purchase') {
        if (!buyEarTag.trim()) throw new Error('اكتب رقم أذن الرأس');
        if (!buyBarnId) throw new Error('اختر العنبر');
        const { undo } = await farmRepo.runWithUndo(
          `تم تسجيل شراء الرأس ${buyEarTag.trim()}`,
          () =>
            farmRepo.addAnimal({
              ear_tag: buyEarTag.trim(),
              species: buySpecies,
              sex: buySex,
              purpose: buySex === 'female' ? 'breeding' : 'fattening',
              approx_birth_date: today,
              source: 'purchase',
              barn_id: buyBarnId,
              entry_date: today,
              purchase_price: buyPrice ? Number(buyPrice) : 0,
            }),
        );
        onSaved(undo);
        onClose();
      } else if (action === 'sale' && selectedAnimal) {
        const { undo } = await farmRepo.runWithUndo(
          `تم تسجيل بيع الرأس ${selectedAnimal.ear_tag}`,
          () =>
            farmRepo.updateAnimalStatus({
              animal_id: selectedAnimal.id,
              status: 'sold',
              exit_date: today,
              pricing_mode: saleMode,
              sale_price: saleMode === 'per_head' ? Number(saleHeadPrice) || 0 : 0,
              sale_weight_kg: saleMode === 'per_kg' ? Number(saleWeightKg) || 0 : 0,
              price_per_kg: saleMode === 'per_kg' ? Number(salePricePerKg) || 0 : 0,
            }),
        );
        onSaved(undo);
        onClose();
      } else if (action === 'dead' && selectedAnimal) {
        const { undo } = await farmRepo.runWithUndo(
          `تم تسجيل نفوق الرأس ${selectedAnimal.ear_tag}`,
          () =>
            farmRepo.updateAnimalStatus({
              animal_id: selectedAnimal.id,
              status: 'dead',
              exit_date: today,
              notes: deadNotes.trim() || 'نافق',
            }),
        );
        onSaved(undo);
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  };

  const actionTitle: Record<QuickActionType, string> = {
    weight: 'تسجيل وزن',
    health: 'تسجيل علاج',
    birth: 'تسجيل ولادة',
    purchase: 'تسجيل شراء',
    sale: 'تسجيل بيع',
    dead: 'تسجيل نافق',
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {step !== 'choose' && (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  if (step === 'form' && action !== 'purchase') {
                    setStep('pick_animal');
                  } else {
                    setStep('choose');
                  }
                }}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F7F8F6] flex items-center justify-center"
                aria-label="رجوع"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
            )}
            <h3 className="text-lg font-extrabold text-[#141C16]">
              {step === 'choose'
                ? 'تسجيل سريع في العنبر'
                : action
                  ? actionTitle[action]
                  : 'تسجيل'}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#526056]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP 1: Choose one of the 6 actions */}
        {step === 'choose' && (
          <div className="grid grid-cols-2 gap-3 pt-1">
            <ActionTile
              icon={<Scale className="w-7 h-7 text-[#15693E]" />}
              label="وزن"
              sub="تسجيل وزن اليوم"
              onClick={() => chooseAction('weight')}
            />
            <ActionTile
              icon={<HeartPulse className="w-7 h-7 text-[#C81E1E]" />}
              label="علاج"
              sub="دواء وفترة أمان"
              onClick={() => chooseAction('health')}
            />
            <ActionTile
              icon={<Baby className="w-7 h-7 text-[#15693E]" />}
              label="ولادة"
              sub="تسجيل مولود جديد"
              onClick={() => chooseAction('birth')}
            />
            <ActionTile
              icon={<Tag className="w-7 h-7 text-[#15693E]" />}
              label="شراء"
              sub="دخول رأس جديدة"
              onClick={() => chooseAction('purchase')}
            />
            <ActionTile
              icon={<ShoppingBag className="w-7 h-7 text-[#B45309]" />}
              label="بيع"
              sub="خروج وبيع رأس"
              onClick={() => chooseAction('sale')}
            />
            <ActionTile
              icon={<Skull className="w-7 h-7 text-[#C81E1E]" />}
              label="نافق"
              sub="تسجيل نفوق رأس"
              onClick={() => chooseAction('dead')}
            />
          </div>
        )}

        {/* STEP 2: Pick Animal by Ear Tag FIRST using large keypad */}
        {step === 'pick_animal' && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#F7F8F6] border border-[#E2E6DF] px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-bold text-[#526056]">
                {action === 'birth' ? 'اختر الأم برقم الأذن' : 'اكتب رقم الأذن'}
              </span>
              <span
                dir="ltr"
                className="font-mono text-2xl font-extrabold tracking-wider text-[#141C16] min-h-[32px]"
              >
                {earDigits || '—'}
              </span>
            </div>

            {/* Matching Animals */}
            <div className="max-h-48 overflow-y-auto space-y-2">
              {matchingAnimals.length === 0 ? (
                <div className="rounded-xl bg-[#F7F8F6] p-4 text-center text-sm text-[#526056]">
                  لا توجد رأس مطابقة لهذا الرقم
                </div>
              ) : (
                matchingAnimals.map((animal) => {
                  const isIso = isolatedSet.has(animal.id);
                  return (
                    <button
                      key={animal.id}
                      type="button"
                      onClick={() => handlePickAnimal(animal)}
                      className="w-full min-h-[56px] px-4 py-2.5 rounded-2xl border border-[#E2E6DF] bg-white hover:bg-[#F0F7F3] hover:border-[#15693E] flex items-center justify-between gap-3 text-right"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-lg font-extrabold text-[#141C16]">
                          {animal.ear_tag}
                        </span>
                        <span className="text-xs text-[#526056]">
                          {speciesSingleLabel(animal.species)} · {barnMap.get(animal.barn_id) ?? '—'}
                          {latestWeights.get(animal.id)
                            ? ` · ${latestWeights.get(animal.id)} كجم`
                            : ''}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                          isIso ? 'text-[#B45309]' : 'text-[#15693E]'
                        }`}
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${
                            isIso ? 'bg-[#B45309]' : 'bg-[#15693E]'
                          }`}
                        />
                        <span>{isIso ? 'بالعزل' : 'موجودة'}</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* Large Barn-Floor Numeric Keypad */}
            <div dir="ltr" className="grid grid-cols-3 gap-2 pt-1">
              {KEYPAD_KEYS.map((key) => {
                const isControl = key === 'مسح' || key === 'حذف';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleKeypadPress(key)}
                    className={`min-h-[54px] rounded-2xl text-xl font-extrabold flex items-center justify-center select-none active:scale-[0.98] ${
                      isControl
                        ? 'bg-[#F7F8F6] border border-[#E2E6DF] text-sm text-[#526056]'
                        : 'bg-[#F0F7F3] border border-[#CBE4D4] text-[#141C16]'
                    }`}
                  >
                    {key === 'حذف' ? <Delete className="w-5 h-5" /> : key}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 3: Minimal Essential Fields Only (Date = Today automatically) */}
        {step === 'form' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {selectedAnimal && (
              <div className="rounded-2xl bg-[#F0F7F3] border border-[#CBE4D4] px-4 py-3 flex items-center justify-between">
                <div>
                  <span className="font-mono text-lg font-extrabold text-[#141C16]">
                    {selectedAnimal.ear_tag}
                  </span>
                  <span className="text-xs text-[#526056] mr-2">
                    {speciesSingleLabel(selectedAnimal.species)} ({sexLabel(selectedAnimal.sex)}) ·{' '}
                    {barnMap.get(selectedAnimal.barn_id) ?? ''}
                  </span>
                </div>
                <span className="text-xs font-bold text-[#15693E]">اليوم</span>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-sm font-bold text-[#C81E1E]">
                {errorMsg}
              </div>
            )}

            {action === 'weight' && (
              <div className="space-y-3">
                <label className="block text-sm font-bold text-[#141C16]">
                  الوزن اليوم (كيلو)
                  {selectedAnimal && latestWeights.get(selectedAnimal.id) ? (
                    <span className="text-xs font-normal text-[#526056] mr-2">
                      (آخر وزن: {latestWeights.get(selectedAnimal.id)} كجم)
                    </span>
                  ) : null}
                </label>
                <input
                  required
                  autoFocus
                  type="number"
                  step="0.5"
                  min="1"
                  inputMode="decimal"
                  placeholder="مثال: ٤٢٠"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="w-full min-h-[56px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-2xl font-mono font-bold tabular-nums text-center"
                />
                {selectedAnimal && latestWeights.get(selectedAnimal.id) && (
                  <div className="grid grid-cols-4 gap-2">
                    {[5, 10, 15, 20].map((inc) => (
                      <button
                        key={inc}
                        type="button"
                        onClick={() =>
                          setWeightKg(
                            String((latestWeights.get(selectedAnimal.id) ?? 0) + inc),
                          )
                        }
                        className="min-h-[42px] rounded-xl bg-[#F0F7F3] border border-[#CBE4D4] text-xs font-bold text-[#15693E]"
                      >
                        +{inc} كجم
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {action === 'health' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {['مضاد حيوي', 'خافض حرارة', 'فيتامينات', 'مضاد التهاب'].map((med) => (
                    <button
                      key={med}
                      type="button"
                      onClick={() => setTreatmentName(med)}
                      className={`min-h-[42px] rounded-xl text-xs font-bold border ${
                        treatmentName === med
                          ? 'bg-[#15693E] text-white border-[#15693E]'
                          : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                      }`}
                    >
                      {med}
                    </button>
                  ))}
                </div>
                <input
                  required
                  type="text"
                  placeholder="اسم الدواء / العلاج *"
                  value={treatmentName}
                  onChange={(e) => setTreatmentName(e.target.value)}
                  className="w-full min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
                />
                <input
                  type="text"
                  placeholder="الشكوى أو الأعراض (اختياري)"
                  value={healthDesc}
                  onChange={(e) => setHealthDesc(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                />
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#526056]">
                    مدة منع البيع بعد الدواء (أيام)
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {['0', '7', '14', '21'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setWithdrawalDays(d)}
                        className={`min-h-[44px] rounded-xl text-sm font-bold border ${
                          withdrawalDays === d
                            ? 'bg-[#15693E] text-white border-[#15693E]'
                            : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                        }`}
                      >
                        {d === '0' ? 'بدون' : `${d} يوم`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {action === 'birth' && (
              <div className="space-y-3">
                <input
                  required
                  autoFocus
                  type="text"
                  placeholder="رقم أذن المولود *"
                  value={newbornEarTag}
                  onChange={(e) => setNewbornEarTag(e.target.value)}
                  className="w-full min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-lg font-mono font-bold"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewbornSex('female')}
                    className={`min-h-[48px] rounded-xl font-bold border ${
                      newbornSex === 'female'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] border-[#E2E6DF]'
                    }`}
                  >
                    أنثى
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewbornSex('male')}
                    className={`min-h-[48px] rounded-xl font-bold border ${
                      newbornSex === 'male'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] border-[#E2E6DF]'
                    }`}
                  >
                    ذكر
                  </button>
                </div>
                <input
                  type="number"
                  step="0.5"
                  inputMode="decimal"
                  placeholder="الوزن عند الولادة كجم (اختياري)"
                  value={newbornWeight}
                  onChange={(e) => setNewbornWeight(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
            )}

            {action === 'purchase' && (
              <div className="space-y-3">
                <input
                  required
                  autoFocus
                  type="text"
                  placeholder="رقم الأذن *"
                  value={buyEarTag}
                  onChange={(e) => setBuyEarTag(e.target.value)}
                  className="w-full min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-lg font-mono font-bold"
                />
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['cow', 'أبقار'],
                      ['buffalo', 'جاموس'],
                      ['sheep', 'أغنام'],
                    ] as const
                  ).map(([sp, lbl]) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setBuySpecies(sp)}
                      className={`min-h-[44px] rounded-xl text-sm font-bold border ${
                        buySpecies === sp
                          ? 'bg-[#15693E] text-white border-[#15693E]'
                          : 'bg-[#F7F8F6] border-[#E2E6DF]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBuySex('male')}
                    className={`min-h-[44px] rounded-xl text-sm font-bold border ${
                      buySex === 'male'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] border-[#E2E6DF]'
                    }`}
                  >
                    ذكر
                  </button>
                  <button
                    type="button"
                    onClick={() => setBuySex('female')}
                    className={`min-h-[44px] rounded-xl text-sm font-bold border ${
                      buySex === 'female'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] border-[#E2E6DF]'
                    }`}
                  >
                    أنثى
                  </button>
                </div>
                <select
                  value={buyBarnId}
                  onChange={(e) => setBuyBarnId(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
                >
                  {barns.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="number"
                  min="0"
                  inputMode="decimal"
                  placeholder="سعر الشراء *"
                  value={buyPrice}
                  onChange={(e) => setBuyPrice(e.target.value)}
                  className="w-full min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-lg font-bold tabular-nums"
                />
              </div>
            )}

            {action === 'sale' && (
              <div className="space-y-3">
                {selectedWithdrawal && (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#C81E1E] p-3 text-xs font-bold text-[#C81E1E] flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      ممنوع البيع الآن! الرأس أخذت دواء ({selectedWithdrawal.healthEvent.treatment})
                      وفترة السحب تنتهي في {formatArabicDate(selectedWithdrawal.withdrawalUntil)}.
                    </span>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSaleMode('per_kg')}
                    className={`min-h-[46px] rounded-xl text-sm font-bold border ${
                      saleMode === 'per_kg'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] border-[#E2E6DF]'
                    }`}
                  >
                    بالكيلو
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaleMode('per_head')}
                    className={`min-h-[46px] rounded-xl text-sm font-bold border ${
                      saleMode === 'per_head'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] border-[#E2E6DF]'
                    }`}
                  >
                    بالرأس
                  </button>
                </div>
                {saleMode === 'per_kg' ? (
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      type="number"
                      step="0.5"
                      inputMode="decimal"
                      placeholder="الوزن كجم *"
                      value={saleWeightKg}
                      onChange={(e) => setSaleWeightKg(e.target.value)}
                      className="min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-lg font-bold tabular-nums"
                    />
                    <input
                      required
                      type="number"
                      step="0.5"
                      inputMode="decimal"
                      placeholder="سعر الكيلو *"
                      value={salePricePerKg}
                      onChange={(e) => setSalePricePerKg(e.target.value)}
                      className="min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-lg font-bold tabular-nums"
                    />
                  </div>
                ) : (
                  <input
                    required
                    type="number"
                    min="0"
                    inputMode="decimal"
                    placeholder="سعر البيع بالرأس *"
                    value={saleHeadPrice}
                    onChange={(e) => setSaleHeadPrice(e.target.value)}
                    className="w-full min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-lg font-bold tabular-nums"
                  />
                )}
              </div>
            )}

            {action === 'dead' && (
              <div className="space-y-3">
                <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm font-bold text-[#C81E1E]">
                  سيتم تغيير حالة الرأس إلى نافقة وتسجيل تاريخ اليوم.
                </div>
                <input
                  type="text"
                  placeholder="السبب (اختياري)"
                  value={deadNotes}
                  onChange={(e) => setDeadNotes(e.target.value)}
                  className="w-full min-h-[48px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={saving || Boolean(selectedWithdrawal && action === 'sale')}
              className={`w-full min-h-[54px] rounded-2xl text-white text-base font-extrabold disabled:opacity-50 ${
                action === 'dead' ? 'bg-[#C81E1E]' : 'bg-[#15693E]'
              }`}
            >
              {saving ? 'جاري الحفظ...' : action === 'dead' ? 'تأكيد تسجيل نافق' : 'حفظ الآن'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

const ActionTile: React.FC<{
  icon: React.ReactNode;
  label: string;
  sub: string;
  onClick: () => void;
}> = ({ icon, label, sub, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="min-h-[88px] p-4 rounded-2xl bg-[#F7F8F6] border border-[#E2E6DF] hover:border-[#15693E] hover:bg-[#F0F7F3] flex flex-col items-center justify-center text-center gap-1.5 active:scale-[0.98]"
  >
    {icon}
    <span className="text-base font-extrabold text-[#141C16]">{label}</span>
    <span className="text-[11px] text-[#526056]">{sub}</span>
  </button>
);
