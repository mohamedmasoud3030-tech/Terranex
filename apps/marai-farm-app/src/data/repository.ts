import {
  addDaysToIsoDate,
  calculateAnimalProfitability,
  calculateExpectedBirthDate,
  calculateFatteningCycleMetrics,
  calculateMotherBreedingAnalytics,
  calculateTraderBalances,
  calculateWeightMetrics,
  computeSalePrice,
  distributeBatchPurchasePrice,
  getActiveWithdrawalWarning,
  getLowFeedAlerts,
  getStalledWeightAnimals,
  getTodayIsoDate,
  getUpcomingBirthAlerts,
  parseIsoDateUTC,
} from '../domain/calculations';
import type {
  AbnormalCase,
  AbnormalCaseStatus,
  Animal,
  AnimalFinancial,
  AnimalMove,
  AnimalProfitabilitySummary,
  AnimalPurpose,
  AnimalSex,
  AnimalSource,
  AnimalStatus,
  AuditLog,
  Barn,
  BirthAlert,
  Breeding,
  CheckItemStatus,
  DailyCheck,
  Expense,
  ExpenseCategory,
  Farm,
  FarmSettings,
  FatteningCycle,
  FatteningCycleMetrics,
  FeedConsumption,
  FeedItem,
  FeedPurchase,
  HealthEvent,
  IsolationRecord,
  LowFeedAlert,
  MonthlyClosing,
  MotherBreedingAnalytics,
  PaymentMode,
  SalePricingMode,
  Species,
  StalledWeightAlert,
  SyncQueueItem,
  SyncTableName,
  Trader,
  TraderBalanceSummary,
  TraderPayment,
  TraderTransaction,
  TraderType,
  Vaccination,
  WeightMetrics,
  WeightRecord,
  WithdrawalWarning,
  FarmNote,
} from '../domain/types';
import {
  getCurrentSession,
  getSupabaseClient,
  isSupabaseConfigured,
} from '../lib/supabase';
import { db } from './db';
import { syncWithSupabase } from './supabaseSync';

export interface SyncStatusInfo {
  pendingCount: number;
  lastSyncedAt: string | null;
  queueItems: SyncQueueItem[];
}

export interface UndoSnapshotEntry {
  tableName: SyncTableName;
  recordId: string;
  previousRow: Record<string, unknown> | null;
}

export interface UndoToken {
  id: string;
  label: string;
  entries: UndoSnapshotEntry[];
}

export interface TodayRequiredSummary {
  totalPresent: number;
  totalBarns: number;
  bySpecies: Record<Species, number>;
  /** بقر وجاموس أقل من سنة (العجول). */
  calvesCount: number;
  /** العجول مفصولة بالجنس (بقر وجاموس أقل من سنة). */
  calvesBySex: { male: number; female: number };
  /** الأغنام مفصولة بالجنس. */
  sheepBySex: { male: number; female: number };
  /** رؤوس مصدرها مولود بالمزرعة (المواليد). */
  bornOnFarmCount: number;
  /** آخر العمليات المسجلة فعليًا (الأحدث أولًا) لجدول «آخر العمليات» في شاشة اليوم. */
  recentActivity: Array<{
    id: string;
    type: 'وزن' | 'تحصين' | 'ولادة' | 'بلاغ' | 'جولة' | 'علاج' | 'نقل' | 'مصروف' | 'علف' | 'عزل';
    title: string;
    detail: string;
    at: string;
    /** لو العملية على رأس معينة: يفتح ملفها للتعديل بضغطة. */
    animal_id?: string | null;
  }>;
  /** كروت العنابر في شاشة اليوم: العدد الموجود والسعة وحالة جولة النهاردة. */
  barnsOverview: Array<{
    barn: Barn;
    presentCount: number;
    checkedToday: boolean;
    hasAbnormal: boolean;
  }>;
  /** وقت آخر جولة مسجلة النهاردة (ISO) أو null. */
  lastCheckAt: string | null;
  /** أقل عدد أيام يكفيها المخزون الحالي من العلف، أو null لو مفيش معدل استهلاك. */
  feedDaysCover: number | null;
  uncheckedBarnsToday: Barn[];
  openAbnormalCases: Array<{
    abnormalCase: AbnormalCase;
    barn: Barn | undefined;
    animal: Animal | undefined;
  }>;
  dueVaccinations: Array<{
    vaccination: Vaccination;
    barn: Barn | undefined;
    animal: Animal | undefined;
  }>;
  upcomingBirths: BirthAlert[];
  lowFeedAlerts: LowFeedAlert[];
  stalledWeightAlerts: StalledWeightAlert[];
  traderDues: TraderBalanceSummary[];
  currentMonth: string;
  currentMonthProfit: number;
  currentMonthClosed: boolean;
  totalSalesProfit: number;
  monthlyMortalityCount: number;
  monthlyBirthsCount: number;
}

export interface AnimalProfileBundle {
  animal: Animal;
  barn: Barn | undefined;
  cycle: FatteningCycle | undefined;
  mother: Animal | undefined;
  offspring: Animal[];
  moves: AnimalMove[];
  weights: WeightRecord[];
  weightMetrics: WeightMetrics;
  healthEvents: HealthEvent[];
  activeWithdrawal: WithdrawalWarning | null;
  vaccinations: Vaccination[];
  isolations: IsolationRecord[];
  activeIsolation: IsolationRecord | null;
  breedings: Breeding[];
  financial: AnimalFinancial | null;
  profitability: AnimalProfitabilitySummary;
  directExpenses: Expense[];
  auditLogs: AuditLog[];
}

const META_LAST_SYNCED = 'last_synced_at';
const META_BOOTSTRAPPED = 'bootstrapped_v3';
const META_DEMO_PURGE = 'demo_purge_v4';
export const META_DEMO_IDS = 'demo_record_ids';

/**
 * The retired demo seed used fixed, recognisable UUID prefixes. Rows with these
 * ids are demo/test artefacts and must never reach the cloud — even on devices
 * where the old `demo_record_ids` marker was already lost.
 */
const DEMO_ID_PREFIXES = [
  '22222222-',
  '33333333-',
  '35555555-',
  '44444444-',
  '61111111-',
  '62222222-',
] as const;

export function isDemoRecordId(id: string | null | undefined): boolean {
  if (!id) return false;
  return DEMO_ID_PREFIXES.some((prefix) => id.startsWith(prefix));
}

const DEFAULT_FARM_ID = '11111111-1111-4111-8111-111111111111';
const DEFAULT_SETTINGS_ID = '55555555-5555-4555-8555-555555555501';

function buildDefaultSettings(farmId: string, stamp: string): FarmSettings {
  return {
    id: DEFAULT_SETTINGS_ID,
    farm_id: farmId,
    cow_gestation_days: 283,
    buffalo_gestation_days: 310,
    sheep_gestation_days: 150,
    large_birth_alert_days: 30,
    sheep_birth_alert_days: 14,
    stalled_weight_min_days: 14,
    stalled_cattle_min_adg_kg: 0.3,
    stalled_sheep_min_adg_kg: 0.08,
    currency: 'ج.م',
    created_at: stamp,
    updated_at: stamp,
    deleted_at: null,
  };
}

const DEMO_FK_FIELDS = [
  'barn_id',
  'from_barn_id',
  'to_barn_id',
  'animal_id',
  'mother_id',
  'feed_item_id',
  'breeding_id',
  'daily_check_id',
  'trader_id',
  'fattening_cycle_id',
  'health_event_id',
] as const;

function newUuid(): string {
  return crypto.randomUUID();
}

function nowIso(): string {
  return new Date().toISOString();
}

export class FarmRepository {
  private cloudSyncPromise: Promise<{ synced: number; pulled: number; message: string }> | null = null;
  private initPromise: Promise<void> | null = null;
  private activeUndoCapture: UndoSnapshotEntry[] | null = null;

