export type UserRole = 'owner';

export type Species = 'cow' | 'buffalo' | 'sheep';
export type AnimalSex = 'male' | 'female';
export type AnimalSource = 'purchase' | 'born_on_farm';
export type AnimalStatus = 'present' | 'sold' | 'dead' | 'slaughtered';
export type AnimalPurpose = 'fattening' | 'breeding' | 'general';

export type CheckItemStatus = 'normal' | 'abnormal';
export type AbnormalCaseStatus = 'reported' | 'treated' | 'follow_up' | 'closed';
export type PregnancyStatus = 'pending' | 'confirmed' | 'negative' | 'born' | 'aborted';
export type BreedingOutcome = 'born' | 'aborted' | null;
export type ExpenseCategory = 'feed' | 'labor' | 'electricity' | 'treatment' | 'other';
export type PaymentMode = 'cash' | 'credit';
export type SalePricingMode = 'per_head' | 'per_kg';
export type TraderType = 'supplier' | 'buyer' | 'both';

export interface BaseRecord {
  id: string;
  farm_id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface FarmNote extends BaseRecord {
  body: string;
  /** اسم اللي كتب الملاحظة، بيظهر معاها في القايمة. */
  author: string;
  /** ملاحظة صوتية (data URL) محفوظة مع الملاحظة، وبتتمسح معاها. */
  audio_data_url?: string | null;
}

export interface Farm {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Member extends BaseRecord {
  user_id: string;
  name: string;
  role: UserRole;
}

export interface Barn extends BaseRecord {
  name: string;
  species_focus: Species | 'mixed';
  capacity: number;
  notes: string;
}

export interface FatteningCycle extends BaseRecord {
  name: string;
  barn_id: string;
  species: Species;
  start_date: string; // YYYY-MM-DD
  end_date: string | null; // YYYY-MM-DD
  status: 'open' | 'closed';
  notes: string;
}

export interface Animal extends BaseRecord {
  ear_tag: string;
  /** لون الرأس كما يوصفه صاحب المزرعة (أسود، أبيض، بني…). نص حر، فاضي لو مش مسجل. */
  color?: string;
  /** لون التاج (الأذن) نفسه: أصفر، أخضر… بيفرّق بين رأسين ليهم نفس الرقم. */
  tag_color?: string;
  species: Species;
  sex: AnimalSex;
  purpose: AnimalPurpose;
  fattening_cycle_id: string | null;
  approx_birth_date: string; // YYYY-MM-DD
  source: AnimalSource;
  barn_id: string;
  mother_id: string | null;
  status: AnimalStatus;
  entry_date: string; // YYYY-MM-DD
  exit_date: string | null; // YYYY-MM-DD
  culling_flagged: boolean;
  notes: string;
}

export interface AnimalMove extends BaseRecord {
  animal_id: string;
  from_barn_id: string | null;
  to_barn_id: string;
  moved_at: string; // YYYY-MM-DD
  notes: string;
}

export interface AnimalFinancial extends BaseRecord {
  animal_id: string;
  purchase_price: number;
  sale_price: number | null;
  sale_date: string | null; // YYYY-MM-DD
  sale_pricing_mode: SalePricingMode | null;
  sale_weight_kg: number | null;
  price_per_kg: number | null;
  estimated_value: number | null; // for offspring valuation
  purchase_trader_id: string | null;
  sale_trader_id: string | null;
}

export interface Expense extends BaseRecord {
  animal_id: string | null;
  barn_id: string | null;
  health_event_id: string | null;
  category: ExpenseCategory;
  description: string;
  amount: number;
  expense_date: string; // YYYY-MM-DD
  period_start: string | null;
  period_end: string | null;
}

export interface FeedItem extends BaseRecord {
  name: string;
  current_stock_kg: number;
  avg_cost_per_kg: number;
  reorder_threshold_kg: number;
  daily_ration_hint_kg: number;
  notes: string;
}

export interface FeedPurchase extends BaseRecord {
  feed_item_id: string;
  trader_id: string | null;
  qty_kg: number;
  total_cost: number;
  unit_cost_per_kg: number;
  purchase_date: string; // YYYY-MM-DD
  payment_mode: PaymentMode;
  paid_amount: number;
  notes: string;
}

export interface FeedConsumption extends BaseRecord {
  feed_item_id: string;
  barn_id: string;
  fattening_cycle_id: string | null;
  qty_kg: number;
  cost_per_kg: number;
  total_cost: number;
  consumption_date: string; // YYYY-MM-DD
  period_start: string; // YYYY-MM-DD
  period_end: string; // YYYY-MM-DD
  notes: string;
}

export interface WeightRecord extends BaseRecord {
  animal_id: string;
  weight_kg: number;
  measured_at: string; // YYYY-MM-DD
  notes: string;
}

export interface DailyCheck extends BaseRecord {
  barn_id: string;
  check_date: string; // YYYY-MM-DD
  feed_status: CheckItemStatus;
  water_status: CheckItemStatus;
  activity_status: CheckItemStatus;
  behavior_status: CheckItemStatus;
  is_all_ok: boolean;
  notes: string;
  flagged_animal_id: string | null;
  recorded_by: string;
}

export interface AbnormalCase extends BaseRecord {
  daily_check_id: string | null;
  barn_id: string;
  animal_id: string | null;
  status: AbnormalCaseStatus;
  report_notes: string;
  reported_at: string; // YYYY-MM-DD
  treatment_notes: string;
  health_event_id: string | null;
  treated_at: string | null;
  follow_up_notes: string;
  follow_up_at: string | null;
  closed_at: string | null;
}

export interface Breeding extends BaseRecord {
  animal_id: string;
  insemination_date: string; // YYYY-MM-DD
  sire_info: string;
  pregnancy_status: PregnancyStatus;
  expected_birth_date: string; // YYYY-MM-DD
  actual_birth_date: string | null;
  outcome: BreedingOutcome;
  notes: string;
}

export interface HealthEvent extends BaseRecord {
  animal_id: string;
  event_date: string; // YYYY-MM-DD
  description: string;
  treatment: string;
  withdrawal_days: number;
  withdrawal_until: string | null; // YYYY-MM-DD
  notes: string;
}

export interface Vaccination extends BaseRecord {
  animal_id: string | null;
  barn_id: string | null;
  vaccine_name: string;
  dose: string;
  scheduled_date: string; // YYYY-MM-DD
  administered_date: string | null;
  status: 'scheduled' | 'done' | 'skipped';
  notes: string;
}

export interface IsolationRecord extends BaseRecord {
  animal_id: string;
  entry_date: string; // YYYY-MM-DD
  exit_date: string | null;
  reason: string;
  notes: string;
}

export interface Trader extends BaseRecord {
  name: string;
  phone: string;
  type: TraderType;
  notes: string;
}

export interface TraderTransaction extends BaseRecord {
  trader_id: string;
  direction: 'purchase_from_trader' | 'sale_to_trader';
  reference_type: 'animal_batch' | 'animal_single' | 'feed_purchase';
  reference_id: string;
  transaction_date: string; // YYYY-MM-DD
  total_amount: number;
  paid_amount: number;
  payment_mode: PaymentMode;
  description: string;
}

export interface TraderPayment extends BaseRecord {
  trader_id: string;
  direction: 'paid_to_trader' | 'received_from_trader';
  amount: number;
  payment_date: string; // YYYY-MM-DD
  notes: string;
}

export interface AuditLog extends BaseRecord {
  table_name: SyncTableName;
  record_id: string;
  field_name: string;
  old_value: string;
  new_value: string;
  reason: string;
  edited_at: string;
}

export interface MonthlyClosing extends BaseRecord {
  month: string; // YYYY-MM
  status: 'open' | 'closed';
  closed_at: string | null;
  snapshot_profit: number | null;
  notes: string;
}

export interface FarmSettings extends BaseRecord {
  cow_gestation_days: number;
  buffalo_gestation_days: number;
  sheep_gestation_days: number;
  large_birth_alert_days: number;
  sheep_birth_alert_days: number;
  stalled_weight_min_days: number;
  stalled_cattle_min_adg_kg: number;
  stalled_sheep_min_adg_kg: number;
  currency: string;
}

export type SyncTableName =
  | 'farms'
  | 'members'
  | 'barns'
  | 'fattening_cycles'
  | 'animals'
  | 'animal_moves'
  | 'animal_financials'
  | 'expenses'
  | 'feed_items'
  | 'feed_purchases'
  | 'feed_consumptions'
  | 'weights'
  | 'daily_checks'
  | 'abnormal_cases'
  | 'breedings'
  | 'health_events'
  | 'vaccinations'
  | 'isolations'
  | 'traders'
  | 'trader_transactions'
  | 'trader_payments'
  | 'audit_logs'
  | 'monthly_closings'
  | 'settings';

export interface SyncQueueItem {
  id: string;
  table_name: SyncTableName;
  record_id: string;
  operation: 'upsert';
  payload: Record<string, unknown>;
  created_at: string;
  attempts: number;
  last_error: string | null;
}

export interface AppMetaState {
  key: string;
  value: string;
}

export interface AnimalProfitabilitySummary {
  animalId: string;
  purchasePrice: number;
  directExpenses: number;
  barnExpensesShare: number;
  feedCostShare: number;
  totalCostToDate: number;
  salePrice: number;
  netProfit: number | null;
  status: AnimalStatus;
}

export interface WeightMetrics {
  entryWeightKg: number | null;
  latestWeightKg: number | null;
  totalGainKg: number | null;
  avgDailyGainKg: number | null;
  daysTracked: number;
  count: number;
}

export interface BirthAlert {
  breeding: Breeding;
  animal: Animal;
  daysRemaining: number;
  isOverdue: boolean;
}

export interface WithdrawalWarning {
  healthEvent: HealthEvent;
  withdrawalUntil: string;
  daysRemaining: number;
}

export interface FatteningCycleMetrics {
  cycle: FatteningCycle;
  animalCount: number;
  presentCount: number;
  soldCount: number;
  totalWeightGainKg: number;
  totalFeedCost: number;
  totalOperatingCost: number;
  totalPurchaseCost: number;
  totalSalesRevenue: number;
  costPerKgGain: number | null;
  netProfit: number;
}

export interface MotherBreedingAnalytics {
  animal: Animal;
  birthsCount: number;
  offspringCount: number;
  offspringTotalValue: number;
  motherCostToDate: number;
  calvingIntervalsDays: number[];
  latestCalvingIntervalDays: number | null;
  cullingCandidate: boolean;
  cullingReasons: string[];
}

export interface TraderBalanceSummary {
  trader: Trader;
  totalPurchases: number;
  totalSales: number;
  totalPaidToTrader: number;
  totalReceivedFromTrader: number;
  // positive = we owe trader (علينا), negative = trader owes us (لنا)
  netPayableToTrader: number;
  // positive = trader owes us (لنا)
  netReceivableFromTrader: number;
}

export interface StalledWeightAlert {
  animal: Animal;
  previousWeightKg: number;
  latestWeightKg: number;
  daysBetween: number;
  adgKgPerDay: number;
}

export interface LowFeedAlert {
  feedItem: FeedItem;
  estimatedDaysRemaining: number | null;
}

/** فلتر قايمة الرؤوس: أنواع مجمّعة أو مفصّلة بالنوع والجنس. */
export type AnimalFilter =
  | 'all'
  | 'calves'
  | 'sheep'
  | 'born'
  | 'calves_male'
  | 'calves_female'
  | 'sheep_male'
  | 'sheep_female';
