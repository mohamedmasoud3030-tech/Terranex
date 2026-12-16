import React, { useEffect, useState } from 'react';
import { KeypadNumberField } from '../components/KeypadNumberField';
import { NumericKeypad } from '../components/NumericKeypad';
import { applyKeypadKey } from '../components/KeypadNumberField';
import { DateField } from '../components/DateField';
import {
  X,
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  ShieldAlert,
  Syringe,
  Warehouse,
  Pencil,
} from 'lucide-react';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { speciesColors, statusColors, herdCardColors, barnFocusColor } from '../utils/colors';
import { farmRepo, type UndoToken } from '../data/repository';
import { getTodayIsoDate } from '../domain/calculations';
import type {
  Animal,
  AnimalPurpose,
  AnimalFilter,
  AnimalSex,
  AnimalSource,
  AnimalStatus,
  Barn,
  DailyCheck,
  IsolationRecord,
  Species,
  Vaccination,
} from '../domain/types';
import {
  formatArabicDate,
  formatNumber,
  purposeLabel,
  sexLabel,
  sourceLabel,
  speciesLabel,
  speciesSingleLabel,
  statusLabel,
} from '../utils/formatters';

interface BarnsScreenProps {
  selectedBarnId: string | null;
  animalFilter: AnimalFilter;
  onChangeAnimalFilter: (filter: AnimalFilter) => void;
  initialOverviewTab?: 'barns' | 'isolations' | 'vaccinations';
  refreshTick: number;
  onSelectBarn: (barnId: string | null) => void;
  onOpenAnimal: (animalId: string) => void;
  onOpenDailyCheck: (barnId: string) => void;
  onDataChanged: () => void;
  onSavedWithUndo?: (token: UndoToken) => void;
}

export const ANIMAL_COLORS = ['أسود', 'أبيض', 'بني', 'رمادي', 'أحمر', 'أبلق'] as const;

/** ألوان التاج (الأذن) نفسها: بيفرّق بين رأسين ليهم نفس الرقم. */
export const TAG_COLORS = ['أصفر', 'أخضر', 'أحمر', 'أزرق', 'أبيض'] as const;

