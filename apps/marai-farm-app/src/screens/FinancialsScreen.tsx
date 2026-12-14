import React, { useEffect, useState } from 'react';
import { DateField } from '../components/DateField';
import {
  CheckCircle2,
  Download,
  Edit3,
  History,
  Lock,
  Plus,
  X,
} from 'lucide-react';
import { farmRepo } from '../data/repository';
import { addDaysToIsoDate, getTodayIsoDate } from '../domain/calculations';
import type {
  Animal,
  AnimalProfitabilitySummary,
  AuditLog,
  Barn,
  Expense,
  ExpenseCategory,
  FarmSettings,
  MonthlyClosing,
} from '../domain/types';
import { exportFarmWorkbookToExcel } from '../utils/excelExport';
import {
  formatDateNumeric,
  categoryLabel,
  formatArabicDate,
  formatDateTime,
  formatMoney,
  speciesSingleLabel,
  statusLabel,
} from '../utils/formatters';

interface FinancialsScreenProps {
  refreshTick: number;
  onOpenAnimal: (animalId: string) => void;
  onDataChanged: () => void;
}

export const FinancialsScreen: React.FC<FinancialsScreenProps> = ({
  refreshTick,
  onOpenAnimal,
  onDataChanged,
}) => {
  const [tab, setTab] = useState<'profit' | 'expenses' | 'closing' | 'audit'>('profit');
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [barns, setBarns] = useState<Barn[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [profitMap, setProfitMap] = useState<Map<string, AnimalProfitabilitySummary>>(new Map());
  const [closings, setClosings] = useState<MonthlyClosing[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<FarmSettings | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Add Expense modal
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [targetType, setTargetType] = useState<'barn' | 'animal'>('barn');
  const [targetBarnId, setTargetBarnId] = useState('');
  const [targetAnimalId, setTargetAnimalId] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('labor');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayIsoDate());
  const [periodStart, setPeriodStart] = useState(addDaysToIsoDate(getTodayIsoDate(), -29));
  const [periodEnd, setPeriodEnd] = useState(getTodayIsoDate());

  // Correct Expense modal
  const [correctingExp, setCorrectingExp] = useState<Expense | null>(null);
  const [correctedAmount, setCorrectedAmount] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');

  // Close month state
  const currentMonth = getTodayIsoDate().slice(0, 7);
  const [closingMonth, setClosingMonth] = useState(currentMonth);
  const [closingNotes, setClosingNotes] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([
      farmRepo.getAnimals(),
      farmRepo.getBarns(),
      farmRepo.getExpenses(),
      farmRepo.getAllAnimalProfitabilities(),
      farmRepo.getMonthlyClosings(),
      farmRepo.getAuditLogs(),
      farmRepo.getSettings(),
    ]).then(([a, b, e, p, c, logs, s]) => {
      if (!active) return;
      setAnimals(a);
      setBarns(b);
      setExpenses(e.slice().sort((x, y) => y.expense_date.localeCompare(x.expense_date)));
      setProfitMap(p);
      setClosings(c);
      setAuditLogs(logs);
      setSettings(s);
      if (b.length > 0 && !targetBarnId) setTargetBarnId(b[0].id);
      if (a.length > 0 && !targetAnimalId) setTargetAnimalId(a[0].id);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const currency = settings?.currency ?? 'ج.م';
  const barnMap = new Map(barns.map((b) => [b.id, b.name]));
  const animalMap = new Map(animals.map((a) => [a.id, a]));
  const closedMonthsSet = new Set(
    closings.filter((c) => c.status === 'closed').map((c) => c.month),
  );

  // Compute tentative profit for selected closing month
  const selectedMonthProfit = animals.reduce((sum, a) => {
    if (!a.exit_date?.startsWith(closingMonth)) return sum;
    const p = profitMap.get(a.id);
    return p && p.netProfit !== null ? sum + p.netProfit : sum;
  }, 0);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await farmRepo.addExpense({
        barn_id: targetType === 'barn' ? targetBarnId : null,
        animal_id: targetType === 'animal' ? targetAnimalId : null,
        category,
        description,
        amount: Number(amount),
        expense_date: expenseDate,
        period_start: targetType === 'barn' ? periodStart : null,
        period_end: targetType === 'barn' ? periodEnd : null,
      });
      setAmount('');
      setDescription('');
      setShowAddExpense(false);
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل المصروف');
    }
  };

  const handleCorrectExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingExp) return;
    setErrorMsg(null);
    try {
      await farmRepo.correctExpenseAmount(
        correctingExp.id,
        Number(correctedAmount),
        correctionReason,
      );
      setCorrectingExp(null);
      setCorrectedAmount('');
      setCorrectionReason('');
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تصحيح المصروف');
    }
  };

  const handleCloseMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await farmRepo.closeMonth(closingMonth, closingNotes);
      setClosingNotes('');
      onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إقفال الشهر');
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportFarmWorkbookToExcel();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#141C16]">المالية والربحية والإقفال</h2>
          <p className="text-sm text-[#526056] mt-0.5">
            توزيع العلف والمصروفات بدون احتساب مزدوج، الإقفال الشهري، وسجل التصحيحات
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportExcel}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E6DF] bg-white text-[#141C16] text-sm font-semibold hover:bg-[#F7F8F6] flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <Download className="w-4 h-4 text-[#15693E]" />
            <span>{exporting ? 'جارٍ التصدير...' : 'تصدير Excel'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setShowAddExpense(true);
            }}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15693E] text-white text-sm font-semibold hover:bg-[#115532] flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة مصروف</span>
          </button>
        </div>
      </div>

      {/* Sub Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white border border-[#E2E6DF] rounded-xl w-full sm:w-fit">
        {[
          { key: 'profit', label: 'ربحية الرؤوس' },
          { key: 'expenses', label: `المصروفات (${expenses.length})` },
          { key: 'closing', label: 'الإقفال الشهري' },
          { key: 'audit', label: `سجل التصحيحات (${auditLogs.length})` },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key as typeof tab)}
            className={`min-h-[40px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
              tab === item.key ? 'bg-[#15693E] text-white' : 'text-[#526056]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'profit' ? (
        <>
          {/* Mobile: one card per head. The 7-column table needs 780px, which on a
              phone means sideways scrolling to read half the numbers. */}
          <div className="md:hidden space-y-2.5">
            {animals.map((animal) => {
              const p = profitMap.get(animal.id);
              if (!p) return null;
              const exitMonth = animal.exit_date?.slice(0, 7);
              const isFinalized = exitMonth ? closedMonthsSet.has(exitMonth) : false;
              const statusColor =
                animal.status === 'present'
                  ? 'text-[#15693E]'
                  : animal.status === 'dead'
                    ? 'text-[#C81E1E]'
                    : 'text-[#141C16]';
              return (
                <button
                  key={animal.id}
                  type="button"
                  onClick={() => onOpenAnimal(animal.id)}
                  className="w-full text-right rounded-2xl bg-white border border-[#E2E6DF] p-3.5 space-y-2.5 active:bg-[#F7F8F6]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-base text-[#141C16] tabular-nums">
                      {animal.ear_tag}
                    </span>
                    <span className="text-sm text-[#526056]">
                      {speciesSingleLabel(animal.species)}
                      <span className="mx-1.5">·</span>
                      <span className={`text-xs font-bold ${statusColor}`}>{statusLabel(animal.status)}</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526056]">الشراء</span>
                      <span className="tabular-nums text-[#141C16]">{formatMoney(p.purchasePrice, currency)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526056]">نصيب العلف</span>
                      <span className="tabular-nums text-[#141C16]">{formatMoney(p.feedCostShare, currency)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526056]">مباشر</span>
                      <span className="tabular-nums text-[#141C16]">{formatMoney(p.directExpenses, currency)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#526056]">نصيب العنبر</span>
                      <span className="tabular-nums text-[#141C16]">{formatMoney(p.barnExpensesShare, currency)}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-[#E2E6DF] flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#526056]">
                      {p.status === 'present' ? 'التكلفة حتى الآن' : p.status === 'dead' ? 'خسارة' : 'ربح'}
                    </span>
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        p.status === 'present'
                          ? 'text-[#141C16]'
                          : (p.netProfit ?? 0) >= 0
                            ? 'text-[#15693E]'
                            : 'text-[#C81E1E]'
                      }`}
                    >
                      {formatMoney(
                        p.status === 'present' ? p.totalCostToDate : (p.netProfit ?? 0),
                        currency,
                      )}
                      {p.status !== 'present' && (
                        <span className="text-[11px] font-normal text-[#526056] mr-1.5">
                          ({isFinalized ? 'مُقفل' : 'مبدئي'})
                        </span>
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden md:block rounded-2xl bg-white border border-[#E2E6DF] overflow-x-auto">
          <table className="w-full text-right border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-[#E2E6DF] text-xs font-semibold text-[#526056]">
                <th className="py-3.5 px-4">رقم الأذن</th>
                <th className="py-3.5 px-4">النوع والحالة</th>
                <th className="py-3.5 px-4">الشراء</th>
                <th className="py-3.5 px-4">نصيب العلف</th>
                <th className="py-3.5 px-4">مباشر</th>
                <th className="py-3.5 px-4">نصيب العنبر</th>
                <th className="py-3.5 px-4">الإجمالي / الربح</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E6DF] text-sm">
              {animals.map((animal) => {
                const p = profitMap.get(animal.id);
                if (!p) return null;
                const exitMonth = animal.exit_date?.slice(0, 7);
                const isFinalized = exitMonth ? closedMonthsSet.has(exitMonth) : false;

                return (
                  <tr
                    key={animal.id}
                    onClick={() => onOpenAnimal(animal.id)}
                    className="hover:bg-[#F7F8F6] cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 font-mono font-bold text-[#141C16] tabular-nums">
                      {animal.ear_tag}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-medium text-[#141C16]">
                        {speciesSingleLabel(animal.species)}
                      </span>
                      <span className="text-[#526056] mx-1.5">·</span>
                      <span
                        className={`text-xs font-bold ${
                          animal.status === 'present'
                            ? 'text-[#15693E]'
                            : animal.status === 'dead'
                              ? 'text-[#C81E1E]'
                              : 'text-[#141C16]'
                        }`}
                      >
                        {statusLabel(animal.status)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      {formatMoney(p.purchasePrice, currency)}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      {formatMoney(p.feedCostShare, currency)}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      {formatMoney(p.directExpenses, currency)}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums">
                      {formatMoney(p.barnExpensesShare, currency)}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums font-bold">
                      {p.status === 'present' ? (
                        <span className="text-[#141C16]">
                          تكلفة: {formatMoney(p.totalCostToDate, currency)}
                        </span>
                      ) : (
                        <div>
                          <span
                            className={
                              (p.netProfit ?? 0) >= 0 ? 'text-[#15693E]' : 'text-[#C81E1E]'
                            }
                          >
                            {p.status === 'dead' ? 'خسارة: ' : 'ربح: '}
                            {formatMoney(p.netProfit ?? 0, currency)}
                          </span>
                          <span className="text-[11px] font-normal text-[#526056] mr-1.5">
                            ({isFinalized ? 'مُقفل' : 'مبدئي'})
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      ) : tab === 'expenses' ? (
        <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
          {expenses.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#526056]">لا توجد مصروفات مسجلة.</div>
          ) : (
            expenses.map((exp) => {
              const targetLabel = exp.animal_id
                ? `رأس ${animalMap.get(exp.animal_id)?.ear_tag ?? ''}`
                : `${barnMap.get(exp.barn_id ?? '') ?? 'عنبر'}`;
              return (
                <div
                  key={exp.id}
                  className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#141C16]">{exp.description}</span>
                      <span className="text-[#526056]">·</span>
                      <span className="text-xs font-semibold text-[#15693E]">
                        {categoryLabel(exp.category)}
                      </span>
                    </div>
                    <div className="text-xs text-[#526056] mt-1">
                      {targetLabel} · {formatArabicDate(exp.expense_date)}
                      {exp.period_start && exp.period_end
                        ? ` (الفترة: ${formatArabicDate(exp.period_start)} – ${formatArabicDate(exp.period_end)})`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="font-mono font-bold text-base text-[#141C16] tabular-nums whitespace-nowrap">
                      {formatMoney(exp.amount, currency)}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setErrorMsg(null);
                        setCorrectingExp(exp);
                        setCorrectedAmount(String(exp.amount));
                        setCorrectionReason('');
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#E2E6DF] text-xs font-semibold text-[#141C16] hover:bg-[#F7F8F6] flex items-center gap-1 whitespace-nowrap"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تصحيح</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : tab === 'closing' ? (
        <div className="space-y-5">
          <form
            onSubmit={handleCloseMonth}
            className="rounded-2xl bg-white border border-[#E2E6DF] p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#15693E]" />
              <h3 className="text-base font-bold text-[#141C16]">إقفال حسابات شهر</h3>
            </div>
            <p className="text-xs sm:text-sm text-[#526056]">
              يبقى ربح الشهر <strong>مبدئياً</strong> لاستيعاب أي مصروفات متأخرة (كهرباء، عمالة،
              صيانة) حتى يتم اعتماد الإقفال الشهري.
            </p>
            {errorMsg && (
              <div className="rounded-xl bg-[#FEF2F2] p-3 text-sm text-[#C81E1E]">{errorMsg}</div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">الشهر</label>
                <input
                  type="month"
                  value={closingMonth}
                  onChange={(e) => setClosingMonth(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  ملاحظات الإقفال
                </label>
                <input
                  type="text"
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  placeholder="مثال: بعد مراجعة فواتير الكهرباء والعمالة"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15693E] text-white text-sm font-semibold hover:bg-[#115532]"
              >
                اعتماد وإقفال الشهر
              </button>
            </div>
            <div className="rounded-xl bg-[#F7F8F6] p-3 text-sm flex items-center justify-between">
              <span className="text-[#526056]">
                صافي الربح المحسوب لشهر {closingMonth}:
              </span>
              <strong
                className={`tabular-nums ${
                  selectedMonthProfit >= 0 ? 'text-[#15693E]' : 'text-[#C81E1E]'
                }`}
              >
                {formatMoney(selectedMonthProfit, currency)}
              </strong>
            </div>
          </form>

          <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
            {closings.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#526056]">
                لا توجد شهور مقفولة بعد.
              </div>
            ) : (
              closings.map((c) => (
                <div key={c.id} className="p-4 sm:p-5 flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 font-bold text-sm text-[#141C16]">
                      <CheckCircle2 className="w-4 h-4 text-[#15693E]" />
                      <span>شهر {c.month}</span>
                      <span className="text-[#526056]">·</span>
                      <span className={c.status === 'closed' ? 'text-[#15693E]' : 'text-[#B45309]'}>
                        {c.status === 'closed' ? 'مُقفل نهائياً' : 'مفتوح (مبدئي)'}
                      </span>
                    </div>
                    <div className="text-xs text-[#526056] mt-1">
                      {c.closed_at ? `تاريخ الإقفال: ${formatDateTime(c.closed_at)}` : 'لم يُقفل بعد'}
                      {c.notes ? ` · ${c.notes}` : ''}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-base text-[#141C16] tabular-nums">
                    {c.snapshot_profit !== null ? formatMoney(c.snapshot_profit, currency) : '—'}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#E2E6DF] divide-y divide-[#E2E6DF]">
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#526056]">
              لا توجد تعديلات أو تصحيحات مسجلة حتى الآن.
            </div>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-bold text-[#141C16]">
                    <History className="w-4 h-4 text-[#15693E] shrink-0" />
                    <span>{log.field_name}</span>
                  </div>
                  <div className="text-xs text-[#526056] mt-1">
                    السبب: {log.reason} · {formatDateTime(log.edited_at)}
                  </div>
                </div>
                <div className="text-sm font-mono tabular-nums flex items-center gap-2">
                  <span className="text-[#C81E1E] line-through">{log.old_value}</span>
                  <span className="text-[#526056]">←</span>
                  <span className="font-bold text-[#15693E]">{log.new_value}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Add Expense Modal */}
      {showAddExpense && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleAddExpense}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">تسجيل مصروف جديد</h3>
              <button
                type="button"
                onClick={() => setShowAddExpense(false)}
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
                onClick={() => setTargetType('barn')}
                className={`min-h-[44px] rounded-xl text-sm font-semibold border ${
                  targetType === 'barn'
                    ? 'bg-[#15693E] text-white border-[#15693E]'
                    : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                }`}
              >
                مصروف عنبر (يوزع بالأيام)
              </button>
              <button
                type="button"
                onClick={() => setTargetType('animal')}
                className={`min-h-[44px] rounded-xl text-sm font-semibold border ${
                  targetType === 'animal'
                    ? 'bg-[#15693E] text-white border-[#15693E]'
                    : 'bg-[#F7F8F6] text-[#141C16] border-[#E2E6DF]'
                }`}
              >
                مصروف مباشر لرأس
              </button>
            </div>

            {targetType === 'barn' ? (
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">العنبر *</label>
                <select
                  value={targetBarnId}
                  onChange={(e) => setTargetBarnId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  {barns.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">الرأس *</label>
                <select
                  value={targetAnimalId}
                  onChange={(e) => setTargetAnimalId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  {animals.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.ear_tag} · {speciesSingleLabel(a.species)}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">البند</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
                >
                  <option value="labor">عمالة</option>
                  <option value="electricity">كهرباء</option>
                  <option value="treatment">علاج</option>
                  <option value="other">أخرى</option>
                  <option value="feed">علف مباشر (غير مخزني)</option>
                </select>
              </div>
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
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">الوصف *</label>
              <input
                required
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="مثال: فاتورة كهرباء شهر ديسمبر"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              />
            </div>

            {targetType === 'barn' ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">من تاريخ</label>
                  <DateField value={periodStart} onChange={setPeriodStart} size="sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">إلى تاريخ</label>
                  <DateField value={periodEnd} onChange={setPeriodEnd} size="sm" />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">تاريخ المصروف</label>
                <DateField value={expenseDate} onChange={setExpenseDate} size="sm" />
              </div>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold"
            >
              حفظ المصروف
            </button>
          </form>
        </div>
      )}

      {/* Correct Expense Amount Modal */}
      {correctingExp && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <form
            onSubmit={handleCorrectExpense}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white border border-[#E2E6DF] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#141C16]">تصحيح قيمة مصروف</h3>
              <button
                type="button"
                onClick={() => setCorrectingExp(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs text-[#526056]">
              البند: <strong className="text-[#141C16]">{correctingExp.description}</strong> ·
              القيمة الحالية:{' '}
              <strong className="text-[#141C16] tabular-nums">
                {formatMoney(correctingExp.amount, currency)}
              </strong>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                القيمة الصحيحة *
              </label>
              <input
                required
                type="number"
                min="0"
                step="any"
                value={correctedAmount}
                onChange={(e) => setCorrectedAmount(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-base tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                سبب التصحيح (يحفظ في سجل التعديلات) *
              </label>
              <input
                required
                type="text"
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                placeholder="مثال: تصحيح رقم الفاتورة بعد المراجعة"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E6DF] bg-[#F7F8F6] text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#15693E] text-white font-bold"
            >
              حفظ التصحيح
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
