import { describe, expect, it } from 'vitest';
import {
  calculateAnimalPresenceDaysInBarn,
  calculateAnimalProfitability,
  calculateBarnExpenseAllocations,
  calculateExpectedBirthDate,
  calculateFatteningCycleMetrics,
  calculateFeedConsumptionAllocations,
  calculateMotherBreedingAnalytics,
  calculateTraderBalances,
  calculateWeightMetrics,
  computeSalePrice,
  distributeBatchPurchasePrice,
  getActiveWithdrawalWarning,
  getLowFeedAlerts,
  getStalledWeightAnimals,
  getUpcomingBirthAlerts,
} from './calculations';
import type {
  Animal,
  AnimalFinancial,
  AnimalMove,
  Breeding,
  Expense,
  FarmSettings,
  FatteningCycle,
  FeedConsumption,
  FeedItem,
  HealthEvent,
  Trader,
  TraderPayment,
  TraderTransaction,
  WeightRecord,
} from './types';

const FARM_ID = 'farm-1';
const NOW = '2026-12-01T00:00:00.000Z';

function makeAnimal(overrides: Partial<Animal> & { id: string; ear_tag: string }): Animal {
  return {
    farm_id: FARM_ID,
    species: 'cow',
    sex: 'male',
    purpose: 'fattening',
    fattening_cycle_id: null,
    approx_birth_date: '2025-01-01',
    source: 'purchase',
    barn_id: 'barn-1',
    mother_id: null,
    status: 'present',
    entry_date: '2026-11-01',
    exit_date: null,
    culling_flagged: false,
    notes: '',
    created_at: NOW,
    updated_at: NOW,
    deleted_at: null,
    ...overrides,
  };
}

function makeFinancial(
  overrides: Partial<AnimalFinancial> & { id: string; animal_id: string },
): AnimalFinancial {
  return {
    farm_id: FARM_ID,
    purchase_price: 0,
    sale_price: null,
    sale_date: null,
    sale_pricing_mode: null,
    sale_weight_kg: null,
    price_per_kg: null,
    estimated_value: null,
    purchase_trader_id: null,
    sale_trader_id: null,
    created_at: NOW,
    updated_at: NOW,
    deleted_at: null,
    ...overrides,
  };
}

const defaultSettings: FarmSettings = {
  id: 'set-1',
  farm_id: FARM_ID,
  cow_gestation_days: 283,
  buffalo_gestation_days: 310,
  sheep_gestation_days: 150,
  large_birth_alert_days: 30,
  sheep_birth_alert_days: 14,
  stalled_weight_min_days: 14,
  stalled_cattle_min_adg_kg: 0.3,
  stalled_sheep_min_adg_kg: 0.08,
  currency: 'ج.م',
  created_at: NOW,
  updated_at: NOW,
  deleted_at: null,
};

