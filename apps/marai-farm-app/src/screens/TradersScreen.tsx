import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, FileText, Plus, Users, X } from 'lucide-react';
import { farmRepo } from '../data/repository';
import { getTodayIsoDate } from '../domain/calculations';
import type {
  FarmSettings,
  TraderBalanceSummary,
  TraderPayment,
  TraderTransaction,
  TraderType,
} from '../domain/types';
import {
  formatDateNumeric,
  formatArabicDate,
  formatMoney,
  traderTypeLabel,
} from '../utils/formatters';

interface TradersScreenProps {
  refreshTick: number;
  onDataChanged: () => void;
}

export const TradersScreen: React.FC<TradersScreenProps> = ({ refreshTick, onDataChanged }) => {
  const [balances, setBalances] = useState<TraderBalanceSummary[]>([]);
  const [settings, setSettings] = useState<FarmSettings | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modals
  const [showAddTrader, setShowAddTrader] = useState(false);
  const [payTarget, setPayTarget] = useState<TraderBalanceSummary | null>(null);
  const [ledgerTarget, setLedgerTarget] = useState<{
    summary: TraderBalanceSummary;
    transactions: TraderTransaction[];
    payments: TraderPayment[];
  } | null>(null);

  // Add Trader form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [traderType, setTraderType] = useState<TraderType>('both');
  const [notes, setNotes] = useState('');

  // Payment form
  const [direction, setDirection] = useState<'paid_to_trader' | 'received_from_trader'>(
    'paid_to_trader',
  );
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayIsoDate());
  const [payNotes, setPayNotes] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([farmRepo.getTraderBalances(), farmRepo.getSettings()]).then(([b, s]) => {
      if (!active) return;
      setBalances(b);
      setSettings(s);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const currency = settings?.currency ?? 'ج.م';

  const totalPayable = balances.reduce((s, b) => s + b.netPayableToTrader, 0);
  const totalReceivable = balances.reduce((s, b) => s + b.netReceivableFromTrader, 0);

  const openLedger = async (summary: TraderBalanceSummary) => {
    const ledger = await farmRepo.getTraderLedger(summary.trader.id);
    setLedgerTarget({
      summary,
      transactions: ledger.transactions,
      payments: ledger.payments,
    });
  };

  const handleCreateTrader = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (!name.trim()) throw new Error('اسم التاجر مطلوب');
      await farmRepo.createTrader({
        name,
        phone,
        type: traderType,
        notes,
      });
      setName('');
      setPhone('');
      setNotes('');
      setShowAddTrader(false);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إضافة التاجر');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setErrorMsg(null);
    try {
      await farmRepo.recordTraderPayment({
        trader_id: payTarget.trader.id,
        direction,
        amount: Number(amount),
        payment_date: paymentDate,
        notes: payNotes,
      });
      setAmount('');
      setPayNotes('');
      setPayTarget(null);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">التجار والآجل والدفعات</h2>
          <p className="text-sm text-[#526056] mt-0.5">
            حسابات الموردين والمشترين، المشتريات والمبيعات الآجلة، وتسجيل الدفعات
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setShowAddTrader(true);
          }}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15693E] text-white text-sm font-semibold hover:bg-[#115532] flex items-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>إضافة تاجر</span>
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-white border border-[#E2E6DF] p-4">
          <div className="text-xs text-[#526056]">إجمالي التجار</div>
          <div className="text-2xl font-bold text-[#141C16] tabular-nums mt-1">
            {balances.length}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#E2E6DF] p-4">
          <div className="text-xs text-[#526056]">مستحق علينا للتجار</div>
          <div className="text-xl sm:text-2xl font-bold text-[#C81E1E] tabular-nums mt-1">
            {formatMoney(totalPayable, currency)}
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#E2E6DF] p-4">
          <div className="text-xs text-[#526056]">مستحق لنا عند التجار</div>
          <div className="text-xl sm:text-2xl font-bold text-[#15693E] tabular-nums mt-1">
            {formatMoney(totalReceivable, currency)}
          </div>
        </div>
      </div>

      {/* Traders List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {balances.length === 0 ? (
          <div className="md:col-span-2 rounded-2xl bg-white border border-[#E2E6DF] p-8 text-center text-sm text-[#526056]">
            لا يوجد تجار مسجلون بعد.
          </div>
        ) : (
          balances.map((b) => (
            <div
              key={b.trader.id}
              className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#15693E] shrink-0" />
                    <h3 className="text-base font-bold text-[#141C16]">{b.trader.name}</h3>
                  </div>
                  <div className="text-xs text-[#526056] mt-1">
                    {traderTypeLabel(b.trader.type)}
                    {b.trader.phone ? ` · ${b.trader.phone}` : ''}
                  </div>
                </div>

                <div className="text-left">
                  {b.netPayableToTrader > 0 ? (
                    <div className="text-sm font-bold text-[#C81E1E] tabular-nums">
                      علينا {formatMoney(b.netPayableToTrader, currency)}
                    </div>
                  ) : b.netReceivableFromTrader > 0 ? (
                    <div className="text-sm font-bold text-[#15693E] tabular-nums">
                      لنا {formatMoney(b.netReceivableFromTrader, currency)}
                    </div>
                  ) : (
                    <div className="text-sm font-semibold text-[#526056]">الرصيد خالص</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-[#E2E6DF]">
                <div>
                  <span className="text-[#526056]">المشتريات: </span>
                  <strong className="text-[#141C16] tabular-nums">
                    {formatMoney(b.totalPurchases, currency)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#526056]">المدفوع له: </span>
                  <strong className="text-[#141C16] tabular-nums">
                    {formatMoney(b.totalPaidToTrader, currency)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#526056]">المبيعات: </span>
                  <strong className="text-[#141C16] tabular-nums">
                    {formatMoney(b.totalSales, currency)}
                  </strong>
                </div>
                <div>
                  <span className="text-[#526056]">المحصّل منه: </span>
                  <strong className="text-[#141C16] tabular-nums">
                    {formatMoney(b.totalReceivedFromTrader, currency)}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setPayTarget(b);
                    setDirection(
                      b.netReceivableFromTrader > 0 ? 'received_from_trader' : 'paid_to_trader',
                    );
                    setAmount(
                      b.netPayableToTrader > 0
                        ? String(b.netPayableToTrader)
                        : b.netReceivableFromTrader > 0
                          ? String(b.netReceivableFromTrader)
                          : '',
                    );
                  }}
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-[#15693E] text-white text-xs sm:text-sm font-semibold hover:bg-[#115532] whitespace-nowrap"
                >
                  تسجيل دفعة / تحصيل
                </button>
                <button
                  type="button"
                  onClick={() => openLedger(b)}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E6DF] text-xs sm:text-sm font-semibold text-[#141C16] hover:bg-[#F7F8F6] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FileText className="w-4 h-4" />
                  <span>كشف الحساب</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Trader Modal */}
      {showAddTrader && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleCreateTrader}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">إضافة تاجر جديد</h3>
              <button
                type="button"
                onClick={() => setShowAddTrader(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm text-[#C81E1E]">{errorMsg}</div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">اسم التاجر *</label>
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: شركة النيل للأعلاف"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">التصنيف</label>
                <select
                  value={traderType}
                  onChange={(e) => setTraderType(e.target.value as TraderType)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  <option value="supplier">مورد</option>
                  <option value="buyer">مشتري</option>
                  <option value="both">مورد ومشتري</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">رقم الهاتف</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">ملاحظات</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold"
            >
              حفظ التاجر
            </button>
          </form>
        </div>
      )}

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleRecordPayment}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">
                دفعة مالية · {payTarget.trader.name}
              </h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg && (
              <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm text-[#C81E1E]">{errorMsg}</div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDirection('paid_to_trader')}
                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border flex items-center justify-center gap-1.5 ${
                  direction === 'paid_to_trader'
                    ? 'bg-[#15693E] text-white border-[#15693E]'
                    : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>سداد للتاجر</span>
              </button>
              <button
                type="button"
                onClick={() => setDirection('received_from_trader')}
                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border flex items-center justify-center gap-1.5 ${
                  direction === 'received_from_trader'
                    ? 'bg-[#15693E] text-white border-[#15693E]'
                    : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>تحصيل من التاجر</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">المبلغ *</label>
                <input
                  required
                  type="number"
                  min="1"
                  step="any"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">التاريخ</label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                />
                <span className="mt-1 block text-xs font-semibold text-[#526056]">{formatDateNumeric(paymentDate)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">ملاحظات</label>
              <input
                type="text"
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                placeholder="مثال: سداد جزء من حساب العلف"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              />
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold"
            >
              تأكيد الدفعة
            </button>
          </form>
        </div>
      )}

      {/* Trader Ledger Modal */}
      {ledgerTarget && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF]">
            <div className="p-5 border-b border-[#E2E6DF] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#141C16]">
                  كشف حساب · {ledgerTarget.summary.trader.name}
                </h3>
                <div className="text-xs text-[#526056] mt-0.5">
                  {ledgerTarget.summary.netPayableToTrader > 0
                    ? `المتبقي علينا: ${formatMoney(ledgerTarget.summary.netPayableToTrader, currency)}`
                    : ledgerTarget.summary.netReceivableFromTrader > 0
                      ? `المتبقي لنا: ${formatMoney(ledgerTarget.summary.netReceivableFromTrader, currency)}`
                      : 'الرصيد متزن'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLedgerTarget(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div>
                <h4 className="text-sm font-bold text-[#141C16] mb-2">
                  المعاملات ({ledgerTarget.transactions.length})
                </h4>
                {ledgerTarget.transactions.length === 0 ? (
                  <p className="text-xs text-[#526056]">لا توجد فواتير شراء أو بيع مسجلة.</p>
                ) : (
                  <div className="divide-y divide-[#E2E6DF] border border-[#E2E6DF] rounded-xl">
                    {ledgerTarget.transactions.map((tx) => (
                      <div key={tx.id} className="p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-[#141C16]">{tx.description}</div>
                          <div className="text-xs text-[#526056] mt-0.5">
                            {tx.direction === 'purchase_from_trader' ? 'شراء من التاجر' : 'بيع للتاجر'}{' '}
                            · {formatArabicDate(tx.transaction_date)} ·{' '}
                            {tx.payment_mode === 'cash' ? 'نقدي' : 'آجل'}
                          </div>
                        </div>
                        <div className="text-left text-xs tabular-nums">
                          <div className="font-bold text-sm text-[#141C16]">
                            {formatMoney(tx.total_amount, currency)}
                          </div>
                          <div className="text-[#526056]">
                            مدفوع: {formatMoney(tx.paid_amount, currency)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-sm font-bold text-[#141C16] mb-2">
                  الدفعات والتحصيلات ({ledgerTarget.payments.length})
                </h4>
                {ledgerTarget.payments.length === 0 ? (
                  <p className="text-xs text-[#526056]">لا توجد دفعات منفصلة مسجلة.</p>
                ) : (
                  <div className="divide-y divide-[#E2E6DF] border border-[#E2E6DF] rounded-xl">
                    {ledgerTarget.payments.map((p) => (
                      <div key={p.id} className="p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-[#141C16]">
                            {p.direction === 'paid_to_trader' ? 'سداد للتاجر' : 'تحصيل من التاجر'}
                          </div>
                          <div className="text-xs text-[#526056] mt-0.5">
                            {formatArabicDate(p.payment_date)}
                            {p.notes ? ` · ${p.notes}` : ''}
                          </div>
                        </div>
                        <div
                          className={`font-bold text-sm tabular-nums ${
                            p.direction === 'paid_to_trader' ? 'text-[#C81E1E]' : 'text-[#15693E]'
                          }`}
                        >
                          {formatMoney(p.amount, currency)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
