import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Baby,
  Edit3,
  HeartPulse,
  History,
  Scale,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { farmRepo, type AnimalProfileBundle, type UndoToken } from '../data/repository';
import { computeSalePrice, getTodayIsoDate } from '../domain/calculations';
import type {
  AnimalStatus,
  Barn,
  FarmSettings,
  SalePricingMode,
} from '../domain/types';
import {
  formatArabicDate,
  formatDateTime,
  formatMoney,
  formatNumber,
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
  const [settings, setSettings] = useState<FarmSettings | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Forms
  const [weightKg, setWeightKg] = useState('');
  const [weightDate, setWeightDate] = useState(getTodayIsoDate());
  const [weightNotes, setWeightNotes] = useState('');

  const [healthDate, setHealthDate] = useState(getTodayIsoDate());
  const [healthDesc, setHealthDesc] = useState('');
  const [healthTreatment, setHealthTreatment] = useState('');
  const [withdrawalDays, setWithdrawalDays] = useState('0');
  const [healthCost, setHealthCost] = useState('');
  const [healthNotes, setHealthNotes] = useState('');

  const [moveBarnId, setMoveBarnId] = useState('');
  const [moveDate, setMoveDate] = useState(getTodayIsoDate());
  const [moveNotes, setMoveNotes] = useState('');

  // Status / Sale (per head or per kg + withdrawal check)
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

  useEffect(() => {
    let active = true;
    Promise.all([
      farmRepo.getAnimalProfile(animalId),
      farmRepo.getBarns(),
      farmRepo.getSettings(),
    ])
      .then(([prof, b, s]) => {
        if (!active) return;
        setBundle(prof);
        setBarns(b);
        setSettings(s);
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
          <div className="rounded-xl bg-[#FEF2F2] p-4 text-sm text-[#C81E1E]">{errorMsg}</div>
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
      `تم تسجيل وزن ${animal.ear_tag} (${weightKg} كجم)`,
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

  const computedSalePreview = computeSalePrice(
    pricingMode,
    Number(salePrice) || 0,
    Number(saleWeightKg) || 0,
    Number(pricePerKg) || 0,
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white border border-[#E2E6DF]"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-bold font-mono text-[#141C16]">{animal.ear_tag}</h2>
              <span className="text-[#526056]">·</span>
              <span className="text-lg font-bold text-[#141C16]">
                {speciesSingleLabel(animal.species)} ({sexLabel(animal.sex)})
              </span>
            </div>
            <div className="mt-1 text-sm text-[#526056] flex flex-wrap items-center gap-2">
              <span>{barn?.name ?? '—'}</span>
              <span>·</span>
              <span>{purposeLabel(animal.purpose)}</span>
              <span>·</span>
              <span>{sourceLabel(animal.source)}</span>
              <span>·</span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-xs font-bold ${
                  activeIsolation && animal.status === 'present'
                    ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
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
                      ? 'bg-[#B45309]'
                      : animal.status === 'present'
                        ? 'bg-[#15693E]'
                        : animal.status === 'dead'
                          ? 'bg-[#C81E1E]'
                          : 'bg-[#526056]'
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

        <button
          type="button"
          onClick={async () => {
            setErrorMsg(null);
            try {
              await farmRepo.deleteAnimalIfNoRecords(animal.id);
              onDataChanged();
              onBack();
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'تعذر الحذف');
            }
          }}
          className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E6DF] bg-white text-xs font-semibold text-[#C81E1E] flex items-center gap-1.5"
        >
          <Trash2 className="w-4 h-4" />
          <span>حذف</span>
        </button>
      </div>

      {/* Drug Withdrawal Period Banner */}
      {activeWithdrawal && (
        <div className="rounded-2xl bg-[#FEF2F2] border border-[#C81E1E] p-4 flex items-start gap-3">
          <AlertTriangle className="w-6 h-6 text-[#C81E1E] shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-base text-[#C81E1E]">
              تحذير فترة سحب الدواء — ممنوع البيع أو الذبح!
            </div>
            <p className="text-sm text-[#141C16] mt-0.5">
              الدواء: <strong>{activeWithdrawal.healthEvent.treatment}</strong> · ينتهي السحب في{' '}
              <strong>{formatArabicDate(activeWithdrawal.withdrawalUntil)}</strong> (متبقي{' '}
              {formatNumber(activeWithdrawal.daysRemaining)} يوم).
            </p>
          </div>
        </div>
      )}

      {/* Active Isolation Banner */}
      {activeIsolation && (
        <div className="rounded-2xl bg-[#FFFBEB] border border-[#F59E0B] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-[#B45309]" />
            <div>
              <div className="font-bold text-sm text-[#92400E]">
                الرأس في العزل منذ {formatArabicDate(activeIsolation.entry_date)}
              </div>
              <div className="text-xs text-[#141C16]">{activeIsolation.reason}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={async () => {
              await farmRepo.exitIsolation(activeIsolation.id, getTodayIsoDate());
              onDataChanged();
            }}
            className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#15693E] text-white text-xs font-bold"
          >
            إخراج من العزل الآن
          </button>
        </div>
      )}

      {errorMsg && !modal && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4 text-sm font-medium text-[#C81E1E]">
          {errorMsg}
        </div>
      )}

      {/* Quick Actions */}
      {animal.status === 'present' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={() => setModal('weight')}
            className="min-h-[48px] px-3 py-2 rounded-xl bg-[#15693E] text-white text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <Scale className="w-4 h-4" />
            <span>وزن</span>
          </button>
          <button
            type="button"
            onClick={() => setModal('health')}
            className="min-h-[48px] px-3 py-2 rounded-xl bg-white border border-[#E2E6DF] text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <HeartPulse className="w-4 h-4 text-[#C81E1E]" />
            <span>علاج وسحب</span>
          </button>
          <button
            type="button"
            onClick={() => setModal('move')}
            className="min-h-[48px] px-3 py-2 rounded-xl bg-white border border-[#E2E6DF] text-sm font-semibold flex items-center justify-center gap-1.5"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#15693E]" />
            <span>نقل عنبر</span>
          </button>
          {!activeIsolation && (
            <button
              type="button"
              onClick={() => setModal('isolation')}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-white border border-[#E2E6DF] text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <ShieldAlert className="w-4 h-4 text-[#B45309]" />
              <span>عزل</span>
            </button>
          )}
          {animal.sex === 'female' && (
            <button
              type="button"
              onClick={() => setModal('insemination')}
              className="min-h-[48px] px-3 py-2 rounded-xl bg-white border border-[#E2E6DF] text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <Baby className="w-4 h-4 text-[#15693E]" />
              <span>تلقيح</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setModal('status');
            }}
            className={`min-h-[48px] px-3 py-2 rounded-xl border text-sm font-semibold ${
              activeWithdrawal
                ? 'border-[#FECACA] bg-[#FEF2F2] text-[#C81E1E]'
                : 'border-[#E2E6DF] bg-white text-[#141C16]'
            }`}
          >
            بيع / ذبح / نفوق
          </button>
        </div>
      )}

      {/* Direct Purchase / Sale Summary (Costs & Profits Hidden) */}
      {(profitability.purchasePrice > 0 ||
        animal.status === 'sold' ||
        animal.status === 'slaughtered') && (
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            {animal.source === 'purchase' && (
              <div>
                <div className="text-xs text-[#526056]">سعر الشراء</div>
                <div className="font-bold text-lg text-[#141C16] tabular-nums mt-0.5">
                  {formatMoney(profitability.purchasePrice, currency)}
                </div>
              </div>
            )}
            {(animal.status === 'sold' || animal.status === 'slaughtered') && (
              <div>
                <div className="text-xs text-[#526056]">سعر البيع</div>
                <div className="font-bold text-lg text-[#15693E] tabular-nums mt-0.5">
                  {formatMoney(profitability.salePrice, currency)}
                </div>
              </div>
            )}
            <div>
              <div className="text-xs text-[#526056]">تاريخ الدخول</div>
              <div className="font-semibold text-[#141C16] mt-0.5">
                {formatArabicDate(animal.entry_date)}
              </div>
            </div>
            {animal.exit_date && (
              <div>
                <div className="text-xs text-[#526056]">تاريخ الخروج</div>
                <div className="font-semibold text-[#141C16] mt-0.5">
                  {formatArabicDate(animal.exit_date)}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Weights & Health */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[#141C16]">الأوزان ومعدل التحويل</h3>
            {weightMetrics.avgDailyGainKg !== null && (
              <span className="text-xs font-bold text-[#15693E] tabular-nums">
                +{formatNumber(weightMetrics.totalGainKg ?? 0)} كجم ·{' '}
                {formatNumber(weightMetrics.avgDailyGainKg, 3)} كجم/يوم
              </span>
            )}
          </div>
          {weights.length === 0 ? (
            <p className="text-sm text-[#526056]">لا توجد أوزان مسجلة.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {weights.map((w) => (
                <div key={w.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-medium">{formatArabicDate(w.measured_at)}</span>
                    {w.notes && <span className="text-xs text-[#526056] mr-2">· {w.notes}</span>}
                  </div>
                  <span className="font-mono font-bold tabular-nums">
                    {formatNumber(w.weight_kg)} كجم
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <h3 className="text-base font-bold text-[#141C16]">السجل الصحي وفترة السحب</h3>
          {healthEvents.length === 0 ? (
            <p className="text-sm text-[#526056]">لا توجد علاجات مسجلة.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF]">
              {healthEvents.map((ev) => (
                <div key={ev.id} className="py-2.5 space-y-1 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{ev.description}</span>
                    <span className="text-xs text-[#526056]">{formatArabicDate(ev.event_date)}</span>
                  </div>
                  <div className="text-xs text-[#15693E]">العلاج: {ev.treatment}</div>
                  {ev.withdrawal_days > 0 && (
                    <div className="text-xs font-semibold text-[#C81E1E]">
                      فترة سحب: {ev.withdrawal_days} يوم (حتى {formatArabicDate(ev.withdrawal_until)})
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Genealogy, Moves, Isolations, Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <h3 className="text-base font-bold text-[#141C16]">النسب والتنقلات والعزل</h3>
          <div className="text-sm space-y-1.5">
            <div>
              الأم:{' '}
              {mother ? (
                <button
                  type="button"
                  onClick={() => onOpenAnimal(mother.id)}
                  className="font-mono font-bold text-[#15693E] underline"
                >
                  {mother.ear_tag}
                </button>
              ) : (
                'غير مسجلة'
              )}
            </div>
            {offspring.length > 0 && (
              <div>
                المواليد:{' '}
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
          <div className="pt-2 border-t border-[#E2E6DF] divide-y divide-[#E2E6DF] text-xs">
            {moves.map((m) => (
              <div key={m.id} className="py-2 flex justify-between">
                <span>
                  {m.from_barn_id ? `${barnMap.get(m.from_barn_id)} ← ` : 'دخول ← '}
                  {barnMap.get(m.to_barn_id)}
                </span>
                <span className="text-[#526056]">{formatArabicDate(m.moved_at)}</span>
              </div>
            ))}
            {isolations.map((iso) => (
              <div key={iso.id} className="py-2 flex justify-between text-[#92400E]">
                <span>عزل: {iso.reason}</span>
                <span>
                  {formatArabicDate(iso.entry_date)} – {iso.exit_date ? formatArabicDate(iso.exit_date) : 'مستمر'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#526056]" />
            <h3 className="text-base font-bold text-[#141C16]">سجل تصحيحات هذه الرأس</h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-sm text-[#526056]">لا توجد تعديلات مسجلة.</p>
          ) : (
            <div className="divide-y divide-[#E2E6DF] text-xs">
              {auditLogs.map((l) => (
                <div key={l.id} className="py-2 space-y-0.5">
                  <div className="font-bold text-[#141C16]">
                    {l.field_name}: {l.old_value} ← {l.new_value}
                  </div>
                  <div className="text-[#526056]">
                    {l.reason} · {formatDateTime(l.edited_at)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Breeding History if female */}
      {animal.sex === 'female' && breedings.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-2">
          <h3 className="text-base font-bold text-[#141C16]">سجل التناسل</h3>
          <div className="divide-y divide-[#E2E6DF] text-sm">
            {breedings.map((b) => (
              <div key={b.id} className="py-2 flex justify-between">
                <span>
                  تلقيح {formatArabicDate(b.insemination_date)} · المتوقع {formatArabicDate(b.expected_birth_date)}
                </span>
                <span className="font-bold text-[#15693E]">
                  {pregnancyStatusLabel(b.pregnancy_status)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Modals */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">
                {modal === 'weight' && 'تسجيل وزن جديد'}
                {modal === 'health' && 'إضافة علاج وفترة سحب الدواء'}
                {modal === 'move' && 'نقل لعنبر آخر'}
                {modal === 'status' && 'تسجيل بيع / ذبح / نفوق'}
                {modal === 'insemination' && 'تسجيل تلقيح'}
                {modal === 'isolation' && 'إدخال للعزل'}
              </h3>
              <button type="button" onClick={closeModal} className="min-h-[44px] min-w-[44px] flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm text-[#C81E1E]">{errorMsg}</div>
            )}

            {modal === 'weight' && (
              <form onSubmit={handleAddWeight} className="space-y-3">
                <input required type="number" step="0.1" placeholder="الوزن (كجم) *" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums" />
                <input type="date" value={weightDate} onChange={(e) => setWeightDate(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <input type="text" placeholder="ملاحظة" value={weightNotes} onChange={(e) => setWeightNotes(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold">حفظ الوزن</button>
              </form>
            )}

            {modal === 'health' && (
              <form onSubmit={handleAddHealth} className="space-y-3">
                <input type="date" value={healthDate} onChange={(e) => setHealthDate(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <input required type="text" placeholder="وصف الحالة *" value={healthDesc} onChange={(e) => setHealthDesc(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <input required type="text" placeholder="العلاج / الدواء *" value={healthTreatment} onChange={(e) => setHealthTreatment(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">فترة سحب الدواء (أيام)</label>
                  <input type="number" min="0" value={withdrawalDays} onChange={(e) => setWithdrawalDays(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm tabular-nums" />
                </div>
                <input type="text" placeholder="ملاحظات" value={healthNotes} onChange={(e) => setHealthNotes(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold">حفظ السجل الصحي</button>
              </form>
            )}

            {modal === 'move' && (
              <form onSubmit={handleMoveBarn} className="space-y-3">
                <select required value={moveBarnId} onChange={(e) => setMoveBarnId(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm">
                  {barns.filter((b) => b.id !== animal.barn_id).map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <input type="text" placeholder="ملاحظة" value={moveNotes} onChange={(e) => setMoveNotes(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold">تأكيد النقل</button>
              </form>
            )}

            {modal === 'isolation' && (
              <form onSubmit={handleEnterIsolation} className="space-y-3">
                <input type="date" value={isoDate} onChange={(e) => setIsoDate(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <input required type="text" placeholder="سبب العزل *" value={isoReason} onChange={(e) => setIsoReason(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#B45309] text-white font-bold">إدخال للعزل</button>
              </form>
            )}

            {modal === 'status' && (
              <form onSubmit={handleUpdateStatus} className="space-y-3">
                {activeWithdrawal && (newStatus === 'sold' || newStatus === 'slaughtered') && (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#C81E1E] p-3 text-xs font-bold text-[#C81E1E]">
                    تنبيه: هذه الرأس في فترة سحب الدواء حتى {formatArabicDate(activeWithdrawal.withdrawalUntil)} ولن يُسمح بإتمام البيع أو الذبح قبل انتهائها.
                  </div>
                )}
                <select value={newStatus} onChange={(e) => setNewStatus(e.target.value as AnimalStatus)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm">
                  <option value="sold">مباعة</option>
                  <option value="slaughtered">مذبوحة</option>
                  <option value="dead">نافقة (خسارة)</option>
                </select>
                <input type="date" value={exitDate} onChange={(e) => setExitDate(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                {(newStatus === 'sold' || newStatus === 'slaughtered') && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setPricingMode('per_kg')} className={`min-h-[42px] rounded-xl text-xs font-bold border ${pricingMode === 'per_kg' ? 'bg-[#15693E] text-white border-[#15693E]' : 'bg-[#F7F8F6]'}`}>
                        البيع بالكيلو
                      </button>
                      <button type="button" onClick={() => setPricingMode('per_head')} className={`min-h-[42px] rounded-xl text-xs font-bold border ${pricingMode === 'per_head' ? 'bg-[#15693E] text-white border-[#15693E]' : 'bg-[#F7F8F6]'}`}>
                        البيع بالرأس
                      </button>
                    </div>
                    {pricingMode === 'per_kg' ? (
                      <div className="grid grid-cols-2 gap-3">
                        <input required type="number" step="0.1" placeholder="الوزن كجم *" value={saleWeightKg} onChange={(e) => setSaleWeightKg(e.target.value)} className="min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm tabular-nums" />
                        <input required type="number" step="0.5" placeholder="سعر الكيلو *" value={pricePerKg} onChange={(e) => setPricePerKg(e.target.value)} className="min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm tabular-nums" />
                      </div>
                    ) : (
                      <input required type="number" placeholder="سعر الرأس *" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums" />
                    )}
                    <div className="text-xs font-bold text-[#15693E] tabular-nums">
                      إجمالي البيع المحسوب: {formatMoney(computedSalePreview, currency)}
                    </div>
                  </>
                )}
                <button type="submit" className={`w-full min-h-[48px] rounded-xl text-white font-bold ${newStatus === 'dead' ? 'bg-[#C81E1E]' : 'bg-[#15693E]'}`}>
                  تأكيد وحفظ الحالة
                </button>
              </form>
            )}

            {modal === 'insemination' && (
              <form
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
                <input type="date" value={insemDate} onChange={(e) => setInsemDate(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <input type="text" placeholder="بيانات الطلوقة" value={sireInfo} onChange={(e) => setSireInfo(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm" />
                <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold">تسجيل التلقيح</button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