describe('Barn expense & feed consumption allocation by animal-days', () => {
  it('allocates barn expense proportionally across animals by days present', () => {
    const a1 = makeAnimal({ id: 'a1', ear_tag: 'B-1', barn_id: 'barn-1', entry_date: '2026-12-01' });
    const a2 = makeAnimal({ id: 'a2', ear_tag: 'B-2', barn_id: 'barn-2', entry_date: '2026-12-01' });

    const moves: AnimalMove[] = [
      {
        id: 'm1',
        farm_id: FARM_ID,
        animal_id: 'a1',
        from_barn_id: null,
        to_barn_id: 'barn-1',
        moved_at: '2026-12-01',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'm2',
        farm_id: FARM_ID,
        animal_id: 'a2',
        from_barn_id: null,
        to_barn_id: 'barn-1',
        moved_at: '2026-12-01',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'm3',
        farm_id: FARM_ID,
        animal_id: 'a2',
        from_barn_id: 'barn-1',
        to_barn_id: 'barn-2',
        moved_at: '2026-12-06', // a2 was in barn-1 for Dec 1..5 = 5 days
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];

    const expense: Expense = {
      id: 'exp-1',
      farm_id: FARM_ID,
      animal_id: null,
      barn_id: 'barn-1',
      health_event_id: null,
      category: 'labor',
      description: 'عمالة ١٠ أيام',
      amount: 1500,
      expense_date: '2026-12-01',
      period_start: '2026-12-01',
      period_end: '2026-12-10',
      created_at: NOW,
      updated_at: NOW,
      deleted_at: null,
    };

    const daysA1 = calculateAnimalPresenceDaysInBarn(a1, moves, 'barn-1', '2026-12-01', '2026-12-10', '2026-12-10');
    const daysA2 = calculateAnimalPresenceDaysInBarn(a2, moves, 'barn-1', '2026-12-01', '2026-12-10', '2026-12-10');
    expect(daysA1).toBe(10);
    expect(daysA2).toBe(5);

    const allocs = calculateBarnExpenseAllocations(expense, [a1, a2], moves, '2026-12-10');
    expect(allocs.get('a1')).toBe(1000);
    expect(allocs.get('a2')).toBe(500);
  });

  it('allocates feed consumption only to matching fattening cycle without double-counting', () => {
    const cycleA = makeAnimal({
      id: 'a1',
      ear_tag: 'F-1',
      barn_id: 'barn-1',
      fattening_cycle_id: 'cyc-1',
      entry_date: '2026-12-01',
    });
    const otherAnimal = makeAnimal({
      id: 'a2',
      ear_tag: 'F-2',
      barn_id: 'barn-1',
      fattening_cycle_id: 'cyc-2',
      entry_date: '2026-12-01',
    });

    const cons: FeedConsumption = {
      id: 'fc-1',
      farm_id: FARM_ID,
      feed_item_id: 'feed-1',
      barn_id: 'barn-1',
      fattening_cycle_id: 'cyc-1',
      qty_kg: 100,
      cost_per_kg: 14,
      total_cost: 1400,
      consumption_date: '2026-12-05',
      period_start: '2026-12-01',
      period_end: '2026-12-05',
      notes: '',
      created_at: NOW,
      updated_at: NOW,
      deleted_at: null,
    };

    const allocs = calculateFeedConsumptionAllocations(cons, [cycleA, otherAnimal], [], '2026-12-05');
    expect(allocs.get('a1')).toBe(1400);
    expect(allocs.get('a2')).toBeUndefined();
  });

  it('stops counting days after animal exit_date', () => {
    const soldAnimal = makeAnimal({
      id: 'a1',
      ear_tag: 'B-1',
      barn_id: 'barn-1',
      status: 'sold',
      entry_date: '2026-12-01',
      exit_date: '2026-12-04',
    });
    const activeAnimal = makeAnimal({
      id: 'a2',
      ear_tag: 'B-2',
      barn_id: 'barn-1',
      status: 'present',
      entry_date: '2026-12-01',
    });

    const daysSold = calculateAnimalPresenceDaysInBarn(
      soldAnimal,
      [],
      'barn-1',
      '2026-12-01',
      '2026-12-12',
      '2026-12-12',
    );
    const daysActive = calculateAnimalPresenceDaysInBarn(
      activeAnimal,
      [],
      'barn-1',
      '2026-12-01',
      '2026-12-12',
      '2026-12-12',
    );

    expect(daysSold).toBe(4);
    expect(daysActive).toBe(12);
  });
});

describe('Animal profitability, batch purchase, and sale pricing', () => {
  it('calculates net profit = sale - purchase - direct - barn - feed consumption', () => {
    const a1 = makeAnimal({
      id: 'a1',
      ear_tag: 'B-10',
      barn_id: 'barn-1',
      status: 'sold',
      entry_date: '2026-12-01',
      exit_date: '2026-12-10',
    });
    const fin = makeFinancial({
      id: 'f1',
      animal_id: 'a1',
      purchase_price: 30000,
      sale_price: 46000,
      sale_date: '2026-12-10',
    });
    const expenses: Expense[] = [
      {
        id: 'e1',
        farm_id: FARM_ID,
        animal_id: 'a1',
        barn_id: null,
        health_event_id: 'h1',
        category: 'treatment',
        description: 'علاج',
        amount: 500,
        expense_date: '2026-12-05',
        period_start: null,
        period_end: null,
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'e2',
        farm_id: FARM_ID,
        animal_id: null,
        barn_id: 'barn-1',
        health_event_id: null,
        category: 'labor',
        description: 'عمالة العنبر',
        amount: 2500,
        expense_date: '2026-12-01',
        period_start: '2026-12-01',
        period_end: '2026-12-10',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const feedConsumptions: FeedConsumption[] = [
      {
        id: 'fc-1',
        farm_id: FARM_ID,
        feed_item_id: 'fi-1',
        barn_id: 'barn-1',
        fattening_cycle_id: null,
        qty_kg: 100,
        cost_per_kg: 10,
        total_cost: 1000,
        consumption_date: '2026-12-05',
        period_start: '2026-12-01',
        period_end: '2026-12-10',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];

    const summary = calculateAnimalProfitability(
      a1,
      fin,
      expenses,
      feedConsumptions,
      [a1],
      [],
      '2026-12-10',
    );
    expect(summary.feedCostShare).toBe(1000);
    expect(summary.totalCostToDate).toBe(34000);
    expect(summary.netProfit).toBe(12000);
  });

  it('forces purchase_price = 0 for born_on_farm and treats dead animal as full cost loss', () => {
    const calf = makeAnimal({
      id: 'c1',
      ear_tag: 'B-99',
      source: 'born_on_farm',
      status: 'dead',
      entry_date: '2026-12-01',
      exit_date: '2026-12-05',
    });
    const fin = makeFinancial({
      id: 'f-ignore',
      animal_id: 'c1',
      purchase_price: 9999,
      sale_price: 5000,
    });
    const exp: Expense = {
      id: 'e1',
      farm_id: FARM_ID,
      animal_id: 'c1',
      barn_id: null,
      health_event_id: null,
      category: 'treatment',
      description: 'رعاية بيطرية',
      amount: 600,
      expense_date: '2026-12-03',
      period_start: null,
      period_end: null,
      created_at: NOW,
      updated_at: NOW,
      deleted_at: null,
    };

    const summary = calculateAnimalProfitability(calf, fin, [exp], [], [calf], [], '2026-12-10');
    expect(summary.purchasePrice).toBe(0);
    expect(summary.salePrice).toBe(0);
    expect(summary.netProfit).toBe(-600);
  });

  it('distributes batch purchase price by weight and equally with exact total reconciliation', () => {
    const byWeight = distributeBatchPurchasePrice(
      100000,
      [{ entry_weight_kg: 200 }, { entry_weight_kg: 300 }, { entry_weight_kg: 500 }],
      'by_weight',
    );
    expect(byWeight).toEqual([20000, 30000, 50000]);

    const equalWithRounding = distributeBatchPurchasePrice(
      10000,
      [{}, {}, {}],
      'equal',
    );
    expect(equalWithRounding.reduce((s, n) => s + n, 0)).toBeCloseTo(10000, 2);
  });

  it('computes sale price accurately for per_head and per_kg', () => {
    expect(computeSalePrice('per_head', 42000, 500, 180)).toBe(42000);
    expect(computeSalePrice('per_kg', 0, 480, 185)).toBe(88800);
  });
});

describe('Drug withdrawal warning & Stalled weight alerts', () => {
  it('blocks sale while inside withdrawal_until window and clears on or after withdrawal_until', () => {
    const events: HealthEvent[] = [
      {
        id: 'h1',
        farm_id: FARM_ID,
        animal_id: 'a1',
        event_date: '2026-12-05',
        description: 'التهاب رئوي',
        treatment: 'أوكسي تتراسيكلين',
        withdrawal_days: 14,
        withdrawal_until: '2026-12-19',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];

    const blocked = getActiveWithdrawalWarning(events, 'a1', '2026-12-12');
    expect(blocked).not.toBeNull();
    expect(blocked?.daysRemaining).toBe(7);

    const cleared = getActiveWithdrawalWarning(events, 'a1', '2026-12-19');
    expect(cleared).toBeNull();
  });

  it('flags animals whose ADG over >= min days falls below species threshold', () => {
    const stalled = makeAnimal({ id: 's1', ear_tag: 'B-107', species: 'cow' });
    const growing = makeAnimal({ id: 'g1', ear_tag: 'B-108', species: 'cow' });
    const weights: WeightRecord[] = [
      {
        id: 'w1',
        farm_id: FARM_ID,
        animal_id: 's1',
        weight_kg: 300,
        measured_at: '2026-11-15',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'w2',
        farm_id: FARM_ID,
        animal_id: 's1',
        weight_kg: 301, // +1 kg in 20 days = 0.05 kg/day (< 0.3)
        measured_at: '2026-12-05',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'w3',
        farm_id: FARM_ID,
        animal_id: 'g1',
        weight_kg: 300,
        measured_at: '2026-11-15',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'w4',
        farm_id: FARM_ID,
        animal_id: 'g1',
        weight_kg: 330, // +30 kg in 20 days = 1.5 kg/day
        measured_at: '2026-12-05',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];

    const alerts = getStalledWeightAnimals([stalled, growing], weights, defaultSettings);
    expect(alerts.map((a) => a.animal.ear_tag)).toEqual(['B-107']);
    expect(alerts[0].adgKgPerDay).toBe(0.05);
  });
});

describe('Fattening cycles, Breeding analytics, Feed alerts & Traders', () => {
  it('computes fattening cycle costPerKgGain and netProfit', () => {
    const cycle: FatteningCycle = {
      id: 'cyc-1',
      farm_id: FARM_ID,
      name: 'دفعة الخريف',
      barn_id: 'barn-1',
      species: 'cow',
      start_date: '2026-09-01',
      end_date: '2026-12-01',
      status: 'closed',
      notes: '',
      created_at: NOW,
      updated_at: NOW,
      deleted_at: null,
    };
    const steer = makeAnimal({
      id: 'st-1',
      ear_tag: 'F-1',
      fattening_cycle_id: 'cyc-1',
      status: 'sold',
      entry_date: '2026-09-01',
      exit_date: '2026-12-01',
    });
    const fin = makeFinancial({
      id: 'fin-1',
      animal_id: 'st-1',
      purchase_price: 25000,
      sale_price: 45000,
      sale_date: '2026-12-01',
    });
    const cons: FeedConsumption[] = [
      {
        id: 'fc-1',
        farm_id: FARM_ID,
        feed_item_id: 'feed-1',
        barn_id: 'barn-1',
        fattening_cycle_id: 'cyc-1',
        qty_kg: 500,
        cost_per_kg: 12,
        total_cost: 6000,
        consumption_date: '2026-10-15',
        period_start: '2026-09-01',
        period_end: '2026-12-01',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const weights: WeightRecord[] = [
      {
        id: 'w1',
        farm_id: FARM_ID,
        animal_id: 'st-1',
        weight_kg: 220,
        measured_at: '2026-09-01',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'w2',
        farm_id: FARM_ID,
        animal_id: 'st-1',
        weight_kg: 340, // +120 kg
        measured_at: '2026-12-01',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];

    const metrics = calculateFatteningCycleMetrics(
      cycle,
      [steer],
      [fin],
      [],
      cons,
      [],
      weights,
      '2026-12-01',
    );
    expect(metrics.totalWeightGainKg).toBe(120);
    expect(metrics.totalFeedCost).toBe(6000);
    expect(metrics.costPerKgGain).toBe(50); // 6000 / 120
    expect(metrics.netProfit).toBe(14000); // 45000 - 25000 - 6000
  });

  it('computes calving interval, offspring value, and flags culling candidate on repeated failure', () => {
    const mother = makeAnimal({
      id: 'm1',
      ear_tag: 'B-102',
      sex: 'female',
      purpose: 'breeding',
      entry_date: '2024-01-01',
    });
    const calf = makeAnimal({
      id: 'c1',
      ear_tag: 'C-1',
      mother_id: 'm1',
      source: 'born_on_farm',
      status: 'present',
      entry_date: '2026-02-01',
    });
    const breedings: Breeding[] = [
      {
        id: 'b1',
        farm_id: FARM_ID,
        animal_id: 'm1',
        insemination_date: '2024-03-01',
        sire_info: '',
        pregnancy_status: 'born',
        expected_birth_date: '2024-12-10',
        actual_birth_date: '2025-01-01',
        outcome: 'born',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'b2',
        farm_id: FARM_ID,
        animal_id: 'm1',
        insemination_date: '2025-04-20',
        sire_info: '',
        pregnancy_status: 'born',
        expected_birth_date: '2026-01-28',
        actual_birth_date: '2026-02-01',
        outcome: 'born',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'b3',
        farm_id: FARM_ID,
        animal_id: 'm1',
        insemination_date: '2026-05-01',
        sire_info: '',
        pregnancy_status: 'negative',
        expected_birth_date: '2027-02-08',
        actual_birth_date: null,
        outcome: null,
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'b4',
        farm_id: FARM_ID,
        animal_id: 'm1',
        insemination_date: '2026-07-01',
        sire_info: '',
        pregnancy_status: 'negative',
        expected_birth_date: '2027-04-10',
        actual_birth_date: null,
        outcome: null,
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const financials: AnimalFinancial[] = [
      makeFinancial({ id: 'fm', animal_id: 'm1', purchase_price: 40000 }),
      makeFinancial({ id: 'fc', animal_id: 'c1', estimated_value: 15000 }),
    ];

    const analytics = calculateMotherBreedingAnalytics(
      mother,
      breedings,
      [mother, calf],
      financials,
      [],
      [],
      [],
      '2026-12-12',
    );
    expect(analytics.birthsCount).toBe(2);
    expect(analytics.latestCalvingIntervalDays).toBe(396);
    expect(analytics.offspringTotalValue).toBe(15000);
    expect(analytics.cullingCandidate).toBe(true);
  });

  it('detects low feed alerts and calculates trader credit balances', () => {
    const feedItems: FeedItem[] = [
      {
        id: 'f1',
        farm_id: FARM_ID,
        name: 'سيلاج ذرة',
        current_stock_kg: 180,
        avg_cost_per_kg: 3,
        reorder_threshold_kg: 300,
        daily_ration_hint_kg: 60,
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const low = getLowFeedAlerts(feedItems);
    expect(low.length).toBe(1);
    expect(low[0].estimatedDaysRemaining).toBe(3);

    const traders: Trader[] = [
      {
        id: 't1',
        farm_id: FARM_ID,
        name: 'الحاج محمود',
        phone: '0100',
        type: 'both',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const txs: TraderTransaction[] = [
      {
        id: 'tx1',
        farm_id: FARM_ID,
        trader_id: 't1',
        direction: 'purchase_from_trader',
        reference_type: 'animal_batch',
        reference_id: 'cyc-1',
        transaction_date: '2026-12-01',
        total_amount: 50000,
        paid_amount: 20000,
        payment_mode: 'credit',
        description: 'دفعة عجول',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const pays: TraderPayment[] = [
      {
        id: 'p1',
        farm_id: FARM_ID,
        trader_id: 't1',
        direction: 'paid_to_trader',
        amount: 10000,
        payment_date: '2026-12-05',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];

    const balances = calculateTraderBalances(traders, txs, pays);
    expect(balances[0].netPayableToTrader).toBe(20000);
    expect(balances[0].netReceivableFromTrader).toBe(0);
  });

  it('computes weight metrics, expected birth dates, and upcoming birth alerts', () => {
    const weights: WeightRecord[] = [
      {
        id: 'w1',
        farm_id: FARM_ID,
        animal_id: 'a1',
        weight_kg: 200,
        measured_at: '2026-11-01',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'w2',
        farm_id: FARM_ID,
        animal_id: 'a1',
        weight_kg: 245,
        measured_at: '2026-12-01',
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const metrics = calculateWeightMetrics(weights);
    expect(metrics.totalGainKg).toBe(45);
    expect(metrics.avgDailyGainKg).toBe(1.5);

    expect(calculateExpectedBirthDate('2026-01-01', 'cow', defaultSettings)).toBe('2026-10-11');
    expect(calculateExpectedBirthDate('2026-01-01', 'buffalo', defaultSettings)).toBe('2026-11-07');
    expect(calculateExpectedBirthDate('2026-01-01', 'sheep', defaultSettings)).toBe('2026-05-31');

    const cow = makeAnimal({ id: 'cow-1', ear_tag: 'C-1', species: 'cow', sex: 'female' });
    const sheepNear = makeAnimal({ id: 'sh-1', ear_tag: 'S-1', species: 'sheep', sex: 'female' });
    const breedings: Breeding[] = [
      {
        id: 'br-1',
        farm_id: FARM_ID,
        animal_id: 'cow-1',
        insemination_date: '2026-03-15',
        sire_info: '',
        pregnancy_status: 'confirmed',
        expected_birth_date: '2027-01-05',
        actual_birth_date: null,
        outcome: null,
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
      {
        id: 'br-2',
        farm_id: FARM_ID,
        animal_id: 'sh-1',
        insemination_date: '2026-07-25',
        sire_info: '',
        pregnancy_status: 'confirmed',
        expected_birth_date: '2026-12-22',
        actual_birth_date: null,
        outcome: null,
        notes: '',
        created_at: NOW,
        updated_at: NOW,
        deleted_at: null,
      },
    ];
    const alerts = getUpcomingBirthAlerts(breedings, [cow, sheepNear], defaultSettings, '2026-12-12');
    expect(alerts.map((a) => a.animal.ear_tag)).toEqual(['S-1', 'C-1']);
  });
});
