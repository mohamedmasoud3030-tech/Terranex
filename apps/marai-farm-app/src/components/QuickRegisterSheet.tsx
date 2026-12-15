import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Baby,
  HeartPulse,
  Scale,
  ShoppingBag,
  Skull,
  StickyNote,
  Tag,
  Wallet,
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
import { formatArabicDate, formatNumber, sexLabel, speciesSingleLabel } from '../utils/formatters';
import { BottomSheetModal } from './BottomSheetModal';
import { KeypadField } from './KeypadField';
import { NumericKeypad, type NumericKeypadKey } from './NumericKeypad';

export type QuickActionType = 'weight' | 'health' | 'birth' | 'purchase' | 'sale' | 'dead';

/** إجراء إضافي مش بيسجل على رأس معينة: ملاحظة على المزرعة. */

interface QuickRegisterSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (undo: UndoToken) => void;
  onOpenFinancials?: () => void;
  /** فتح شيت «تسجيل ملاحظة» من نفس شبكة إجراءات التسجيل. */
  onOpenNote?: () => void;
  /** فتح الشيت على إجراء محدد مباشرة (من أزرار التسجيل السريع في شاشة اليوم). */
  initialAction?: QuickActionType | null;
}

const KEYPAD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'مسح', '0', 'حذف'] as const;

