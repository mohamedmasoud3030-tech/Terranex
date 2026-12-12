import * as XLSX from 'xlsx';
import { farmRepo } from '../data/repository';
import { getTodayIsoDate } from '../domain/calculations';
import {
  categoryLabel,
  purposeLabel,
  sexLabel,
  sourceLabel,
  speciesSingleLabel,
  statusLabel,
  traderTypeLabel,
} from './formatters';

export async function exportFarmWorkbookToExcel(): Promise<void> {
  const [
    animals,
    barns,
    profitMap,
    cycles,
    feedItems,
    traderBalances,
    expenses,
    auditLogs,
    closings,
  ] = await Promise.all([
    farmRepo.getAnimals(),
    farmRepo.getBarns(),
    farmRepo.getAllAnimalProfitabilities(),
    farmRepo.getFatteningCycleMetrics(),
    farmRepo.getFeedItems(),
    farmRepo.getTraderBalances(),
    farmRepo.getExpenses(),
    farmRepo.getAuditLogs(),
    farmRepo.getMonthlyClosings(),
  ]);

  const barnMap = new Map(barns.map((b) => [b.id, b.name]));
  const animalMap = new Map(animals.map((a) => [a.id, a.ear_tag]));

  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };

  const animalsRows = animals.map((a) => {
    const p = profitMap.get(a.id);
    return {
      'رقم الأذن': a.ear_tag,
      'النوع': speciesSingleLabel(a.species),
      'الجنس': sexLabel(a.sex),
      'الغرض': purposeLabel(a.purpose),
      'المصدر': sourceLabel(a.source),
      'العنبر': barnMap.get(a.barn_id) ?? '',
      'الحالة': statusLabel(a.status),
      'تاريخ الدخول': a.entry_date,
      'تاريخ الخروج': a.exit_date ?? '',
      'تكلفة الشراء': p?.purchasePrice ?? 0,
      'تكلفة العلف': p?.feedCostShare ?? 0,
      'مصروفات مباشرة': p?.directExpenses ?? 0,
      'نصيب العنبر': p?.barnExpensesShare ?? 0,
      'إجمالي التكلفة': p?.totalCostToDate ?? 0,
      'سعر البيع': p?.salePrice ?? 0,
      'صافي الربح': p?.netProfit ?? 'موجودة',
    };
  });

  const cycleRows = cycles.map((c) => ({
    'الدورة': c.cycle.name,
    'الحالة': c.cycle.status === 'open' ? 'مفتوحة' : 'مقفولة',
    'تاريخ البداية': c.cycle.start_date,
    'تاريخ الإقفال': c.cycle.end_date ?? '',
    'عدد الرؤوس': c.animalCount,
    'إجمالي الزيادة (كجم)': c.totalWeightGainKg,
    'تكلفة العلف': c.totalFeedCost,
    'التكلفة التشغيلية': c.totalOperatingCost,
    'تكلفة كيلو الزيادة': c.costPerKgGain ?? '—',
    'صافي ربح الدورة': c.netProfit,
  }));

  const feedRows = feedItems.map((f) => ({
    'الصنف': f.name,
    'الرصيد الحالي (كجم)': f.current_stock_kg,
    'متوسط سعر الكيلو': f.avg_cost_per_kg,
    'قيمة المخزون': Math.round(f.current_stock_kg * f.avg_cost_per_kg * 100) / 100,
    'حد التنبيه (كجم)': f.reorder_threshold_kg,
  }));

  const traderRows = traderBalances.map((t) => ({
    'التاجر': t.trader.name,
    'النوع': traderTypeLabel(t.trader.type),
    'الهاتف': t.trader.phone,
    'إجمالي المشتريات': t.totalPurchases,
    'إجمالي المبيعات': t.totalSales,
    'علينا للتاجر': t.netPayableToTrader,
    'لنا عند التاجر': t.netReceivableFromTrader,
  }));

  const expenseRows = expenses.map((e) => ({
    'التاريخ': e.expense_date,
    'البند': categoryLabel(e.category),
    'الوصف': e.description,
    'الرأس': e.animal_id ? animalMap.get(e.animal_id) ?? '' : '',
    'العنبر': e.barn_id ? barnMap.get(e.barn_id) ?? '' : '',
    'المبلغ': e.amount,
  }));

  const closingRows = closings.map((m) => ({
    'الشهر': m.month,
    'الحالة': m.status === 'closed' ? 'مُقفل (نهائي)' : 'مفتوح (مبدئي)',
    'الربح المعتمد': m.snapshot_profit ?? 0,
    'تاريخ الإقفال': m.closed_at ?? '',
    'ملاحظات': m.notes,
  }));

  const auditRows = auditLogs.map((l) => ({
    'تاريخ التعديل': l.edited_at,
    'الجدول': l.table_name,
    'الحقل': l.field_name,
    'القيمة القديمة': l.old_value,
    'القيمة الجديدة': l.new_value,
    'السبب': l.reason,
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(animalsRows), 'الرؤوس والربحية');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cycleRows), 'دورات التسمين');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(feedRows), 'مخزون العلف');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(traderRows), 'التجار والأرصدة');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(expenseRows), 'المصروفات');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(closingRows), 'الإقفال الشهري');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(auditRows), 'سجل التصحيحات');

  XLSX.writeFile(wb, `مزرعة_TerraNex_${getTodayIsoDate()}.xlsx`);
}
