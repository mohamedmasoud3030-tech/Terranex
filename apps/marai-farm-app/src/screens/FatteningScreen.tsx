import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Plus, ShoppingCart, X } from 'lucide-react';
import { farmRepo } from '../data/repository';
import { distributeBatchPurchasePrice, getTodayIsoDate } from '../domain/calculations';
import type {
  Animal,
  AnimalSex,
  Barn,
  FarmSettings,
  FatteningCycleMetrics,
  PaymentMode,
  Species,
  Trader,
} from '../domain/types';
import {
  formatDateNumeric, formatArabicDate, formatMoney, formatNumber, speciesSingleLabel } from '../utils/formatters';

interface FatteningScreenProps {
  refreshTick: number;
  onOpenAnimal: (animalId: string) => void;
  onDataChanged: () => void;
}

export const FatteningScreen: React.FC<FatteningScreenProps> = ({
  refreshTick,
  onOpenAnimal,
  onDataChanged,
}) => {
  const [cycles, setCycles] = useState<FatteningCycleMetrics[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [traders, setTraders] = useState<Trader[]>([]);
  const [settings, setSettings] = useState<FarmSettings | null>(null);
  const [selectedCycleId, setSelectedCycleId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modals
  const [showNewCycle, setShowNewCycle] = useState(false);
  const [showBatchBuy, setShowBatchBuy] = useState(false);

  // New Cycle form
  const [cycleName, setCycleName] = useState('');
  const [cycleBarnId, setCycleBarnId] = useState('');
  const [cycleSpecies, setCycleSpecies] = useState<Species>('cow');
  const [cycleDate, setCycleDate] = useState(getTodayIsoDate());

  // Batch Buy form
  const [batchCycleId, setBatchCycleId] = useState('');
  const [batchTraderId, setBatchTraderId] = useState('');
  const [batchTotalPrice, setBatchTotalPrice] = useState('');
  const [batchDistMode, setBatchDistMode] = useState<'by_weight' | 'equal'>('by_weight');
  const [batchPayMode, setBatchPayMode] = useState<PaymentMode>('cash');
  const [batchPaid, setBatchPaid] = useState('');
  const [batchDate, setBatchDate] = useState(getTodayIsoDate());
  const [batchHeads, setBatchHeads] = useState<
    Array<{ ear_tag: string; sex: AnimalSex; entry_weight_kg: string }>
  >([
    { ear_tag: '', sex: 'male', entry_weight_kg: '' },
    { ear_tag: '', sex: 'male', entry_weight_kg: '' },
  ]);

  useEffect(() => {
    let active = true;
    Promise.all([
      farmRepo.getFatteningCycleMetrics(),
      farmRepo.getAnimals(),
      farmRepo.getBarns(),
      farmRepo.getTraders(),
      farmRepo.getSettings(),
    ]).then(([cyc, a, b, t, s]) => {
      if (!active) return;
      setCycles(cyc);
      setAnimals(a);
      setBarns(b);
      setTraders(t);
      setSettings(s);
      if (b.length > 0 && !cycleBarnId) setCycleBarnId(b[0].id);
      const openCycles = cyc.filter((c) => c.cycle.status === 'open');
      if (openCycles.length > 0 && !batchCycleId) setBatchCycleId(openCycles[0].cycle.id);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const currency = settings?.currency ?? 'ج.م';

  const handleCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await farmRepo.createFatteningCycle({
        name: cycleName,
        barn_id: cycleBarnId,
        species: cycleSpecies,
        start_date: cycleDate,
      });
      setCycleName('');
      setShowNewCycle(false);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إنشاء الدورة');
    }
  };

  const handleCloseCycle = async (cycleId: string) => {
    setErrorMsg(null);
    try {
      await farmRepo.closeFatteningCycle(cycleId, getTodayIsoDate());
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إقفال الدورة');
    }
  };

  const handleBatchBuy = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cycleObj = cycles.find((c) => c.cycle.id === batchCycleId)?.cycle;
    if (!cycleObj) return;

    try {
      await farmRepo.addAnimalBatch({
        trader_id: batchTraderId || null,
        barn_id: cycleObj.barn_id,
        fattening_cycle_id: cycleObj.id,
        species: cycleObj.species,
        purpose: 'fattening',
        entry_date: batchDate,
        total_price: Number(batchTotalPrice),
        distribution_mode: batchDistMode,
        payment_mode: batchPayMode,
        paid_amount: batchPayMode === 'cash' ? Number(batchTotalPrice) : Number(batchPaid) || 0,
        heads: batchHeads.map((h) => ({
          ear_tag: h.ear_tag,
          sex: h.sex,
          entry_weight_kg: h.entry_weight_kg ? Number(h.entry_weight_kg) : null,
        })),
      });
      setBatchTotalPrice('');
      setBatchPaid('');
      setBatchHeads([
        { ear_tag: '', sex: 'male', entry_weight_kg: '' },
        { ear_tag: '', sex: 'male', entry_weight_kg: '' },
      ]);
      setShowBatchBuy(false);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة');
    }
  };

  const previewDistributed = distributeBatchPurchasePrice(
    Number(batchTotalPrice) || 0,
    batchHeads.map((h) => ({ entry_weight_kg: h.entry_weight_kg ? Number(h.entry_weight_kg) : null })),
    batchDistMode,
  );

  const selectedMetrics = cycles.find((c) => c.cycle.id === selectedCycleId) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">التسمين والدورات</h2>
          <p className="text-sm text-[#526056] mt-0.5">
            متابعة مجموعات التسمين، شراء الدفعات، تكلفة كيلو الزيادة، وربح الدورة
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setShowBatchBuy(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15693E] text-white text-sm font-semibold hover:bg-[#115532] flex items-center gap-2 whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>شراء دفعة عجول</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setShowNewCycle(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E6DF] bg-white text-sm font-semibold text-[#141C16] flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#15693E]" />
            <span>دورة جديدة</span>
          </button>
        </div>
      </div>

      {errorMsg && !showBatchBuy && !showNewCycle && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-sm text-[#C81E1E] font-medium">
          {errorMsg}
        </div>
      )}

      {/* Cycles Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {cycles.map((m) => {
          const isOpen = m.cycle.status === 'open';
          const barnName = barns.find((b) => b.id === m.cycle.barn_id)?.name ?? '';
          return (
            <div
              key={m.cycle.id}
              className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-[#141C16]">{m.cycle.name}</h3>
                  <div className="text-xs text-[#526056] mt-1">
                    {barnName} · {speciesSingleLabel(m.cycle.species)} · بداية {formatArabicDate(m.cycle.start_date)}
                  </div>
                </div>
                <span
                  className={`text-xs font-bold flex items-center gap-1 ${
                    isOpen ? 'text-[#15693E]' : 'text-[#526056]'
                  }`}
                >
                  {isOpen ? <CheckCircle2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  <span>{isOpen ? 'دورة مفتوحة' : 'مقفولة'}</span>
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[#E2E6DF] text-sm">
                <div>
                  <div className="text-xs text-[#526056]">الرؤوس</div>
                  <div className="font-bold text-[#141C16] tabular-nums mt-0.5">
                    {formatNumber(m.presentCount)} موجودة / {formatNumber(m.animalCount)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#526056]">إجمالي الزيادة</div>
                  <div className="font-bold text-[#15693E] tabular-nums mt-0.5">
                    {formatNumber(m.totalWeightGainKg)} كجم
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#526056]">تكلفة كيلو الزيادة</div>
                  <div className="font-bold text-[#141C16] tabular-nums mt-0.5">
                    {m.costPerKgGain !== null ? formatMoney(m.costPerKgGain, currency) : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#526056]">
                    {isOpen ? 'صافي موقف الدورة' : 'ربح الدورة'}
                  </div>
                  <div
                    className={`font-bold tabular-nums mt-0.5 ${
                      m.netProfit >= 0 ? 'text-[#15693E]' : 'text-[#C81E1E]'
                    }`}
                  >
                    {formatMoney(m.netProfit, currency)}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E6DF] flex flex-wrap items-center justify-between gap-2 text-xs text-[#526056]">
                <span>
                  الشراء: {formatMoney(m.totalPurchaseCost, currency)} · العلف: {formatMoney(m.totalFeedCost, currency)} · التشغيل: {formatMoney(m.totalOperatingCost, currency)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCycleId(selectedCycleId === m.cycle.id ? null : m.cycle.id)
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F7F8F6] text-xs font-semibold text-[#141C16]"
                  >
                    {selectedCycleId === m.cycle.id ? 'إخفاء الرؤوس' : 'عرض الرؤوس'}
                  </button>
                  {isOpen && m.presentCount === 0 && (
                    <button
                      type="button"
                      onClick={() => handleCloseCycle(m.cycle.id)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#15693E] text-white text-xs font-semibold"
                    >
                      إقفال الدورة
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Cycle Animals List */}
      {selectedMetrics && (
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-3">
          <h3 className="text-base font-bold text-[#141C16]">
            رؤوس {selectedMetrics.cycle.name}
          </h3>
          <div className="divide-y divide-[#E2E6DF]">
            {animals
              .filter((a) => a.fattening_cycle_id === selectedMetrics.cycle.id)
              .map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onOpenAnimal(a.id)}
                  className="w-full min-h-[52px] py-2.5 px-2 flex items-center justify-between text-right hover:bg-[#F7F8F6] rounded-lg"
                >
                  <div>
                    <span className="font-mono font-bold text-base text-[#141C16]">{a.ear_tag}</span>
                    <span className="text-xs text-[#526056] mr-2">
                      · دخول {formatArabicDate(a.entry_date)} · {a.status === 'present' ? 'موجودة' : a.status === 'sold' ? 'مباعة' : 'نافقة'}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-[#15693E]">الملف والأوزان</span>
                </button>
              ))}
          </div>
        </section>
      )}

      {/* New Cycle Modal */}
      {showNewCycle && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleCreateCycle}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">فتح دورة تسمين جديدة</h3>
              <button
                type="button"
                onClick={() => setShowNewCycle(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">اسم الدورة *</label>
              <input
                required
                type="text"
                value={cycleName}
                onChange={(e) => setCycleName(e.target.value)}
                placeholder="مثال: دورة تسمين الربيع 2027"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">العنبر</label>
                <select
                  value={cycleBarnId}
                  onChange={(e) => setCycleBarnId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  {barns.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">النوع</label>
                <select
                  value={cycleSpecies}
                  onChange={(e) => setCycleSpecies(e.target.value as Species)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  <option value="cow">أبقار</option>
                  <option value="buffalo">جاموس</option>
                  <option value="sheep">أغنام</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">تاريخ البداية</label>
              <input
                type="date"
                value={cycleDate}
                onChange={(e) => setCycleDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              />
              <span className="mt-1 block text-xs font-semibold text-[#526056]">{formatDateNumeric(cycleDate)}</span>
            </div>
            <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold">
              بدء الدورة
            </button>
          </form>
        </div>
      )}

      {/* Batch Purchase Modal */}
      {showBatchBuy && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleBatchBuy}
            className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">شراء دفعة بسعر إجمالي</h3>
              <button
                type="button"
                onClick={() => setShowBatchBuy(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm text-[#C81E1E]">{errorMsg}</div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">دورة التسمين *</label>
                <select
                  required
                  value={batchCycleId}
                  onChange={(e) => setBatchCycleId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  {cycles
                    .filter((c) => c.cycle.status === 'open')
                    .map((c) => (
                      <option key={c.cycle.id} value={c.cycle.id}>
                        {c.cycle.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">التاجر المورد</label>
                <select
                  value={batchTraderId}
                  onChange={(e) => setBatchTraderId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  <option value="">بدون تاجر محدد</option>
                  {traders
                    .filter((t) => t.type !== 'buyer')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">السعر الإجمالي للدفعة *</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={batchTotalPrice}
                  onChange={(e) => setBatchTotalPrice(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">توزيع السعر</label>
                <select
                  value={batchDistMode}
                  onChange={(e) => setBatchDistMode(e.target.value as 'by_weight' | 'equal')}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  <option value="by_weight">حسب وزن الدخول</option>
                  <option value="equal">بالتساوي على الرؤوس</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">طريقة الدفع</label>
                <select
                  value={batchPayMode}
                  onChange={(e) => setBatchPayMode(e.target.value as PaymentMode)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  <option value="cash">نقدي بالكامل</option>
                  <option value="credit">آجل / دفعة مقدمة</option>
                </select>
              </div>
              {batchPayMode === 'credit' ? (
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">المبلغ المدفوع مقدماً</label>
                  <input
                    type="number"
                    min="0"
                    value={batchPaid}
                    onChange={(e) => setBatchPaid(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm tabular-nums"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">تاريخ الشراء</label>
                  <input
                    type="date"
                    value={batchDate}
                    onChange={(e) => setBatchDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                  />
                  <span className="mt-1 block text-xs font-semibold text-[#526056]">{formatDateNumeric(batchDate)}</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#141C16]">رؤوس الدفعة ({batchHeads.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setBatchHeads([...batchHeads, { ear_tag: '', sex: 'male', entry_weight_kg: '' }])
                  }
                  className="text-xs font-semibold text-[#15693E]"
                >
                  + إضافة رأس
                </button>
              </div>

              {batchHeads.map((h, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    required
                    type="text"
                    placeholder="رقم الأذن"
                    value={h.ear_tag}
                    onChange={(e) => {
                      const next = [...batchHeads];
                      next[idx].ear_tag = e.target.value;
                      setBatchHeads(next);
                    }}
                    className="col-span-4 min-h-[44px] px-2.5 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm font-mono"
                  />
                  <select
                    value={h.sex}
                    onChange={(e) => {
                      const next = [...batchHeads];
                      next[idx].sex = e.target.value as AnimalSex;
                      setBatchHeads(next);
                    }}
                    className="col-span-3 min-h-[44px] px-2 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-xs"
                  >
                    <option value="male">ذكر</option>
                    <option value="female">أنثى</option>
                  </select>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="الوزن كجم"
                    value={h.entry_weight_kg}
                    onChange={(e) => {
                      const next = [...batchHeads];
                      next[idx].entry_weight_kg = e.target.value;
                      setBatchHeads(next);
                    }}
                    className="col-span-3 min-h-[44px] px-2.5 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm tabular-nums"
                  />
                  <div className="col-span-2 text-xs font-mono text-[#15693E] tabular-nums text-left">
                    {formatNumber(previewDistributed[idx] ?? 0)}
                  </div>
                </div>
              ))}
            </div>

            <button type="submit" className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold">
              تأكيد شراء الدفعة وتوزيع السعر
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