export const QuickRegisterSheet: React.FC<QuickRegisterSheetProps> = ({
  isOpen,
  onClose,
  onSaved,
  onOpenNote,
  onOpenFinancials,
  initialAction,
}) => {
  const [step, setStep] = useState<'choose' | 'pick_animal' | 'form'>('choose');
  const [action, setAction] = useState<QuickActionType | null>(null);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [isolations, setIsolations] = useState<IsolationRecord[]>([]);
  const [healthEvents, setHealthEvents] = useState<HealthEvent[]>([]);
  const [latestWeights, setLatestWeights] = useState<Map<string, number>>(new Map());
  const [latestWeightInfo, setLatestWeightInfo] = useState<
    Map<string, { weightKg: number; measuredAt: string }>
  >(new Map());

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
  const [buyWeight, setBuyWeight] = useState('');

  const [saleMode, setSaleMode] = useState<SalePricingMode>('per_kg');
  const [saleWeightKg, setSaleWeightKg] = useState('');
  const [salePricePerKg, setSalePricePerKg] = useState('');
  const [saleHeadPrice, setSaleHeadPrice] = useState('');

  const [deadNotes, setDeadNotes] = useState('');
  /** بعد الحفظ: لو فيه «الرأس اللي بعده» بنعرض لوحة تأكيد بدل ما نقفل الشيت. */
  const [savedInfo, setSavedInfo] = useState<{ animalTag: string; weightKg: number } | null>(null);
  const [dupAcknowledged, setDupAcknowledged] = useState(false);

  // Which number the shared keypad is typing into. No native keyboard anywhere.
  const [activeNumeric, setActiveNumeric] = useState<
    | 'weight'
    | 'newborn'
    | 'newbornTag'
    | 'buyEarTag'
    | 'buyPrice'
    | 'buyWeight'
    | 'saleWeight'
    | 'salePrice'
    | 'saleHead'
    | null
  >(null);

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
    setBuyWeight('');
    setSaleMode('per_kg');
    setSaleWeightKg('');
    setSalePricePerKg('');
    setSaleHeadPrice('');
    setDeadNotes('');
    setSavedInfo(null);
    setDupAcknowledged(false);

    Promise.all([
      farmRepo.getAnimals(),
      farmRepo.getBarns(),
      farmRepo.getIsolations(),
      farmRepo.getHealthEventsAll(),
      farmRepo.getLatestWeightsMap(),
      farmRepo.getLatestWeightInfoMap(),
    ]).then(([a, b, iso, he, lw, lwi]) => {
      setAnimals(a.filter((item) => item.status === 'present'));
      setBarns(b);
      setIsolations(iso.filter((i) => !i.exit_date));
      setHealthEvents(he);
      setLatestWeights(lw);
      setLatestWeightInfo(lwi);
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

  // حماية من التكرار: وزن مسجل النهاردة لنفس الرأس، أو نفس العلاج مسجل النهاردة.
  const todayWeightRecord = useMemo(() => {
    if (!selectedAnimal || action !== 'weight') return null;
    const info = latestWeightInfo.get(selectedAnimal.id);
    if (!info || info.measuredAt !== getTodayIsoDate()) return null;
    return { weight_kg: info.weightKg };
  }, [selectedAnimal, action, latestWeightInfo]);

  const healthDuplicate = useMemo(() => {
    if (!selectedAnimal || action !== 'health') return null;
    const treatment = treatmentName.trim();
    if (!treatment) return null;
    return (
      healthEvents.find(
        (event) =>
          event.animal_id === selectedAnimal.id &&
          event.event_date === getTodayIsoDate() &&
          (event.treatment ?? '').trim() === treatment,
      ) ?? null
    );
  }, [selectedAnimal, action, healthEvents, treatmentName]);

  const chooseAction = (nextAction: QuickActionType) => {
    setAction(nextAction);
    setErrorMsg(null);
    setEarDigits('');
    setSelectedAnimal(null);
    if (nextAction === 'purchase') {
      // الشراء بيبدأ بخانة رقم الأذن، فالكيبورد بيتفتح عليها على طول.
      setActiveNumeric('buyEarTag');
      setStep('form');
    } else {
      setStep('pick_animal');
    }
  };

  useEffect(() => {
    if (isOpen && initialAction) chooseAction(initialAction);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialAction]);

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
    setActiveNumeric(
      action === 'weight'
        ? 'weight'
        : action === 'birth'
          ? 'newborn'
          : action === 'purchase'
            ? 'buyEarTag'
            : action === 'sale'
              ? 'saleWeight'
              : null,
    );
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

  const numericFieldValue = (key: NonNullable<typeof activeNumeric>): string => {
    switch (key) {
      case 'weight':
        return weightKg;
      case 'newborn':
        return newbornWeight;
      case 'newbornTag':
        return newbornEarTag;
      case 'buyEarTag':
        return buyEarTag;
      case 'buyPrice':
        return buyPrice;
      case 'buyWeight':
        return buyWeight;
      case 'saleWeight':
        return saleWeightKg;
      case 'salePrice':
        return salePricePerKg;
      case 'saleHead':
        return saleHeadPrice;
    }
  };

  const numericFieldSetter = (key: NonNullable<typeof activeNumeric>): ((v: string) => void) => {
    switch (key) {
      case 'weight':
        return setWeightKg;
      case 'newborn':
        return setNewbornWeight;
      case 'newbornTag':
        return setNewbornEarTag;
      case 'buyEarTag':
        return setBuyEarTag;
      case 'buyPrice':
        return setBuyPrice;
      case 'buyWeight':
        return setBuyWeight;
      case 'saleWeight':
        return setSaleWeightKg;
      case 'salePrice':
        return setSalePricePerKg;
      case 'saleHead':
        return setSaleHeadPrice;
    }
  };

  const handleNumericKey = (key: NumericKeypadKey) => {
    if (!activeNumeric) return;
    const current = numericFieldValue(activeNumeric);
    const set = numericFieldSetter(activeNumeric);
    if (key === 'مسح') set('');
    else if (key === 'حذف') set(current.slice(0, -1));
    else set((current + key).replace(/^0+(?=\d)/, '').slice(0, 10));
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
        const existing = await farmRepo.getWeightOnDate(selectedAnimal.id, today);
        const { undo } = await farmRepo.runWithUndo(
          existing
            ? `تم تعديل وزن ${selectedAnimal.ear_tag} النهاردة لـ ${formatNumber(w)} كجم`
            : `تم تسجيل وزن ${selectedAnimal.ear_tag} (${formatNumber(w)} كجم)`,
          async () => {
            if (existing) {
              await farmRepo.correctWeight(existing.id, w, 'تصحيح وزن نفس اليوم');
            } else {
              await farmRepo.addWeight({
                animal_id: selectedAnimal.id,
                weight_kg: w,
                measured_at: today,
              });
            }
          },
        );
        onSaved(undo);
        // سيب الشيت مفتوح عشان يسجل الرأس اللي بعده على طول.
        setSavedInfo({ animalTag: selectedAnimal.ear_tag, weightKg: w });
        setSelectedAnimal(null);
        setEarDigits('');
        setWeightKg('');
        setActiveNumeric(null);
      } else if (action === 'health' && selectedAnimal) {
        if (!treatmentName.trim()) throw new Error('اكتب اسم الدواء أو العلاج');
        if (healthDuplicate && !dupAcknowledged) {
          setDupAcknowledged(true);
          throw new Error('العلاج ده مسجل النهاردة بالفعل — اضغط حفظ تاني لو عايز تسجله تاني');
        }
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
              entry_weight_kg: buyWeight ? Number(buyWeight) : null,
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

  const sheetTitle =
    step === 'choose'
      ? 'تسجيل سريع في العنبر'
      : action
        ? actionTitle[action]
        : 'تسجيل';

  return (
    <BottomSheetModal
      isOpen={isOpen}
      onClose={onClose}
      title={sheetTitle}
      onBack={
        step !== 'choose'
          ? () => {
              setErrorMsg(null);
              if (step === 'form' && action !== 'purchase') {
                setStep('pick_animal');
              } else {
                setStep('choose');
              }
            }
          : undefined
      }
      footer={
        step === 'form' && !savedInfo ? (
          <button
            type="submit"
            form="quick-register-form"
            disabled={saving || Boolean(selectedWithdrawal && action === 'sale')}
            className={`w-full min-h-[52px] rounded-2xl text-white text-base font-extrabold disabled:opacity-50 ${
              action === 'dead' ? 'bg-[#C81E1E]' : 'bg-[#15693E]'
            }`}
          >
            {saving ? 'جاري الحفظ...' : action === 'dead' ? 'تأكيد تسجيل نافق' : 'حفظ الآن'}
          </button>
        ) : undefined
      }
    >
      {/* STEP 1: Choose one of the 6 actions */}
      {step === 'choose' && (
        <div className="grid grid-cols-2 gap-3">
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
            icon={<ShoppingBag className="w-7 h-7 text-[#C2410C]" />}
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
          {onOpenNote && (
            <ActionTile
              icon={<StickyNote className="w-7 h-7 text-[#2A8A57]" />}
              label="ملاحظة"
              sub="نص أو صوت"
              onClick={() => {
                onClose();
                onOpenNote();
              }}
            />
          )}
          {onOpenFinancials && (
            <ActionTile
              icon={<Wallet className="w-7 h-7 text-[#B45309]" />}
              label="مصروف"
              sub="عمالة أو كهرباء أو بيطري"
              onClick={onOpenFinancials}
            />
          )}
        </div>
      )}

      {/* STEP 2: Pick Animal by Ear Tag FIRST using large keypad */}
      {step === 'pick_animal' && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-[#F7F8F6] border border-[#E2E6DF] px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-bold text-[#2F3A32]">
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
          <div className="max-h-44 overflow-y-auto overscroll-y-contain space-y-2">
            {matchingAnimals.length === 0 ? (
              <div className="rounded-xl bg-[#F7F8F6] p-4 text-center text-sm font-medium text-[#2F3A32]">
                مفيش رأس بالرقم ده
              </div>
            ) : (
              matchingAnimals.map((animal) => {
                const isIso = isolatedSet.has(animal.id);
                const lw = latestWeights.get(animal.id);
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
                      <span className="text-sm font-medium text-[#2F3A32] tabular-nums">
                        {speciesSingleLabel(animal.species)} · {barnMap.get(animal.barn_id) ?? '—'}
                        {lw ? ` · ${formatNumber(lw)} كجم` : ''}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                        isIso ? 'text-[#C2410C]' : 'text-[#15693E]'
                      }`}
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          isIso ? 'bg-[#C2410C]' : 'bg-[#15693E]'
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
          <NumericKeypad onKey={handleKeypadPress} />
        </div>
      )}

      {/* STEP 3: Minimal Essential Fields Only (Save button fixed in sheet footer) */}
      {step === 'form' && (
        <form id="quick-register-form" onSubmit={handleSubmit} className="space-y-4">
          {selectedAnimal && (
            <div className="rounded-2xl bg-[#F0F7F3] border border-[#CBE4D4] px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xl font-extrabold text-[#141C16]">
                  {selectedAnimal.ear_tag}
                </span>
                <span
                  className={`text-xs font-bold px-2 py-1 rounded-lg ${
                    isolatedSet.has(selectedAnimal.id)
                      ? 'bg-[#FFF7ED] text-[#C2410C]'
                      : 'bg-white text-[#15693E]'
                  }`}
                >
                  {isolatedSet.has(selectedAnimal.id) ? 'في العزل' : 'موجودة'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
                <div className="text-[#2F3A32]">
                  العنبر: <span className="font-bold text-[#141C16]">{barnMap.get(selectedAnimal.barn_id) ?? '—'}</span>
                </div>
                <div className="text-[#2F3A32]">
                  النوع:{' '}
                  <span className="font-bold text-[#141C16]">
                    {speciesSingleLabel(selectedAnimal.species)} ({sexLabel(selectedAnimal.sex)})
                  </span>
                </div>
                <div className="text-[#2F3A32]">
                  آخر وزن:{' '}
                  <span className="font-bold text-[#141C16] tabular-nums">
                    {latestWeightInfo.has(selectedAnimal.id)
                      ? `${formatNumber(latestWeightInfo.get(selectedAnimal.id)!.weightKg)} كجم`
                      : 'مفيش وزن'}
                  </span>
                </div>
                <div className="text-[#2F3A32]">
                  تاريخ آخر وزن:{' '}
                  <span className="font-bold text-[#141C16] tabular-nums">
                    {latestWeightInfo.has(selectedAnimal.id)
                      ? formatArabicDate(latestWeightInfo.get(selectedAnimal.id)!.measuredAt)
                      : '—'}
                  </span>
                </div>
                <div className="text-[#2F3A32]">
                  الحالة: <span className="font-bold text-[#141C16]">{selectedAnimal.status === 'present' ? 'موجودة' : 'خارج القطيع'}</span>
                </div>
                {selectedAnimal.color ? (
                  <div className="text-[#2F3A32]">
                    لون الرأس: <span className="font-bold text-[#141C16]">{selectedAnimal.color}</span>
                  </div>
                ) : null}
              </div>
            </div>
          )}

          {savedInfo && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-[#F0F7F3] border-2 border-[#15693E] p-4 text-center space-y-1">
                <div className="text-base font-extrabold text-[#15693E]">
                  تم تسجيل وزن {savedInfo.animalTag} — {formatNumber(savedInfo.weightKg)} كجم
                </div>
                <div className="text-xs font-medium text-[#2F3A32]">
                  لو خلصت اضغط «تم»، ولو فيه رأس تانية اضغط «الرأس اللي بعده».
                </div>
              </div>
              <div className="btn-row">
                <button
                  type="button"
                  onClick={() => {
                    setSavedInfo(null);
                    setStep('pick_animal');
                  }}
                  className="btn btn-primary"
                >
                  الرأس اللي بعده
                </button>
                <button type="button" onClick={onClose} className="btn btn-secondary">
                  تم
                </button>
              </div>
            </div>
          )}

          {!savedInfo && action === 'weight' && selectedAnimal && todayWeightRecord && (
            <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3 text-sm font-bold text-[#C2410C] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                الرأس دي مسجل لها وزن النهاردة ({formatNumber(todayWeightRecord.weight_kg)} كجم). لو حفظت
                هيتعدّل نفس السجل بدل ما يتضاف وزن تاني.
              </span>
            </div>
          )}

          {!savedInfo && healthDuplicate && (
            <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3 text-sm font-bold text-[#C2410C] flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                نفس العلاج ({healthDuplicate.treatment}) مسجل للرأس دي النهاردة. لو متأكد اضغط الحفظ
                تاني للتأكيد.
              </span>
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
                الوزن اليوم (كجم)
                {selectedAnimal && latestWeights.get(selectedAnimal.id) ? (
                  <span className="text-sm font-medium text-[#2F3A32] mr-2 tabular-nums">
                    (آخر وزن: {formatNumber(latestWeights.get(selectedAnimal.id)!)} كجم)
                  </span>
                ) : null}
              </label>
              <KeypadField
                label="الوزن اليوم"
                suffix="كجم"
                value={weightKg}
                active={activeNumeric === 'weight'}
                onSelect={() => setActiveNumeric('weight')}
              />
              {selectedAnimal && latestWeights.get(selectedAnimal.id) && (
                <div className="grid grid-cols-4 gap-2">
                  {[5, 10, 15, 20].map((inc) => (
                    <button
                      key={inc}
                      type="button"
                      onClick={() =>
                        setWeightKg(String((latestWeights.get(selectedAnimal.id) ?? 0) + inc))
                      }
                      className="min-h-[42px] rounded-xl bg-[#F0F7F3] border border-[#CBE4D4] text-sm font-bold text-[#15693E] tabular-nums"
                    >
                      +{formatNumber(inc)} كجم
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
                    className={`min-h-[42px] rounded-xl text-sm font-bold border ${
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
                onChange={(e) => {
                  setTreatmentName(e.target.value);
                  setDupAcknowledged(false);
                }}
                className="w-full min-h-[52px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />
              <input
                type="text"
                placeholder="الشكوى أو الأعراض (اختياري)"
                value={healthDesc}
                onChange={(e) => setHealthDesc(e.target.value)}
                className="w-full min-h-[48px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />
              <div className="space-y-1.5">
                <label className="block text-sm font-bold text-[#2F3A32]">
                  فترة الأمان بعد الدواء (أيام)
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
                      {d === '0' ? 'بدون' : `${formatNumber(Number(d))} يوم`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {action === 'birth' && (
            <div className="space-y-3">
              <KeypadField
                label="رقم أذن المولود *"
                value={newbornEarTag}
                active={activeNumeric === 'newbornTag'}
                onSelect={() => setActiveNumeric('newbornTag')}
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
              <KeypadField
                label="الوزن عند الولادة (اختياري)"
                suffix="كجم"
                value={newbornWeight}
                active={activeNumeric === 'newborn'}
                onSelect={() => setActiveNumeric('newborn')}
              />
            </div>
          )}

          {action === 'purchase' && (
            <div className="space-y-3">
              <KeypadField
                label="رقم الأذن *"
                value={buyEarTag}
                active={activeNumeric === 'buyEarTag'}
                onSelect={() => setActiveNumeric('buyEarTag')}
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
              <KeypadField
                label="سعر الشراء"
                suffix="ج.م"
                value={buyPrice}
                active={activeNumeric === 'buyPrice'}
                onSelect={() => setActiveNumeric('buyPrice')}
              />
              <KeypadField
                label="الوزن عند الشراء"
                suffix="كجم"
                value={buyWeight}
                active={activeNumeric === 'buyWeight'}
                onSelect={() => setActiveNumeric('buyWeight')}
              />
            </div>
          )}

          {action === 'sale' && (
            <div className="space-y-3">
              {selectedWithdrawal && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#C81E1E] p-3 text-sm font-bold text-[#C81E1E] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    ممنوع البيع الآن! الرأس أخذت دواء ({selectedWithdrawal.healthEvent.treatment})
                    وفترة الأمان تنتهي في {formatArabicDate(selectedWithdrawal.withdrawalUntil)}.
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
                  <KeypadField
                    label="الوزن"
                    suffix="كجم"
                    value={saleWeightKg}
                    active={activeNumeric === 'saleWeight'}
                    onSelect={() => setActiveNumeric('saleWeight')}
                  />
                  <KeypadField
                    label="سعر الكيلو"
                    suffix="ج.م"
                    value={salePricePerKg}
                    active={activeNumeric === 'salePrice'}
                    onSelect={() => setActiveNumeric('salePrice')}
                  />
                </div>
              ) : (
                <KeypadField
                  label="سعر البيع بالرأس"
                  suffix="ج.م"
                  value={saleHeadPrice}
                  active={activeNumeric === 'saleHead'}
                  onSelect={() => setActiveNumeric('saleHead')}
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
                className="w-full min-h-[48px] px-4 rounded-2xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />
            </div>
          )}
          {activeNumeric && (
            <div className="pt-1">
              <NumericKeypad onKey={handleNumericKey} />
            </div>
          )}
        </form>
      )}
    </BottomSheetModal>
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
    <span className="text-xs font-medium text-[#2F3A32]">{sub}</span>
  </button>
);
