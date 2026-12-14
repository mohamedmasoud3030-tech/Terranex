import React, { useEffect, useState } from 'react';
import { KeypadNumberField } from '../components/KeypadNumberField';
import { DateField } from '../components/DateField';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Baby,
  ChevronDown,
  ChevronUp,
  HeartPulse,
  History,
  MoreVertical,
  Pencil,
  Scale,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { PageHero } from '../components/PageHero';
import { farmRepo, type AnimalProfileBundle, type UndoToken } from '../data/repository';
import { computeSalePrice, daysDiff, getTodayIsoDate } from '../domain/calculations';
import type {
  Animal,
  AnimalPurpose,
  AnimalSex,
  AnimalSource,
  AnimalStatus,
  Barn,
  FarmSettings,
  SalePricingMode,
  Species,
} from '../domain/types';
import { ANIMAL_COLORS } from './BarnsScreen';
import {
  formatDateNumeric,
  formatArabicDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatWeightChangeSummary,
  pregnancyStatusLabel,
  purposeLabel,
  sexLabel,
  sourceLabel,
  speciesSingleLabel,
  statusLabel,
} from '../utils/formatters';

interface AnimalProfileScreenProps {
  animalId: string;
  refreshTick: number;
  onBack: () => void;
  onOpenAnimal: (animalId: string) => void;
  onDataChanged: () => void;
  onSavedWithUndo?: (token: UndoToken) => void;
}

type ActiveModal =
  | null
  | 'weight'
  | 'health'
  | 'move'
  | 'status'
  | 'insemination'
  | 'isolation';

