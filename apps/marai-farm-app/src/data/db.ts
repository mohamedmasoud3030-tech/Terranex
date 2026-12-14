import Dexie, { type Table } from 'dexie';
import type {
  AbnormalCase,
  Animal,
  AnimalFinancial,
  AnimalMove,
  AppMetaState,
  AuditLog,
  Barn,
  Breeding,
  DailyCheck,
  Expense,
  Farm,
  FarmSettings,
  FatteningCycle,
  FeedConsumption,
  FeedItem,
  FeedPurchase,
  HealthEvent,
  IsolationRecord,
  Member,
  MonthlyClosing,
  SyncQueueItem,
  Trader,
  TraderPayment,
  TraderTransaction,
  Vaccination,
  WeightRecord,
  FarmNote,
} from '../domain/types';

export class FarmDatabase extends Dexie {
  farms!: Table<Farm, string>;
  members!: Table<Member, string>;
  barns!: Table<Barn, string>;
  fattening_cycles!: Table<FatteningCycle, string>;
  animals!: Table<Animal, string>;
  animal_moves!: Table<AnimalMove, string>;
  animal_financials!: Table<AnimalFinancial, string>;
  expenses!: Table<Expense, string>;
  feed_items!: Table<FeedItem, string>;
  feed_purchases!: Table<FeedPurchase, string>;
  feed_consumptions!: Table<FeedConsumption, string>;
  weights!: Table<WeightRecord, string>;
  daily_checks!: Table<DailyCheck, string>;
  abnormal_cases!: Table<AbnormalCase, string>;
  breedings!: Table<Breeding, string>;
  health_events!: Table<HealthEvent, string>;
  vaccinations!: Table<Vaccination, string>;
  isolations!: Table<IsolationRecord, string>;
  traders!: Table<Trader, string>;
  trader_transactions!: Table<TraderTransaction, string>;
  trader_payments!: Table<TraderPayment, string>;
  audit_logs!: Table<AuditLog, string>;
  farm_notes!: Table<FarmNote, string>;
  monthly_closings!: Table<MonthlyClosing, string>;
  settings!: Table<FarmSettings, string>;
  sync_queue!: Table<SyncQueueItem, string>;
  app_state!: Table<AppMetaState, string>;

  constructor() {
    super('marai_livestock_farm_v2');
    this.version(1).stores({
      farms: 'id, updated_at, deleted_at',
      members: 'id, farm_id, user_id, role, deleted_at',
      barns: 'id, farm_id, name, deleted_at',
      fattening_cycles: 'id, farm_id, barn_id, status, deleted_at',
      animals:
        'id, farm_id, ear_tag, [farm_id+ear_tag], barn_id, fattening_cycle_id, purpose, status, species, mother_id, deleted_at',
      animal_moves: 'id, farm_id, animal_id, from_barn_id, to_barn_id, moved_at, deleted_at',
      animal_financials: 'id, farm_id, animal_id, deleted_at',
      expenses: 'id, farm_id, animal_id, barn_id, health_event_id, expense_date, deleted_at',
      feed_items: 'id, farm_id, name, deleted_at',
      feed_purchases: 'id, farm_id, feed_item_id, trader_id, purchase_date, deleted_at',
      feed_consumptions:
        'id, farm_id, feed_item_id, barn_id, fattening_cycle_id, consumption_date, deleted_at',
      weights: 'id, farm_id, animal_id, measured_at, deleted_at',
      daily_checks: 'id, farm_id, barn_id, check_date, [barn_id+check_date], is_all_ok, deleted_at',
      abnormal_cases: 'id, farm_id, daily_check_id, barn_id, animal_id, status, deleted_at',
      breedings: 'id, farm_id, animal_id, pregnancy_status, expected_birth_date, deleted_at',
      health_events: 'id, farm_id, animal_id, event_date, withdrawal_until, deleted_at',
      vaccinations: 'id, farm_id, animal_id, barn_id, scheduled_date, status, deleted_at',
      isolations: 'id, farm_id, animal_id, entry_date, exit_date, deleted_at',
      traders: 'id, farm_id, name, type, deleted_at',
      trader_transactions: 'id, farm_id, trader_id, reference_id, transaction_date, deleted_at',
      trader_payments: 'id, farm_id, trader_id, payment_date, deleted_at',
      audit_logs: 'id, farm_id, table_name, record_id, edited_at, deleted_at',
      monthly_closings: 'id, farm_id, month, status, deleted_at',
      settings: 'id, farm_id, deleted_at',
      sync_queue: 'id, table_name, record_id, created_at',
      app_state: 'key',
    });
    // v2: ملاحظات المزرعة (اسم الكاتب + النص + الوقت).
    this.version(2).stores({
      farm_notes: 'id, farm_id, created_at, deleted_at',
    });
  }
}

export const db = new FarmDatabase();
