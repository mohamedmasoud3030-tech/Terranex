import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, Plus, ShoppingBag } from 'lucide-react';
import { BottomSheetModal } from '../components/BottomSheetModal';
import { farmRepo } from '../data/repository';
import { getTodayIsoDate } from '../domain/calculations';
import type {
  Barn,
  FeedConsumption,
  FeedItem,
  FeedPurchase,
} from '../domain/types';
import {
  formatDateNumeric, formatArabicDate, formatNumber } from '../utils/formatters';

interface FeedScreenProps {
  refreshTick: number;
  onDataChanged: () => void;
}

export const FeedScreen: React.FC<FeedScreenProps> = ({ refreshTick, onDataChanged }) => {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [purchases, setPurchases] = useState<FeedPurchase[]>([]);
  const [consumptions, setConsumptions] = useState<FeedConsumption[]>([]);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [modal, setModal] = useState<null | 'purchase' | 'issue' | 'new_item'>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Forms
  const [feedId, setFeedId] = useState('');
  const [qtyKg, setQtyKg] = useState('');
  const [txDate, setTxDate] = useState(getTodayIsoDate());

  const [issueBarnId, setIssueBarnId] = useState('');
  const [periodStart, setPeriodStart] = useState(getTodayIsoDate());
  const [periodEnd, setPeriodEnd] = useState(getTodayIsoDate());
  const [issueNotes, setIssueNotes] = useState('');

  const [newName, setNewName] = useState('');
  const [newThreshold, setNewThreshold] = useState('300');
  const [newDailyHint, setNewDailyHint] = useState('50');

  useEffect(() => {
    let active = true;
    Promise.all([
      farmRepo.getFeedItems(),
      farmRepo.getFeedPurchases(),
      farmRepo.getFeedConsumptions(),
      farmRepo.getBarns(),
    ]).then(([it, pu, co, ba]) => {
      if (!active) return;
      setItems(it);
      setPurchases(pu.slice().sort((a, b) => b.purchase_date.localeCompare(a.purchase_date)));
      setConsumptions(co.slice().sort((a, b) => b.consumption_date.localeCompare(a.consumption_date)));
      setBarns(ba);
      if (it.length > 0 && !feedId) setFeedId(it[0].id);
      if (ba.length > 0 && !issueBarnId) setIssueBarnId(ba[0].id);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const itemMap = new Map(items.map((i) => [i.id, i.name]));
  const barnMap = new Map(barns.map((b) => [b.id, b.name]));

  const handlePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await farmRepo.recordFeedPurchase({
        feed_item_id: feedId,
        trader_id: null,
        qty_kg: Number(qtyKg),
        total_cost: 0,
        purchase_date: txDate,
        payment_mode: 'cash',
        paid_amount: 0,
      });
      setQtyKg('');
      setModal(null);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الإضافة للمخزون');
    }
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await farmRepo.issueFeedConsumption({
        feed_item_id: feedId,
        barn_id: issueBarnId,
        fattening_cycle_id: null,
        qty_kg: Number(qtyKg),
        consumption_date: txDate,
        period_start: periodStart,
        period_end: periodEnd,
        notes: issueNotes,
      });
      setQtyKg('');
      setIssueNotes('');
      setModal(null);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر صرف العليقة');
    }
  };

  const handleNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    await farmRepo.createFeedItem({
      name: newName,
      reorder_threshold_kg: Number(newThreshold) || 300,
      daily_ration_hint_kg: Number(newDailyHint) || 40,
    });
    setNewName('');
    setModal(null);
    onDataChanged();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">مخزون العلف والعليقة اليومية</h2>
          <p className="text-sm text-[#2F3A32] mt-0.5">
            متابعة الأرصدة بالكيلو، تنبيهات النفاد، والصرف اليومي للعنابر
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setModal('issue');
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15693E] text-white text-sm font-semibold hover:bg-[#115532] flex items-center gap-2"
          >
            <ArrowDownLeft className="w-4 h-4" />
            <span>صرف عليقة لعنبر</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setModal('purchase');
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E6DF] bg-white text-sm font-semibold text-[#141C16] flex items-center gap-2"
          >
            <ShoppingBag className="w-4 h-4 text-[#15693E]" />
            <span>إضافة رصيد للمخزن</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setModal('new_item');
            }}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E6DF] bg-white text-sm font-semibold text-[#141C16] flex items-center gap-1"
          >
            <Plus className="w-4 h-4" />
            <span>صنف جديد</span>
          </button>
        </div>
      </div>

      {/* Inventory Cards (Quantities & Days Remaining only, no cost/price display) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {items.map((item) => {
          const estDays =
            item.daily_ration_hint_kg > 0
              ? Math.floor(item.current_stock_kg / item.daily_ration_hint_kg)
              : null;
          const isEmpty = item.current_stock_kg <= 0;
          const isLow =
            item.current_stock_kg <= item.reorder_threshold_kg ||
            (estDays !== null && estDays <= 7);
          return (
            <div
              key={item.id}
              className={`rounded-2xl bg-white border p-4 space-y-2 ${
                isEmpty
                  ? 'border-[#C81E1E] bg-[#FEF2F2]/60'
                  : isLow
                    ? 'border-[#F97316] bg-[#FFF7ED]/70'
                    : 'border-[#E2E6DF]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-bold text-base text-[#141C16]">{item.name}</h3>
                {isLow && (
                  <span
                    className={`text-xs font-bold flex items-center gap-1 whitespace-nowrap ${
                      isEmpty ? 'text-[#C81E1E]' : 'text-[#C2410C]'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{isEmpty ? 'نفد المخزون' : 'قارب على النفاد'}</span>
                  </span>
                )}
              </div>
              <div className="text-2xl font-bold text-[#141C16] tabular-nums">
                {formatNumber(item.current_stock_kg)} كجم
              </div>
              <div className="text-sm text-[#2F3A32]">
                حد التنبيه: {formatNumber(item.reorder_threshold_kg)} كجم
                {estDays !== null ? ` · يكفي ~${formatNumber(estDays)} يوم` : ''}
              </div>
            </div>
          );
        })}
      </div>

      {/* Recent Feed Issues & Additions (Quantities only) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-4 space-y-2.5">
          <h3 className="text-base font-bold text-[#141C16]">سجل صرف العليقة للعنابر</h3>
          <div className="divide-y divide-[#E2E6DF]">
            {consumptions.map((c) => (
              <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-bold text-[#141C16]">
                    {itemMap.get(c.feed_item_id) ?? 'علف'}
                  </div>
                  <div className="text-sm text-[#2F3A32]">
                    {barnMap.get(c.barn_id) ?? ''} · {formatArabicDate(c.period_start)} –{' '}
                    {formatArabicDate(c.period_end)}
                  </div>
                </div>
                <div className="font-bold text-[#141C16] tabular-nums whitespace-nowrap">
                  {formatNumber(c.qty_kg)} كجم
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E2E6DF] p-4 space-y-2.5">
          <h3 className="text-base font-bold text-[#141C16]">سجل وارد المخزون</h3>
          <div className="divide-y divide-[#E2E6DF]">
            {purchases.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-bold text-[#141C16]">
                    {itemMap.get(p.feed_item_id) ?? 'علف'}
                  </div>
                  <div className="text-sm text-[#2F3A32]">{formatArabicDate(p.purchase_date)}</div>
                </div>
                <div className="font-bold text-[#15693E] tabular-nums whitespace-nowrap">
                  +{formatNumber(p.qty_kg)} كجم
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Sheet Modals */}
      <BottomSheetModal
        isOpen={Boolean(modal)}
        onClose={() => setModal(null)}
        maxWidthClass="sm:max-w-md"
        title={
          modal === 'issue'
            ? 'صرف عليقة لعنبر'
            : modal === 'purchase'
              ? 'إضافة رصيد علف للمخزن'
              : modal === 'new_item'
                ? 'إضافة صنف علف جديد'
                : ''
        }
        footer={
          modal ? (
            <button
              type="submit"
              form={`feed-modal-${modal}`}
              className="w-full min-h-[50px] rounded-xl bg-[#15693E] text-white text-base font-bold"
            >
              {modal === 'issue' && 'خصم من المخزون'}
              {modal === 'purchase' && 'إضافة للمخزون'}
              {modal === 'new_item' && 'حفظ الصنف'}
            </button>
          ) : undefined
        }
      >
        {errorMsg && (
          <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm font-bold text-[#C81E1E]">
            {errorMsg}
          </div>
        )}

        {modal === 'issue' && (
          <form id="feed-modal-issue" onSubmit={handleIssue} className="space-y-3">
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">صنف العلف</label>
              <select
                value={feedId}
                onChange={(e) => setFeedId(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} (متاح {formatNumber(i.current_stock_kg)} كجم)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">العنبر</label>
              <select
                value={issueBarnId}
                onChange={(e) => setIssueBarnId(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                {barns.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الكمية (كجم) *</label>
              <input
                required
                type="number"
                min="1"
                step="0.5"
                value={qtyKg}
                onChange={(e) => setQtyKg(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-[#2F3A32] mb-1">من تاريخ</label>
                <input
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
                />
                <span className="mt-1 block text-xs font-semibold text-[#526056]">{formatDateNumeric(periodStart)}</span>
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#2F3A32] mb-1">إلى تاريخ</label>
                <input
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
                />
                <span className="mt-1 block text-xs font-semibold text-[#526056]">{formatDateNumeric(periodEnd)}</span>
              </div>
            </div>
          </form>
        )}

        {modal === 'purchase' && (
          <form id="feed-modal-purchase" onSubmit={handlePurchase} className="space-y-3">
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">صنف العلف</label>
              <select
                value={feedId}
                onChange={(e) => setFeedId(e.target.value)}
                className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-[#2F3A32] mb-1">الكمية (كجم) *</label>
                <input
                  required
                  type="number"
                  min="1"
                  value={qtyKg}
                  onChange={(e) => setQtyKg(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#2F3A32] mb-1">التاريخ</label>
                <input
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
                />
                <span className="mt-1 block text-xs font-semibold text-[#526056]">{formatDateNumeric(txDate)}</span>
              </div>
            </div>
          </form>
        )}

        {modal === 'new_item' && (
          <form id="feed-modal-new_item" onSubmit={handleNewItem} className="space-y-3">
            <div>
              <label className="block text-sm font-semibold text-[#2F3A32] mb-1">اسم الصنف *</label>
              <input
                required
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="مثال: ردة خشنة"
                className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-semibold text-[#2F3A32] mb-1">حد التنبيه (كجم)</label>
                <input
                  type="number"
                  value={newThreshold}
                  onChange={(e) => setNewThreshold(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-[#2F3A32] mb-1">استهلاك يومي تقديري</label>
                <input
                  type="number"
                  value={newDailyHint}
                  onChange={(e) => setNewDailyHint(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
            </div>
          </form>
        )}
      </BottomSheetModal>
    </div>
  );
};