export const BarnsScreen: React.FC<BarnsScreenProps> = ({
  selectedBarnId,
  animalFilter,
  onChangeAnimalFilter,
  initialOverviewTab = 'barns',
  refreshTick,
  onSelectBarn,
  onOpenAnimal,
  onOpenDailyCheck,
  onDataChanged,
  onSavedWithUndo,
}) => {
  const [barns, setBarns] = useState<Barn[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [checksToday, setChecksToday] = useState<DailyCheck[]>([]);
  const [isolations, setIsolations] = useState<IsolationRecord[]>([]);
  const [vaccinations, setVaccinations] = useState<Vaccination[]>([]);
  const [latestWeights, setLatestWeights] = useState<Map<string, number>>(new Map());
  const [financials, setFinancials] = useState<Map<string, number>>(new Map());
  const [currency, setCurrency] = useState('ج.م');
  const [overviewTab, setOverviewTab] = useState<'barns' | 'isolations' | 'vaccinations'>(
    initialOverviewTab,
  );
  const [statusFilter, setStatusFilter] = useState<'present' | 'all'>('present');
  // ترتيب الرؤوس بالوزن: الأعلى وزنًا أو الأخف وزنًا. اللي من غير وزن بيتجمع في الآخر.
  const [weightSort, setWeightSort] = useState<'none' | 'desc' | 'asc'>('none');

  const [showAddBarn, setShowAddBarn] = useState(false);
  const [showEditBarn, setShowEditBarn] = useState(false);
  const [editBarnName, setEditBarnName] = useState('');
  const [editBarnFocus, setEditBarnFocus] = useState<Species | 'mixed'>('mixed');
  const [editBarnCapacity, setEditBarnCapacity] = useState('');
  const [editBarnNotes, setEditBarnNotes] = useState('');
  const [showAddAnimal, setShowAddAnimal] = useState(false);
  const [showAddVax, setShowAddVax] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortByWeight = <T extends { id: string }>(list: T[]): T[] => {
    if (weightSort === 'none') return list;
    const weighed = list.filter((a) => latestWeights.has(a.id));
    const unweighed = list.filter((a) => !latestWeights.has(a.id));
    weighed.sort((x, y) => {
      const wx = latestWeights.get(x.id) ?? 0;
      const wy = latestWeights.get(y.id) ?? 0;
      return weightSort === 'desc' ? wy - wx : wx - wy;
    });
    return [...weighed, ...unweighed];
  };

  const weightSortControl = (
    <div className="seg">
      <button
        type="button"
        onClick={() => setWeightSort((prev) => (prev === 'desc' ? 'none' : 'desc'))}
        aria-pressed={weightSort === 'desc'}
        className={`seg-item ${weightSort === 'desc' ? 'seg-item-active' : ''}`}
      >
        <ArrowUp className="w-4 h-4" />
        <span>الأعلى وزنًا</span>
      </button>
      <button
        type="button"
        onClick={() => setWeightSort((prev) => (prev === 'asc' ? 'none' : 'asc'))}
        aria-pressed={weightSort === 'asc'}
        className={`seg-item ${weightSort === 'asc' ? 'seg-item-active' : ''}`}
      >
        <ArrowDown className="w-4 h-4" />
        <span>الأخف وزنًا</span>
      </button>
    </div>
  );

  // Add Barn
  const [barnName, setBarnName] = useState('');
  const [barnFocus, setBarnFocus] = useState<Species | 'mixed'>('cow');
  const [barnCapacity, setBarnCapacity] = useState('25');

  // Add Animal
  const [earTag, setEarTag] = useState('');
  const [species, setSpecies] = useState<Species>('cow');
  const [sex, setSex] = useState<AnimalSex>('female');
  const [purpose, setPurpose] = useState<AnimalPurpose>('breeding');
  const [source, setSource] = useState<AnimalSource>('purchase');
  const [approxBirthDate, setApproxBirthDate] = useState(getTodayIsoDate());
  const [entryDate, setEntryDate] = useState(getTodayIsoDate());
  const [targetBarnId, setTargetBarnId] = useState('');
  const [motherId, setMotherId] = useState('');
  const [entryWeight, setEntryWeight] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [animalNotes, setAnimalNotes] = useState('');
  const [animalColor, setAnimalColor] = useState('');
  const [animalTagColor, setAnimalTagColor] = useState('');
  const [tagKeypadOpen, setTagKeypadOpen] = useState(false);

  // Add Vaccination
  const [vaxName, setVaxName] = useState('');
  const [vaxDose, setVaxDose] = useState('2 مل');
  const [vaxBarnId, setVaxBarnId] = useState('');
  const [vaxDate, setVaxDate] = useState(getTodayIsoDate());

  useEffect(() => {
    setOverviewTab(initialOverviewTab);
  }, [initialOverviewTab]);

  useEffect(() => {
    let active = true;
    const today = getTodayIsoDate();
    Promise.all([
      farmRepo.getBarns(),
      farmRepo.getAnimals(),
      farmRepo.getDailyChecks(today),
      farmRepo.getIsolations(),
      farmRepo.getVaccinations(),
      farmRepo.getLatestWeightsMap(),
      farmRepo.getAnimalFinancials(),
      farmRepo.getSettings(),
    ]).then(([b, a, ch, iso, vax, weightsMap, fins, settings]) => {
      if (!active) return;
      setBarns(b);
      setAnimals(a);
      setChecksToday(ch);
      setIsolations(iso);
      setVaccinations(vax.sort((x, y) => y.scheduled_date.localeCompare(x.scheduled_date)));
      setLatestWeights(weightsMap);
      // سعر الشراء لكل رأس: بيستخدم في قيمة العنبر.
      setFinancials(
        new Map(
          fins
            .filter((f) => typeof f.purchase_price === 'number' && f.purchase_price > 0)
            .map((f) => [f.animal_id, Number(f.purchase_price)]),
        ),
      );
      setCurrency(settings.currency || 'ج.م');
      if (selectedBarnId) setTargetBarnId(selectedBarnId);
      else if (b.length > 0 && !targetBarnId) setTargetBarnId(b[0].id);
      if (b.length > 0 && !vaxBarnId) setVaxBarnId(b[0].id);
    });
    return () => {
      active = false;
    };
  }, [refreshTick, selectedBarnId]);

  const activeBarn = barns.find((b) => b.id === selectedBarnId) ?? null;
  const activeIsolatedIds = new Set(isolations.filter((i) => !i.exit_date).map((i) => i.animal_id));
  const animalMap = new Map(animals.map((a) => [a.id, a]));
  const barnMap = new Map(barns.map((b) => [b.id, b.name]));

  const handleCreateBarn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    await farmRepo.createBarn({
      name: barnName,
      species_focus: barnFocus,
      capacity: Number(barnCapacity) || 25,
    });
    setBarnName('');
    setShowAddBarn(false);
    onDataChanged();
  };

  const openEditBarn = (barn: Barn) => {
    setErrorMsg(null);
    setEditBarnName(barn.name);
    setEditBarnFocus(barn.species_focus);
    setEditBarnCapacity(String(barn.capacity));
    setEditBarnNotes(barn.notes ?? '');
    setShowEditBarn(true);
  };

  const handleUpdateBarn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBarn) return;
    setErrorMsg(null);
    try {
      await farmRepo.updateBarn({
        barn_id: activeBarn.id,
        name: editBarnName,
        species_focus: editBarnFocus,
        capacity: Number(editBarnCapacity) || activeBarn.capacity,
        notes: editBarnNotes,
      });
      setShowEditBarn(false);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تعديل العنبر');
    }
  };

  const handleCreateAnimal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const { result: created, undo } = await farmRepo.runWithUndo(
        `تم تسجيل الرأس ${earTag.trim()}`,
        () =>
          farmRepo.addAnimal({
            ear_tag: earTag,
            species,
            sex,
            purpose,
            fattening_cycle_id: null,
            approx_birth_date: approxBirthDate,
            source,
            barn_id: selectedBarnId || targetBarnId,
            mother_id: motherId || null,
            entry_date: entryDate,
            entry_weight_kg: entryWeight ? Number(entryWeight) : null,
            purchase_price: source === 'purchase' && purchasePrice ? Number(purchasePrice) : 0,
            purchase_trader_id: null,
            payment_mode: 'cash',
            notes: animalNotes,
            color: animalColor,
            tag_color: animalTagColor,
          }),
      );
      setEarTag('');
      setEntryWeight('');
      setPurchasePrice('');
      setAnimalNotes('');
      setAnimalColor('');
      setMotherId('');
      setTagKeypadOpen(false);
      setShowAddAnimal(false);
      if (onSavedWithUndo) onSavedWithUndo(undo);
      else onDataChanged();
      onOpenAnimal(created.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الرأس');
    }
  };

  const handleAddVax = async (e: React.FormEvent) => {
    e.preventDefault();
    const { undo } = await farmRepo.runWithUndo(`تمت جدولة تحصين: ${vaxName.trim()}`, () =>
      farmRepo.addVaccination({
        barn_id: vaxBarnId,
        vaccine_name: vaxName,
        dose: vaxDose,
        scheduled_date: vaxDate,
        cost: null,
      }),
    );
    setVaxName('');
    setShowAddVax(false);
    if (onSavedWithUndo) onSavedWithUndo(undo);
    else onDataChanged();
  };

  const editBarnSheet = (
    <BottomSheetModal
      isOpen={showEditBarn}
      onClose={() => setShowEditBarn(false)}
      title="تعديل بيانات العنبر"
      maxWidthClass="sm:max-w-md"
      footer={
        <button
          type="submit"
          form="edit-barn-form"
          className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold"
        >
          حفظ التعديلات
        </button>
      }
    >
      <form id="edit-barn-form" onSubmit={handleUpdateBarn} className="space-y-3">
        {errorMsg && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-sm font-bold text-[#C81E1E]">
            {errorMsg}
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-[#526056] mb-1">اسم العنبر *</label>
          <input
            required
            type="text"
            value={editBarnName}
            onChange={(e) => setEditBarnName(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">نوع العنبر</label>
            <select
              value={editBarnFocus}
              onChange={(e) => setEditBarnFocus(e.target.value as Species | 'mixed')}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              <option value="cow">أبقار</option>
              <option value="buffalo">جاموس</option>
              <option value="sheep">أغنام</option>
              <option value="mixed">مختلط</option>
            </select>
          </div>
          <div>
            <KeypadNumberField
              label="السعة"
              suffix="رأس"
              value={editBarnCapacity}
              onChange={setEditBarnCapacity}
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#526056] mb-1">ملاحظات</label>
          <input
            type="text"
            value={editBarnNotes}
            onChange={(e) => setEditBarnNotes(e.target.value)}
            placeholder="ملاحظات اختيارية..."
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
          />
        </div>
      </form>
    </BottomSheetModal>
  );

  if (activeBarn) {
    const barnAnimals = animals.filter((a) => {
      if (a.barn_id !== activeBarn.id) return false;
      if (statusFilter === 'present') return a.status === 'present';
      return true;
    });
    const barnChecks = checksToday.filter((c) => c.barn_id === activeBarn.id);
    const checkedToday = barnChecks.length > 0;

    // مجموع موازين العنبر: آخر وزن مسجل لكل رأس موجودة فيه.
    const barnPresentAnimals = animals.filter(
      (a) => a.barn_id === activeBarn.id && a.status === 'present',
    );
    const barnWeightTotal = barnPresentAnimals.reduce(
      (sum, a) => sum + (latestWeights.get(a.id) ?? 0),
      0,
    );
    const barnWeighedCount = barnPresentAnimals.filter((a) => latestWeights.has(a.id)).length;

    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectBarn(null)}
              className="btn btn-secondary btn-icon"
              aria-label="رجوع"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">{activeBarn.name}</h2>
              <div className="text-xs text-[#2F3A32] mt-0.5">
                {speciesLabel(activeBarn.species_focus)} ·{' '}
                {formatNumber(animals.filter((a) => a.barn_id === activeBarn.id && a.status === 'present').length)} /{' '}
                {formatNumber(activeBarn.capacity)} رأس
              </div>
            </div>
          </div>

          <div className="btn-row">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setTargetBarnId(activeBarn.id);
                setShowAddAnimal(true);
              }}
              className="btn btn-primary"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة رأس للعنبر</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenDailyCheck(activeBarn.id)}
              className="btn btn-secondary"
            >
              <ClipboardCheck className="w-4 h-4 text-[#15693E]" />
              <span>{checkedToday ? 'الجولة مسجلة' : 'تنفيذ الجولة'}</span>
            </button>
            <button
              type="button"
              onClick={() => openEditBarn(activeBarn)}
              className="btn btn-secondary"
            >
              <Pencil className="w-4 h-4 text-[#15693E]" />
              <span>تعديل العنبر</span>
            </button>
          </div>
        </div>

        {editBarnSheet}

        <section
          className="rounded-2xl bg-[#15693E] text-white px-4 py-3 flex items-center justify-between gap-3 shadow-sm border-2"
          style={{ borderColor: barnFocusColor(activeBarn.species_focus) }}
        >
          <div>
            <div className="text-xs font-bold text-white/85">مجموع موازين العنبر</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-3xl font-extrabold tabular-nums leading-none">
                {formatNumber(Math.round(barnWeightTotal))}
              </span>
              <span className="text-sm font-bold text-white/85">كجم</span>
            </div>
          </div>
          <div className="text-xs font-bold text-white/85 text-left leading-5 tabular-nums">
            {formatNumber(barnWeighedCount)} من {formatNumber(barnPresentAnimals.length)} رأس
            <br />
            ليها وزن مسجل
          </div>
        </section>

        <div className="space-y-2">
          <div className="seg">
            <button
              type="button"
              onClick={() => setStatusFilter('present')}
              className={`seg-item ${statusFilter === 'present' ? 'seg-item-active' : ''}`}
            >
              الموجودة حالياً
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`seg-item ${statusFilter === 'all' ? 'seg-item-active' : ''}`}
            >
              الكل
            </button>
          </div>
          {weightSortControl}
        </div>

        <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
          {barnAnimals.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#2F3A32]">لا توجد رؤوس مطابقة.</div>
          ) : (
            sortByWeight(barnAnimals).map((animal) => (
              <button
                key={animal.id}
                type="button"
                onClick={() => onOpenAnimal(animal.id)}
                className="w-full min-h-[58px] px-3 sm:px-4 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-[#F7F8F6]"
                style={{
                  boxShadow: `inset -4px 0 0 ${speciesColors[animal.species].dot}`,
                }}
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-base text-[#141C16]">
                      {animal.ear_tag}
                    </span>
                    <span className="text-[#2F3A32]">·</span>
                    <span
                      className="text-sm font-bold"
                      style={{ color: speciesColors[animal.species].text }}
                    >
                      {speciesSingleLabel(animal.species)} ({sexLabel(animal.sex)})
                    </span>
                    {animal.color ? <span className="text-[#526056] text-sm"> · {animal.color}</span> : null}
                  </div>
                  <div className="text-xs text-[#2F3A32] mt-1">
                    {purposeLabel(animal.purpose)} · {sourceLabel(animal.source)}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span
                    className={`text-xs font-bold px-2 py-1 rounded-lg tabular-nums whitespace-nowrap ${
                      latestWeights.has(animal.id)
                        ? 'bg-[#F0F7F3] text-[#15693E]'
                        : 'bg-[#F7F8F6] text-[#526056]'
                    }`}
                  >
                    {latestWeights.has(animal.id)
                      ? `${formatNumber(latestWeights.get(animal.id) as number)} كجم`
                      : 'مفيش وزن'}
                  </span>
                  <StatusBadge
                    status={animal.status}
                    isolated={activeIsolatedIds.has(animal.id)}
                  />
                </div>
              </button>
            ))
          )}
        </div>
        {renderAddAnimalModal()}
      </div>
    );
  }

  function renderAddAnimalModal() {
    const femaleAnimals = animals.filter((a) => a.sex === 'female');
    const typedTag = earTag.trim().toLowerCase();
    const typedColor = animalTagColor.trim().toLowerCase();
    const sameTagAnimals = typedTag
      ? animals.filter((a) => a.ear_tag.trim().toLowerCase() === typedTag)
      : [];
    const existingTagMatch =
      sameTagAnimals.find((a) => (a.tag_color ?? '').trim().toLowerCase() === typedColor) ?? null;
    const otherColorMatches = sameTagAnimals.filter(
      (a) => (a.tag_color ?? '').trim().toLowerCase() !== typedColor,
    );
    const matchWeight = existingTagMatch ? latestWeights.get(existingTagMatch.id) : undefined;
    return (
      <BottomSheetModal
        isOpen={showAddAnimal}
        onClose={() => setShowAddAnimal(false)}
        title="تسجيل رأس جديدة"
        footer={
          <button
            type="submit"
            form="add-animal-form"
            disabled={Boolean(existingTagMatch)}
            className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold disabled:opacity-50"
          >
            {existingTagMatch ? 'الرقم ده مسجل بالفعل' : 'حفظ ملف الرأس'}
          </button>
        }
      >
        <form id="add-animal-form" onSubmit={handleCreateAnimal} className="space-y-4">
          {errorMsg && (
            <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm font-bold text-[#C81E1E]">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">رقم الأذن *</label>
              <button
                type="button"
                onClick={() => setTagKeypadOpen((prev) => !prev)}
                aria-label="رقم الأذن"
                className={`w-full min-h-[56px] px-4 rounded-2xl border flex items-center justify-between gap-3 ${
                  existingTagMatch
                    ? 'bg-[#FEF2F2] border-[#C81E1E]'
                    : tagKeypadOpen
                      ? 'bg-[#F0F7F3] border-[#15693E]'
                      : 'bg-[#F7F8F6] border-[#E2E6DF]'
                }`}
              >
                <span className="text-sm font-bold text-[#2F3A32]">رقم الأذن</span>
                <span
                  dir="ltr"
                  className="font-mono text-xl font-extrabold text-[#141C16] tabular-nums"
                >
                  {earTag || '—'}
                </span>
              </button>
              {tagKeypadOpen ? (
                <div className="mt-2">
                  <NumericKeypad
                    onKey={(key) => setEarTag((prev) => applyKeypadKey(prev, key))}
                  />
                </div>
              ) : null}
              {!existingTagMatch && otherColorMatches.length > 0 ? (
                <div className="mt-2 rounded-2xl bg-[#FFF7ED] border border-[#FED7AA] px-3 py-2 text-xs font-bold text-[#C2410C]">
                  الرقم ده موجود بالفعل بلون{' '}
                  {otherColorMatches.map((a) => a.tag_color).filter(Boolean).join(' و') || 'تاني'} — لو
                  لون التاج مختلف عندك سجّله عادي كرأس جديدة، ولون التاج هو اللي بيفرّق بينهم.
                </div>
              ) : null}
              {existingTagMatch ? (
                <div className="mt-2 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 space-y-1.5">
                  <div className="text-sm font-bold text-[#C81E1E]">
                    الرقم ده مسجل بالفعل لرأس موجودة
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <div className="text-[#2F3A32]">
                      العنبر:{' '}
                      <span className="font-bold text-[#141C16]">
                        {barns.find((b) => b.id === existingTagMatch.barn_id)?.name ?? '—'}
                      </span>
                    </div>
                    <div className="text-[#2F3A32]">
                      النوع:{' '}
                      <span className="font-bold text-[#141C16]">
                        {speciesSingleLabel(existingTagMatch.species)} ({sexLabel(existingTagMatch.sex)})
                      </span>
                    </div>
                    <div className="text-[#2F3A32]">
                      آخر وزن:{' '}
                      <span className="font-bold text-[#141C16] tabular-nums">
                        {matchWeight !== undefined ? `${formatNumber(matchWeight)} كجم` : 'مفيش وزن'}
                      </span>
                    </div>
                    <div className="text-[#2F3A32]">
                      الحالة:{' '}
                      <span className="font-bold text-[#141C16]">
                        {existingTagMatch.status === 'present' ? 'موجودة' : 'خارج القطيع'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddAnimal(false);
                      onOpenAnimal(existingTagMatch.id);
                    }}
                    className="min-h-[40px] px-3 rounded-xl bg-white border border-[#FECACA] text-sm font-bold text-[#C81E1E]"
                  >
                    افتح ملف الرأس
                  </button>
                </div>
              ) : null}
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">العنبر</label>
              <select
                value={selectedBarnId || targetBarnId}
                onChange={(e) => setTargetBarnId(e.target.value)}
                disabled={Boolean(selectedBarnId)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                {barns.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">النوع</label>
              <select
                value={species}
                onChange={(e) => setSpecies(e.target.value as Species)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="cow">أبقار</option>
                <option value="buffalo">جاموس</option>
                <option value="sheep">أغنام</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الجنس</label>
              <select
                value={sex}
                onChange={(e) => setSex(e.target.value as AnimalSex)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="female">أنثى</option>
                <option value="male">ذكر</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الغرض</label>
              <select
                value={purpose}
                onChange={(e) => setPurpose(e.target.value as AnimalPurpose)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="breeding">تربية</option>
                <option value="fattening">تسمين</option>
                <option value="general">عام</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">المصدر</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value as AnimalSource)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="purchase">شراء</option>
                <option value="born_on_farm">مولود بالمزرعة</option>
              </select>
            </div>
            <div>
              <KeypadNumberField label="وزن الدخول (كجم)" suffix="كجم" value={entryWeight} onChange={setEntryWeight} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">
                لون التاج (الأذن)
              </label>
              <div className="flex flex-wrap gap-2">
                {TAG_COLORS.map((c) => {
                  const active = animalTagColor === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAnimalTagColor(active ? '' : c)}
                      aria-pressed={active}
                      className={`min-h-[38px] px-3 rounded-xl text-sm font-bold border ${
                        active
                          ? 'bg-[#C2410C] text-white border-[#C2410C]'
                          : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#526056] mt-1">
                نفس الرقم ينفع يتكرر لو التاج بلون مختلف.
              </p>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">لون الرأس</label>
              <div className="flex flex-wrap gap-2">
                {ANIMAL_COLORS.map((c) => {
                  const active = animalColor === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAnimalColor(active ? '' : c)}
                      aria-pressed={active}
                      className={`min-h-[42px] px-4 rounded-xl text-sm font-bold border ${
                        active
                          ? 'bg-[#15693E] text-white border-[#15693E]'
                          : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                      }`}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">تاريخ الدخول</label>
              <DateField value={entryDate} onChange={setEntryDate} size="md" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الميلاد التقريبي</label>
              <DateField value={approxBirthDate} onChange={setApproxBirthDate} size="md" />
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الأم (إن وجدت)</label>
              <select
                value={motherId}
                onChange={(e) => setMotherId(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="">غير محددة</option>
                {femaleAnimals.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.ear_tag}
                  </option>
                ))}
              </select>
            </div>

            {source === 'purchase' && (
              <div>
                <KeypadNumberField label="سعر الشراء" suffix="ج.م" value={purchasePrice} onChange={setPurchasePrice} />
              </div>
            )}
          </div>

          <input
            type="text"
            value={animalNotes}
            onChange={(e) => setAnimalNotes(e.target.value)}
            placeholder="ملاحظات اختيارية..."
            className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
          />
        </form>
      </BottomSheetModal>
    );
  }

  const presentAnimals = animals.filter((a) => a.status === 'present');
  const todayIso = getTodayIsoDate();
  const presentCowBuffalo = presentAnimals.filter(
    (a) => a.species === 'cow' || a.species === 'buffalo',
  );
  const isCalf = (a: { species: Species; approx_birth_date?: string | null }) => {
    if (a.species !== 'cow' && a.species !== 'buffalo') return false;
    if (!a.approx_birth_date) return false;
    const ageDays = (Date.parse(todayIso) - Date.parse(a.approx_birth_date)) / 86400000;
    return ageDays >= 0 && ageDays < 365;
  };
  const calvesMale = presentCowBuffalo.filter((a) => isCalf(a) && a.sex === 'male').length;
  const calvesFemale = presentCowBuffalo.filter((a) => isCalf(a) && a.sex === 'female').length;
  const sheepMale = presentAnimals.filter((a) => a.species === 'sheep' && a.sex === 'male').length;
  const sheepFemale = presentAnimals.filter((a) => a.species === 'sheep' && a.sex === 'female').length;
  const bornOnFarm = presentAnimals.filter((a) => a.source === 'born_on_farm').length;
  const barnsCheckedToday = new Set(checksToday.map((c) => c.barn_id));

  const FILTER_LABELS: Record<AnimalFilter, string> = {
    all: '',
    calves: 'عجول',
    sheep: 'أغنام',
    born: 'مواليد',
    calves_male: 'عجول ذكور',
    calves_female: 'عجول إناث',
    sheep_male: 'خرفان ذكور',
    sheep_female: 'خرفان إناث',
  };
  const filterLabel = FILTER_LABELS[animalFilter];
  const filteredAnimals = presentAnimals.filter((a) => {
    switch (animalFilter) {
      case 'all':
        return true;
      case 'sheep':
        return a.species === 'sheep';
      case 'born':
        return a.source === 'born_on_farm';
      case 'calves':
        return isCalf(a);
      case 'calves_male':
        return isCalf(a) && a.sex === 'male';
      case 'calves_female':
        return isCalf(a) && a.sex === 'female';
      case 'sheep_male':
        return a.species === 'sheep' && a.sex === 'male';
      case 'sheep_female':
        return a.species === 'sheep' && a.sex === 'female';
      default:
        return true;
    }
  });

  return (
    <div className="space-y-6">

      <div className="flex flex-wrap gap-1.5">
        {([
          ['calves_male', 'عجول ذكور'],
          ['calves_female', 'عجول إناث'],
          ['sheep_male', 'خرفان ذكور'],
          ['sheep_female', 'خرفان إناث'],
          ['born', 'مواليد'],
        ] as Array<[AnimalFilter, string]>).map(([filterKey, label]) => (
          <button
            key={filterKey}
            type="button"
            onClick={() => onChangeAnimalFilter(filterKey)}
            className={`min-h-[34px] px-2.5 rounded-xl border text-[11px] font-bold ${
              animalFilter === filterKey
                ? 'bg-[#15693E] border-[#15693E] text-white'
                : 'bg-white border-[#E2E6DF] text-[#2F3A32]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {animalFilter !== 'all' ? (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-bold px-3 py-1.5 rounded-xl bg-[#15693E] text-white">
                {filterLabel}
              </span>
              <span className="text-sm font-medium text-[#2F3A32] tabular-nums">
                {formatNumber(filteredAnimals.length)} رأس
              </span>
            </div>
            <button
              type="button"
              onClick={() => onChangeAnimalFilter('all')}
              className="min-h-[40px] px-3 rounded-xl border border-[#E2E6DF] bg-white text-sm font-bold text-[#2F3A32] flex items-center gap-1.5"
            >
              <X className="w-4 h-4" />
              <span>إزالة الفلتر</span>
            </button>
          </div>
          {weightSortControl}

          <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
            {filteredAnimals.length === 0 ? (
              <div className="p-6 text-center text-sm font-medium text-[#2F3A32]">
                مفيش رؤوس مطابقة للفلتر ده.
              </div>
            ) : (
              sortByWeight(filteredAnimals).map((animal) => (
                <button
                  key={animal.id}
                  type="button"
                  onClick={() => onOpenAnimal(animal.id)}
                  className="w-full min-h-[58px] px-3 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-[#F7F8F6]"
                  style={{ boxShadow: `inset -4px 0 0 ${speciesColors[animal.species].dot}` }}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-base text-[#141C16]">
                        {animal.ear_tag}
                        {animal.tag_color ? (
                          <span className="text-[11px] font-bold text-[#C2410C]"> · {animal.tag_color}</span>
                        ) : null}
                      </span>
                      <span className="text-[#2F3A32]">·</span>
                      <span
                        className="text-sm font-bold"
                        style={{ color: speciesColors[animal.species].text }}
                      >
                        {speciesSingleLabel(animal.species)} ({sexLabel(animal.sex)})
                      </span>
                      {animal.color ? <span className="text-[#526056] text-sm"> · {animal.color}</span> : null}
                    </div>
                    <div className="text-xs text-[#2F3A32] mt-1">
                      {barns.find((b) => b.id === animal.barn_id)?.name ?? '—'} · {purposeLabel(animal.purpose)}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-lg tabular-nums whitespace-nowrap ${
                        latestWeights.has(animal.id)
                          ? 'bg-[#F0F7F3] text-[#15693E]'
                          : 'bg-[#F7F8F6] text-[#526056]'
                      }`}
                    >
                      {latestWeights.has(animal.id)
                        ? `${formatNumber(latestWeights.get(animal.id) as number)} كجم`
                        : 'مفيش وزن'}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      ) : null}

      <div className="page-head">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">العنابر والرؤوس</h2>
          <p className="text-sm text-[#2F3A32] mt-0.5">إدارة العنابر، حالات العزل، وجدول التحصينات</p>
        </div>

        <div className="btn-row">
          <button type="button" onClick={() => setShowAddVax(true)} className="btn btn-secondary">
            <Syringe className="w-4 h-4 text-[#15693E]" />
            <span>جدولة تحصين</span>
          </button>
          <button type="button" onClick={() => setShowAddBarn(true)} className="btn btn-secondary">
            <Warehouse className="w-4 h-4 text-[#15693E]" />
            <span>إضافة عنبر</span>
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E2E6DF] rounded-xl">
        <button
          type="button"
          onClick={() => setOverviewTab('barns')}
          className={`min-h-[40px] px-4 py-1.5 text-sm font-semibold rounded-lg ${
            overviewTab === 'barns' ? 'bg-[#15693E] text-white' : 'text-[#2F3A32]'
          }`}
        >
          العنابر ({barns.length})
        </button>
        <button
          type="button"
          onClick={() => setOverviewTab('isolations')}
          className={`min-h-[40px] px-4 py-1.5 text-sm font-semibold rounded-lg ${
            overviewTab === 'isolations' ? 'bg-[#15693E] text-white' : 'text-[#2F3A32]'
          }`}
        >
          العزل ({isolations.filter((i) => !i.exit_date).length})
        </button>
        <button
          type="button"
          onClick={() => setOverviewTab('vaccinations')}
          className={`min-h-[40px] px-4 py-1.5 text-sm font-semibold rounded-lg ${
            overviewTab === 'vaccinations' ? 'bg-[#15693E] text-white' : 'text-[#2F3A32]'
          }`}
        >
          التحصينات ({vaccinations.filter((v) => v.status === 'scheduled').length})
        </button>
      </div>

      {overviewTab === 'barns' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {barns.map((barn) => {
            const presentCount = animals.filter(
              (a) => a.barn_id === barn.id && a.status === 'present',
            ).length;
            const barnChecks = checksToday.filter((c) => c.barn_id === barn.id);
            const checkedToday = barnChecks.length > 0;
            const hasAbnormal = barnChecks.some((c) => !c.is_all_ok);

            // تفاصيل العنبر: إجمالي الوزن، متوسط وزن الرأس، والقيمة.
            const barnAnimals = animals.filter(
              (a) => a.barn_id === barn.id && a.status === 'present',
            );
            const weighed = barnAnimals.filter((a) => latestWeights.has(a.id));
            const totalWeight = weighed.reduce((sum, a) => sum + (latestWeights.get(a.id) ?? 0), 0);
            const avgWeight = weighed.length > 0 ? totalWeight / weighed.length : null;
            const priced = barnAnimals.filter((a) => financials.has(a.id));
            const totalValue = priced.reduce((sum, a) => sum + (financials.get(a.id) ?? 0), 0);
            const money = (value: number) =>
              `${formatNumber(Math.round(value))} ${currency}`;

            return (
              <div
                key={barn.id}
                className="rounded-2xl bg-white border border-[#E2E6DF] p-3.5 flex flex-col gap-2.5"
                style={{ boxShadow: `inset -4px 0 0 ${barnFocusColor(barn.species_focus)}` }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-extrabold text-[#141C16] truncate">{barn.name}</h3>
                    <div className="text-[11px] font-medium text-[#526056] mt-0.5 truncate">
                      {speciesLabel(barn.species_focus)} · السعة {formatNumber(barn.capacity)} رأس
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <span className="text-xl font-extrabold text-[#141C16] tabular-nums">
                      {formatNumber(presentCount)}
                    </span>
                    <span className="text-[11px] font-bold text-[#526056] mr-1">موجودة</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#F7F8F6] px-1.5 py-1.5 text-center">
                  <div>
                    <div className="text-[10px] font-bold text-[#526056]">الوزن</div>
                    <div className="text-xs font-extrabold text-[#141C16] tabular-nums">
                      {weighed.length > 0 ? `${formatNumber(Math.round(totalWeight))}` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-[#526056]">المتوسط</div>
                    <div className="text-xs font-extrabold text-[#141C16] tabular-nums">
                      {avgWeight !== null ? `${formatNumber(Math.round(avgWeight))}` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-[#526056]">القيمة</div>
                    <div className="text-xs font-extrabold text-[#141C16] tabular-nums">
                      {priced.length > 0 ? money(totalValue) : '—'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-[11px] font-bold min-w-0">
                    {!checkedToday ? (
                      <>
                        <ClipboardCheck className="w-3.5 h-3.5 text-[#C2410C] shrink-0" />
                        <span className="text-[#C2410C] truncate">لم تتم جولة اليوم</span>
                      </>
                    ) : hasAbnormal ? (
                      <>
                        <AlertTriangle className="w-3.5 h-3.5 text-[#C81E1E] shrink-0" />
                        <span className="text-[#C81E1E] truncate">حالة غير طبيعية</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#15693E] shrink-0" />
                        <span className="text-[#15693E] truncate">جولة اليوم سليمة</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectBarn(barn.id)}
                    className="min-h-[34px] px-3 rounded-xl bg-[#F7F8F6] text-[11px] font-bold text-[#141C16] shrink-0"
                  >
                    عرض الرؤوس
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {overviewTab === 'isolations' && (
        <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
          {isolations.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#2F3A32]">لا توجد سجلات عزل.</div>
          ) : (
            isolations.map((iso) => {
              const animal = animalMap.get(iso.animal_id);
              const isOpen = !iso.exit_date;
              return (
                <div
                  key={iso.id}
                  className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    boxShadow: `inset -4px 0 0 ${
                      isOpen ? statusColors.isolated.dot : statusColors.sold.dot
                    }`,
                  }}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldAlert className={`w-4 h-4 ${isOpen ? 'text-[#C2410C]' : 'text-[#2F3A32]'}`} />
                      {animal && (
                        <button
                          type="button"
                          onClick={() => onOpenAnimal(animal.id)}
                          className="font-mono font-bold text-base text-[#141C16] underline"
                        >
                          {animal.ear_tag}
                        </button>
                      )}
                      <span className={`text-xs font-bold ${isOpen ? 'text-[#C2410C]' : 'text-[#2F3A32]'}`}>
                        {isOpen ? 'قيد العزل حالياً' : `خرجت ${formatArabicDate(iso.exit_date)}`}
                      </span>
                    </div>
                    <div className="text-sm text-[#2F3A32] mt-1">
                      دخول: {formatArabicDate(iso.entry_date)} · السبب: {iso.reason}
                    </div>
                  </div>

                  {isOpen && (
                    <button
                      type="button"
                      onClick={async () => {
                        await farmRepo.exitIsolation(iso.id, getTodayIsoDate());
                        onDataChanged();
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#15693E] text-white text-xs font-semibold"
                    >
                      إخراج من العزل اليوم
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {overviewTab === 'vaccinations' && (
        <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
          {vaccinations.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#2F3A32]">لا توجد تحصينات مسجلة.</div>
          ) : (
            vaccinations.map((v) => (
              <div
                key={v.id}
                className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3"
                style={{
                  boxShadow: `inset -4px 0 0 ${
                    v.status === 'scheduled' ? '#C2410C' : statusColors.present.dot
                  }`,
                }}
              >
                <div>
                  <div className="font-bold text-sm text-[#141C16]">{v.vaccine_name}</div>
                  <div className="text-xs text-[#2F3A32] mt-0.5">
                    {v.animal_id ? `رأس ${animalMap.get(v.animal_id)?.ear_tag ?? ''}` : barnMap.get(v.barn_id ?? '') ?? 'عام'} · الجرعة: {v.dose} · الموعد: {formatArabicDate(v.scheduled_date)}
                  </div>
                </div>
                {v.status === 'scheduled' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await farmRepo.markVaccinationDone(v.id, getTodayIsoDate());
                      onDataChanged();
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#15693E] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>تم التحصين</span>
                  </button>
                ) : (
                  <span className="text-xs font-bold text-[#15693E]">
                    تم ({formatArabicDate(v.administered_date)})
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Add Barn Bottom Sheet */}
      <BottomSheetModal
        isOpen={showAddBarn}
        onClose={() => setShowAddBarn(false)}
        title="إضافة عنبر جديد"
        maxWidthClass="sm:max-w-md"
        footer={
          <button
            type="submit"
            form="add-barn-form"
            className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold"
          >
            حفظ العنبر
          </button>
        }
      >
        <form id="add-barn-form" onSubmit={handleCreateBarn} className="space-y-3">
          <input
            required
            type="text"
            value={barnName}
            onChange={(e) => setBarnName(e.target.value)}
            placeholder="اسم العنبر *"
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={barnFocus}
              onChange={(e) => setBarnFocus(e.target.value as Species | 'mixed')}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              <option value="cow">أبقار</option>
              <option value="buffalo">جاموس</option>
              <option value="sheep">أغنام</option>
              <option value="mixed">مختلط</option>
            </select>
            <KeypadNumberField label="السعة" suffix="رأس" value={barnCapacity} onChange={setBarnCapacity} />
          </div>
        </form>
      </BottomSheetModal>

      {/* Add Vaccination Bottom Sheet */}
      <BottomSheetModal
        isOpen={showAddVax}
        onClose={() => setShowAddVax(false)}
        title="جدولة تحصين لعنبر"
        maxWidthClass="sm:max-w-md"
        footer={
          <button
            type="submit"
            form="add-vax-form"
            className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold"
          >
            حفظ موعد التحصين
          </button>
        }
      >
        <form id="add-vax-form" onSubmit={handleAddVax} className="space-y-3">
          <input
            required
            type="text"
            value={vaxName}
            onChange={(e) => setVaxName(e.target.value)}
            placeholder="اسم التحصين (مثال: الحمى القلاعية) *"
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={vaxBarnId}
              onChange={(e) => setVaxBarnId(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              {barns.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <DateField value={vaxDate} onChange={setVaxDate} size="md" />
            <div className="col-span-2">
              <KeypadNumberField label="الجرعة" value={vaxDose} onChange={setVaxDose} />
            </div>
          </div>
        </form>
      </BottomSheetModal>

      {renderAddAnimalModal()}
    </div>
  );
};

const StatusBadge: React.FC<{ status: AnimalStatus; isolated?: boolean }> = ({
  status,
  isolated,
}) => {
  if (isolated && status === 'present') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-xs font-bold text-[#C2410C]">
        <span className="w-2 h-2 rounded-full bg-[#C2410C]" />
        <span>في العزل</span>
      </span>
    );
  }
  const tone = status === 'present' ? 'present' : status === 'dead' ? 'dead' : 'sold';
  const palette = statusColors[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${palette.badge}`}
    >
      <span className="w-2 h-2 rounded-full" style={{ background: palette.dot }} />
      <span>{statusLabel(status)}</span>
    </span>
  );
};
