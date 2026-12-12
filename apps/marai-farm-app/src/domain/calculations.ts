import type {
  Animal,
  AnimalFinancial,
  AnimalMove,
  AnimalProfitabilitySummary,
  BirthAlert,
  Breeding,
  Expense,
  FarmSettings,
  FatteningCycle,
  FatteningCycleMetrics,
  FeedConsumption,
  FeedItem,
  HealthEvent,
  LowFeedAlert,
  MotherBreedingAnalytics,
  Species,
  StalledWeightAlert,
  Trader,
  TraderBalanceSummary,
  TraderPayment,
  TraderTransaction,
  WeightMetrics,
  WeightRecord,
  WithdrawalWarning,
} from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parseIsoDateUTC(dateStr: string): number {
  const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatIsoDateUTC(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysToIsoDate(dateStr: string, days: number): string {
  return formatIsoDateUTC(parseIsoDateUTC(dateStr) + days * MS_PER_DAY);
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function daysBetweenInclusive(startDate: string, endDate: string): number {
  const startMs = parseIsoDateUTC(startDate);
  const endMs = parseIsoDateUTC(endDate);
  if (endMs < startMs) return 0;
  return Math.floor((endMs - startMs) / MS_PER_DAY) + 1;
}

export function daysDiff(earlierDate: string, laterDate: string): number {
  return Math.round((parseIsoDateUTC(laterDate) - parseIsoDateUTC(earlierDate)) / MS_PER_DAY);
}

export function overlapDaysInclusive(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): number {
  const startMs = Math.max(parseIsoDateUTC(aStart), parseIsoDateUTC(bStart));
  const endMs = Math.min(parseIsoDateUTC(aEnd), parseIsoDateUTC(bEnd));
  if (endMs < startMs) return 0;
  return Math.floor((endMs - startMs) / MS_PER_DAY) + 1;
}

interface BarnStaySegment {
  barnId: string;
  startDate: string;
  endDate: string;
}

export function buildAnimalBarnSegments(
  animal: Animal,
  animalMoves: AnimalMove[],
  asOfDate: string,
): BarnStaySegment[] {
  const endBoundary = animal.exit_date ?? asOfDate;
  if (parseIsoDateUTC(endBoundary) < parseIsoDateUTC(animal.entry_date)) {
    return [];
  }

  const moves = animalMoves
    .filter((m) => m.animal_id === animal.id && !m.deleted_at)
    .slice()
    .sort((a, b) => {
      const diff = parseIsoDateUTC(a.moved_at) - parseIsoDateUTC(b.moved_at);
      if (diff !== 0) return diff;
      return a.created_at.localeCompare(b.created_at);
    });

  if (moves.length === 0) {
    return [
      {
        barnId: animal.barn_id,
        startDate: animal.entry_date,
        endDate: endBoundary,
      },
    ];
  }

  const segments: BarnStaySegment[] = [];
  const firstMove = moves[0];
  if (
    firstMove.from_barn_id &&
    parseIsoDateUTC(firstMove.moved_at) > parseIsoDateUTC(animal.entry_date)
  ) {
    segments.push({
      barnId: firstMove.from_barn_id,
      startDate: animal.entry_date,
      endDate: addDaysToIsoDate(firstMove.moved_at, -1),
    });
  }

  for (let i = 0; i < moves.length; i++) {
    const current = moves[i];
    const next = moves[i + 1];
    const segStart =
      parseIsoDateUTC(current.moved_at) < parseIsoDateUTC(animal.entry_date)
        ? animal.entry_date
        : current.moved_at;
    const rawEnd = next ? addDaysToIsoDate(next.moved_at, -1) : endBoundary;
    const segEnd =
      parseIsoDateUTC(rawEnd) > parseIsoDateUTC(endBoundary) ? endBoundary : rawEnd;

    if (parseIsoDateUTC(segEnd) >= parseIsoDateUTC(segStart)) {
      segments.push({
        barnId: current.to_barn_id,
        startDate: segStart,
        endDate: segEnd,
      });
    }
  }

  return segments;
}

export function calculateAnimalPresenceDaysInBarn(
  animal: Animal,
  animalMoves: AnimalMove[],
  barnId: string,
  periodStart: string,
  periodEnd: string,
  asOfDate: string,
): number {
  if (animal.deleted_at) return 0;
  const segments = buildAnimalBarnSegments(animal, animalMoves, asOfDate);
  let totalDays = 0;
  for (const seg of segments) {
    if (seg.barnId === barnId) {
      totalDays += overlapDaysInclusive(seg.startDate, seg.endDate, periodStart, periodEnd);
    }
  }
  return totalDays;
}

export function calculateBarnExpenseAllocations(
  expense: Expense,
  animals: Animal[],
  moves: AnimalMove[],
  asOfDate: string,
): Map<string, number> {
  const allocations = new Map<string, number>();
  if (expense.deleted_at || !expense.barn_id || expense.animal_id) {
    return allocations;
  }

  const periodStart = expense.period_start ?? expense.expense_date;
  const periodEnd = expense.period_end ?? expense.expense_date;
  const daysByAnimal = new Map<string, number>();
  let totalAnimalDays = 0;

  for (const animal of animals) {
    if (animal.deleted_at) continue;
    const days = calculateAnimalPresenceDaysInBarn(
      animal,
      moves,
      expense.barn_id,
      periodStart,
      periodEnd,
      asOfDate,
    );
    if (days > 0) {
      daysByAnimal.set(animal.id, days);
      totalAnimalDays += days;
    }
  }

  if (totalAnimalDays === 0) return allocations;

  for (const [animalId, days] of daysByAnimal.entries()) {
    const share = (expense.amount * days) / totalAnimalDays;
    allocations.set(animalId, Math.round(share * 100) / 100);
  }
  return allocations;
}

/**
 * Allocates a feed consumption issue across animals in the target barn (and optionally
 * restricted to a specific fattening cycle) by days present during [period_start, period_end].
 * Zero double-counting: feed purchases sit in inventory and are NOT included in expenses;
 * only issued feed_consumptions are allocated here.
 */
export function calculateFeedConsumptionAllocations(
  consumption: FeedConsumption,
  animals: Animal[],
  moves: AnimalMove[],
  asOfDate: string,
): Map<string, number> {
  const allocations = new Map<string, number>();
  if (consumption.deleted_at) return allocations;

  const eligibleAnimals = animals.filter((a) => {
    if (a.deleted_at) return false;
    if (consumption.fattening_cycle_id) {
      return a.fattening_cycle_id === consumption.fattening_cycle_id;
    }
    return true;
  });

  const daysByAnimal = new Map<string, number>();
  let totalAnimalDays = 0;

  for (const animal of eligibleAnimals) {
    const days = calculateAnimalPresenceDaysInBarn(
      animal,
      moves,
      consumption.barn_id,
      consumption.period_start,
      consumption.period_end,
      asOfDate,
    );
    if (days > 0) {
      daysByAnimal.set(animal.id, days);
      totalAnimalDays += days;
    }
  }

  if (totalAnimalDays === 0) return allocations;

  for (const [animalId, days] of daysByAnimal.entries()) {
    const share = (consumption.total_cost * days) / totalAnimalDays;
    allocations.set(animalId, Math.round(share * 100) / 100);
  }
  return allocations;
}

export function calculateAnimalProfitability(
  animal: Animal,
  financial: AnimalFinancial | undefined,
  expenses: Expense[],
  feedConsumptions: FeedConsumption[],
  allAnimals: Animal[],
  allMoves: AnimalMove[],
  asOfDate: string,
): AnimalProfitabilitySummary {
  const purchasePrice =
    animal.source === 'born_on_farm' ? 0 : Math.max(0, financial?.purchase_price ?? 0);

  let directExpenses = 0;
  let barnExpensesShare = 0;
  let feedCostShare = 0;

  for (const exp of expenses) {
    if (exp.deleted_at) continue;
    if (exp.animal_id === animal.id) {
      directExpenses += exp.amount;
    } else if (exp.barn_id && !exp.animal_id) {
      const allocs = calculateBarnExpenseAllocations(exp, allAnimals, allMoves, asOfDate);
      barnExpensesShare += allocs.get(animal.id) ?? 0;
    }
  }

  for (const cons of feedConsumptions) {
    if (cons.deleted_at) continue;
    const allocs = calculateFeedConsumptionAllocations(cons, allAnimals, allMoves, asOfDate);
    feedCostShare += allocs.get(animal.id) ?? 0;
  }

  directExpenses = Math.round(directExpenses * 100) / 100;
  barnExpensesShare = Math.round(barnExpensesShare * 100) / 100;
  feedCostShare = Math.round(feedCostShare * 100) / 100;

  const totalCostToDate =
    Math.round((purchasePrice + directExpenses + barnExpensesShare + feedCostShare) * 100) / 100;

  let salePrice = 0;
  let netProfit: number | null = null;

  if (animal.status === 'present') {
    salePrice = 0;
    netProfit = null;
  } else if (animal.status === 'dead') {
    salePrice = 0;
    netProfit = Math.round((0 - totalCostToDate) * 100) / 100;
  } else {
    salePrice = Math.max(0, financial?.sale_price ?? 0);
    netProfit = Math.round((salePrice - totalCostToDate) * 100) / 100;
  }

  return {
    animalId: animal.id,
    purchasePrice,
    directExpenses,
    barnExpensesShare,
    feedCostShare,
    totalCostToDate,
    salePrice,
    netProfit,
    status: animal.status,
  };
}

/**
 * Distributes a batch purchase total price across heads either proportionally by weight
 * or equally, guaranteeing the exact sum equals totalPrice down to 0.01.
 */
export function distributeBatchPurchasePrice(
  totalPrice: number,
  heads: Array<{ entry_weight_kg?: number | null }>,
  mode: 'by_weight' | 'equal',
): number[] {
  if (heads.length === 0) return [];
  const total = Math.max(0, Math.round(totalPrice * 100) / 100);
  const weights = heads.map((h) => Math.max(0, Number(h.entry_weight_kg) || 0));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  const useWeights = mode === 'by_weight' && totalWeight > 0 && weights.every((w) => w > 0);
  const prices: number[] = [];
  let runningSum = 0;

  for (let i = 0; i < heads.length; i++) {
    if (i === heads.length - 1) {
      prices.push(Math.max(0, Math.round((total - runningSum) * 100) / 100));
    } else {
      const ratio = useWeights ? weights[i] / totalWeight : 1 / heads.length;
      const share = Math.round(total * ratio * 100) / 100;
      prices.push(share);
      runningSum = Math.round((runningSum + share) * 100) / 100;
    }
  }
  return prices;
}

export function computeSalePrice(
  mode: 'per_head' | 'per_kg',
  headPrice: number,
  weightKg: number,
  pricePerKg: number,
): number {
  if (mode === 'per_head') {
    return Math.max(0, Math.round(headPrice * 100) / 100);
  }
  return Math.max(0, Math.round(weightKg * pricePerKg * 100) / 100);
}

export function getActiveWithdrawalWarning(
  healthEvents: HealthEvent[],
  animalId: string,
  targetDate: string,
): WithdrawalWarning | null {
  const targetMs = parseIsoDateUTC(targetDate);
  let activeWarning: WithdrawalWarning | null = null;

  for (const ev of healthEvents) {
    if (ev.deleted_at || ev.animal_id !== animalId) continue;
    if (!(ev.withdrawal_days > 0)) continue;
    const until = ev.withdrawal_until ?? addDaysToIsoDate(ev.event_date, ev.withdrawal_days);
    const untilMs = parseIsoDateUTC(until);
    if (untilMs > targetMs) {
      const daysRemaining = Math.ceil((untilMs - targetMs) / MS_PER_DAY);
      if (!activeWarning || daysRemaining > activeWarning.daysRemaining) {
        activeWarning = {
          healthEvent: ev,
          withdrawalUntil: until,
          daysRemaining,
        };
      }
    }
  }
  return activeWarning;
}

export function calculateWeightMetrics(weights: WeightRecord[]): WeightMetrics {
  const active = weights
    .filter((w) => !w.deleted_at)
    .slice()
    .sort((a, b) => {
      const diff = parseIsoDateUTC(a.measured_at) - parseIsoDateUTC(b.measured_at);
      if (diff !== 0) return diff;
      return a.created_at.localeCompare(b.created_at);
    });

  if (active.length === 0) {
    return {
      entryWeightKg: null,
      latestWeightKg: null,
      totalGainKg: null,
      avgDailyGainKg: null,
      daysTracked: 0,
      count: 0,
    };
  }

  const first = active[0];
  const last = active[active.length - 1];
  const entryWeightKg = first.weight_kg;
  const latestWeightKg = last.weight_kg;

  if (active.length === 1) {
    return {
      entryWeightKg,
      latestWeightKg,
      totalGainKg: 0,
      avgDailyGainKg: null,
      daysTracked: 0,
      count: 1,
    };
  }

  const totalGainKg = Math.round((latestWeightKg - entryWeightKg) * 100) / 100;
  const daysTracked = Math.max(
    0,
    Math.floor((parseIsoDateUTC(last.measured_at) - parseIsoDateUTC(first.measured_at)) / MS_PER_DAY),
  );
  const avgDailyGainKg =
    daysTracked > 0 ? Math.round((totalGainKg / daysTracked) * 1000) / 1000 : null;

  return {
    entryWeightKg,
    latestWeightKg,
    totalGainKg,
    avgDailyGainKg,
    daysTracked,
    count: active.length,
  };
}

export function getStalledWeightAnimals(
  animals: Animal[],
  weights: WeightRecord[],
  settings: Pick<
    FarmSettings,
    'stalled_weight_min_days' | 'stalled_cattle_min_adg_kg' | 'stalled_sheep_min_adg_kg'
  >,
): StalledWeightAlert[] {
  const alerts: StalledWeightAlert[] = [];
  const weightsByAnimal = new Map<string, WeightRecord[]>();
  for (const w of weights) {
    if (w.deleted_at) continue;
    const list = weightsByAnimal.get(w.animal_id) ?? [];
    list.push(w);
    weightsByAnimal.set(w.animal_id, list);
  }

  for (const animal of animals) {
    if (animal.deleted_at || animal.status !== 'present') continue;
    const list = (weightsByAnimal.get(animal.id) ?? []).slice().sort((a, b) => {
      const diff = parseIsoDateUTC(a.measured_at) - parseIsoDateUTC(b.measured_at);
      return diff !== 0 ? diff : a.created_at.localeCompare(b.created_at);
    });
    if (list.length < 2) continue;

    const prev = list[list.length - 2];
    const latest = list[list.length - 1];
    const daysBetween = daysDiff(prev.measured_at, latest.measured_at);
    if (daysBetween < settings.stalled_weight_min_days) continue;

    const gain = latest.weight_kg - prev.weight_kg;
    const adg = Math.round((gain / daysBetween) * 1000) / 1000;
    const threshold =
      animal.species === 'sheep'
        ? settings.stalled_sheep_min_adg_kg
        : settings.stalled_cattle_min_adg_kg;

    if (gain <= 0 || adg < threshold) {
      alerts.push({
        animal,
        previousWeightKg: prev.weight_kg,
        latestWeightKg: latest.weight_kg,
        daysBetween,
        adgKgPerDay: adg,
      });
    }
  }
  return alerts.sort((a, b) => a.adgKgPerDay - b.adgKgPerDay);
}

export function calculateFatteningCycleMetrics(
  cycle: FatteningCycle,
  animals: Animal[],
  financials: AnimalFinancial[],
  expenses: Expense[],
  feedConsumptions: FeedConsumption[],
  moves: AnimalMove[],
  weights: WeightRecord[],
  asOfDate: string,
): FatteningCycleMetrics {
  const cycleAnimals = animals.filter(
    (a) => !a.deleted_at && a.fattening_cycle_id === cycle.id,
  );
  const finMap = new Map(financials.filter((f) => !f.deleted_at).map((f) => [f.animal_id, f]));

  let totalWeightGainKg = 0;
  let totalFeedCost = 0;
  let totalOperatingCost = 0;
  let totalPurchaseCost = 0;
  let totalSalesRevenue = 0;

  for (const animal of cycleAnimals) {
    const prof = calculateAnimalProfitability(
      animal,
      finMap.get(animal.id),
      expenses,
      feedConsumptions,
      animals,
      moves,
      asOfDate,
    );
    totalPurchaseCost += prof.purchasePrice;
    totalFeedCost += prof.feedCostShare;
    totalOperatingCost += prof.directExpenses + prof.barnExpensesShare + prof.feedCostShare;
    if (animal.status === 'sold' || animal.status === 'slaughtered') {
      totalSalesRevenue += prof.salePrice;
    }

    const wMetrics = calculateWeightMetrics(weights.filter((w) => w.animal_id === animal.id));
    if (wMetrics.totalGainKg !== null && wMetrics.count >= 2) {
      totalWeightGainKg += wMetrics.totalGainKg;
    }
  }

  totalWeightGainKg = Math.round(totalWeightGainKg * 100) / 100;
  totalFeedCost = Math.round(totalFeedCost * 100) / 100;
  totalOperatingCost = Math.round(totalOperatingCost * 100) / 100;
  totalPurchaseCost = Math.round(totalPurchaseCost * 100) / 100;
  totalSalesRevenue = Math.round(totalSalesRevenue * 100) / 100;

  const costPerKgGain =
    totalWeightGainKg > 0
      ? Math.round((totalOperatingCost / totalWeightGainKg) * 100) / 100
      : null;

  const netProfit =
    Math.round((totalSalesRevenue - totalPurchaseCost - totalOperatingCost) * 100) / 100;

  return {
    cycle,
    animalCount: cycleAnimals.length,
    presentCount: cycleAnimals.filter((a) => a.status === 'present').length,
    soldCount: cycleAnimals.filter((a) => a.status === 'sold' || a.status === 'slaughtered').length,
    totalWeightGainKg,
    totalFeedCost,
    totalOperatingCost,
    totalPurchaseCost,
    totalSalesRevenue,
    costPerKgGain,
    netProfit,
  };
}

export function getGestationDaysForSpecies(
  species: Species,
  settings: Pick<
    FarmSettings,
    'cow_gestation_days' | 'buffalo_gestation_days' | 'sheep_gestation_days'
  >,
): number {
  switch (species) {
    case 'cow':
      return settings.cow_gestation_days;
    case 'buffalo':
      return settings.buffalo_gestation_days;
    case 'sheep':
      return settings.sheep_gestation_days;
  }
}

export function getBirthAlertThresholdDays(
  species: Species,
  settings: Pick<FarmSettings, 'large_birth_alert_days' | 'sheep_birth_alert_days'>,
): number {
  return species === 'sheep' ? settings.sheep_birth_alert_days : settings.large_birth_alert_days;
}

export function calculateExpectedBirthDate(
  inseminationDate: string,
  species: Species,
  settings: Pick<
    FarmSettings,
    'cow_gestation_days' | 'buffalo_gestation_days' | 'sheep_gestation_days'
  >,
): string {
  const days = getGestationDaysForSpecies(species, settings);
  return addDaysToIsoDate(inseminationDate, days);
}

export function getUpcomingBirthAlerts(
  breedings: Breeding[],
  animals: Animal[],
  settings: Pick<FarmSettings, 'large_birth_alert_days' | 'sheep_birth_alert_days'>,
  todayDate: string,
): BirthAlert[] {
  const animalMap = new Map(animals.filter((a) => !a.deleted_at).map((a) => [a.id, a]));
  const todayMs = parseIsoDateUTC(todayDate);
  const alerts: BirthAlert[] = [];

  for (const b of breedings) {
    if (b.deleted_at || b.pregnancy_status !== 'confirmed') continue;
    const animal = animalMap.get(b.animal_id);
    if (!animal || animal.status !== 'present') continue;

    const expectedMs = parseIsoDateUTC(b.expected_birth_date);
    const daysRemaining = Math.round((expectedMs - todayMs) / MS_PER_DAY);
    const threshold = getBirthAlertThresholdDays(animal.species, settings);

    if (daysRemaining <= threshold) {
      alerts.push({
        breeding: b,
        animal,
        daysRemaining,
        isOverdue: daysRemaining < 0,
      });
    }
  }
  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export function calculateMotherBreedingAnalytics(
  mother: Animal,
  allBreedings: Breeding[],
  allAnimals: Animal[],
  allFinancials: AnimalFinancial[],
  allExpenses: Expense[],
  allFeedConsumptions: FeedConsumption[],
  allMoves: AnimalMove[],
  asOfDate: string,
): MotherBreedingAnalytics {
  const finMap = new Map(allFinancials.filter((f) => !f.deleted_at).map((f) => [f.animal_id, f]));
  const motherBreedings = allBreedings
    .filter((b) => !b.deleted_at && b.animal_id === mother.id)
    .slice()
    .sort((a, b) => a.insemination_date.localeCompare(b.insemination_date));

  const birthDates = motherBreedings
    .filter((b) => b.pregnancy_status === 'born' && b.actual_birth_date)
    .map((b) => b.actual_birth_date!)
    .sort();

  const calvingIntervalsDays: number[] = [];
  for (let i = 1; i < birthDates.length; i++) {
    calvingIntervalsDays.push(daysDiff(birthDates[i - 1], birthDates[i]));
  }
  const latestCalvingIntervalDays =
    calvingIntervalsDays.length > 0 ? calvingIntervalsDays[calvingIntervalsDays.length - 1] : null;

  const offspring = allAnimals.filter((a) => !a.deleted_at && a.mother_id === mother.id);
  let offspringTotalValue = 0;
  for (const child of offspring) {
    const fin = finMap.get(child.id);
    if (child.status === 'sold' || child.status === 'slaughtered') {
      offspringTotalValue += fin?.sale_price ?? 0;
    } else if (child.status === 'present') {
      offspringTotalValue += fin?.estimated_value ?? 0;
    }
  }
  offspringTotalValue = Math.round(offspringTotalValue * 100) / 100;

  const motherProf = calculateAnimalProfitability(
    mother,
    finMap.get(mother.id),
    allExpenses,
    allFeedConsumptions,
    allAnimals,
    allMoves,
    asOfDate,
  );

  // Culling rules
  const cullingReasons: string[] = [];
  const failedAttempts = motherBreedings.filter(
    (b) => b.pregnancy_status === 'negative' || b.pregnancy_status === 'aborted',
  ).length;
  if (failedAttempts >= 2) {
    cullingReasons.push(`تعدد التلقيح الفاشل أو الإجهاض (${failedAttempts} مرات)`);
  }

  const maxInterval = mother.species === 'sheep' ? 240 : 420;
  if (latestCalvingIntervalDays !== null && latestCalvingIntervalDays > maxInterval) {
    cullingReasons.push(`طول المسافة بين الولادتين (${latestCalvingIntervalDays} يوم)`);
  }

  const daysInFarm = daysDiff(mother.entry_date, asOfDate);
  if (
    daysInFarm >= 365 &&
    offspring.length === 0 &&
    motherBreedings.every((b) => b.pregnancy_status !== 'confirmed')
  ) {
    cullingReasons.push('أم موجودة منذ أكثر من سنة بدون ولادة أو حمل مؤكد');
  }

  if (mother.culling_flagged) {
    cullingReasons.push('مرشحة للاستبعاد بقرار المالك');
  }

  return {
    animal: mother,
    birthsCount: birthDates.length,
    offspringCount: offspring.length,
    offspringTotalValue,
    motherCostToDate: motherProf.totalCostToDate,
    calvingIntervalsDays,
    latestCalvingIntervalDays,
    cullingCandidate: cullingReasons.length > 0,
    cullingReasons,
  };
}

export function getLowFeedAlerts(feedItems: FeedItem[]): LowFeedAlert[] {
  const alerts: LowFeedAlert[] = [];
  for (const item of feedItems) {
    if (item.deleted_at) continue;
    const estDays =
      item.daily_ration_hint_kg > 0
        ? Math.floor(item.current_stock_kg / item.daily_ration_hint_kg)
        : null;
    if (item.current_stock_kg <= item.reorder_threshold_kg || (estDays !== null && estDays <= 7)) {
      alerts.push({
        feedItem: item,
        estimatedDaysRemaining: estDays,
      });
    }
  }
  return alerts.sort((a, b) => a.feedItem.current_stock_kg - b.feedItem.current_stock_kg);
}

export function calculateTraderBalances(
  traders: Trader[],
  transactions: TraderTransaction[],
  payments: TraderPayment[],
): TraderBalanceSummary[] {
  return traders
    .filter((t) => !t.deleted_at)
    .map((trader) => {
      const txList = transactions.filter((tx) => !tx.deleted_at && tx.trader_id === trader.id);
      const payList = payments.filter((p) => !p.deleted_at && p.trader_id === trader.id);

      let totalPurchases = 0;
      let totalSales = 0;
      let paidAtTx = 0;
      let receivedAtTx = 0;

      for (const tx of txList) {
        if (tx.direction === 'purchase_from_trader') {
          totalPurchases += tx.total_amount;
          paidAtTx += tx.paid_amount;
        } else {
          totalSales += tx.total_amount;
          receivedAtTx += tx.paid_amount;
        }
      }

      const paidSeparately = payList
        .filter((p) => p.direction === 'paid_to_trader')
        .reduce((s, p) => s + p.amount, 0);
      const receivedSeparately = payList
        .filter((p) => p.direction === 'received_from_trader')
        .reduce((s, p) => s + p.amount, 0);

      const totalPaidToTrader = Math.round((paidAtTx + paidSeparately) * 100) / 100;
      const totalReceivedFromTrader = Math.round((receivedAtTx + receivedSeparately) * 100) / 100;

      // Positive netPayable = we owe trader; Positive netReceivable = trader owes us
      const payableBalance = totalPurchases - totalPaidToTrader;
      const receivableBalance = totalSales - totalReceivedFromTrader;
      const net = Math.round((payableBalance - receivableBalance) * 100) / 100;

      return {
        trader,
        totalPurchases: Math.round(totalPurchases * 100) / 100,
        totalSales: Math.round(totalSales * 100) / 100,
        totalPaidToTrader,
        totalReceivedFromTrader,
        netPayableToTrader: net > 0 ? net : 0,
        netReceivableFromTrader: net < 0 ? Math.abs(net) : 0,
      };
    });
}
