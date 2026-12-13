import { farmRepo } from '../data/repository';
import {
  calculateWeightMetrics,
  getStalledWeightAnimals,
  getTodayIsoDate,
} from '../domain/calculations';
import type { AnimalStatus, FatteningCycleMetrics, Species, WeightRecord } from '../domain/types';
import {
  formatNumber,
  purposeLabel,
  sourceLabel,
  speciesLabel,
  speciesSingleLabel,
  statusLabel,
} from './formatters';

export type ReportType = 'full' | 'farm' | 'profitability' | 'weights';

export interface BarnReportRow {
  id: string;
  name: string;
  speciesLabel: string;
  capacity: number;
  presentCount: number;
  utilizationPct: number;
}

export interface FeedReportRow {
  id: string;
  name: string;
  currentStockKg: number;
  avgCostPerKg: number;
  stockValue: number;
  reorderThresholdKg: number;
  isLow: boolean;
}

export interface ProfitabilityReportRow {
  id: string;
  earTag: string;
  speciesLabel: string;
  barnName: string;
  sourceLabel: string;
  status: AnimalStatus;
  statusLabel: string;
  entryDate: string;
  exitDate: string | null;
  purchasePrice: number;
  feedCostShare: number;
  directExpenses: number;
  barnExpensesShare: number;
  totalCostToDate: number;
  salePrice: number;
  netProfit: number | null;
}

export interface WeightReportRow {
  id: string;
  earTag: string;
  speciesLabel: string;
  purposeLabel: string;
  barnName: string;
  status: AnimalStatus;
  statusLabel: string;
  entryWeightKg: number | null;
  latestWeightKg: number | null;
  latestWeightDate: string | null;
  totalGainKg: number | null;
  daysTracked: number;
  avgDailyGainKg: number | null;
  weightsCount: number;
  isStalled: boolean;
  stalledNote: string | null;
}