  async ensureInitialized(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this._bootstrapIfNeeded();
    }
    await this.initPromise;
  }

  /**
   * The app never seeds demo rows. A fresh device gets exactly one farm row and
   * one settings row (owner-scoped defaults); every screen starts empty.
   */
  private async _bootstrapIfNeeded(): Promise<void> {
    await this._purgeLegacyDemoRows();

    const farmCount = await db.farms.count();
    if (farmCount > 0) return;

    const stamp = nowIso();
    const farm: Farm = {
      id: DEFAULT_FARM_ID,
      name: 'TerraNex',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    const settings = buildDefaultSettings(farm.id, stamp);

    await db.transaction('rw', [db.farms, db.settings, db.app_state], async () => {
      await db.farms.put(farm);
      await db.settings.put(settings);
      await db.app_state.put({ key: META_BOOTSTRAPPED, value: 'true' });
    });
  }

  /**
   * One-shot cleanup for devices that still hold rows from the old demo seed.
   * Runs once (flagged in app_state) and removes only records the seed created.
   */
  private async _purgeLegacyDemoRows(): Promise<void> {
    const already = await db.app_state.get(META_DEMO_PURGE);
    if (already) return;

    const demoRow = await db.app_state.get(META_DEMO_IDS);
    let demoIds: string[] = [];
    if (demoRow?.value) {
      try {
        const parsed = JSON.parse(demoRow.value) as unknown;
        if (Array.isArray(parsed)) demoIds = parsed.map(String);
      } catch {
        demoIds = [];
      }
    }

    const demoSet = new Set(demoIds);

    await db.transaction('rw', db.tables, async () => {
      for (const table of db.tables) {
        if (table.name === 'app_state') continue;
        if (table.name === 'farms' || table.name === 'settings') continue;
        const keys = await table.toCollection().primaryKeys();
        const stale = keys.filter((key) => {
          const id = String(key);
          return demoSet.has(id) || isDemoRecordId(id);
        });
        if (stale.length > 0) await table.bulkDelete(stale);
      }

      const queued = await db.sync_queue.toArray();
      for (const item of queued) {
        const payload = item.payload as Record<string, unknown>;
        const referencesDemo = Object.values(payload).some(
          (value) => typeof value === 'string' && isDemoRecordId(value),
        );
        if (isDemoRecordId(item.record_id) || referencesDemo) {
          await db.sync_queue.delete(item.id);
        }
      }

      await db.app_state.delete(META_DEMO_IDS);
    });

    await this._pruneOrphanQueueItems();
    await db.app_state.put({ key: META_DEMO_PURGE, value: 'true' });
  }

  /**
   * Drops queue entries whose local row no longer exists. They can never be
   * pushed meaningfully and would otherwise re-upload deleted (demo/test) rows.
   */
  private async _pruneOrphanQueueItems(): Promise<void> {
    const queued = await db.sync_queue.toArray();
    if (queued.length === 0) return;

    for (const item of queued) {
      if (item.table_name === 'farms' || item.table_name === 'members') {
        // Server-managed tables are skipped by the push step anyway.
        await db.sync_queue.delete(item.id);
        continue;
      }
      const table = db.table<Record<string, unknown>, string>(item.table_name);
      const exists = await table.get(item.record_id);
      if (!exists) await db.sync_queue.delete(item.id);
    }
  }

  /** Clears every local record and re-creates the empty farm + settings shell. */
  async resetAllData(): Promise<void> {
    await db.transaction('rw', db.tables, async () => {
      await Promise.all(db.tables.map((t) => t.clear()));
    });
    this.initPromise = null;
    await this.ensureInitialized();
  }

  private async getDemoIdSet(): Promise<Set<string>> {
    const row = await db.app_state.get(META_DEMO_IDS);
    if (!row?.value) return new Set();
    try {
      const parsed = JSON.parse(row.value) as unknown;
      return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
    } catch {
      return new Set();
    }
  }

  private async enqueueSync(tableName: SyncTableName, record: { id: string }): Promise<void> {
    const demoIds = await this.getDemoIdSet();
    const recMap = record as Record<string, unknown>;
    if (demoIds.has(record.id)) {
      return;
    }
    for (const fk of DEMO_FK_FIELDS) {
      const val = recMap[fk];
      if (typeof val === 'string' && demoIds.has(val)) {
        return;
      }
    }

    const existing = await db.sync_queue
      .where('record_id')
      .equals(record.id)
      .filter((item) => item.table_name === tableName)
      .first();

    const payload = { ...record } as Record<string, unknown>;
    if (existing) {
      await db.sync_queue.update(existing.id, { payload, created_at: nowIso() });
    } else {
      await db.sync_queue.put({
        id: newUuid(),
        table_name: tableName,
        record_id: record.id,
        operation: 'upsert',
        payload,
        created_at: nowIso(),
        attempts: 0,
        last_error: null,
      });
    }
  }

  private async saveRow<T extends { id: string }>(tableName: SyncTableName, row: T): Promise<void> {
    const tbl = db.table<Record<string, unknown>, string>(tableName);
    if (this.activeUndoCapture) {
      const key = `${tableName}:${row.id}`;
      const alreadyCaptured = this.activeUndoCapture.some(
        (e) => `${e.tableName}:${e.recordId}` === key,
      );
      if (!alreadyCaptured) {
        const existing = await tbl.get(row.id);
        this.activeUndoCapture.push({
          tableName,
          recordId: row.id,
          previousRow: existing ? { ...existing } : null,
        });
      }
    }
    await tbl.put(row as unknown as Record<string, unknown>);
    await this.enqueueSync(tableName, row);
  }

  async runWithUndo<T>(
    label: string,
    fn: () => Promise<T>,
  ): Promise<{ result: T; undo: UndoToken }> {
    const captured: UndoSnapshotEntry[] = [];
    this.activeUndoCapture = captured;
    try {
      const result = await fn();
      // إشعار موحّد لكل حفظ ناجح: شريط التأكيد الأخضر في الواجهة.
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('terranex:saved', { detail: { label } }));
      }
      return {
        result,
        undo: {
          id: newUuid(),
          label,
          entries: captured.slice(),
        },
      };
    } finally {
      this.activeUndoCapture = null;
    }
  }

  async applyUndo(token: UndoToken): Promise<void> {
    await this.ensureInitialized();
    const stamp = nowIso();
    for (let i = token.entries.length - 1; i >= 0; i--) {
      const entry = token.entries[i];
      const tbl = db.table<Record<string, unknown>, string>(entry.tableName);
      if (entry.previousRow !== null) {
        const restored = { ...entry.previousRow, id: entry.recordId, updated_at: stamp };
        await tbl.put(restored);
        await this.enqueueSync(entry.tableName, restored);
      } else {
        const current = await tbl.get(entry.recordId);
        if (current) {
          const softDeleted = {
            ...current,
            id: entry.recordId,
            deleted_at: stamp,
            updated_at: stamp,
          };
          await tbl.put(softDeleted);
          await this.enqueueSync(entry.tableName, softDeleted);
        }
      }
    }
  }

  private async recordAudit(input: {
    farm_id: string;
    table_name: SyncTableName;
    record_id: string;
    field_name: string;
    old_value: string;
    new_value: string;
    reason: string;
  }): Promise<AuditLog> {
    const stamp = nowIso();
    const log: AuditLog = {
      id: newUuid(),
      farm_id: input.farm_id,
      table_name: input.table_name,
      record_id: input.record_id,
      field_name: input.field_name,
      old_value: input.old_value,
      new_value: input.new_value,
      reason: input.reason.trim() || 'تصحيح بيانات',
      edited_at: stamp,
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await db.audit_logs.put(log);
    await this.enqueueSync('audit_logs', log);
    return log;
  }

  async getFarm(): Promise<Farm> {
    await this.ensureInitialized();
    const farm = await db.farms.filter((f) => !f.deleted_at).first();
    if (!farm) throw new Error('لم يتم العثور على بيانات المزرعة');
    return farm;
  }

  async getSettings(): Promise<FarmSettings> {
    await this.ensureInitialized();
    const s = await db.settings.filter((item) => !item.deleted_at).first();
    if (!s) throw new Error('لم يتم العثور على إعدادات المزرعة');
    return s;
  }

  async updateSettings(
    patch: Partial<
      Pick<
        FarmSettings,
        | 'cow_gestation_days'
        | 'buffalo_gestation_days'
        | 'sheep_gestation_days'
        | 'large_birth_alert_days'
        | 'sheep_birth_alert_days'
        | 'stalled_weight_min_days'
        | 'stalled_cattle_min_adg_kg'
        | 'stalled_sheep_min_adg_kg'
        | 'currency'
      >
    >,
  ): Promise<FarmSettings> {
    const current = await this.getSettings();
    const updated: FarmSettings = { ...current, ...patch, updated_at: nowIso() };
    await db.settings.put(updated);
    await this.enqueueSync('settings', updated);
    return updated;
  }

  async getSyncStatus(): Promise<SyncStatusInfo> {
    await this.ensureInitialized();
    const queueItems = await db.sync_queue.orderBy('created_at').reverse().toArray();
    const lastSync = await db.app_state.get(META_LAST_SYNCED);
    return {
      pendingCount: queueItems.length,
      lastSyncedAt: lastSync?.value ?? null,
      queueItems,
    };
  }

  async runManualSync(
    isOnline: boolean,
  ): Promise<{ synced: number; pulled: number; message: string }> {
    await this.ensureInitialized();
    if (!isOnline) {
      return {
        synced: 0,
        pulled: 0,
        message: 'بدون إنترنت — كل تسجيل محفوظ على الجهاز وسيُحفظ بالسحابة عند عودة الشبكة.',
      };
    }

    const client = getSupabaseClient();
    if (!isSupabaseConfigured || !client) {
      return {
        synced: 0,
        pulled: 0,
        message: 'التطبيق يعمل على الجهاز الآن — اربط حسابك من الإعدادات للحفظ السحابي.',
      };
    }

    const session = await getCurrentSession();
    if (!session) {
      return {
        synced: 0,
        pulled: 0,
        message: 'سجّل دخولك من الإعدادات لحفظ نسخة المزرعة على السحابة.',
      };
    }

    if (!this.cloudSyncPromise) {
      this.cloudSyncPromise = this.syncCloudOnce(client).finally(() => { this.cloudSyncPromise = null; });
    }
    return this.cloudSyncPromise;
  }

  private async syncCloudOnce(client: NonNullable<ReturnType<typeof getSupabaseClient>>): Promise<{ synced: number; pulled: number; message: string }> {
    const farm = await this.getFarm();
    const lastSync = await db.app_state.get(META_LAST_SYNCED);
    const res = await syncWithSupabase(client, farm.id, farm.name, lastSync?.value ?? null);
    await db.app_state.put({ key: META_LAST_SYNCED, value: res.syncedAt });

    return {
      synced: res.pushed,
      pulled: res.pulled,
      message:
        res.pushErrors.length > 0
          ? `اتحفظ ${res.pushed} سجل، وفيه ${res.pushErrors.length} جدول فيه سجلات مش محفوظة على السيرفر: ${res.pushErrors.join(' | ')}`
          : res.pushed > 0 || res.pulled > 0
            ? `تم الحفظ السحابي (${res.pushed} مرفوع · ${res.pulled} محدّث).`
            : 'كل بيانات المزرعة محفوظة ومحدثة.',
    };
  }

  // ---- Barns ----
  async getBarns(): Promise<Barn[]> {
    await this.ensureInitialized();
    return db.barns.filter((b) => !b.deleted_at).toArray();
  }

  async createBarn(input: {
    name: string;
    species_focus: Species | 'mixed';
    capacity: number;
    notes?: string;
  }): Promise<Barn> {
    const farm = await this.getFarm();
    const stamp = nowIso();
    const barn: Barn = {
      id: newUuid(),
      farm_id: farm.id,
      name: input.name.trim(),
      species_focus: input.species_focus,
      capacity: Math.max(1, Number(input.capacity) || 20),
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await db.barns.put(barn);
    await this.enqueueSync('barns', barn);
    return barn;
  }

  async updateBarn(input: {
    barn_id: string;
    name: string;
    species_focus: Species | 'mixed';
    capacity: number;
    notes?: string;
    reason?: string;
  }): Promise<Barn> {
    await this.ensureInitialized();
    const barn = await db.barns.get(input.barn_id);
    if (!barn || barn.deleted_at) throw new Error('العنبر غير موجود');

    const cleanName = input.name.trim();
    if (!cleanName) throw new Error('اسم العنبر مطلوب');
    const capacity = Math.max(1, Number(input.capacity) || barn.capacity);
    const stamp = nowIso();
    const reason = input.reason?.trim() || 'تعديل بيانات العنبر';
    const updated: Barn = {
      ...barn,
      name: cleanName,
      species_focus: input.species_focus,
      capacity,
      notes: input.notes?.trim() ?? barn.notes ?? '',
      updated_at: stamp,
    };

    const auditIfChanged = async (field: string, oldValue: string, newValue: string) => {
      if (oldValue === newValue) return;
      await this.recordAudit({
        farm_id: barn.farm_id,
        table_name: 'barns',
        record_id: barn.id,
        field_name: `${field} (${cleanName})`,
        old_value: oldValue,
        new_value: newValue,
        reason,
      });
    };

    await auditIfChanged('اسم العنبر', barn.name, updated.name);
    await auditIfChanged('نوع العنبر', barn.species_focus, updated.species_focus);
    await auditIfChanged('سعة العنبر', String(barn.capacity), String(updated.capacity));
    await auditIfChanged('ملاحظات العنبر', barn.notes ?? '', updated.notes ?? '');

    await this.saveRow('barns', updated);
    return updated;
  }

  async getAnimalFinancials(): Promise<AnimalFinancial[]> {
    await this.ensureInitialized();
    return db.animal_financials.filter((f) => !f.deleted_at).toArray();
  }

  // ---- ملاحظات المزرعة ----
  async getFarmNotes(): Promise<FarmNote[]> {
    await this.ensureInitialized();
    const rows = await db.farm_notes.filter((n) => !n.deleted_at).toArray();
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async addFarmNote(input: {
    body: string;
    author: string;
    audioDataUrl?: string | null;
  }): Promise<FarmNote> {
    await this.ensureInitialized();
    const farm = await this.getFarm();
    const body = input.body.trim();
    if (!body && !input.audioDataUrl) throw new Error('اكتب الملاحظة أو سجّل صوتها');
    const stamp = nowIso();
    const note: FarmNote = {
      id: newUuid(),
      farm_id: farm.id,
      body,
      author: input.author.trim() || 'بدون اسم',
      audio_data_url: input.audioDataUrl ?? null,
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    // الملاحظات محفوظة على الجهاز دلوقتي (مفيش جدول مقابل في السحابة بعد).
    await db.farm_notes.put(note);
    return note;
  }

  async deleteFarmNote(noteId: string): Promise<void> {
    await this.ensureInitialized();
    const note = await db.farm_notes.get(noteId);
    if (!note) return;
    // حذف الصف بيحذف معاه الملاحظة الصوتية المحفوظة جواه.
    await db.farm_notes.delete(noteId);
  }

  // ---- Animals & Batch Purchase ----
  async getAnimals(): Promise<Animal[]> {
    await this.ensureInitialized();
    return db.animals.filter((a) => !a.deleted_at).toArray();
  }

  async searchAnimalsByEarTag(query: string): Promise<Animal[]> {
    await this.ensureInitialized();
    const clean = query.trim().toLowerCase();
    const all = await this.getAnimals();
    if (!clean) return all;
    return all.filter((a) => a.ear_tag.toLowerCase().includes(clean));
  }

  async addAnimal(input: {
    ear_tag: string;
    color?: string;
    tag_color?: string;
    species: Species;
    sex: AnimalSex;
    purpose?: AnimalPurpose;
    fattening_cycle_id?: string | null;
    approx_birth_date: string;
    source: AnimalSource;
    barn_id: string;
    mother_id?: string | null;
    entry_date: string;
    entry_weight_kg?: number | null;
    purchase_price?: number | null;
    estimated_value?: number | null;
    purchase_trader_id?: string | null;
    payment_mode?: PaymentMode;
    paid_amount?: number | null;
    notes?: string;
  }): Promise<Animal> {
    await this.ensureInitialized();
    const farm = await this.getFarm();
    const cleanTag = input.ear_tag.trim();
    if (!cleanTag) throw new Error('رقم الأذن مطلوب');

    const allAnimals = await this.getAnimals();
    // الرقم لوحده مش هوية الرأس: ممكن يكون نفس الرقم بتاج لون تاني (33 أصفر و33 أخضر).
    const cleanColor = (input.tag_color ?? '').trim().toLowerCase();
    const sameTag = allAnimals.filter(
      (a) => a.ear_tag.trim().toLowerCase() === cleanTag.toLowerCase(),
    );
    if (sameTag.some((a) => (a.color ?? '').trim().toLowerCase() === cleanColor)) {
      throw new Error(
        `رقم الأذن "${cleanTag}"${cleanColor ? ` بتاج "${input.tag_color?.trim()}"` : ''} مستخدم بالفعل لرأس أخرى`,
      );
    }
    if (sameTag.length > 0 && !cleanColor) {
      const colors = sameTag.map((a) => a.tag_color?.trim()).filter(Boolean);
      throw new Error(
        `رقم الأذن "${cleanTag}" موجود بالفعل${colors.length ? ` بتاج ${colors.join(' و')}` : ''} — اختار لون التاج (أصفر، أخضر…) عشان تفرّق بينهم`,
      );
    }

    const stamp = nowIso();
    const animalId = newUuid();
    const animal: Animal = {
      id: animalId,
      farm_id: farm.id,
      ear_tag: cleanTag,
      color: input.color?.trim() || '',
      tag_color: input.tag_color?.trim() || '',
      species: input.species,
      sex: input.sex,
      purpose: input.purpose ?? (input.fattening_cycle_id ? 'fattening' : 'breeding'),
      fattening_cycle_id: input.fattening_cycle_id || null,
      approx_birth_date: input.approx_birth_date || input.entry_date,
      source: input.source,
      barn_id: input.barn_id,
      mother_id: input.mother_id || null,
      status: 'present',
      entry_date: input.entry_date,
      exit_date: null,
      culling_flagged: false,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    const initialMove: AnimalMove = {
      id: newUuid(),
      farm_id: farm.id,
      animal_id: animalId,
      from_barn_id: null,
      to_barn_id: input.barn_id,
      moved_at: input.entry_date,
      notes: input.source === 'born_on_farm' ? 'ولادة بالمزرعة' : 'تسجيل دخول المزرعة',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    const price =
      input.source === 'born_on_farm' ? 0 : Math.max(0, Number(input.purchase_price) || 0);

    const fin: AnimalFinancial = {
      id: newUuid(),
      farm_id: farm.id,
      animal_id: animalId,
      purchase_price: price,
      sale_price: null,
      sale_date: null,
      sale_pricing_mode: null,
      sale_weight_kg: null,
      price_per_kg: null,
      estimated_value: input.estimated_value ?? null,
      purchase_trader_id: input.purchase_trader_id || null,
      sale_trader_id: null,
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    await this.saveRow('animals', animal);
    await this.saveRow('animal_moves', initialMove);
    await this.saveRow('animal_financials', fin);

    if (input.entry_weight_kg && input.entry_weight_kg > 0) {
      const weight: WeightRecord = {
        id: newUuid(),
        farm_id: farm.id,
        animal_id: animalId,
        weight_kg: Number(input.entry_weight_kg),
        measured_at: input.entry_date,
        notes: 'وزن الدخول',
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await this.saveRow('weights', weight);
    }

    if (input.source === 'purchase' && input.purchase_trader_id && price > 0) {
      const paymentMode = input.payment_mode ?? 'cash';
      const paid =
        paymentMode === 'cash' ? price : Math.max(0, Math.min(price, Number(input.paid_amount) || 0));
      const tx: TraderTransaction = {
        id: newUuid(),
        farm_id: farm.id,
        trader_id: input.purchase_trader_id,
        direction: 'purchase_from_trader',
        reference_type: 'animal_single',
        reference_id: animalId,
        transaction_date: input.entry_date,
        total_amount: price,
        paid_amount: paid,
        payment_mode: paymentMode,
        description: `شراء رأس ${cleanTag}`,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await this.saveRow('trader_transactions', tx);
    }

    return animal;
  }

  async addAnimalBatch(input: {
    trader_id: string | null;
    barn_id: string;
    fattening_cycle_id: string | null;
    species: Species;
    purpose: AnimalPurpose;
    entry_date: string;
    total_price: number;
    distribution_mode: 'by_weight' | 'equal';
    payment_mode: PaymentMode;
    paid_amount: number;
    heads: Array<{
      ear_tag: string;
      sex: AnimalSex;
      entry_weight_kg: number | null;
    }>;
  }): Promise<Animal[]> {
    await this.ensureInitialized();
    const farm = await this.getFarm();
    if (input.heads.length === 0) throw new Error('يجب إضافة رأس واحدة على الأقل');

    const allAnimals = await this.getAnimals();
    const existingTags = new Set(allAnimals.map((a) => a.ear_tag.toLowerCase()));
    const batchTags = new Set<string>();
    for (const h of input.heads) {
      const clean = h.ear_tag.trim();
      if (!clean) throw new Error('رقم الأذن مطلوب لكل رأس في الدفعة');
      if (existingTags.has(clean.toLowerCase()) || batchTags.has(clean.toLowerCase())) {
        throw new Error(`رقم الأذن "${clean}" مكرر`);
      }
      batchTags.add(clean.toLowerCase());
    }

    const distributedPrices = distributeBatchPurchasePrice(
      input.total_price,
      input.heads,
      input.distribution_mode,
    );

    const created: Animal[] = [];
    for (let i = 0; i < input.heads.length; i++) {
      const h = input.heads[i];
      const animal = await this.addAnimal({
        ear_tag: h.ear_tag.trim(),
        species: input.species,
        sex: h.sex,
        purpose: input.purpose,
        fattening_cycle_id: input.fattening_cycle_id,
        approx_birth_date: input.entry_date,
        source: 'purchase',
        barn_id: input.barn_id,
        entry_date: input.entry_date,
        entry_weight_kg: h.entry_weight_kg,
        purchase_price: distributedPrices[i],
        purchase_trader_id: null, // single batch transaction below
      });
      created.push(animal);
    }

    if (input.trader_id && input.total_price > 0) {
      const stamp = nowIso();
      const paid =
        input.payment_mode === 'cash'
          ? input.total_price
          : Math.max(0, Math.min(input.total_price, input.paid_amount));
      const tx: TraderTransaction = {
        id: newUuid(),
        farm_id: farm.id,
        trader_id: input.trader_id,
        direction: 'purchase_from_trader',
        reference_type: 'animal_batch',
        reference_id: input.fattening_cycle_id || created[0].id,
        transaction_date: input.entry_date,
        total_amount: input.total_price,
        paid_amount: paid,
        payment_mode: input.payment_mode,
        description: `شراء دفعة (${created.length} رأس)`,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await db.trader_transactions.put(tx);
      await this.enqueueSync('trader_transactions', tx);
    }

    return created;
  }

  async moveAnimalToBarn(input: {
    animal_id: string;
    to_barn_id: string;
    moved_at: string;
    notes?: string;
  }): Promise<AnimalMove> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');
    if (animal.status !== 'present') throw new Error('لا يمكن نقل رأس غير موجودة');
    if (animal.barn_id === input.to_barn_id) throw new Error('الرأس موجودة بالفعل في هذا العنبر');

    const stamp = nowIso();
    const move: AnimalMove = {
      id: newUuid(),
      farm_id: animal.farm_id,
      animal_id: animal.id,
      from_barn_id: animal.barn_id,
      to_barn_id: input.to_barn_id,
      moved_at: input.moved_at,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    const updatedAnimal: Animal = { ...animal, barn_id: input.to_barn_id, updated_at: stamp };
    await this.saveRow('animal_moves', move);
    await this.saveRow('animals', updatedAnimal);
    return move;
  }

  /**
   * تعديل كل بيانات الرأس من ملف الرأس، مع تسجيل كل تغيير في سجل التصحيحات.
   */
  async updateAnimalDetails(input: {
    animal_id: string;
    ear_tag: string;
    color: string;
    tag_color?: string;
    species: Species;
    sex: AnimalSex;
    purpose: AnimalPurpose;
    source: AnimalSource;
    barn_id: string;
    mother_id: string | null;
    approx_birth_date: string;
    entry_date: string;
    entry_weight_kg: number | null;
    purchase_price: number | null;
    notes: string;
    reason?: string;
  }): Promise<Animal> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');

    const cleanTag = input.ear_tag.trim();
    if (!cleanTag) throw new Error('رقم الأذن مطلوب');
    const allAnimals = await this.getAnimals();
    const cleanColor = (input.tag_color ?? '').trim().toLowerCase();
    const sameTag = allAnimals.filter(
      (a) => a.id !== animal.id && a.ear_tag.trim().toLowerCase() === cleanTag.toLowerCase(),
    );
    if (sameTag.some((a) => (a.color ?? '').trim().toLowerCase() === cleanColor)) {
      throw new Error(
        `رقم الأذن "${cleanTag}"${cleanColor ? ` بتاج "${input.tag_color?.trim()}"` : ''} مستخدم بالفعل لرأس أخرى`,
      );
    }
    if (sameTag.length > 0 && !cleanColor) {
      const colors = sameTag.map((a) => a.tag_color?.trim()).filter(Boolean);
      throw new Error(
        `رقم الأذن "${cleanTag}" موجود بالفعل${colors.length ? ` بتاج ${colors.join(' و')}` : ''} — اختار لون التاج عشان تفرّق بينهم`,
      );
    }

    const today = getTodayIsoDate();
    if (!input.entry_date) throw new Error('تاريخ الدخول مطلوب');
    if (!input.approx_birth_date) throw new Error('تاريخ الميلاد التقريبي مطلوب');
    if (input.entry_date > today) throw new Error('تاريخ الدخول لا يمكن أن يكون في المستقبل');
    if (input.approx_birth_date > today)
      throw new Error('تاريخ الميلاد التقريبي لا يمكن أن يكون في المستقبل');
    if (input.approx_birth_date > input.entry_date)
      throw new Error('تاريخ الميلاد التقريبي لا يمكن أن يكون بعد تاريخ الدخول');

    const barns = await this.getBarns();
    if (!barns.some((b) => b.id === input.barn_id)) throw new Error('العنبر غير موجود');

    let motherId: string | null = input.mother_id || null;
    if (motherId === animal.id) throw new Error('لا يمكن أن تكون الرأس أمًّا لنفسها');
    if (motherId) {
      const mother = allAnimals.find((a) => a.id === motherId);
      if (!mother) throw new Error('الأم غير موجودة');
      if (mother.sex !== 'female') throw new Error('الأم المختارة ليست أنثى');
    }

    const stamp = nowIso();
    const reason = input.reason?.trim() || 'تعديل بيانات الرأس';
    const updated: Animal = {
      ...animal,
      ear_tag: cleanTag,
      tag_color: input.tag_color !== undefined ? input.tag_color.trim() : (animal.tag_color ?? ''),
      color: input.color.trim(),
      species: input.species,
      sex: input.sex,
      purpose: input.purpose,
      source: input.source,
      barn_id: input.barn_id,
      mother_id: motherId,
      approx_birth_date: input.approx_birth_date,
      entry_date: input.entry_date,
      notes: input.notes.trim(),
      updated_at: stamp,
    };

    const auditIfChanged = async (field: string, oldValue: string, newValue: string) => {
      if (oldValue === newValue) return;
      await this.recordAudit({
        farm_id: animal.farm_id,
        table_name: 'animals',
        record_id: animal.id,
        field_name: `${field} (${cleanTag})`,
        old_value: oldValue,
        new_value: newValue,
        reason,
      });
    };

    await auditIfChanged('رقم الأذن', animal.ear_tag, updated.ear_tag);
    await auditIfChanged('لون الرأس', animal.color ?? '', updated.color ?? '');
    await auditIfChanged('النوع', animal.species, updated.species);
    await auditIfChanged('الجنس', animal.sex, updated.sex);
    await auditIfChanged('الغرض', animal.purpose, updated.purpose);
    await auditIfChanged('المصدر', animal.source, updated.source);
    await auditIfChanged(
      'العنبر',
      barns.find((b) => b.id === animal.barn_id)?.name ?? animal.barn_id,
      barns.find((b) => b.id === updated.barn_id)?.name ?? updated.barn_id,
    );
    await auditIfChanged('الأم', animal.mother_id ?? '', updated.mother_id ?? '');
    await auditIfChanged('تاريخ الميلاد التقريبي', animal.approx_birth_date, updated.approx_birth_date);
    await auditIfChanged('تاريخ الدخول', animal.entry_date, updated.entry_date);
    await auditIfChanged('ملاحظات', animal.notes ?? '', updated.notes);

    await this.saveRow('animals', updated);

    if (animal.barn_id !== updated.barn_id) {
      const move: AnimalMove = {
        id: newUuid(),
        farm_id: animal.farm_id,
        animal_id: animal.id,
        from_barn_id: animal.barn_id,
        to_barn_id: updated.barn_id,
        moved_at: today,
        notes: 'تعديل بيانات الرأس',
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await this.saveRow('animal_moves', move);
    }

    // وزن الدخول
    const entryWeight = Math.max(0, Number(input.entry_weight_kg) || 0);
    const weights = await db.weights
      .where('animal_id')
      .equals(animal.id)
      .filter((w) => !w.deleted_at)
      .toArray();
    const entryWeightRow = weights
      .filter((w) => w.notes === 'وزن الدخول' || w.measured_at === animal.entry_date)
      .sort((a, b) => (a.measured_at < b.measured_at ? -1 : 1))[0];
    if (entryWeight > 0) {
      const row: WeightRecord = entryWeightRow
        ? { ...entryWeightRow, weight_kg: entryWeight, measured_at: input.entry_date, updated_at: stamp }
        : {
            id: newUuid(),
            farm_id: animal.farm_id,
            animal_id: animal.id,
            weight_kg: entryWeight,
            measured_at: input.entry_date,
            notes: 'وزن الدخول',
            created_at: stamp,
            updated_at: stamp,
            deleted_at: null,
          };
      await this.saveRow('weights', row);
      await auditIfChanged('وزن الدخول (كجم)', String(entryWeightRow?.weight_kg ?? 0), String(entryWeight));
    }

    // سعر الشراء
    const fin = await db.animal_financials
      .where('animal_id')
      .equals(animal.id)
      .filter((r) => !r.deleted_at)
      .first();
    const price =
      updated.source === 'born_on_farm' ? 0 : Math.max(0, Number(input.purchase_price) || 0);
    if (fin) {
      if (fin.purchase_price !== price) {
        await this.saveRow('animal_financials', { ...fin, purchase_price: price, updated_at: stamp });
        await auditIfChanged('سعر الشراء', String(fin.purchase_price ?? 0), String(price));
      }
    }

    return updated;
  }

  async updateAnimalStatus(input: {
    animal_id: string;
    status: AnimalStatus;
    exit_date: string;
    pricing_mode?: SalePricingMode;
    sale_price?: number | null;
    sale_weight_kg?: number | null;
    price_per_kg?: number | null;
    sale_trader_id?: string | null;
    payment_mode?: PaymentMode;
    paid_amount?: number | null;
    notes?: string;
  }): Promise<Animal> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');

    // Enforce Drug Withdrawal Period BEFORE allowing sale or slaughter!
    if (input.status === 'sold' || input.status === 'slaughtered') {
      const healthEvents = await db.health_events
        .where('animal_id')
        .equals(animal.id)
        .filter((h) => !h.deleted_at)
        .toArray();
      const warning = getActiveWithdrawalWarning(healthEvents, animal.id, input.exit_date);
      if (warning) {
        throw new Error(
          `ممنوع البيع أو الذبح! الرأس في فترة الأمان حتى ${warning.withdrawalUntil} (متبقي ${warning.daysRemaining} يوم).`,
        );
      }
    }

    const stamp = nowIso();
    const updated: Animal = {
      ...animal,
      status: input.status,
      exit_date: input.status === 'present' ? null : input.exit_date,
      notes: input.notes !== undefined ? input.notes.trim() : animal.notes,
      updated_at: stamp,
    };
    await this.saveRow('animals', updated);

    if (input.status === 'sold' || input.status === 'slaughtered') {
      const mode: SalePricingMode = input.pricing_mode ?? 'per_head';
      const finalPrice = computeSalePrice(
        mode,
        Number(input.sale_price) || 0,
        Number(input.sale_weight_kg) || 0,
        Number(input.price_per_kg) || 0,
      );

      if (mode === 'per_kg' && input.sale_weight_kg && input.sale_weight_kg > 0) {
        await this.addWeight({
          animal_id: animal.id,
          weight_kg: input.sale_weight_kg,
          measured_at: input.exit_date,
          notes: 'وزن البيع بالكيلو',
        });
      }

      const existingFin = await db.animal_financials
        .where('animal_id')
        .equals(animal.id)
        .filter((f) => !f.deleted_at)
        .first();

      const fin: AnimalFinancial = existingFin
        ? {
            ...existingFin,
            sale_price: finalPrice,
            sale_date: input.exit_date,
            sale_pricing_mode: mode,
            sale_weight_kg: mode === 'per_kg' ? Number(input.sale_weight_kg) || null : null,
            price_per_kg: mode === 'per_kg' ? Number(input.price_per_kg) || null : null,
            sale_trader_id: input.sale_trader_id || null,
            updated_at: stamp,
          }
        : {
            id: newUuid(),
            farm_id: animal.farm_id,
            animal_id: animal.id,
            purchase_price: 0,
            sale_price: finalPrice,
            sale_date: input.exit_date,
            sale_pricing_mode: mode,
            sale_weight_kg: mode === 'per_kg' ? Number(input.sale_weight_kg) || null : null,
            price_per_kg: mode === 'per_kg' ? Number(input.price_per_kg) || null : null,
            estimated_value: null,
            purchase_trader_id: null,
            sale_trader_id: input.sale_trader_id || null,
            created_at: stamp,
            updated_at: stamp,
            deleted_at: null,
          };

      await this.saveRow('animal_financials', fin);

      if (input.sale_trader_id && finalPrice > 0) {
        const payMode = input.payment_mode ?? 'cash';
        const paid =
          payMode === 'cash'
            ? finalPrice
            : Math.max(0, Math.min(finalPrice, Number(input.paid_amount) || 0));
        const tx: TraderTransaction = {
          id: newUuid(),
          farm_id: animal.farm_id,
          trader_id: input.sale_trader_id,
          direction: 'sale_to_trader',
          reference_type: 'animal_single',
          reference_id: animal.id,
          transaction_date: input.exit_date,
          total_amount: finalPrice,
          paid_amount: paid,
          payment_mode: payMode,
          description: `بيع رأس ${animal.ear_tag}`,
          created_at: stamp,
          updated_at: stamp,
          deleted_at: null,
        };
        await this.saveRow('trader_transactions', tx);
      }
    }

    return updated;
  }

  async correctAnimalFinancial(input: {
    animal_id: string;
    field: 'purchase_price' | 'sale_price' | 'estimated_value';
    new_value: number;
    reason: string;
  }): Promise<void> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');
    if (input.field === 'purchase_price' && animal.source === 'born_on_farm') {
      throw new Error('المولود بالمزرعة تكلفة شرائه صفر دائماً');
    }

    const fin = await db.animal_financials
      .where('animal_id')
      .equals(input.animal_id)
      .filter((f) => !f.deleted_at)
      .first();
    if (!fin) throw new Error('السجل المالي غير موجود');

    const oldVal = fin[input.field];
    const cleanVal = Math.max(0, Number(input.new_value) || 0);
    const updated: AnimalFinancial = {
      ...fin,
      [input.field]: cleanVal,
      updated_at: nowIso(),
    };
    await db.animal_financials.put(updated);
    await this.enqueueSync('animal_financials', updated);

    await this.recordAudit({
      farm_id: animal.farm_id,
      table_name: 'animal_financials',
      record_id: fin.id,
      field_name: `${input.field} (${animal.ear_tag})`,
      old_value: String(oldVal ?? 0),
      new_value: String(cleanVal),
      reason: input.reason,
    });
  }

  async toggleCullingFlag(animalId: string, flagged: boolean): Promise<void> {
    await this.ensureInitialized();
    const animal = await db.animals.get(animalId);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');
    const updated: Animal = { ...animal, culling_flagged: flagged, updated_at: nowIso() };
    await db.animals.put(updated);
    await this.enqueueSync('animals', updated);
  }

  async deleteAnimalIfNoRecords(animalId: string): Promise<void> {
    await this.ensureInitialized();
    const animal = await db.animals.get(animalId);
    if (!animal || animal.deleted_at) return;

    const [weightsCount, healthCount, breedingsCount, expensesCount, checksCount, offspringCount, isoCount] =
      await Promise.all([
        db.weights.where('animal_id').equals(animalId).filter((r) => !r.deleted_at).count(),
        db.health_events.where('animal_id').equals(animalId).filter((r) => !r.deleted_at).count(),
        db.breedings.where('animal_id').equals(animalId).filter((r) => !r.deleted_at).count(),
        db.expenses.where('animal_id').equals(animalId).filter((r) => !r.deleted_at).count(),
        db.daily_checks.filter((c) => !c.deleted_at && c.flagged_animal_id === animalId).count(),
        db.animals.where('mother_id').equals(animalId).filter((a) => !a.deleted_at).count(),
        db.isolations.where('animal_id').equals(animalId).filter((i) => !i.deleted_at).count(),
      ]);

    const movesCount = await db.animal_moves
      .where('animal_id')
      .equals(animalId)
      .filter((m) => !m.deleted_at)
      .count();

    if (
      weightsCount > 0 ||
      healthCount > 0 ||
      breedingsCount > 0 ||
      expensesCount > 0 ||
      checksCount > 0 ||
      offspringCount > 0 ||
      isoCount > 0 ||
      movesCount > 1
    ) {
      throw new Error('لا يمكن حذف رأس لها سجلات مسجلة');
    }

    const stamp = nowIso();
    const softDeleted: Animal = { ...animal, deleted_at: stamp, updated_at: stamp };
    await db.animals.put(softDeleted);
    await this.enqueueSync('animals', softDeleted);
  }

  // ---- Fattening Cycles ----
  async getFatteningCycles(): Promise<FatteningCycle[]> {
    await this.ensureInitialized();
    return db.fattening_cycles.filter((c) => !c.deleted_at).toArray();
  }

  async getFatteningCycleMetrics(): Promise<FatteningCycleMetrics[]> {
    await this.ensureInitialized();
    const today = getTodayIsoDate();
    const [cycles, animals, financials, expenses, feedConsumptions, moves, weights] =
      await Promise.all([
        this.getFatteningCycles(),
        this.getAnimals(),
        db.animal_financials.filter((f) => !f.deleted_at).toArray(),
        db.expenses.filter((e) => !e.deleted_at).toArray(),
        db.feed_consumptions.filter((c) => !c.deleted_at).toArray(),
        db.animal_moves.filter((m) => !m.deleted_at).toArray(),
        db.weights.filter((w) => !w.deleted_at).toArray(),
      ]);

    return cycles
      .slice()
      .sort((a, b) => (a.status === b.status ? b.start_date.localeCompare(a.start_date) : a.status === 'open' ? -1 : 1))
      .map((cycle) =>
        calculateFatteningCycleMetrics(
          cycle,
          animals,
          financials,
          expenses,
          feedConsumptions,
          moves,
          weights,
          today,
        ),
      );
  }

  async createFatteningCycle(input: {
    name: string;
    barn_id: string;
    species: Species;
    start_date: string;
    notes?: string;
  }): Promise<FatteningCycle> {
    const farm = await this.getFarm();
    const stamp = nowIso();
    const cycle: FatteningCycle = {
      id: newUuid(),
      farm_id: farm.id,
      name: input.name.trim(),
      barn_id: input.barn_id,
      species: input.species,
      start_date: input.start_date,
      end_date: null,
      status: 'open',
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await db.fattening_cycles.put(cycle);
    await this.enqueueSync('fattening_cycles', cycle);
    return cycle;
  }

  async closeFatteningCycle(cycleId: string, endDate: string): Promise<FatteningCycle> {
    await this.ensureInitialized();
    const cycle = await db.fattening_cycles.get(cycleId);
    if (!cycle || cycle.deleted_at) throw new Error('الدورة غير موجودة');
    const presentInCycle = await db.animals
      .where('fattening_cycle_id')
      .equals(cycleId)
      .filter((a) => !a.deleted_at && a.status === 'present')
      .count();
    if (presentInCycle > 0) {
      throw new Error(`لا يمكن إقفال الدورة وهناك ${presentInCycle} رأس ما زالت موجودة فيها`);
    }
    const updated: FatteningCycle = {
      ...cycle,
      status: 'closed',
      end_date: endDate,
      updated_at: nowIso(),
    };
    await db.fattening_cycles.put(updated);
    await this.enqueueSync('fattening_cycles', updated);
    return updated;
  }

  // ---- Feed Inventory, Purchases & Consumptions (Zero Double-Counting) ----
  async getFeedItems(): Promise<FeedItem[]> {
    await this.ensureInitialized();
    return db.feed_items.filter((f) => !f.deleted_at).toArray();
  }

  async getFeedPurchases(): Promise<FeedPurchase[]> {
    await this.ensureInitialized();
    return db.feed_purchases.filter((f) => !f.deleted_at).toArray();
  }

  async getFeedConsumptions(): Promise<FeedConsumption[]> {
    await this.ensureInitialized();
    return db.feed_consumptions.filter((f) => !f.deleted_at).toArray();
  }

  async createFeedItem(input: {
    name: string;
    reorder_threshold_kg: number;
    daily_ration_hint_kg: number;
    notes?: string;
  }): Promise<FeedItem> {
    const farm = await this.getFarm();
    const stamp = nowIso();
    const item: FeedItem = {
      id: newUuid(),
      farm_id: farm.id,
      name: input.name.trim(),
      current_stock_kg: 0,
      avg_cost_per_kg: 0,
      reorder_threshold_kg: Math.max(0, Number(input.reorder_threshold_kg) || 200),
      daily_ration_hint_kg: Math.max(0, Number(input.daily_ration_hint_kg) || 20),
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await db.feed_items.put(item);
    await this.enqueueSync('feed_items', item);
    return item;
  }

  async recordFeedPurchase(input: {
    feed_item_id: string;
    trader_id: string | null;
    qty_kg: number;
    total_cost: number;
    purchase_date: string;
    payment_mode: PaymentMode;
    paid_amount: number;
    notes?: string;
  }): Promise<FeedPurchase> {
    await this.ensureInitialized();
    const item = await db.feed_items.get(input.feed_item_id);
    if (!item || item.deleted_at) throw new Error('صنف العلف غير موجود');
    if (!(input.qty_kg > 0) || input.total_cost < 0) {
      throw new Error('الكمية يجب أن تكون أكبر من صفر');
    }

    const stamp = nowIso();
    const unitCost = Math.round((input.total_cost / input.qty_kg) * 1000) / 1000;
    const prevVal = item.current_stock_kg * item.avg_cost_per_kg;
    const newStock = Math.round((item.current_stock_kg + input.qty_kg) * 100) / 100;
    const newAvgCost = Math.round(((prevVal + input.total_cost) / newStock) * 1000) / 1000;

    const purchase: FeedPurchase = {
      id: newUuid(),
      farm_id: item.farm_id,
      feed_item_id: item.id,
      trader_id: input.trader_id || null,
      qty_kg: Number(input.qty_kg),
      total_cost: Number(input.total_cost),
      unit_cost_per_kg: unitCost,
      purchase_date: input.purchase_date,
      payment_mode: input.payment_mode,
      paid_amount:
        input.payment_mode === 'cash'
          ? Number(input.total_cost)
          : Math.max(0, Math.min(Number(input.total_cost), Number(input.paid_amount) || 0)),
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    const updatedItem: FeedItem = {
      ...item,
      current_stock_kg: newStock,
      avg_cost_per_kg: newAvgCost,
      updated_at: stamp,
    };

    await this.saveRow('feed_purchases', purchase);
    await this.saveRow('feed_items', updatedItem);

    if (input.trader_id) {
      const tx: TraderTransaction = {
        id: newUuid(),
        farm_id: item.farm_id,
        trader_id: input.trader_id,
        direction: 'purchase_from_trader',
        reference_type: 'feed_purchase',
        reference_id: purchase.id,
        transaction_date: input.purchase_date,
        total_amount: purchase.total_cost,
        paid_amount: purchase.paid_amount,
        payment_mode: purchase.payment_mode,
        description: `شراء ${purchase.qty_kg} كجم ${item.name}`,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await this.saveRow('trader_transactions', tx);
    }

    return purchase;
  }

  async issueFeedConsumption(input: {
    feed_item_id: string;
    barn_id: string;
    fattening_cycle_id: string | null;
    qty_kg: number;
    consumption_date: string;
    period_start: string;
    period_end: string;
    notes?: string;
  }): Promise<FeedConsumption> {
    await this.ensureInitialized();
    const item = await db.feed_items.get(input.feed_item_id);
    if (!item || item.deleted_at) throw new Error('صنف العلف غير موجود');
    if (!(input.qty_kg > 0)) throw new Error('الكمية المصروفة يجب أن تكون أكبر من صفر');
    if (input.qty_kg > item.current_stock_kg) {
      throw new Error(`الرصيد المتاح (${item.current_stock_kg} كجم) أقل من الكمية المطلوبة`);
    }

    const stamp = nowIso();
    const totalCost = Math.round(input.qty_kg * item.avg_cost_per_kg * 100) / 100;
    const cons: FeedConsumption = {
      id: newUuid(),
      farm_id: item.farm_id,
      feed_item_id: item.id,
      barn_id: input.barn_id,
      fattening_cycle_id: input.fattening_cycle_id || null,
      qty_kg: Number(input.qty_kg),
      cost_per_kg: item.avg_cost_per_kg,
      total_cost: totalCost,
      consumption_date: input.consumption_date,
      period_start: input.period_start,
      period_end: input.period_end,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    const updatedItem: FeedItem = {
      ...item,
      current_stock_kg: Math.round((item.current_stock_kg - input.qty_kg) * 100) / 100,
      updated_at: stamp,
    };

    await this.saveRow('feed_consumptions', cons);
    await this.saveRow('feed_items', updatedItem);

    return cons;
  }

  // ---- Weights, Health (with Withdrawal Days), Vaccinations & Isolations ----
  async addWeight(input: {
    animal_id: string;
    weight_kg: number;
    measured_at: string;
    notes?: string;
  }): Promise<WeightRecord> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');

    const stamp = nowIso();
    const rec: WeightRecord = {
      id: newUuid(),
      farm_id: animal.farm_id,
      animal_id: animal.id,
      weight_kg: Number(input.weight_kg),
      measured_at: input.measured_at,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await this.saveRow('weights', rec);
    return rec;
  }

  async correctWeight(weightId: string, newWeightKg: number, reason: string): Promise<void> {
    await this.ensureInitialized();
    const rec = await db.weights.get(weightId);
    if (!rec || rec.deleted_at) throw new Error('سجل الوزن غير موجود');
    const oldVal = rec.weight_kg;
    const updated: WeightRecord = {
      ...rec,
      weight_kg: Number(newWeightKg),
      updated_at: nowIso(),
    };
    await db.weights.put(updated);
    await this.enqueueSync('weights', updated);
    await this.recordAudit({
      farm_id: rec.farm_id,
      table_name: 'weights',
      record_id: rec.id,
      field_name: 'weight_kg',
      old_value: String(oldVal),
      new_value: String(newWeightKg),
      reason,
    });
  }

  /** وزن الرأس المسجل في يوم معين (لو موجود) — بيستخدم لمنع التكرار. */
  async getWeightOnDate(animalId: string, date: string): Promise<WeightRecord | null> {
    await this.ensureInitialized();
    const rows = await db.weights
      .filter((w) => !w.deleted_at && w.animal_id === animalId && w.measured_at === date)
      .toArray();
    return rows[0] ?? null;
  }

  async getWeights(): Promise<WeightRecord[]> {
    await this.ensureInitialized();
    return db.weights.filter((w) => !w.deleted_at).toArray();
  }

  async getLatestWeightsMap(): Promise<Map<string, number>> {
    await this.ensureInitialized();
    const all = await db.weights.filter((w) => !w.deleted_at).toArray();
    all.sort((a, b) => a.measured_at.localeCompare(b.measured_at));
    const map = new Map<string, number>();
    for (const w of all) {
      map.set(w.animal_id, w.weight_kg);
    }
    return map;
  }

  async getLatestWeightInfoMap(): Promise<Map<string, { weightKg: number; measuredAt: string }>> {
    await this.ensureInitialized();
    const all = await db.weights.filter((w) => !w.deleted_at).toArray();
    all.sort((a, b) => a.measured_at.localeCompare(b.measured_at));
    const map = new Map<string, { weightKg: number; measuredAt: string }>();
    for (const w of all) map.set(w.animal_id, { weightKg: w.weight_kg, measuredAt: w.measured_at });
    return map;
  }

  async getHealthEventsAll(): Promise<HealthEvent[]> {
    await this.ensureInitialized();
    return db.health_events.filter((h) => !h.deleted_at).toArray();
  }

  async addHealthEvent(input: {
    animal_id: string;
    event_date: string;
    description: string;
    treatment: string;
    withdrawal_days?: number;
    notes?: string;
    cost?: number | null;
  }): Promise<HealthEvent> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');

    const stamp = nowIso();
    const eventId = newUuid();
    const wDays = Math.max(0, Number(input.withdrawal_days) || 0);
    const wUntil = wDays > 0 ? addDaysToIsoDate(input.event_date, wDays) : null;

    const healthEvent: HealthEvent = {
      id: eventId,
      farm_id: animal.farm_id,
      animal_id: animal.id,
      event_date: input.event_date,
      description: input.description.trim(),
      treatment: input.treatment.trim(),
      withdrawal_days: wDays,
      withdrawal_until: wUntil,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    await this.saveRow('health_events', healthEvent);

    if (input.cost && Number(input.cost) > 0) {
      const expense: Expense = {
        id: newUuid(),
        farm_id: animal.farm_id,
        animal_id: animal.id,
        barn_id: null,
        health_event_id: eventId,
        category: 'treatment',
        description: `علاج: ${input.treatment.trim() || input.description.trim()}`,
        amount: Number(input.cost),
        expense_date: input.event_date,
        period_start: null,
        period_end: null,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await this.saveRow('expenses', expense);
    }

    return healthEvent;
  }

  async getVaccinations(): Promise<Vaccination[]> {
    await this.ensureInitialized();
    return db.vaccinations.filter((v) => !v.deleted_at).toArray();
  }

  async addVaccination(input: {
    animal_id?: string | null;
    barn_id?: string | null;
    vaccine_name: string;
    dose: string;
    scheduled_date: string;
    cost?: number | null;
    mark_done_now?: boolean;
    notes?: string;
  }): Promise<Vaccination> {
    const farm = await this.getFarm();
    const stamp = nowIso();
    const vax: Vaccination = {
      id: newUuid(),
      farm_id: farm.id,
      animal_id: input.animal_id || null,
      barn_id: input.animal_id ? null : input.barn_id || null,
      vaccine_name: input.vaccine_name.trim(),
      dose: input.dose.trim(),
      scheduled_date: input.scheduled_date,
      administered_date: input.mark_done_now ? input.scheduled_date : null,
      status: input.mark_done_now ? 'done' : 'scheduled',
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await this.saveRow('vaccinations', vax);

    if (input.cost && Number(input.cost) > 0) {
      const exp: Expense = {
        id: newUuid(),
        farm_id: farm.id,
        animal_id: input.animal_id || null,
        barn_id: input.animal_id ? null : input.barn_id || null,
        health_event_id: null,
        category: 'treatment',
        description: `تحصين: ${input.vaccine_name.trim()}`,
        amount: Number(input.cost),
        expense_date: input.scheduled_date,
        period_start: input.animal_id ? null : input.scheduled_date,
        period_end: input.animal_id ? null : input.scheduled_date,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await this.saveRow('expenses', exp);
    }
    return vax;
  }

  async markVaccinationDone(vaccinationId: string, administeredDate: string): Promise<void> {
    await this.ensureInitialized();
    const vax = await db.vaccinations.get(vaccinationId);
    if (!vax || vax.deleted_at) throw new Error('التحصين غير موجود');
    const updated: Vaccination = {
      ...vax,
      status: 'done',
      administered_date: administeredDate,
      updated_at: nowIso(),
    };
    await this.saveRow('vaccinations', updated);
  }

  async getIsolations(): Promise<IsolationRecord[]> {
    await this.ensureInitialized();
    return db.isolations.filter((i) => !i.deleted_at).toArray();
  }

  async enterIsolation(input: {
    animal_id: string;
    entry_date: string;
    reason: string;
    notes?: string;
  }): Promise<IsolationRecord> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');

    const activeIso = await db.isolations
      .where('animal_id')
      .equals(input.animal_id)
      .filter((i) => !i.deleted_at && !i.exit_date)
      .first();
    if (activeIso) throw new Error('الرأس موجودة في العزل بالفعل');

    const stamp = nowIso();
    const iso: IsolationRecord = {
      id: newUuid(),
      farm_id: animal.farm_id,
      animal_id: animal.id,
      entry_date: input.entry_date,
      exit_date: null,
      reason: input.reason.trim(),
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await this.saveRow('isolations', iso);
    return iso;
  }

  async exitIsolation(isolationId: string, exitDate: string, notes?: string): Promise<void> {
    await this.ensureInitialized();
    const iso = await db.isolations.get(isolationId);
    if (!iso || iso.deleted_at) throw new Error('سجل العزل غير موجود');
    const updated: IsolationRecord = {
      ...iso,
      exit_date: exitDate,
      notes: notes ? notes.trim() : iso.notes,
      updated_at: nowIso(),
    };
    await this.saveRow('isolations', updated);
  }

  // ---- Daily Checks & Abnormal Case Lifecycle ----
  async getDailyChecks(date?: string): Promise<DailyCheck[]> {
    await this.ensureInitialized();
    const all = await db.daily_checks.filter((c) => !c.deleted_at).toArray();
    if (!date) return all;
    return all.filter((c) => c.check_date === date);
  }

  async getAbnormalCases(): Promise<AbnormalCase[]> {
    await this.ensureInitialized();
    return db.abnormal_cases.filter((c) => !c.deleted_at).toArray();
  }

  async submitDailyCheck(input: {
    barn_id: string;
    check_date: string;
    feed_status: CheckItemStatus;
    water_status: CheckItemStatus;
    activity_status: CheckItemStatus;
    behavior_status: CheckItemStatus;
    notes?: string;
    flagged_animal_id?: string | null;
  }): Promise<DailyCheck> {
    await this.ensureInitialized();
    const farm = await this.getFarm();
    const isAllOk =
      input.feed_status === 'normal' &&
      input.water_status === 'normal' &&
      input.activity_status === 'normal' &&
      input.behavior_status === 'normal';

    if (!isAllOk && !(input.notes ?? '').trim()) {
      throw new Error('عند وجود بند غير طبيعي يجب كتابة ملاحظة توضيحية');
    }

    const stamp = nowIso();
    const checkId = newUuid();
    const check: DailyCheck = {
      id: checkId,
      farm_id: farm.id,
      barn_id: input.barn_id,
      check_date: input.check_date,
      feed_status: input.feed_status,
      water_status: input.water_status,
      activity_status: input.activity_status,
      behavior_status: input.behavior_status,
      is_all_ok: isAllOk,
      notes: input.notes?.trim() ?? '',
      flagged_animal_id: input.flagged_animal_id || null,
      recorded_by: 'المالك',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    await this.saveRow('daily_checks', check);

    if (!isAllOk) {
      const abnormalCase: AbnormalCase = {
        id: newUuid(),
        farm_id: farm.id,
        daily_check_id: checkId,
        barn_id: input.barn_id,
        animal_id: input.flagged_animal_id || null,
        status: 'reported',
        report_notes: input.notes?.trim() ?? '',
        reported_at: input.check_date,
        treatment_notes: '',
        health_event_id: null,
        treated_at: null,
        follow_up_notes: '',
        follow_up_at: null,
        closed_at: null,
        created_at: stamp,
        updated_at: stamp,
        deleted_at: null,
      };
      await this.saveRow('abnormal_cases', abnormalCase);
    }

    return check;
  }

  async advanceAbnormalCase(input: {
    case_id: string;
    next_status: AbnormalCaseStatus;
    notes: string;
    date: string;
    treatment_name?: string;
    withdrawal_days?: number;
    cost?: number | null;
  }): Promise<AbnormalCase> {
    await this.ensureInitialized();
    const existing = await db.abnormal_cases.get(input.case_id);
    if (!existing || existing.deleted_at) throw new Error('الحالة غير موجودة');

    const stamp = nowIso();
    let healthEventId = existing.health_event_id;

    if (input.next_status === 'treated' && existing.animal_id && input.treatment_name) {
      const ev = await this.addHealthEvent({
        animal_id: existing.animal_id,
        event_date: input.date,
        description: existing.report_notes,
        treatment: input.treatment_name,
        withdrawal_days: input.withdrawal_days ?? 0,
        notes: input.notes,
        cost: input.cost ?? null,
      });
      healthEventId = ev.id;
    }

    const updated: AbnormalCase = {
      ...existing,
      status: input.next_status,
      health_event_id: healthEventId,
      treatment_notes:
        input.next_status === 'treated'
          ? `${input.treatment_name ? input.treatment_name + ' — ' : ''}${input.notes}`.trim()
          : existing.treatment_notes,
      treated_at: input.next_status === 'treated' ? input.date : existing.treated_at,
      follow_up_notes:
        input.next_status === 'follow_up' ? input.notes.trim() : existing.follow_up_notes,
      follow_up_at: input.next_status === 'follow_up' ? input.date : existing.follow_up_at,
      closed_at: input.next_status === 'closed' ? input.date : existing.closed_at,
      updated_at: stamp,
    };

    await this.saveRow('abnormal_cases', updated);
    return updated;
  }

  // ---- Breedings & Mother Analytics ----
  async getBreedings(): Promise<Breeding[]> {
    await this.ensureInitialized();
    return db.breedings.filter((b) => !b.deleted_at).toArray();
  }

  async getMotherAnalyticsList(): Promise<MotherBreedingAnalytics[]> {
    await this.ensureInitialized();
    const today = getTodayIsoDate();
    const [animals, breedings, financials, expenses, feedConsumptions, moves] = await Promise.all([
      this.getAnimals(),
      this.getBreedings(),
      db.animal_financials.filter((f) => !f.deleted_at).toArray(),
      db.expenses.filter((e) => !e.deleted_at).toArray(),
      db.feed_consumptions.filter((c) => !c.deleted_at).toArray(),
      db.animal_moves.filter((m) => !m.deleted_at).toArray(),
    ]);

    const mothers = animals.filter(
      (a) => a.status === 'present' && a.sex === 'female' && a.purpose === 'breeding',
    );
    return mothers.map((mother) =>
      calculateMotherBreedingAnalytics(
        mother,
        breedings,
        animals,
        financials,
        expenses,
        feedConsumptions,
        moves,
        today,
      ),
    );
  }

  async recordInsemination(input: {
    animal_id: string;
    insemination_date: string;
    sire_info: string;
    notes?: string;
  }): Promise<Breeding> {
    await this.ensureInitialized();
    const animal = await db.animals.get(input.animal_id);
    if (!animal || animal.deleted_at) throw new Error('الرأس غير موجودة');
    if (animal.sex !== 'female') throw new Error('التلقيح يسجل للإناث فقط');

    const settings = await this.getSettings();
    const expectedBirthDate = calculateExpectedBirthDate(
      input.insemination_date,
      animal.species,
      settings,
    );

    const stamp = nowIso();
    const breeding: Breeding = {
      id: newUuid(),
      farm_id: animal.farm_id,
      animal_id: animal.id,
      insemination_date: input.insemination_date,
      sire_info: input.sire_info.trim() || 'تلقيح بالمزرعة',
      pregnancy_status: 'pending',
      expected_birth_date: expectedBirthDate,
      actual_birth_date: null,
      outcome: null,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };

    await this.saveRow('breedings', breeding);
    return breeding;
  }

  async updatePregnancyStatus(input: {
    breeding_id: string;
    status: 'confirmed' | 'negative' | 'aborted';
    actual_date?: string;
    notes?: string;
  }): Promise<Breeding> {
    await this.ensureInitialized();
    const breeding = await db.breedings.get(input.breeding_id);
    if (!breeding || breeding.deleted_at) throw new Error('سجل التناسل غير موجود');

    const stamp = nowIso();
    const updated: Breeding = {
      ...breeding,
      pregnancy_status: input.status,
      outcome: input.status === 'aborted' ? 'aborted' : breeding.outcome,
      actual_birth_date:
        input.status === 'aborted' ? input.actual_date ?? getTodayIsoDate() : breeding.actual_birth_date,
      notes: input.notes !== undefined ? input.notes.trim() : breeding.notes,
      updated_at: stamp,
    };

    await this.saveRow('breedings', updated);
    return updated;
  }

  async recordBirth(input: {
    breeding_id: string;
    birth_date: string;
    notes?: string;
    newborns: Array<{
      ear_tag: string;
      sex: AnimalSex;
      birth_weight_kg?: number | null;
      estimated_value?: number | null;
    }>;
  }): Promise<{ breeding: Breeding; newborns: Animal[] }> {
    await this.ensureInitialized();
    const breeding = await db.breedings.get(input.breeding_id);
    if (!breeding || breeding.deleted_at) throw new Error('سجل التناسل غير موجود');

    const mother = await db.animals.get(breeding.animal_id);
    if (!mother || mother.deleted_at) throw new Error('ملف الأم غير موجود');
    if (input.newborns.length === 0) throw new Error('يجب إدخال بيانات مولود واحد على الأقل');

    const createdNewborns: Animal[] = [];
    for (const nb of input.newborns) {
      const created = await this.addAnimal({
        ear_tag: nb.ear_tag,
        species: mother.species,
        sex: nb.sex,
        purpose: nb.sex === 'female' ? 'breeding' : 'fattening',
        approx_birth_date: input.birth_date,
        source: 'born_on_farm',
        barn_id: mother.barn_id,
        mother_id: mother.id,
        entry_date: input.birth_date,
        entry_weight_kg: nb.birth_weight_kg ?? null,
        purchase_price: 0,
        estimated_value: nb.estimated_value ?? null,
        notes: `مولود من الأم ${mother.ear_tag}`,
      });
      createdNewborns.push(created);
    }

    const stamp = nowIso();
    const updatedBreeding: Breeding = {
      ...breeding,
      pregnancy_status: 'born',
      actual_birth_date: input.birth_date,
      outcome: 'born',
      notes: input.notes?.trim() ?? breeding.notes,
      updated_at: stamp,
    };

    await this.saveRow('breedings', updatedBreeding);
    return { breeding: updatedBreeding, newborns: createdNewborns };
  }

  async recordQuickBirth(input: {
    mother_id: string;
    birth_date: string;
    newborns: Array<{
      ear_tag: string;
      sex: AnimalSex;
      birth_weight_kg?: number | null;
    }>;
    notes?: string;
  }): Promise<{ breeding: Breeding; newborns: Animal[] }> {
    await this.ensureInitialized();
    const mother = await db.animals.get(input.mother_id);
    if (!mother || mother.deleted_at) throw new Error('ملف الأم غير موجود');
    if (mother.sex !== 'female') throw new Error('تسجيل الولادة للإناث فقط');
    if (input.newborns.length === 0) throw new Error('أدخل بيانات مولود واحد على الأقل');

    const activeBreeding = await db.breedings
      .where('animal_id')
      .equals(mother.id)
      .filter(
        (b) =>
          !b.deleted_at &&
          (b.pregnancy_status === 'confirmed' || b.pregnancy_status === 'pending'),
      )
      .toArray();

    if (activeBreeding.length > 0) {
      const latest = activeBreeding.sort((a, b) =>
        b.insemination_date.localeCompare(a.insemination_date),
      )[0];
      return this.recordBirth({
        breeding_id: latest.id,
        birth_date: input.birth_date,
        notes: input.notes,
        newborns: input.newborns,
      });
    }

    const createdNewborns: Animal[] = [];
    for (const nb of input.newborns) {
      const created = await this.addAnimal({
        ear_tag: nb.ear_tag,
        species: mother.species,
        sex: nb.sex,
        purpose: nb.sex === 'female' ? 'breeding' : 'fattening',
        approx_birth_date: input.birth_date,
        source: 'born_on_farm',
        barn_id: mother.barn_id,
        mother_id: mother.id,
        entry_date: input.birth_date,
        entry_weight_kg: nb.birth_weight_kg ?? null,
        purchase_price: 0,
        notes: `مولود من الأم ${mother.ear_tag}`,
      });
      createdNewborns.push(created);
    }

    const stamp = nowIso();
    const breeding: Breeding = {
      id: newUuid(),
      farm_id: mother.farm_id,
      animal_id: mother.id,
      insemination_date: input.birth_date,
      sire_info: 'مسجل وقت الولادة',
      pregnancy_status: 'born',
      expected_birth_date: input.birth_date,
      actual_birth_date: input.birth_date,
      outcome: 'born',
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await this.saveRow('breedings', breeding);
    return { breeding, newborns: createdNewborns };
  }

  // ---- Traders ----
  async getTraders(): Promise<Trader[]> {
    await this.ensureInitialized();
    return db.traders.filter((t) => !t.deleted_at).toArray();
  }

  async getTraderBalances(): Promise<TraderBalanceSummary[]> {
    await this.ensureInitialized();
    const [traders, txs, pays] = await Promise.all([
      this.getTraders(),
      db.trader_transactions.filter((t) => !t.deleted_at).toArray(),
      db.trader_payments.filter((p) => !p.deleted_at).toArray(),
    ]);
    return calculateTraderBalances(traders, txs, pays);
  }

  async getTraderLedger(traderId: string): Promise<{
    transactions: TraderTransaction[];
    payments: TraderPayment[];
  }> {
    await this.ensureInitialized();
    const [transactions, payments] = await Promise.all([
      db.trader_transactions.where('trader_id').equals(traderId).filter((t) => !t.deleted_at).toArray(),
      db.trader_payments.where('trader_id').equals(traderId).filter((p) => !p.deleted_at).toArray(),
    ]);
    return {
      transactions: transactions.sort((a, b) => b.transaction_date.localeCompare(a.transaction_date)),
      payments: payments.sort((a, b) => b.payment_date.localeCompare(a.payment_date)),
    };
  }

  async createTrader(input: { name: string; phone: string; type: TraderType; notes?: string }): Promise<Trader> {
    const farm = await this.getFarm();
    const stamp = nowIso();
    const trader: Trader = {
      id: newUuid(),
      farm_id: farm.id,
      name: input.name.trim(),
      phone: input.phone.trim(),
      type: input.type,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await db.traders.put(trader);
    await this.enqueueSync('traders', trader);
    return trader;
  }

  async recordTraderPayment(input: {
    trader_id: string;
    direction: 'paid_to_trader' | 'received_from_trader';
    amount: number;
    payment_date: string;
    notes?: string;
  }): Promise<TraderPayment> {
    const farm = await this.getFarm();
    if (!(input.amount > 0)) throw new Error('قيمة الدفعة يجب أن تكون أكبر من صفر');
    const stamp = nowIso();
    const payment: TraderPayment = {
      id: newUuid(),
      farm_id: farm.id,
      trader_id: input.trader_id,
      direction: input.direction,
      amount: Number(input.amount),
      payment_date: input.payment_date,
      notes: input.notes?.trim() ?? '',
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await db.trader_payments.put(payment);
    await this.enqueueSync('trader_payments', payment);
    return payment;
  }

  // ---- Expenses, Monthly Closings & Audit Logs ----
  async getExpenses(): Promise<Expense[]> {
    await this.ensureInitialized();
    return db.expenses.filter((e) => !e.deleted_at).toArray();
  }

  async addExpense(input: {
    animal_id?: string | null;
    barn_id?: string | null;
    category: ExpenseCategory;
    description: string;
    amount: number;
    expense_date: string;
    period_start?: string | null;
    period_end?: string | null;
  }): Promise<Expense> {
    const farm = await this.getFarm();
    if (!input.animal_id && !input.barn_id) throw new Error('يجب ربط المصروف برأس أو عنبر');
    if (!(Number(input.amount) > 0)) throw new Error('المبلغ يجب أن يكون أكبر من صفر');

    const stamp = nowIso();
    const exp: Expense = {
      id: newUuid(),
      farm_id: farm.id,
      animal_id: input.animal_id || null,
      barn_id: input.animal_id ? null : input.barn_id || null,
      health_event_id: null,
      category: input.category,
      description: input.description.trim(),
      amount: Number(input.amount),
      expense_date: input.expense_date,
      period_start: input.animal_id ? null : input.period_start || input.expense_date,
      period_end: input.animal_id ? null : input.period_end || input.expense_date,
      created_at: stamp,
      updated_at: stamp,
      deleted_at: null,
    };
    await db.expenses.put(exp);
    await this.enqueueSync('expenses', exp);
    return exp;
  }

  async correctExpenseAmount(expenseId: string, newAmount: number, reason: string): Promise<void> {
    await this.ensureInitialized();
    const exp = await db.expenses.get(expenseId);
    if (!exp || exp.deleted_at) throw new Error('المصروف غير موجود');
    const oldVal = exp.amount;
    const updated: Expense = { ...exp, amount: Number(newAmount), updated_at: nowIso() };
    await db.expenses.put(updated);
    await this.enqueueSync('expenses', updated);
    await this.recordAudit({
      farm_id: exp.farm_id,
      table_name: 'expenses',
      record_id: exp.id,
      field_name: `amount (${exp.description})`,
      old_value: String(oldVal),
      new_value: String(newAmount),
      reason,
    });
  }

  async getAuditLogs(): Promise<AuditLog[]> {
    await this.ensureInitialized();
    const logs = await db.audit_logs.filter((l) => !l.deleted_at).toArray();
    return logs.sort((a, b) => b.edited_at.localeCompare(a.edited_at));
  }

  async getMonthlyClosings(): Promise<MonthlyClosing[]> {
    await this.ensureInitialized();
    const list = await db.monthly_closings.filter((m) => !m.deleted_at).toArray();
    return list.sort((a, b) => b.month.localeCompare(a.month));
  }

  async closeMonth(month: string, notes?: string): Promise<MonthlyClosing> {
    const farm = await this.getFarm();
    const existing = await db.monthly_closings
      .where('month')
      .equals(month)
      .filter((m) => !m.deleted_at)
      .first();

    const profitMap = await this.getAllAnimalProfitabilities();
    const animals = await this.getAnimals();
    let monthProfit = 0;
    for (const a of animals) {
      if (!a.exit_date?.startsWith(month)) continue;
      const p = profitMap.get(a.id);
      if (p && p.netProfit !== null) monthProfit += p.netProfit;
    }
    monthProfit = Math.round(monthProfit * 100) / 100;

    const stamp = nowIso();
    const rec: MonthlyClosing = existing
      ? {
          ...existing,
          status: 'closed',
          closed_at: stamp,
          snapshot_profit: monthProfit,
          notes: notes?.trim() ?? existing.notes,
          updated_at: stamp,
        }
      : {
          id: newUuid(),
          farm_id: farm.id,
          month,
          status: 'closed',
          closed_at: stamp,
          snapshot_profit: monthProfit,
          notes: notes?.trim() ?? 'إقفال شهري معتمد',
          created_at: stamp,
          updated_at: stamp,
          deleted_at: null,
        };

    await db.monthly_closings.put(rec);
    await this.enqueueSync('monthly_closings', rec);
    return rec;
  }

  // ---- Composite Readers ----
  async getAllAnimalProfitabilities(): Promise<Map<string, AnimalProfitabilitySummary>> {
    await this.ensureInitialized();
    const [animals, financials, expenses, feedConsumptions, moves] = await Promise.all([
      this.getAnimals(),
      db.animal_financials.filter((f) => !f.deleted_at).toArray(),
      db.expenses.filter((e) => !e.deleted_at).toArray(),
      db.feed_consumptions.filter((c) => !c.deleted_at).toArray(),
      db.animal_moves.filter((m) => !m.deleted_at).toArray(),
    ]);
    const finMap = new Map(financials.map((f) => [f.animal_id, f]));
    const today = getTodayIsoDate();
    const result = new Map<string, AnimalProfitabilitySummary>();

    for (const animal of animals) {
      result.set(
        animal.id,
        calculateAnimalProfitability(
          animal,
          finMap.get(animal.id),
          expenses,
          feedConsumptions,
          animals,
          moves,
          today,
        ),
      );
    }
    return result;
  }

  async getAnimalProfile(animalId: string): Promise<AnimalProfileBundle> {
    await this.ensureInitialized();
    const animal = await db.animals.get(animalId);
    if (!animal || animal.deleted_at) throw new Error('لم يتم العثور على ملف الرأس');

    const today = getTodayIsoDate();
    const [
      barns,
      cycles,
      allAnimals,
      moves,
      weights,
      healthEvents,
      vaccinations,
      isolations,
      breedings,
      finRow,
      allExpenses,
      allFeedConsumptions,
      allMoves,
      allAuditLogs,
    ] = await Promise.all([
      this.getBarns(),
      this.getFatteningCycles(),
      this.getAnimals(),
      db.animal_moves.where('animal_id').equals(animalId).filter((m) => !m.deleted_at).toArray(),
      db.weights.where('animal_id').equals(animalId).filter((w) => !w.deleted_at).toArray(),
      db.health_events.where('animal_id').equals(animalId).filter((h) => !h.deleted_at).toArray(),
      db.vaccinations
        .filter((v) => !v.deleted_at && (v.animal_id === animalId || v.barn_id === animal.barn_id))
        .toArray(),
      db.isolations.where('animal_id').equals(animalId).filter((i) => !i.deleted_at).toArray(),
      db.breedings.where('animal_id').equals(animalId).filter((b) => !b.deleted_at).toArray(),
      db.animal_financials.where('animal_id').equals(animalId).filter((f) => !f.deleted_at).first(),
      this.getExpenses(),
      this.getFeedConsumptions(),
      db.animal_moves.filter((m) => !m.deleted_at).toArray(),
      this.getAuditLogs(),
    ]);

    const sortedMoves = moves.slice().sort((a, b) => a.moved_at.localeCompare(b.moved_at));
    const sortedWeights = weights.slice().sort((a, b) => a.measured_at.localeCompare(b.measured_at));
    const sortedHealth = healthEvents.slice().sort((a, b) => b.event_date.localeCompare(a.event_date));
    const sortedIso = isolations.slice().sort((a, b) => b.entry_date.localeCompare(a.entry_date));
    const sortedBreedings = breedings
      .slice()
      .sort((a, b) => b.insemination_date.localeCompare(a.insemination_date));

    const profitability = calculateAnimalProfitability(
      animal,
      finRow,
      allExpenses,
      allFeedConsumptions,
      allAnimals,
      allMoves,
      today,
    );

    const relatedIds = new Set([
      animal.id,
      finRow?.id ?? '',
      ...sortedWeights.map((w) => w.id),
      ...allExpenses.filter((e) => e.animal_id === animalId).map((e) => e.id),
    ]);

    return {
      animal,
      barn: barns.find((b) => b.id === animal.barn_id),
      cycle: animal.fattening_cycle_id
        ? cycles.find((c) => c.id === animal.fattening_cycle_id)
        : undefined,
      mother: animal.mother_id ? allAnimals.find((a) => a.id === animal.mother_id) : undefined,
      offspring: allAnimals.filter((a) => a.mother_id === animal.id),
      moves: sortedMoves,
      weights: sortedWeights,
      weightMetrics: calculateWeightMetrics(sortedWeights),
      healthEvents: sortedHealth,
      activeWithdrawal: getActiveWithdrawalWarning(sortedHealth, animal.id, today),
      vaccinations: vaccinations.sort((a, b) => b.scheduled_date.localeCompare(a.scheduled_date)),
      isolations: sortedIso,
      activeIsolation: sortedIso.find((i) => !i.exit_date) ?? null,
      breedings: sortedBreedings,
      financial: finRow ?? null,
      profitability,
      directExpenses: allExpenses
        .filter((e) => e.animal_id === animalId)
        .sort((a, b) => b.expense_date.localeCompare(a.expense_date)),
      auditLogs: allAuditLogs.filter((l) => relatedIds.has(l.record_id)),
    };
  }

  async getTodayRequiredSummary(): Promise<TodayRequiredSummary> {
    await this.ensureInitialized();
    const today = getTodayIsoDate();
    const currentMonth = today.slice(0, 7);
    const vaxLookahead = addDaysToIsoDate(today, 3);

    const [
      barns,
      animals,
      checksToday,
      abnormalCases,
      vaccinations,
      breedings,
      feedItems,
      weights,
      healthEvents,
      animalMoves,
      expenses,
      feedConsumptions,
      isolations,
      settings,
      traderBalances,
      closings,
      profitMap,
    ] = await Promise.all([
      this.getBarns(),
      this.getAnimals(),
      this.getDailyChecks(today),
      this.getAbnormalCases(),
      this.getVaccinations(),
      this.getBreedings(),
      this.getFeedItems(),
      db.weights.filter((w) => !w.deleted_at).toArray(),
      db.health_events.filter((h) => !h.deleted_at).toArray(),
      db.animal_moves.filter((m) => !m.deleted_at).toArray(),
      db.expenses.filter((e) => !e.deleted_at).toArray(),
      db.feed_consumptions.filter((c) => !c.deleted_at).toArray(),
      db.isolations.filter((i) => !i.deleted_at).toArray(),
      this.getSettings(),
      this.getTraderBalances(),
      this.getMonthlyClosings(),
      this.getAllAnimalProfitabilities(),
    ]);

    const presentAnimals = animals.filter((a) => a.status === 'present');
    const bySpecies: Record<Species, number> = { cow: 0, buffalo: 0, sheep: 0 };
    for (const a of presentAnimals) bySpecies[a.species] += 1;

    // العجول: البقر والجاموس اللي عمرهم أقل من سنة، محسوبة من تاريخ الميلاد التقريبي.
    const todayMs = parseIsoDateUTC(today);
    let calvesCount = 0;
    let bornOnFarmCount = 0;
    const calvesBySex = { male: 0, female: 0 };
    const sheepBySex = { male: 0, female: 0 };
    for (const a of presentAnimals) {
      if (a.source === 'born_on_farm') bornOnFarmCount += 1;
      if (a.species === 'sheep') {
        if (a.sex === 'male') sheepBySex.male += 1;
        else sheepBySex.female += 1;
        continue;
      }
      if (a.species !== 'cow' && a.species !== 'buffalo') continue;
      if (!a.approx_birth_date) continue;
      const ageDays = (todayMs - parseIsoDateUTC(a.approx_birth_date)) / 86400000;
      if (ageDays >= 0 && ageDays < 365) {
        calvesCount += 1;
        if (a.sex === 'male') calvesBySex.male += 1;
        else calvesBySex.female += 1;
      }
    }

    const checkedBarnIds = new Set(checksToday.map((c) => c.barn_id));
    const uncheckedBarnsToday = barns.filter((b) => !checkedBarnIds.has(b.id));

    const barnMap = new Map(barns.map((b) => [b.id, b]));
    const animalMap = new Map(animals.map((a) => [a.id, a]));

    const openAbnormalCases = abnormalCases
      .filter((c) => c.status !== 'closed')
      .map((abnormalCase) => ({
        abnormalCase,
        barn: barnMap.get(abnormalCase.barn_id),
        animal: abnormalCase.animal_id ? animalMap.get(abnormalCase.animal_id) : undefined,
      }));

    const dueVaccinations = vaccinations
      .filter((v) => v.status === 'scheduled' && v.scheduled_date <= vaxLookahead)
      .sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))
      .map((vaccination) => ({
        vaccination,
        barn: vaccination.barn_id ? barnMap.get(vaccination.barn_id) : undefined,
        animal: vaccination.animal_id ? animalMap.get(vaccination.animal_id) : undefined,
      }));

    const upcomingBirths = getUpcomingBirthAlerts(breedings, animals, settings, today);
    const lowFeedAlerts = getLowFeedAlerts(feedItems);
    const stalledWeightAlerts = getStalledWeightAnimals(animals, weights, settings);
    const traderDues = traderBalances.filter(
      (tb) => tb.netPayableToTrader > 0 || tb.netReceivableFromTrader > 0,
    );

    let totalSalesProfit = 0;
    let currentMonthProfit = 0;
    for (const a of animals) {
      const p = profitMap.get(a.id);
      if (!p || p.netProfit === null) continue;
      if (a.status === 'sold' || a.status === 'slaughtered') {
        totalSalesProfit += p.netProfit;
      }
      if (a.exit_date?.startsWith(currentMonth)) {
        currentMonthProfit += p.netProfit;
      }
    }

    const currentClosing = closings.find((c) => c.month === currentMonth);
    const currentMonthClosed = currentClosing?.status === 'closed';

    return {
      totalBarns: barns.length,
      totalPresent: presentAnimals.length,
      bySpecies,
      calvesCount,
      calvesBySex,
      sheepBySex,
      bornOnFarmCount,
      recentActivity: (() => {
        const animalById = new Map(animals.map((a) => [a.id, a]));
        const barnById = new Map(barns.map((b) => [b.id, b]));
        const feedById = new Map(feedItems.map((f) => [f.id, f]));
        const rows: Array<{
          id: string;
          type: 'وزن' | 'تحصين' | 'ولادة' | 'بلاغ' | 'جولة' | 'علاج' | 'نقل' | 'مصروف' | 'علف' | 'عزل';
          title: string;
          detail: string;
          at: string;
          animal_id?: string | null;
        }> = [];

        // كل صف لازم يقول: إيه اللي اتعمل، على أنهي رأس/عنبر، وإمتى.
        const tagOf = (animalId?: string | null) => {
          const a = animalId ? animalById.get(animalId) : undefined;
          return a ? `رأس ${a.ear_tag}` : '';
        };
        const barnOf = (barnId?: string | null) => (barnId ? (barnById.get(barnId)?.name ?? '') : '');
        const barnOfAnimal = (animalId?: string | null) => {
          const a = animalId ? animalById.get(animalId) : undefined;
          return barnOf(a?.barn_id);
        };
        const join = (...parts: Array<string | null | undefined>) =>
          parts.filter((part) => Boolean(part && String(part).trim())).join(' · ');

        for (const w of weights) {
          const a = animalById.get(w.animal_id);
          if (!a) continue;
          rows.push({
            id: `w-${w.id}`,
            type: 'وزن',
            title: `وزن ${tagOf(w.animal_id)}`,
            detail: join(`${w.weight_kg} كجم`, barnOf(a.barn_id)),
            at: w.created_at || `${w.measured_at}T00:00:00.000Z`,
            animal_id: a.id,
          });
        }
        for (const v of vaccinations) {
          if (v.status !== 'done') continue;
          rows.push({
            id: `v-${v.id}`,
            type: 'تحصين',
            title: `تحصين ${v.vaccine_name}`,
            detail: join(tagOf(v.animal_id), barnOf(v.barn_id)) || 'المزرعة',
            at: v.created_at || `${v.scheduled_date}T00:00:00.000Z`,
            animal_id: v.animal_id,
          });
        }
        for (const br of breedings) {
          if (!br.actual_birth_date) continue;
          rows.push({
            id: `b-${br.id}`,
            type: 'ولادة',
            title: `ولادة ${tagOf(br.animal_id)}`.trim(),
            detail: barnOfAnimal(br.animal_id) || 'المزرعة',
            at: br.created_at || `${br.actual_birth_date}T00:00:00.000Z`,
            animal_id: br.animal_id,
          });
        }
        for (const ac of abnormalCases) {
          rows.push({
            id: `a-${ac.id}`,
            type: 'بلاغ',
            title: `بلاغ ${barnOf(ac.barn_id) || 'المزرعة'}`,
            detail: join(tagOf(ac.animal_id), ac.report_notes?.slice(0, 40) || 'حالة غير طبيعية'),
            at: ac.created_at,
            animal_id: ac.animal_id,
          });
        }
        for (const c of checksToday) {
          rows.push({
            id: `c-${c.id}`,
            type: 'جولة',
            title: `جولة ${barnOf(c.barn_id) || 'عنبر'}`,
            detail: c.is_all_ok ? 'كله سليم' : 'فيها بلاغ',
            at: c.created_at,
          });
        }
        for (const h of healthEvents) {
          if (!animalById.get(h.animal_id)) continue;
          rows.push({
            id: `h-${h.id}`,
            type: 'علاج',
            title: `علاج ${tagOf(h.animal_id)}`,
            detail: join(h.description || h.treatment, barnOfAnimal(h.animal_id)),
            at: h.created_at || `${h.event_date}T00:00:00.000Z`,
            animal_id: h.animal_id,
          });
        }
        for (const m of animalMoves) {
          if (!animalById.get(m.animal_id)) continue;
          rows.push({
            id: `m-${m.id}`,
            type: 'نقل',
            title: `نقل ${tagOf(m.animal_id)}`,
            detail: `من ${barnOf(m.from_barn_id) || 'خارج العنابر'} إلى ${barnOf(m.to_barn_id) || 'عنبر'}`,
            at: m.created_at || `${m.moved_at}T00:00:00.000Z`,
            animal_id: m.animal_id,
          });
        }
        for (const e of expenses) {
          rows.push({
            id: `e-${e.id}`,
            type: 'مصروف',
            title: `مصروف ${e.category}`,
            detail: join(e.description, `${e.amount} ج.م`, barnOf(e.barn_id), tagOf(e.animal_id)),
            at: e.created_at || `${e.expense_date}T00:00:00.000Z`,
            animal_id: e.animal_id,
          });
        }
        for (const fc of feedConsumptions) {
          rows.push({
            id: `f-${fc.id}`,
            type: 'علف',
            title: `صرف علف ${feedById.get(fc.feed_item_id)?.name ?? ''}`.trim(),
            detail: join(`${fc.qty_kg} كجم`, barnOf(fc.barn_id)),
            at: fc.created_at || `${fc.consumption_date}T00:00:00.000Z`,
          });
        }
        for (const iso of isolations) {
          if (!animalById.get(iso.animal_id)) continue;
          rows.push({
            id: `i-${iso.id}`,
            type: 'عزل',
            title: `عزل ${tagOf(iso.animal_id)}`,
            detail: join(iso.reason, barnOfAnimal(iso.animal_id)),
            at: iso.created_at || `${iso.entry_date}T00:00:00.000Z`,
            animal_id: iso.animal_id,
          });
        }

        // من غير تكرار: نفس العملية على نفس الرأس/العنبر في نفس اليوم تظهر مرة واحدة.
        const seen = new Set<string>();
        return rows
          .filter((row) => Boolean(row.at))
          .sort((x, y) => (x.at < y.at ? 1 : -1))
          .filter((row) => {
            const key = `${row.type}|${row.animal_id ?? ''}|${row.title}|${row.at.slice(0, 10)}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, 12);
      })(),
      barnsOverview: barns
        .filter((b) => !b.deleted_at)
        .map((barn) => {
          const barnChecks = checksToday.filter((c) => c.barn_id === barn.id);
          return {
            barn,
            presentCount: presentAnimals.filter((a) => a.barn_id === barn.id).length,
            checkedToday: barnChecks.length > 0,
            hasAbnormal: barnChecks.some((c) => !c.is_all_ok),
          };
        }),
      lastCheckAt:
        checksToday.length > 0
          ? checksToday.map((c) => c.created_at).sort()[checksToday.length - 1]
          : null,
      feedDaysCover: (() => {
        const days = feedItems
          .filter((f) => !f.deleted_at && f.daily_ration_hint_kg > 0)
          .map((f) => Math.floor(f.current_stock_kg / f.daily_ration_hint_kg));
        return days.length > 0 ? Math.min(...days) : null;
      })(),
      uncheckedBarnsToday,
      openAbnormalCases,
      dueVaccinations,
      upcomingBirths,
      lowFeedAlerts,
      stalledWeightAlerts,
      traderDues,
      currentMonth,
      currentMonthProfit: Math.round(currentMonthProfit * 100) / 100,
      currentMonthClosed,
      totalSalesProfit: Math.round(totalSalesProfit * 100) / 100,
      monthlyMortalityCount: animals.filter(
        (a) => a.status === 'dead' && a.exit_date?.startsWith(currentMonth),
      ).length,
      monthlyBirthsCount: animals.filter(
        (a) => a.source === 'born_on_farm' && a.entry_date.startsWith(currentMonth),
      ).length,
    };
  }
}

export const farmRepo = new FarmRepository();
