// CSV export of the farm dashboard.
//
// The export is built from the same `LivestockDashboard` object the screen
// renders, so "export what is shown" is a structural fact rather than a
// promise: there is no second aggregation here. Currency, basis and the
// figures the report cannot state travel with the numbers, because a
// spreadsheet outlives the page that produced it.

import { currencyDecimals } from '@/shared/money';
import type { CurrencyRollup } from '@/shared/money/by-currency';
import {
  COHORT_STATE_LABEL,
  COMMERCIAL_QUANTITY_EVENT_LABEL,
  DISPOSAL_METHOD_LABEL,
  MORTALITY_CAUSE_LABEL,
  PURPOSE_LABEL,
  QUANTITY_EVENT_LABEL,
  SPECIES_LABEL,
  WEIGHT_MEANING_LABEL,
  WEIGHT_METHOD_LABEL,
  formatMetricStatus,
} from './labels';
import { FCR_STATUS_LABEL } from './operations-labels';
import { describeRange, formatFixedDecimal, formatRate, type LivestockDashboard } from './dashboard';

/**
 * Money for a spreadsheet: exact integer minor units rendered as plain ASCII
 * decimal text (`12500.00`), because the on-screen formatter uses Arabic-Indic
 * digits and a spreadsheet would read those as text, not as a number.
 */
export function plainMoney(minorUnits: bigint | string, currency: string): string {
  let decimals: number;
  try {
    decimals = currencyDecimals(currency);
  } catch {
    return '';
  }
  const amount = typeof minorUnits === 'bigint' ? minorUnits : /^-?\d+$/.test(minorUnits) ? BigInt(minorUnits) : null;
  if (amount === null) return '';
  return formatFixedDecimal(amount, decimals);
}

function rollupAmount(rollup: CurrencyRollup): string {
  return rollup.presentable ? plainMoney(rollup.minorUnits, rollup.currency) : '';
}

export const CSV_HEADERS: ReadonlyArray<string> = ['القسم', 'البيان', 'القيمة', 'العملة/الوحدة', 'الأساس'];

const COHORT_HEADERS: ReadonlyArray<string> = [
  'المشروع',
  'الدفعة',
  'القطيع',
  'النوع',
  'الغرض',
  'الحالة',
  'العدد الافتتاحي',
  'الداخل',
  'الخارج',
  'العدد الآن',
  'المواليد التراكمي',
  'النفوق التراكمي',
  'معدل النفوق التراكمي',
  'نفوق الفترة',
  'مواليد الفترة',
  'آخر وزن مسجل',
  'وحدة الوزن',
  'معنى الرقم',
  'طريقة القياس',
  'الزيادة (كجم)',
  'عدد الأيام',
  'الزيادة اليومية (كجم/يوم)',
  'معامل التحويل الغذائي',
  'حالة المعامل',
  'علف الفترة (كجم)',
  'علف الفترة (لتر)',
  'تكلفة الفترة',
  'النتيجة التشغيلية حتى الآن',
  'عملة النتيجة',
  'حالة تكلفة البضاعة المباعة',
  'حالة تقييم الأصل الحيوي',
  'عدد حي غير مباع',
  'الذبح التراكمي',
  'ذبح الفترة',
];

const ACTIVITY_HEADERS: ReadonlyArray<string> = ['التاريخ', 'النوع', 'المشروع', 'الدفعة', 'البيان', 'التفاصيل'];

const QUANTITY_LOG_HEADERS: ReadonlyArray<string> = [
  'التاريخ',
  'المشروع',
  'الدفعة',
  'الواقعة',
  'العدد',
  'السبب',
  'تفصيل السبب',
  'طريقة التخلص',
  'الدليل',
];

const ACTIVITY_KIND_LABEL: Record<string, string> = {
  QUANTITY: 'حركة عدد',
  WEIGHT: 'وزن',
  FEED: 'علف',
  MOVEMENT: 'نقل',
  SALE: 'بيع',
  PURCHASE: 'شراء',
};