export interface FarmReportSnapshot {
  farmName: string;
  generatedAt: string;
  reportDate: string;
  currency: string;
  overview: {
    totalPresent: number;
    totalAnimals: number;
    soldCount: number;
    slaughteredCount: number;
    deadCount: number;
    bySpecies: Record<Species, number>;
    byPurpose: { fattening: number; breeding: number; general: number };
    barns: BarnReportRow[];
    feedTotalValue: number;
    feedSummary: FeedReportRow[];
    alerts: {
      openAbnormalCases: number;
      dueVaccinations: number;
      upcomingBirths: number;
      lowFeedItems: number;
      stalledWeights: number;
    };
  };
  profitability: {
    totalPurchaseCost: number;
    totalFeedCost: number;
    totalDirectExpenses: number;
    totalBarnExpensesShare: number;
    totalCostAllAnimals: number;
    presentCostToDate: number;
    closedRevenue: number;
    closedCost: number;
    realizedNetProfit: number;
    totalPayableToTraders: number;
    totalReceivableFromTraders: number;
    cycles: FatteningCycleMetrics[];
    rows: ProfitabilityReportRow[];
  };
  weights: {
    weighedPresentCount: number;
    unweighedPresentCount: number;
    averageLatestWeightKg: number | null;
    totalTrackedGainKg: number;
    averageDailyGainKg: number | null;
    stalledCount: number;
    rows: WeightReportRow[];
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getReportTitle(type: ReportType): string {
  switch (type) {
    case 'full':
      return 'التقرير الشامل للمزرعة';
    case 'farm':
      return 'تقرير المزرعة والقطيع';
    case 'profitability':
      return 'تقرير الربحية والتكاليف';
    case 'weights':
      return 'تقرير الأوزان ومعدل النمو';
  }
}

export function getReportFilename(type: ReportType, reportDate: string): string {
  switch (type) {
    case 'full':
      return `تقرير_TerraNex_الشامل_${reportDate}.pdf`;
    case 'farm':
      return `تقرير_المزرعة_${reportDate}.pdf`;
    case 'profitability':
      return `تقرير_الربحية_${reportDate}.pdf`;
    case 'weights':
      return `تقرير_الأوزان_${reportDate}.pdf`;
  }
}

export async function buildFarmReportSnapshot(): Promise<FarmReportSnapshot> {
  const [
    farm,
    settings,
    barns,
    animals,
    weights,
    profitMap,
    cycles,
    feedItems,
    traderBalances,
    todaySummary,
  ] = await Promise.all([
    farmRepo.getFarm(),
    farmRepo.getSettings(),
    farmRepo.getBarns(),
    farmRepo.getAnimals(),
    farmRepo.getWeights(),
    farmRepo.getAllAnimalProfitabilities(),
    farmRepo.getFatteningCycleMetrics(),
    farmRepo.getFeedItems(),
    farmRepo.getTraderBalances(),
    farmRepo.getTodayRequiredSummary(),
  ]);

  const reportDate = getTodayIsoDate();
  const generatedAt = new Date().toISOString();
  const currency = settings.currency || 'ج.م';

  const barnMap = new Map(barns.map((b) => [b.id, b.name]));
  const presentAnimals = animals.filter((a) => a.status === 'present');

  const bySpecies: Record<Species, number> = { cow: 0, buffalo: 0, sheep: 0 };
  const byPurpose = { fattening: 0, breeding: 0, general: 0 };
  for (const a of presentAnimals) {
    bySpecies[a.species] += 1;
    byPurpose[a.purpose] += 1;
  }

  const barnPresentCountMap = new Map<string, number>();
  for (const a of presentAnimals) {
    barnPresentCountMap.set(a.barn_id, (barnPresentCountMap.get(a.barn_id) ?? 0) + 1);
  }

  const barnRows: BarnReportRow[] = barns.map((b) => {
    const presentCount = barnPresentCountMap.get(b.id) ?? 0;
    const utilizationPct = b.capacity > 0 ? Math.round((presentCount / b.capacity) * 100) : 0;
    return {
      id: b.id,
      name: b.name,
      speciesLabel: speciesLabel(b.species_focus),
      capacity: b.capacity,
      presentCount,
      utilizationPct,
    };
  });

  const feedSummary: FeedReportRow[] = feedItems.map((f) => {
    const stockValue = round2(f.current_stock_kg * f.avg_cost_per_kg);
    return {
      id: f.id,
      name: f.name,
      currentStockKg: round2(f.current_stock_kg),
      avgCostPerKg: round2(f.avg_cost_per_kg),
      stockValue,
      reorderThresholdKg: f.reorder_threshold_kg,
      isLow: f.current_stock_kg <= f.reorder_threshold_kg,
    };
  });
  const feedTotalValue = round2(feedSummary.reduce((acc, f) => acc + f.stockValue, 0));

  // Profitability
  let totalPurchaseCost = 0;
  let totalFeedCost = 0;
  let totalDirectExpenses = 0;
  let totalBarnExpensesShare = 0;
  let totalCostAllAnimals = 0;
  let presentCostToDate = 0;
  let closedRevenue = 0;
  let closedCost = 0;

  const statusOrder: Record<AnimalStatus, number> = {
    sold: 0,
    slaughtered: 1,
    dead: 2,
    present: 3,
  };

  const sortedAnimalsForProfit = animals.slice().sort((a, b) => {
    const diff = statusOrder[a.status] - statusOrder[b.status];
    if (diff !== 0) return diff;
    return a.ear_tag.localeCompare(b.ear_tag, 'ar', { numeric: true });
  });

  const profitRows: ProfitabilityReportRow[] = sortedAnimalsForProfit.map((a) => {
    const p = profitMap.get(a.id);
    const purchasePrice = p?.purchasePrice ?? 0;
    const feedCostShare = p?.feedCostShare ?? 0;
    const directExpenses = p?.directExpenses ?? 0;
    const barnExpensesShare = p?.barnExpensesShare ?? 0;
    const totalCostToDate = p?.totalCostToDate ?? 0;
    const salePrice = p?.salePrice ?? 0;
    const netProfit = p?.netProfit ?? null;

    totalPurchaseCost += purchasePrice;
    totalFeedCost += feedCostShare;
    totalDirectExpenses += directExpenses;
    totalBarnExpensesShare += barnExpensesShare;
    totalCostAllAnimals += totalCostToDate;

    if (a.status === 'present') {
      presentCostToDate += totalCostToDate;
    } else {
      closedRevenue += salePrice;
      closedCost += totalCostToDate;
    }

    return {
      id: a.id,
      earTag: a.ear_tag,
      speciesLabel: speciesSingleLabel(a.species),
      barnName: barnMap.get(a.barn_id) ?? '—',
      sourceLabel: sourceLabel(a.source),
      status: a.status,
      statusLabel: statusLabel(a.status),
      entryDate: a.entry_date,
      exitDate: a.exit_date,
      purchasePrice,
      feedCostShare,
      directExpenses,
      barnExpensesShare,
      totalCostToDate,
      salePrice,
      netProfit,
    };
  });

  const realizedNetProfit = round2(closedRevenue - closedCost);
  const totalPayableToTraders = round2(
    traderBalances.reduce((acc, t) => acc + t.netPayableToTrader, 0),
  );
  const totalReceivableFromTraders = round2(
    traderBalances.reduce((acc, t) => acc + t.netReceivableFromTrader, 0),
  );

  // Weights
  const weightsByAnimal = new Map<string, WeightRecord[]>();
  for (const w of weights) {
    const list = weightsByAnimal.get(w.animal_id) ?? [];
    list.push(w);
    weightsByAnimal.set(w.animal_id, list);
  }

  const stalledAlerts = getStalledWeightAnimals(animals, weights, settings);
  const stalledMap = new Map(stalledAlerts.map((s) => [s.animal.id, s]));

  const sortedAnimalsForWeights = animals
    .filter((a) => a.status === 'present' || (weightsByAnimal.get(a.id)?.length ?? 0) > 0)
    .slice()
    .sort((a, b) => {
      if (a.status === 'present' && b.status !== 'present') return -1;
      if (a.status !== 'present' && b.status === 'present') return 1;
      return a.ear_tag.localeCompare(b.ear_tag, 'ar', { numeric: true });
    });

  let weighedPresentCount = 0;
  let unweighedPresentCount = 0;
  let sumPresentLatestWeights = 0;
  let totalTrackedGainKg = 0;
  let adgSum = 0;
  let adgCount = 0;

  const weightRows: WeightReportRow[] = sortedAnimalsForWeights.map((a) => {
    const list = (weightsByAnimal.get(a.id) ?? []).slice().sort((x, y) => {
      const diff = x.measured_at.localeCompare(y.measured_at);
      return diff !== 0 ? diff : x.created_at.localeCompare(y.created_at);
    });
    const metrics = calculateWeightMetrics(list);
    const latestRecord = list.length > 0 ? list[list.length - 1] : null;
    const stalled = stalledMap.get(a.id);

    if (a.status === 'present') {
      if (metrics.latestWeightKg !== null) {
        weighedPresentCount += 1;
        sumPresentLatestWeights += metrics.latestWeightKg;
      } else {
        unweighedPresentCount += 1;
      }
    }

    if (metrics.totalGainKg !== null && metrics.count >= 2) {
      totalTrackedGainKg += metrics.totalGainKg;
    }
    if (metrics.avgDailyGainKg !== null) {
      adgSum += metrics.avgDailyGainKg;
      adgCount += 1;
    }

    return {
      id: a.id,
      earTag: a.ear_tag,
      speciesLabel: speciesSingleLabel(a.species),
      purposeLabel: purposeLabel(a.purpose),
      barnName: barnMap.get(a.barn_id) ?? '—',
      status: a.status,
      statusLabel: statusLabel(a.status),
      entryWeightKg: metrics.entryWeightKg,
      latestWeightKg: metrics.latestWeightKg,
      latestWeightDate: latestRecord?.measured_at ?? null,
      totalGainKg: metrics.totalGainKg,
      daysTracked: metrics.daysTracked,
      avgDailyGainKg: metrics.avgDailyGainKg,
      weightsCount: metrics.count,
      isStalled: Boolean(stalled),
      stalledNote: stalled
        ? stalled.latestWeightKg - stalled.previousWeightKg < 0
          ? `نزل ${formatNumber(Math.abs(stalled.latestWeightKg - stalled.previousWeightKg), 1)} كجم`
          : 'نمو بطيء أو ثابت'
        : null,
    };
  });

  return {
    farmName: farm.name,
    generatedAt,
    reportDate,
    currency,
    overview: {
      totalPresent: presentAnimals.length,
      totalAnimals: animals.length,
      soldCount: animals.filter((a) => a.status === 'sold').length,
      slaughteredCount: animals.filter((a) => a.status === 'slaughtered').length,
      deadCount: animals.filter((a) => a.status === 'dead').length,
      bySpecies,
      byPurpose,
      barns: barnRows,
      feedTotalValue,
      feedSummary,
      alerts: {
        openAbnormalCases: todaySummary.openAbnormalCases.length,
        dueVaccinations: todaySummary.dueVaccinations.length,
        upcomingBirths: todaySummary.upcomingBirths.length,
        lowFeedItems: todaySummary.lowFeedAlerts.length,
        stalledWeights: stalledAlerts.length,
      },
    },
    profitability: {
      totalPurchaseCost: round2(totalPurchaseCost),
      totalFeedCost: round2(totalFeedCost),
      totalDirectExpenses: round2(totalDirectExpenses),
      totalBarnExpensesShare: round2(totalBarnExpensesShare),
      totalCostAllAnimals: round2(totalCostAllAnimals),
      presentCostToDate: round2(presentCostToDate),
      closedRevenue: round2(closedRevenue),
      closedCost: round2(closedCost),
      realizedNetProfit,
      totalPayableToTraders,
      totalReceivableFromTraders,
      cycles,
      rows: profitRows,
    },
    weights: {
      weighedPresentCount,
      unweighedPresentCount,
      averageLatestWeightKg:
        weighedPresentCount > 0 ? round2(sumPresentLatestWeights / weighedPresentCount) : null,
      totalTrackedGainKg: round2(totalTrackedGainKg),
      averageDailyGainKg:
        adgCount > 0 ? Math.round((adgSum / adgCount) * 1000) / 1000 : null,
      stalledCount: stalledAlerts.length,
      rows: weightRows,
    },
  };
}