export const AnimalProfileScreen: React.FC<AnimalProfileScreenProps> = ({
  animalId,
  refreshTick,
  onBack,
  onOpenAnimal,
  onDataChanged,
  onSavedWithUndo,
}) => {
  const [bundle, setBundle] = useState<AnimalProfileBundle | null>(null);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [allAnimals, setAllAnimals] = useState<Animal[]>([]);
  const [settings, setSettings] = useState<FarmSettings | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Menus & UI toggles
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [otherActionsOpen, setOtherActionsOpen] = useState(false);
  const [showAuditLogs, setShowAuditLogs] = useState(false);

  // Forms
  const [weightKg, setWeightKg] = useState('');
  const [weightDate, setWeightDate] = useState(getTodayIsoDate());
  const [weightNotes, setWeightNotes] = useState('');

  const [healthDate, setHealthDate] = useState(getTodayIsoDate());
  const [healthDesc, setHealthDesc] = useState('');
  const [healthTreatment, setHealthTreatment] = useState('');
  const [withdrawalDays, setWithdrawalDays] = useState('0');
  const [healthNotes, setHealthNotes] = useState('');

  const [moveBarnId, setMoveBarnId] = useState('');
  const [moveDate, setMoveDate] = useState(getTodayIsoDate());
  const [moveNotes, setMoveNotes] = useState('');

  // Status / Sale (per head or per kg + safety period check)
  const [newStatus, setNewStatus] = useState<AnimalStatus>('sold');
  const [exitDate, setExitDate] = useState(getTodayIsoDate());
  const [pricingMode, setPricingMode] = useState<SalePricingMode>('per_kg');
  const [salePrice, setSalePrice] = useState('');
  const [saleWeightKg, setSaleWeightKg] = useState('');
  const [pricePerKg, setPricePerKg] = useState('');
  const [statusNotes, setStatusNotes] = useState('');

  const [insemDate, setInsemDate] = useState(getTodayIsoDate());
  const [sireInfo, setSireInfo] = useState('');

  const [isoDate, setIsoDate] = useState(getTodayIsoDate());
  const [isoReason, setIsoReason] = useState('');

  // تعديل بيانات الرأس
  const [editOpen, setEditOpen] = useState(false);
  const [editTag, setEditTag] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editSpecies, setEditSpecies] = useState<Species>('cow');
  const [editSex, setEditSex] = useState<AnimalSex>('female');
  const [editPurpose, setEditPurpose] = useState<AnimalPurpose>('breeding');
  const [editSource, setEditSource] = useState<AnimalSource>('purchase');
  const [editBarnId, setEditBarnId] = useState('');
  const [editMotherId, setEditMotherId] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editEntryDate, setEditEntryDate] = useState('');
  const [editEntryWeight, setEditEntryWeight] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setHeaderMenuOpen(false);
    setConfirmDeleteOpen(false);
    setOtherActionsOpen(false);
    setShowAuditLogs(false);
    Promise.all([
      farmRepo.getAnimalProfile(animalId),
      farmRepo.getBarns(),
      farmRepo.getSettings(),
      farmRepo.getAnimals(),
    ])
      .then(([prof, b, s, all]) => {
        if (!active) return;
        setBundle(prof);
        setBarns(b);
        setSettings(s);
        setAllAnimals(all);
        const otherBarn = b.find((item) => item.id !== prof.animal.barn_id);
        if (otherBarn) setMoveBarnId(otherBarn.id);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل الملف');
      });
    return () => {
      active = false;
    };
  }, [animalId, refreshTick]);

  if (!bundle || !settings) {
    return (
      <div className="space-y-4">
        {errorMsg ? (
          <div className="rounded-xl bg-[#FEF2F2] p-4 text-sm font-medium text-[#C81E1E]">
            {errorMsg}
          </div>
        ) : (
          <div className="h-40 rounded-2xl bg-white border border-[#E2E6DF] animate-pulse" />
        )}
      </div>
    );
  }

  const {
    animal,
    barn,
    mother,
    offspring,
    moves,
    weights,
    weightMetrics,
    healthEvents,
    activeWithdrawal,
    isolations,
    activeIsolation,
    breedings,
    profitability,
    auditLogs,
  } = bundle;
  const currency = settings.currency;
  const barnMap = new Map(barns.map((b) => [b.id, b.name]));
  const today = getTodayIsoDate();

  // Active pregnancy or pending insemination alert at top of page
  const activeBreeding =
    animal.sex === 'female'
      ? breedings.find((b) => b.pregnancy_status === 'confirmed') ??
        breedings.find((b) => b.pregnancy_status === 'pending') ??
        null
      : null;

  const activeBreedingDays = activeBreeding
    ? daysDiff(today, activeBreeding.expected_birth_date)
    : null;
  const isBirthOverdue = activeBreedingDays !== null && activeBreedingDays < 0;

  // Latest weight record (weights are ordered newest first or oldest first; find latest safely)
  const latestWeightRecord =
    weights.length > 0
      ? weights.reduce((latest, cur) =>
          cur.measured_at >= latest.measured_at ? cur : latest,
        )
      : null;

  const closeModal = () => {
    setModal(null);
    setErrorMsg(null);
  };

  const notifySaved = (undo: UndoToken) => {
    if (onSavedWithUndo) onSavedWithUndo(undo);
    else onDataChanged();
  };

  const handleAddWeight = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const { undo } = await farmRepo.runWithUndo(
      `تم تسجيل وزن ${animal.ear_tag} (${formatNumber(Number(weightKg))} كجم)`,
      () =>
        farmRepo.addWeight({
          animal_id: animal.id,
          weight_kg: Number(weightKg),
          measured_at: weightDate,
          notes: weightNotes,
        }),
    );
    setWeightKg('');
    setWeightNotes('');
    closeModal();
    notifySaved(undo);
  };

  const handleAddHealth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const { undo } = await farmRepo.runWithUndo(`تم تسجيل علاج الرأس ${animal.ear_tag}`, () =>
      farmRepo.addHealthEvent({
        animal_id: animal.id,
        event_date: healthDate,
        description: healthDesc,
        treatment: healthTreatment,
        withdrawal_days: Number(withdrawalDays) || 0,
        notes: healthNotes,
        cost: null,
      }),
    );
    setHealthDesc('');
    setHealthTreatment('');
    setWithdrawalDays('0');
    setHealthNotes('');
    closeModal();
    notifySaved(undo);
  };

  const handleMoveBarn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const { undo } = await farmRepo.runWithUndo(`تم نقل الرأس ${animal.ear_tag}`, () =>
      farmRepo.moveAnimalToBarn({
        animal_id: animal.id,
        to_barn_id: moveBarnId,
        moved_at: moveDate,
        notes: moveNotes,
      }),
    );
    setMoveNotes('');
    closeModal();
    notifySaved(undo);
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const { undo } = await farmRepo.runWithUndo(
        `تم تحديث حالة ${animal.ear_tag} إلى ${statusLabel(newStatus)}`,
        () =>
          farmRepo.updateAnimalStatus({
            animal_id: animal.id,
            status: newStatus,
            exit_date: exitDate,
            pricing_mode: pricingMode,
            sale_price: Number(salePrice) || 0,
            sale_weight_kg: Number(saleWeightKg) || 0,
            price_per_kg: Number(pricePerKg) || 0,
            sale_trader_id: null,
            payment_mode: 'cash',
            paid_amount: undefined,
            notes: statusNotes || animal.notes,
          }),
      );
      closeModal();
      notifySaved(undo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التحديث');
    }
  };

  const handleEnterIsolation = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const { undo } = await farmRepo.runWithUndo(`تم إدخال الرأس ${animal.ear_tag} للعزل`, () =>
        farmRepo.enterIsolation({
          animal_id: animal.id,
          entry_date: isoDate,
          reason: isoReason,
        }),
      );
      setIsoReason('');
      closeModal();
      notifySaved(undo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل العزل');
    }
  };

  const openEditSheet = () => {
    if (!bundle) return;
    const a = bundle.animal;
    setEditTag(a.ear_tag);
    setEditColor(a.color ?? '');
    setEditSpecies(a.species);
    setEditSex(a.sex);
    setEditPurpose(a.purpose);
    setEditSource(a.source);
    setEditBarnId(a.barn_id);
    setEditMotherId(a.mother_id ?? '');
    setEditBirthDate(a.approx_birth_date);
    setEditEntryDate(a.entry_date);
    const entryWeightRow = bundle.weights.find(
      (w) => w.notes === 'وزن الدخول' || w.measured_at === a.entry_date,
    );
    setEditEntryWeight(entryWeightRow ? String(entryWeightRow.weight_kg) : '');
    setEditPrice(bundle.financial ? String(bundle.financial.purchase_price ?? 0) : '');
    setEditNotes(a.notes ?? '');
    setEditError(null);
    setEditOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!bundle) return;
    setEditError(null);
    setEditSaving(true);
    try {
      await farmRepo.updateAnimalDetails({
        animal_id: bundle.animal.id,
        ear_tag: editTag,
        color: editColor,
        species: editSpecies,
        sex: editSex,
        purpose: editPurpose,
        source: editSource,
        barn_id: editBarnId,
        mother_id: editMotherId || null,
        approx_birth_date: editBirthDate,
        entry_date: editEntryDate,
        entry_weight_kg: Number(editEntryWeight) || null,
        purchase_price: Number(editPrice) || 0,
        notes: editNotes,
      });
      setEditOpen(false);
      onDataChanged();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'تعذر حفظ التعديل');
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    setErrorMsg(null);
    try {
      await farmRepo.deleteAnimalIfNoRecords(animal.id);
      setConfirmDeleteOpen(false);
      onDataChanged();
      onBack();
    } catch (err) {
      setConfirmDeleteOpen(false);
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الحذف');
    }
  };

  const computedSalePreview = computeSalePrice(
    pricingMode,
    Number(salePrice) || 0,
    Number(saleWeightKg) || 0,
    Number(pricePerKg) || 0,
  );

  const hasGenealogyOrMoves =
    Boolean(mother) || offspring.length > 0 || moves.length > 0 || isolations.length > 0;

  const emptySectionNames: string[] = [];
  if (weights.length === 0) emptySectionNames.push('الأوزان');
  if (healthEvents.length === 0) emptySectionNames.push('العلاجات');
  if (!hasGenealogyOrMoves) emptySectionNames.push('النسب والتنقلات');
  if (animal.sex === 'female' && breedings.length === 0) emptySectionNames.push('التناسل');

  const weightChangeText =
    weightMetrics.totalGainKg !== null && weightMetrics.daysTracked > 0
      ? formatWeightChangeSummary(weightMetrics.totalGainKg, weightMetrics.daysTracked)
      : null;

  const ageDays = Math.max(
    0,
    Math.round((Date.parse(getTodayIsoDate()) - Date.parse(animal.approx_birth_date)) / 86400000),
  );
  const isWeightLoss = (weightMetrics.totalGainKg ?? 0) < 0;
  const isWeightFlat = weightMetrics.totalGainKg === 0;

  return (
    <div className="space-y-4">
      {/* Header + Overflow Side Menu for Delete */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white border border-[#E2E6DF] text-[#141C16]"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-extrabold font-mono text-[#141C16]">{animal.ear_tag}</h2>
              <span className="text-[#2F3A32]">·</span>
              <span className="text-lg font-bold text-[#141C16]">
                {speciesSingleLabel(animal.species)} ({sexLabel(animal.sex)})
              </span>
            </div>
            <div className="mt-1 text-sm font-medium text-[#2F3A32] flex flex-wrap items-center gap-2">
              <span>{barn?.name ?? '—'}</span>
              <span>·</span>
              <span>{purposeLabel(animal.purpose)}</span>
              <span>·</span>
              <span>{sourceLabel(animal.source)}</span>
              {animal.color ? (
                <>
                  <span>·</span>
                  <span className="font-bold text-[#141C16]">{animal.color}</span>
                </>
              ) : null}
              <span>·</span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-bold ${
                  activeIsolation && animal.status === 'present'
                    ? 'bg-[#FFF7ED] border-[#F97316] text-[#C2410C]'
                    : animal.status === 'present'
                      ? 'bg-[#F0F7F3] border-[#CBE4D4] text-[#15693E]'
                      : animal.status === 'dead'
                        ? 'bg-[#FEF2F2] border-[#FECACA] text-[#C81E1E]'
                        : 'bg-[#F7F8F6] border-[#E2E6DF] text-[#141C16]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    activeIsolation && animal.status === 'present'
                      ? 'bg-[#C2410C]'
                      : animal.status === 'present'
                        ? 'bg-[#15693E]'
                        : animal.status === 'dead'
                          ? 'bg-[#C81E1E]'
                          : 'bg-[#2F3A32]'
                  }`}
                />
                <span>
                  {activeIsolation && animal.status === 'present'
                    ? 'في العزل'
                    : statusLabel(animal.status)}
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Overflow menu for Delete */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setHeaderMenuOpen((prev) => !prev)}
            aria-label="قائمة الملف"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#E2E6DF] bg-white text-[#141C16]"
          >
            <MoreVertical className="w-5 h-5" />
          </button>

          {headerMenuOpen && (
            <div className="absolute left-0 top-12 z-30 w-44 rounded-xl bg-white border border-[#E2E6DF] shadow-lg p-1.5">
              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  setConfirmDeleteOpen(true);
                }}
                className="w-full min-h-[44px] px-3 rounded-lg text-sm font-bold text-[#C81E1E] hover:bg-[#FEF2F2] flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف ملف الرأس</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <PageHero
        kicker={`آخر وزن مسجل · ${formatArabicDate(latestWeightRecord?.measured_at ?? animal.entry_date)}`}
        value={
          weightMetrics.latestWeightKg !== null ? formatNumber(weightMetrics.latestWeightKg) : '—'
        }
        unit="كجم"
        chip={statusLabel(animal.status)}
        stats={[
          {
            value:
              weightMetrics.entryWeightKg !== null
                ? formatNumber(weightMetrics.entryWeightKg)
                : '—',
            label: 'وزن الدخول',
          },
          {
            value:
              weightMetrics.avgDailyGainKg !== null
                ? formatNumber(Math.round(weightMetrics.avgDailyGainKg * 1000) / 1000)
                : '—',
            label: 'نمو يومي (كجم)',
          },
          { value: formatNumber(ageDays), label: 'العمر (يوم)' },
        ]}
        footer={
          <>
            <span>
              {animal.ear_tag} · {barn?.name ?? 'بدون عنبر'}
            </span>
            <span className="text-white/80">
              {weightMetrics.count > 0 ? `${formatNumber(weightMetrics.count)} قياس وزن` : 'مفيش قياسات'}
            </span>
          </>
        }
      />

      {/* زر تعديل ظاهر — مش مخبّي في القائمة */}
      <button
        type="button"
        onClick={openEditSheet}
        className="w-full min-h-[48px] rounded-xl border-2 border-[#15693E] bg-white text-[#15693E] text-base font-bold flex items-center justify-center gap-2"
      >
        <Pencil className="w-4 h-4" />
        <span>تعديل بيانات الرأس</span>
      </button>

      <BottomSheetModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title={`تعديل بيانات الرأس ${bundle.animal.ear_tag}`}
        footer={
          <button
            type="button"
            onClick={handleSaveEdit}
            disabled={editSaving}
            className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold disabled:opacity-60"
          >
            {editSaving ? 'جاري الحفظ...' : 'حفظ التعديل'}
          </button>
        }
      >
        <div className="space-y-3">
          {editError && (
            <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm font-bold text-[#C81E1E]">
              {editError}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">رقم الأذن *</label>
            <input
              type="text"
              value={editTag}
              onChange={(e) => setEditTag(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base font-mono"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">العنبر</label>
            <select
              value={editBarnId}
              onChange={(e) => setEditBarnId(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              {barns.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">النوع</label>
              <select
                value={editSpecies}
                onChange={(e) => setEditSpecies(e.target.value as Species)}
                className="w-full min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="cow">أبقار</option>
                <option value="buffalo">جاموس</option>
                <option value="sheep">أغنام</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الجنس</label>
              <select
                value={editSex}
                onChange={(e) => setEditSex(e.target.value as AnimalSex)}
                className="w-full min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="female">أنثى</option>
                <option value="male">ذكر</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الغرض</label>
              <select
                value={editPurpose}
                onChange={(e) => setEditPurpose(e.target.value as AnimalPurpose)}
                className="w-full min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="breeding">تربية</option>
                <option value="fattening">تسمين</option>
                <option value="general">عام</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">المصدر</label>
              <select
                value={editSource}
                onChange={(e) => setEditSource(e.target.value as AnimalSource)}
                className="w-full min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                <option value="purchase">شراء</option>
                <option value="born_on_farm">مولود بالمزرعة</option>
              </select>
            </div>
          </div>

          <KeypadNumberField
            label="وزن الدخول (كجم)"
            value={editEntryWeight}
            onChange={setEditEntryWeight}
            suffix="كجم"
          />

          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">تاريخ الدخول</label>
            <DateField value={editEntryDate} onChange={setEditEntryDate} label="تاريخ الدخول" />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">لون الرأس</label>
            <div className="flex flex-wrap gap-2">
              {ANIMAL_COLORS.map((c) => {
                const active = editColor === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setEditColor(active ? '' : c)}
                    className={`min-h-[44px] px-3.5 rounded-xl border text-sm font-bold ${
                      active
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-white text-[#141C16] border-[#E2E6DF]'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">
              الميلاد التقريبي
            </label>
            <DateField
              value={editBirthDate}
              onChange={setEditBirthDate}
              label="الميلاد التقريبي"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الأم</label>
            <select
              value={editMotherId}
              onChange={(e) => setEditMotherId(e.target.value)}
              className="w-full min-h-[46px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              <option value="">بدون</option>
              {allAnimals
                .filter((a) => a.id !== bundle.animal.id && a.sex === 'female' && !a.deleted_at)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.ear_tag}
                  </option>
                ))}
            </select>
          </div>

          {editSource === 'purchase' && (
            <KeypadNumberField
              label="سعر الشراء"
              value={editPrice}
              onChange={setEditPrice}
              suffix="ج.م"
            />
          )}

          <div>
            <label className="block text-sm font-semibold text-[#2F3A32] mb-1">ملاحظات</label>
            <textarea
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
          </div>
        </div>
      </BottomSheetModal>

      {/* Delete Confirmation Bottom Sheet */}
      <BottomSheetModal
        isOpen={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title={`حذف ملف الرأس ${animal.ear_tag}`}
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#C81E1E] text-white text-base font-bold"
            >
              نعم، حذف
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className="min-h-[48px] px-5 rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] text-base font-bold text-[#141C16]"
            >
              إلغاء
            </button>
          </div>
        }
      >
        <p className="text-base font-medium text-[#141C16] leading-relaxed">
          هل أنت متأكد من حذف ملف الرأس <strong>{animal.ear_tag}</strong>؟ لا يمكن التراجع عن الحذف
          بعد تنفيذه (يُسمح بالحذف فقط إذا لم تكن هناك سجلات مرتبطة).
        </p>
      </BottomSheetModal>

      {/* TOP IMPORTANT ALERTS FIRST: 1. Treatment/Safety Period, 2. Pregnancy & Expected Birth Date, 3. Isolation */}
      {(activeWithdrawal || activeBreeding || activeIsolation) && (
        <div className="space-y-2.5">
          {activeWithdrawal && (
            <div className="rounded-2xl bg-[#FEF2F2] border border-[#C81E1E] p-3.5 sm:p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#C81E1E] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-base text-[#C81E1E]">
                  فترة الأمان — ممنوع البيع أو الذبح
                </div>
                <p className="text-sm font-medium text-[#141C16] mt-0.5">
                  العلاج: <strong>{activeWithdrawal.healthEvent.treatment}</strong> · تنتهي في{' '}
                  <strong>{formatArabicDate(activeWithdrawal.withdrawalUntil)}</strong> (متبقي{' '}
                  {formatNumber(activeWithdrawal.daysRemaining)} يوم).
                </p>
              </div>
            </div>
          )}

          {activeBreeding && (
            <div
              className={`rounded-2xl border p-3.5 sm:p-4 flex items-start gap-3 ${
                isBirthOverdue
                  ? 'bg-[#FEF2F2] border-[#C81E1E]'
                  : 'bg-[#FFF7ED] border-[#F97316]'
              }`}
            >
              <Baby
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  isBirthOverdue ? 'text-[#C81E1E]' : 'text-[#C2410C]'
                }`}
              />
              <div>
                <div
                  className={`font-bold text-base ${
                    isBirthOverdue ? 'text-[#C81E1E]' : 'text-[#C2410C]'
                  }`}
                >
                  {pregnancyStatusLabel(activeBreeding.pregnancy_status)}
                </div>
                <p className="text-sm font-medium text-[#141C16] mt-0.5">
                  ميعاد الولادة المتوقع:{' '}
                  <strong>{formatArabicDate(activeBreeding.expected_birth_date)}</strong>
                  {activeBreedingDays !== null && (
                    <span
                      className={`font-bold mr-2 ${
                        isBirthOverdue ? 'text-[#C81E1E]' : 'text-[#C2410C]'
                      }`}
                    >
                      (
                      {isBirthOverdue
                        ? `متأخرة ${formatNumber(Math.abs(activeBreedingDays))} يوم`
                        : `باقي ${formatNumber(activeBreedingDays)} يوم`}
                      )
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {activeIsolation && (
            <div className="rounded-2xl bg-[#FFF7ED] border border-[#F97316] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-5 h-5 text-[#C2410C] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-base text-[#C2410C]">
                    في العزل منذ {formatArabicDate(activeIsolation.entry_date)}
                  </div>
                  <div className="text-sm font-medium text-[#141C16] mt-0.5">
                    {activeIsolation.reason}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await farmRepo.exitIsolation(activeIsolation.id, getTodayIsoDate());
                  onDataChanged();
                }}
                className="min-h-[42px] px-4 py-1.5 rounded-xl bg-[#15693E] text-white text-sm font-bold"
              >
                إخراج من العزل الآن
              </button>
            </div>
          )}
        </div>
      )}

      {/* LATEST WEIGHT CARD IMMEDIATELY AFTER TOP ALERTS */}
      <section className="rounded-2xl bg-white border border-[#E2E6DF] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#F0F7F3] flex items-center justify-center text-[#15693E] shrink-0">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#2F3A32]">آخر وزن</div>
            {weightMetrics.latestWeightKg !== null ? (
              <div className="text-2xl font-extrabold text-[#141C16] tabular-nums mt-0.5">
                {formatNumber(weightMetrics.latestWeightKg)} كجم
              </div>
            ) : (
              <div className="text-base font-bold text-[#2F3A32] mt-0.5">لم يُسجل وزن بعد</div>
            )}
          </div>
        </div>

        {latestWeightRecord && (
          <div className="text-left sm:text-right">
            <div className="text-sm font-medium text-[#2F3A32]">
              بتاريخ {formatArabicDate(latestWeightRecord.measured_at)}
            </div>
            {weightChangeText && (
              <div
                className={`text-sm font-bold mt-0.5 ${
                  isWeightLoss
                    ? 'text-[#C81E1E]'
                    : isWeightFlat
                      ? 'text-[#C2410C]'
                      : 'text-[#15693E]'
                }`}
              >
                {weightChangeText}
              </div>
            )}
          </div>
        )}
      </section>

      {errorMsg && !modal && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-sm font-bold text-[#C81E1E]">
          {errorMsg}
        </div>
      )}

      {/* TWO PRIMARY BUTTONS: وزن & علاج + إجراءات أخرى */}
      {animal.status === 'present' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setModal('weight')}
              className="min-h-[50px] px-3 py-2 rounded-xl bg-[#15693E] text-white text-base font-bold flex items-center justify-center gap-2"
            >
              <Scale className="w-5 h-5" />
              <span>وزن</span>
            </button>

            <button
              type="button"
              onClick={() => setModal('health')}
              className="min-h-[50px] px-3 py-2 rounded-xl bg-[#15693E] text-white text-base font-bold flex items-center justify-center gap-2"
            >
              <HeartPulse className="w-5 h-5" />
              <span>علاج</span>
            </button>

            <button
              type="button"
              onClick={() => setOtherActionsOpen((prev) => !prev)}
              className="col-span-2 min-h-[48px] px-3 py-2 rounded-xl bg-white border border-[#E2E6DF] text-[#141C16] text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <span>إجراءات أخرى</span>
              {otherActionsOpen ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>
          </div>

          {otherActionsOpen && (
            <div className="rounded-2xl bg-white border border-[#E2E6DF] p-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => {
                  setOtherActionsOpen(false);
                  setModal('move');
                }}
                className="min-h-[46px] px-3 py-2 rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] text-sm font-bold text-[#141C16] flex items-center justify-center gap-1.5"
              >
                <ArrowLeftRight className="w-4 h-4 text-[#15693E]" />
                <span>نقل عنبر</span>
              </button>

              {!activeIsolation && (
                <button
                  type="button"
                  onClick={() => {
                    setOtherActionsOpen(false);
                    setModal('isolation');
                  }}
                  className="min-h-[46px] px-3 py-2 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] text-sm font-bold text-[#C2410C] flex items-center justify-center gap-1.5"
                >
                  <ShieldAlert className="w-4 h-4" />
                  <span>عزل</span>
                </button>
              )}

              {animal.sex === 'female' && (
                <button
                  type="button"
                  onClick={() => {
                    setOtherActionsOpen(false);
                    setModal('insemination');
                  }}
                  className="min-h-[46px] px-3 py-2 rounded-xl bg-[#F7F8F6] border border-[#E2E6DF] text-sm font-bold text-[#141C16] flex items-center justify-center gap-1.5"
                >
                  <Baby className="w-4 h-4 text-[#15693E]" />
                  <span>تلقيح</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setOtherActionsOpen(false);
                  setErrorMsg(null);
                  setModal('status');
                }}
                className={`min-h-[46px] px-3 py-2 rounded-xl border text-sm font-bold ${
                  activeWithdrawal
                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#C81E1E]'
                    : 'border-[#E2E6DF] bg-[#F7F8F6] text-[#141C16]'
                }`}
              >
                بيع / ذبح / نفوق
              </button>
            </div>
          )}
        </div>
      )}

      {/* Non-empty Data Sections ONLY */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {weights.length > 0 && (
          <section className="rounded-2xl bg-white border border-[#E2E6DF] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#141C16]">الأوزان</h3>
              {weightChangeText && (
                <span
                  className={`text-sm font-bold ${
                    isWeightLoss
                      ? 'text-[#C81E1E]'
                      : isWeightFlat
                        ? 'text-[#C2410C]'
                        : 'text-[#15693E]'
                  }`}
                >
                  {weightChangeText}
                </span>
              )}
            </div>
            <div className="divide-y divide-[#E2E6DF]">
              {weights.map((w) => (
                <div key={w.id} className="py-2 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-semibold text-[#141C16]">
                      {formatArabicDate(w.measured_at)}
                    </span>
                    {w.notes && <span className="text-sm text-[#2F3A32] mr-2">· {w.notes}</span>}
                  </div>
                  <span className="font-bold text-[#141C16] tabular-nums">
                    {formatNumber(w.weight_kg)} كجم
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {healthEvents.length > 0 && (
          <section className="rounded-2xl bg-white border border-[#E2E6DF] p-4 space-y-2.5">
            <h3 className="text-base font-bold text-[#141C16]">السجل الصحي وفترة الأمان</h3>
            <div className="divide-y divide-[#E2E6DF]">
              {healthEvents.map((ev) => (
                <div key={ev.id} className="py-2 space-y-1 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#141C16]">{ev.description}</span>
                    <span className="text-sm text-[#2F3A32]">{formatArabicDate(ev.event_date)}</span>
                  </div>
                  <div className="text-sm font-medium text-[#15693E]">العلاج: {ev.treatment}</div>
                  {ev.withdrawal_days > 0 && (
                    <div className="text-sm font-bold text-[#C81E1E]">
                      فترة الأمان: {formatNumber(ev.withdrawal_days)} يوم (حتى{' '}
                      {formatArabicDate(ev.withdrawal_until)})
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {hasGenealogyOrMoves && (
          <section className="rounded-2xl bg-white border border-[#E2E6DF] p-4 space-y-2.5">
            <h3 className="text-base font-bold text-[#141C16]">النسب والتنقلات والعزل</h3>
            {(mother || offspring.length > 0) && (
              <div className="text-sm space-y-1.5">
                {mother && (
                  <div>
                    <span className="text-[#2F3A32]">الأم: </span>
                    <button
                      type="button"
                      onClick={() => onOpenAnimal(mother.id)}
                      className="font-mono font-bold text-[#15693E] underline"
                    >
                      {mother.ear_tag}
                    </button>
                  </div>
                )}
                {offspring.length > 0 && (
                  <div>
                    <span className="text-[#2F3A32]">المواليد: </span>
                    {offspring.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onOpenAnimal(c.id)}
                        className="font-mono font-bold text-[#15693E] underline ml-2"
                      >
                        {c.ear_tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(moves.length > 0 || isolations.length > 0) && (
              <div className="pt-2 border-t border-[#E2E6DF] divide-y divide-[#E2E6DF] text-sm">
                {moves.map((m) => (
                  <div key={m.id} className="py-2 flex justify-between gap-2">
                    <span className="font-medium text-[#141C16]">
                      {m.from_barn_id ? `${barnMap.get(m.from_barn_id)} ← ` : 'دخول ← '}
                      {barnMap.get(m.to_barn_id)}
                    </span>
                    <span className="text-[#2F3A32]">{formatArabicDate(m.moved_at)}</span>
                  </div>
                ))}
                {isolations.map((iso) => (
                  <div key={iso.id} className="py-2 flex justify-between gap-2 text-[#C2410C] font-medium">
                    <span>عزل: {iso.reason}</span>
                    <span>
                      {formatArabicDate(iso.entry_date)} –{' '}
                      {iso.exit_date ? formatArabicDate(iso.exit_date) : 'مستمر'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {animal.sex === 'female' && breedings.length > 0 && (
          <section className="rounded-2xl bg-white border border-[#E2E6DF] p-4 space-y-2.5">
            <h3 className="text-base font-bold text-[#141C16]">سجل التناسل</h3>
            <div className="divide-y divide-[#E2E6DF] text-sm">
              {breedings.map((b) => (
                <div key={b.id} className="py-2 flex justify-between gap-2">
                  <span className="text-[#141C16]">
                    تلقيح {formatArabicDate(b.insemination_date)} · المتوقع{' '}
                    {formatArabicDate(b.expected_birth_date)}
                  </span>
                  <span
                    className={`font-bold ${
                      b.pregnancy_status === 'aborted'
                        ? 'text-[#C81E1E]'
                        : b.pregnancy_status === 'confirmed' || b.pregnancy_status === 'pending'
                          ? 'text-[#C2410C]'
                          : 'text-[#15693E]'
                    }`}
                  >
                    {pregnancyStatusLabel(b.pregnancy_status)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Merged Empty Sections in ONE single line */}
      {emptySectionNames.length > 0 && (
        <div className="rounded-xl bg-white border border-[#E2E6DF] px-4 py-2.5 text-sm text-[#2F3A32]">
          لا توجد سجلات بعد في: <span className="font-semibold">{emptySectionNames.join(' · ')}</span>
        </div>
      )}

      {/* Audit Logs hidden behind clickable link */}
      <div>
        <button
          type="button"
          onClick={() => setShowAuditLogs((prev) => !prev)}
          className="text-sm font-bold text-[#15693E] underline underline-offset-4 flex items-center gap-1.5"
        >
          <History className="w-4 h-4" />
          <span>
            {showAuditLogs
              ? 'إخفاء سجل التصحيحات'
              : `عرض سجل التصحيحات (${formatNumber(auditLogs.length)})`}
          </span>
        </button>

        {showAuditLogs && (
          <section className="mt-2.5 rounded-2xl bg-white border border-[#E2E6DF] p-4 space-y-2">
            {auditLogs.length === 0 ? (
              <p className="text-sm text-[#2F3A32]">لا توجد تعديلات مسجلة.</p>
            ) : (
              <div className="divide-y divide-[#E2E6DF] text-sm">
                {auditLogs.map((l) => (
                  <div key={l.id} className="py-2 space-y-0.5">
                    <div className="font-bold text-[#141C16]">
                      {l.field_name}: {l.old_value} ← {l.new_value}
                    </div>
                    <div className="text-sm text-[#2F3A32]">
                      {l.reason} · {formatDateTime(l.edited_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Small Quiet Footer: Entry/Exit & Purchase Price at Bottom of Page */}
      <footer className="pt-3 border-t border-[#E2E6DF] flex flex-wrap items-center gap-x-5 gap-y-1 text-xs font-medium text-[#2F3A32]">
        <span>تاريخ الدخول: {formatArabicDate(animal.entry_date)}</span>
        {animal.exit_date && <span>تاريخ الخروج: {formatArabicDate(animal.exit_date)}</span>}
        {animal.source === 'purchase' && profitability.purchasePrice > 0 && (
          <span className="tabular-nums">
            سعر الشراء: {formatMoney(profitability.purchasePrice, currency)}
          </span>
        )}
        {(animal.status === 'sold' || animal.status === 'slaughtered') &&
          profitability.salePrice > 0 && (
            <span className="tabular-nums text-[#15693E] font-bold">
              سعر البيع: {formatMoney(profitability.salePrice, currency)}
            </span>
          )}
      </footer>

      {/* Action Bottom Sheet Modal */}
      <BottomSheetModal
        isOpen={Boolean(modal)}
        onClose={closeModal}
        maxWidthClass="sm:max-w-md"
        title={
          modal === 'weight'
            ? 'تسجيل وزن جديد'
            : modal === 'health'
              ? 'إضافة علاج وفترة الأمان'
              : modal === 'move'
                ? 'نقل لعنبر آخر'
                : modal === 'status'
                  ? 'تسجيل بيع / ذبح / نفوق'
                  : modal === 'insemination'
                    ? 'تسجيل تلقيح'
                    : modal === 'isolation'
                      ? 'إدخال للعزل'
                      : ''
        }
        footer={
          modal ? (
            <button
              type="submit"
              form={`animal-modal-${modal}`}
              className={`w-full min-h-[50px] rounded-xl text-white text-base font-bold ${
                modal === 'isolation'
                  ? 'bg-[#C2410C]'
                  : modal === 'status' && newStatus === 'dead'
                    ? 'bg-[#C81E1E]'
                    : 'bg-[#15693E]'
              }`}
            >
              {modal === 'weight' && 'حفظ الوزن'}
              {modal === 'health' && 'حفظ السجل الصحي'}
              {modal === 'move' && 'تأكيد النقل'}
              {modal === 'isolation' && 'إدخال للعزل'}
              {modal === 'status' && 'تأكيد وحفظ الحالة'}
              {modal === 'insemination' && 'تسجيل التلقيح'}
            </button>
          ) : undefined
        }
      >
        {errorMsg && (
          <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm font-bold text-[#C81E1E]">
            {errorMsg}
          </div>
        )}

        {modal === 'weight' && (
          <form id="animal-modal-weight" onSubmit={handleAddWeight} className="space-y-3">
            <KeypadNumberField label="الوزن (كجم)" suffix="كجم" value={weightKg} onChange={setWeightKg} />
            <DateField value={weightDate} onChange={setWeightDate} size="md" />
            <input
              type="text"
              placeholder="ملاحظة"
              value={weightNotes}
              onChange={(e) => setWeightNotes(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
          </form>
        )}

        {modal === 'health' && (
          <form id="animal-modal-health" onSubmit={handleAddHealth} className="space-y-3">
            <DateField value={healthDate} onChange={setHealthDate} size="md" />
            <input
              required
              type="text"
              placeholder="وصف الحالة *"
              value={healthDesc}
              onChange={(e) => setHealthDesc(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
            <input
              required
              type="text"
              placeholder="العلاج / الدواء *"
              value={healthTreatment}
              onChange={(e) => setHealthTreatment(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
            <div>
              <KeypadNumberField label="فترة الأمان (أيام)" value={withdrawalDays} onChange={setWithdrawalDays} />
            </div>
            <input
              type="text"
              placeholder="ملاحظات"
              value={healthNotes}
              onChange={(e) => setHealthNotes(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
          </form>
        )}

        {modal === 'move' && (
          <form id="animal-modal-move" onSubmit={handleMoveBarn} className="space-y-3">
            <select
              required
              value={moveBarnId}
              onChange={(e) => setMoveBarnId(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              {barns
                .filter((b) => b.id !== animal.barn_id)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </select>
            <DateField value={moveDate} onChange={setMoveDate} size="md" />
            <input
              type="text"
              placeholder="ملاحظة"
              value={moveNotes}
              onChange={(e) => setMoveNotes(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
          </form>
        )}

        {modal === 'isolation' && (
          <form id="animal-modal-isolation" onSubmit={handleEnterIsolation} className="space-y-3">
            <DateField value={isoDate} onChange={setIsoDate} size="md" />
            <input
              required
              type="text"
              placeholder="سبب العزل *"
              value={isoReason}
              onChange={(e) => setIsoReason(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
          </form>
        )}

        {modal === 'status' && (
          <form id="animal-modal-status" onSubmit={handleUpdateStatus} className="space-y-3">
            {activeWithdrawal && (newStatus === 'sold' || newStatus === 'slaughtered') && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#C81E1E] p-3 text-sm font-bold text-[#C81E1E]">
                تنبيه: هذه الرأس في فترة الأمان حتى{' '}
                {formatArabicDate(activeWithdrawal.withdrawalUntil)} ولن يُسمح بإتمام البيع أو
                الذبح قبل انتهائها.
              </div>
            )}
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as AnimalStatus)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            >
              <option value="sold">مباعة</option>
              <option value="slaughtered">مذبوحة</option>
              <option value="dead">نافقة (خسارة)</option>
            </select>
            <DateField value={exitDate} onChange={setExitDate} size="md" />
            {(newStatus === 'sold' || newStatus === 'slaughtered') && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPricingMode('per_kg')}
                    className={`min-h-[46px] rounded-xl text-sm font-bold border ${
                      pricingMode === 'per_kg'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] text-[#141C16]'
                    }`}
                  >
                    البيع بالكيلو
                  </button>
                  <button
                    type="button"
                    onClick={() => setPricingMode('per_head')}
                    className={`min-h-[46px] rounded-xl text-sm font-bold border ${
                      pricingMode === 'per_head'
                        ? 'bg-[#15693E] text-white border-[#15693E]'
                        : 'bg-[#F7F8F6] text-[#141C16]'
                    }`}
                  >
                    البيع بالرأس
                  </button>
                </div>
                {pricingMode === 'per_kg' ? (
                  <div className="grid grid-cols-2 gap-3">
                    <KeypadNumberField label="الوزن كجم" suffix="كجم" value={saleWeightKg} onChange={setSaleWeightKg} />
                    <KeypadNumberField label="سعر الكيلو" suffix="ج.م" value={pricePerKg} onChange={setPricePerKg} />
                  </div>
                ) : (
                  <KeypadNumberField label="سعر الرأس" suffix="ج.م" value={salePrice} onChange={setSalePrice} />
                )}
                <div className="text-sm font-bold text-[#15693E] tabular-nums">
                  إجمالي البيع المحسوب: {formatMoney(computedSalePreview, currency)}
                </div>
              </>
            )}
          </form>
        )}

        {modal === 'insemination' && (
          <form
            id="animal-modal-insemination"
            onSubmit={async (e) => {
              e.preventDefault();
              const { undo } = await farmRepo.runWithUndo(
                `تم تسجيل تلقيح الرأس ${animal.ear_tag}`,
                () =>
                  farmRepo.recordInsemination({
                    animal_id: animal.id,
                    insemination_date: insemDate,
                    sire_info: sireInfo,
                  }),
              );
              closeModal();
              notifySaved(undo);
            }}
            className="space-y-3"
          >
            <DateField value={insemDate} onChange={setInsemDate} size="md" />
            <input
              type="text"
              placeholder="بيانات الطلوقة"
              value={sireInfo}
              onChange={(e) => setSireInfo(e.target.value)}
              className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
            />
          </form>
        )}
      </BottomSheetModal>
    </div>
  );
};