/** One CSV field. Quote whenever the value could otherwise break the row. */
export function csvField(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function csvRow(cells: ReadonlyArray<string | number | null | undefined>): string {
  return cells.map(csvField).join(',');
}

function rollupRows(
  section: string,
  rows: ReadonlyArray<{ label: string; rollup: CurrencyRollup; basis: string }>,
): string[] {
  return rows.map((row) => csvRow([section, row.label, rollupAmount(row.rollup), row.rollup.currency, row.basis]));
}

function perCurrency(
  totals: readonly CurrencyRollup[],
  label: string,
  basis: string,
): ReadonlyArray<{ label: string; rollup: CurrencyRollup; basis: string }> {
  return totals.map((rollup) => ({ label, rollup, basis }));
}

function cohortCostText(costs: LivestockDashboard['cohorts'][number]['periodCost']): string {
  if (costs.length === 0) return '';
  return costs.map((cost) => `${plainMoney(cost.minorUnits, cost.currency)} ${cost.currency}`).join(' | ');
}

/**
 * The whole dashboard as CSV text: a BOM for Excel, CRLF line endings, and
 * every section the screen shows.
 */
export function buildDashboardCsv(dashboard: LivestockDashboard): string {
  const periodBasis = describeRange(dashboard.range);
  const lines: string[] = [];

  lines.push(csvRow(CSV_HEADERS));
  lines.push(csvRow(['الفترة', 'النطاق المطبق', periodBasis, '', 'الأرقام «حتى الآن» لا تتقيد بالفترة']));
  lines.push(csvRow(['ملخص', 'المشاريع', dashboard.projectCount, 'مشروع', 'مشاريع الثروة الحيوانية في المنظمة']));
  lines.push(csvRow(['ملخص', 'الدفعات', dashboard.cohortCount, 'دفعة', 'كل الدفعات المسجلة']));
  lines.push(csvRow(['ملخص', 'الدفعات المفتوحة', dashboard.openCohortCount, 'دفعة', 'نشطة ولديها رؤوس الآن']));
  lines.push(csvRow(['ملخص', 'الرؤوس الآن', dashboard.headsNow, 'رأس', 'مجموع أعداد الدفعات المفتوحة']));
  lines.push(
    csvRow([
      'ملخص',
      'النفوق التراكمي',
      dashboard.cumulativeMortality?.deaths ?? 0,
      'رأس',
      'كل وقائع النفوق في كل الدفعات',
    ]),
  );
  lines.push(
    csvRow([
      'ملخص',
      'معدل النفوق التراكمي',
      formatRate(dashboard.cumulativeMortality),
      '%',
      'النفوق ÷ (العدد الافتتاحي + كل ما دخل الدفعة)',
    ]),
  );
  lines.push(
    csvRow([
      'ملخص',
      'النفوق في الفترة',
      dashboard.periodMortalityHeads,
      'رأس',
      `${dashboard.periodMortalityEvents} واقعة نفوق · ${periodBasis}`,
    ]),
  );
  lines.push(
    csvRow([
      'ملخص',
      'الذبح في الفترة',
      dashboard.periodSlaughterHeads,
      'رأس',
      `${dashboard.periodSlaughterEvents} عملية ذبح · منفصل عن النفوق · ${periodBasis}`,
    ]),
  );
  lines.push(csvRow(['ملخص', 'علف الفترة', dashboard.periodFeedKg, 'كجم', `${dashboard.periodFeedIssueCount} واقعة علف · ${periodBasis}`]));
  lines.push(csvRow(['ملخص', 'علف الفترة', dashboard.periodFeedLiters, 'لتر', `${dashboard.periodFeedIssueCount} واقعة علف · ${periodBasis}`]));
  lines.push(csvRow(['ملخص', 'تسجيلات الوزن في الفترة', dashboard.periodWeightEventCount, 'تسجيل', periodBasis]));

  for (const row of rollupRows('تكلفة الفترة', [
    ...perCurrency(dashboard.periodCost, 'إجمالي التكلفة المنسوبة', `${periodBasis} · تكلفة منسوبة على الدفعات`),
    ...perCurrency(dashboard.periodAcquisitionCost, 'منها اقتناء', periodBasis),
    ...perCurrency(dashboard.periodOperatingCost, 'منها تشغيل', periodBasis),
  ])) {
    lines.push(row);
  }

  for (const row of rollupRows('النتيجة حتى الآن', [
    ...perCurrency(dashboard.revenueByCurrency, 'إيراد مسجّل', 'حتى الآن · لا يتقيد بالفترة'),
    ...perCurrency(dashboard.collectedByCurrency, 'نقد محصل', 'حتى الآن'),
    ...perCurrency(dashboard.receivableByCurrency, 'مستحق على المشترين', 'حتى الآن'),
    ...perCurrency(dashboard.resultByCurrency, 'النتيجة التشغيلية حتى الآن', 'إيراد مسجّل ناقص تكلفة تشغيل منسوبة · ليست ربحًا قابلًا للتوزيع'),
  ])) {
    lines.push(row);
  }

  lines.push('');
  lines.push(csvRow(COHORT_HEADERS));
  for (const cohort of dashboard.cohorts) {
    lines.push(
      csvRow([
        cohort.projectName,
        cohort.cohortReference,
        cohort.herdName,
        SPECIES_LABEL[cohort.species] ?? cohort.species,
        PURPOSE_LABEL[cohort.purpose] ?? cohort.purpose,
        COHORT_STATE_LABEL[cohort.lifecycleState] ?? cohort.lifecycleState,
        cohort.openingHeadcount,
        cohort.inflow,
        cohort.outflow,
        cohort.currentQuantity,
        cohort.births,
        cohort.mortalityHeads,
        formatRate(cohort.mortalityRate),
        cohort.periodMortalityHeads,
        cohort.periodBirths,
        cohort.latestWeight?.value ?? '',
        cohort.latestWeight?.unit ?? '',
        cohort.latestWeight ? (WEIGHT_MEANING_LABEL[cohort.latestWeight.meaning] ?? cohort.latestWeight.meaning) : '',
        cohort.latestWeight ? (WEIGHT_METHOD_LABEL[cohort.latestWeight.method] ?? cohort.latestWeight.method) : '',
        cohort.gainKg ?? '',
        cohort.gainDays ?? '',
        cohort.dailyGainKg ?? '',
        cohort.fcr ?? '',
        FCR_STATUS_LABEL[cohort.fcrStatus] ?? formatMetricStatus(cohort.fcrStatus),
        cohort.periodFeedKg,
        cohort.periodFeedLiters,
        cohortCostText(cohort.periodCost),
        cohort.result ? plainMoney(cohort.result.operatingResultMinorUnits, cohort.result.currency) : '',
        cohort.result?.currency ?? '',
        cohort.result ? formatMetricStatus(cohort.result.cogsStatus) : '',
        cohort.result ? formatMetricStatus(cohort.result.biologicalAssetValueStatus) : '',
        cohort.result?.unsoldLiveQuantity ?? '',
        cohort.slaughteredHeads,
        cohort.periodSlaughterHeads,
      ]),
    );
  }

  lines.push('');
  lines.push(csvRow(ACTIVITY_HEADERS));
  for (const item of dashboard.activity) {
    lines.push(
      csvRow([
        item.at,
        ACTIVITY_KIND_LABEL[item.kind] ?? item.kind,
        item.projectName,
        item.cohortReference,
        item.label,
        item.detail,
      ]),
    );
  }

  lines.push('');
  lines.push(csvRow(QUANTITY_LOG_HEADERS));
  for (const entry of dashboard.quantityLog) {
    if (entry.eventType !== 'BIRTH' && entry.eventType !== 'MORTALITY' && entry.eventType !== 'SLAUGHTER') continue;
    lines.push(
      csvRow([
        entry.at,
        entry.projectName,
        entry.cohortReference,
        QUANTITY_EVENT_LABEL[entry.eventType] ?? COMMERCIAL_QUANTITY_EVENT_LABEL[entry.eventType] ?? entry.eventLabel,
        entry.quantity,
        entry.causeCategory ? (MORTALITY_CAUSE_LABEL[entry.causeCategory] ?? entry.causeCategory) : '',
        entry.causeDetail ?? '',
        entry.disposalMethod ? (DISPOSAL_METHOD_LABEL[entry.disposalMethod] ?? entry.disposalMethod) : '',
        entry.evidenceReference ?? '',
      ]),
    );
  }

  lines.push('');
  lines.push(csvRow(['ما لا يقوله هذا التقرير', '', '', '', '']));
  for (const disclosure of dashboard.disclosures) {
    lines.push(csvRow(['ما لا يقوله هذا التقرير', disclosure, '', '', '']));
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function dashboardCsvFilename(range: { from: string | null; to: string | null }): string {
  if (!range.from && !range.to) return 'livestock-dashboard-all-time.csv';
  return `livestock-dashboard-${range.from ?? 'start'}-to-${range.to ?? 'now'}.csv`;
}
