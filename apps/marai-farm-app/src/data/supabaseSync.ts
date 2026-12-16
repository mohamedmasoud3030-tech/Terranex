import type { FarmSupabaseClient } from '../lib/supabase';
import type { SyncTableName } from '../domain/types';
import { db } from './db';

/**
 * Dependency order for pushing records to Supabase so foreign keys resolve cleanly.
 */
const SYNC_TABLE_ORDER: SyncTableName[] = [
  'farms',
  'members',
  'settings',
  'barns',
  'fattening_cycles',
  'traders',
  'animals',
  'animal_moves',
  'animal_financials',
  'weights',
  'daily_checks',
  'health_events',
  'abnormal_cases',
  'expenses',
  'feed_items',
  'feed_purchases',
  'feed_consumptions',
  'breedings',
  'vaccinations',
  'isolations',
  'trader_transactions',
  'trader_payments',
  'audit_logs',
  'monthly_closings',
];

const FARM_SCOPED_PULL_TABLES: SyncTableName[] = [
  'settings',
  'barns',
  'fattening_cycles',
  'traders',
  'animals',
  'animal_moves',
  'animal_financials',
  'weights',
  'daily_checks',
  'health_events',
  'abnormal_cases',
  'expenses',
  'feed_items',
  'feed_purchases',
  'feed_consumptions',
  'breedings',
  'vaccinations',
  'isolations',
  'trader_transactions',
  'trader_payments',
  'audit_logs',
  'monthly_closings',
];

function getDexieTable(name: SyncTableName) {
  return db.table<Record<string, unknown>, string>(name);
}

/**
 * Ensures the logged-in Supabase owner has a farm row + owner membership row.
 * Returns the authoritative cloud farm_id and whether it was newly created.
 */
export async function ensureCloudFarmForUser(
  client: FarmSupabaseClient,
  localFarmId: string,
  localFarmName: string,
  ownerName = 'المالك',
): Promise<{ cloudFarmId: string; isNewFarm: boolean }> {
  const { data: userRes } = await client.auth.getUser();
  const user = userRes.user;
  if (!user) throw new Error('المستخدم غير مسجل الدخول');

  const { data: existingMember, error: memberErr } = await client
    .from('members')
    .select('farm_id')
    .eq('user_id', user.id)
    .is('deleted_at', null)
    .limit(1)
    .maybeSingle();

  if (memberErr) {
    throw new Error(`تعذر التحقق من حساب المزرعة: ${memberErr.message}`);
  }
  if (existingMember?.farm_id) {
    return { cloudFarmId: existingMember.farm_id as string, isNewFarm: false };
  }

  const { data: createdFarmId, error: rpcErr } = await client.rpc('bootstrap_owner_farm', {
    p_farm_id: localFarmId,
    p_farm_name: localFarmName,
    p_owner_name: ownerName,
  });

  if (rpcErr || !createdFarmId) {
    throw new Error(rpcErr?.message ?? 'تعذر تهيئة المزرعة السحابية');
  }
  return { cloudFarmId: createdFarmId as string, isNewFarm: true };
}

/**
 * Rewrites local farm_id to the authoritative cloud farm_id if the user just signed into
 * an existing farm from a second device or new browser.
 */
async function adoptCloudFarmIdIfNeeded(cloudFarmId: string, localFarmId: string): Promise<void> {
  if (cloudFarmId === localFarmId) return;
  await db.transaction('rw', db.tables, async () => {
    const existingLocalFarm = await db.farms.get(localFarmId);
    if (existingLocalFarm) {
      await db.farms.delete(localFarmId);
      await db.farms.put({ ...existingLocalFarm, id: cloudFarmId });
    }
    for (const tblName of FARM_SCOPED_PULL_TABLES) {
      const tbl = getDexieTable(tblName);
      const rows = await tbl.toArray();
      const updated = rows
        .filter((r) => r.farm_id === localFarmId)
        .map((r) => ({ ...r, farm_id: cloudFarmId }));
      if (updated.length > 0) await tbl.bulkPut(updated);
    }
    const queue = await db.sync_queue.toArray();
    for (const q of queue) {
      const payload = { ...q.payload };
      if (q.table_name === 'farms') {
        payload.id = cloudFarmId;
      } else if ('farm_id' in payload) {
        payload.farm_id = cloudFarmId;
      }
      await db.sync_queue.update(q.id, {
        record_id: q.table_name === 'farms' ? cloudFarmId : q.record_id,
        payload,
      });
    }
  });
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

async function purgeDemoDataBeforeCloudSync(): Promise<void> {
  const demoRow = await db.app_state.get('demo_record_ids');
  if (!demoRow?.value) return;
  let demoIds = new Set<string>();
  try {
    const parsed = JSON.parse(demoRow.value) as unknown;
    if (Array.isArray(parsed)) demoIds = new Set(parsed.map(String));
  } catch {
    return;
  }
  if (demoIds.size === 0) return;

  await db.transaction('rw', db.tables, async () => {
    const queue = await db.sync_queue.toArray();
    for (const q of queue) {
      const touchesDemo =
        demoIds.has(q.record_id) ||
        DEMO_FK_FIELDS.some(
          (fk) => typeof q.payload[fk] === 'string' && demoIds.has(String(q.payload[fk])),
        );
      if (touchesDemo) {
        await db.sync_queue.delete(q.id);
      }
    }

    for (const tblName of FARM_SCOPED_PULL_TABLES) {
      const tbl = getDexieTable(tblName);
      const rows = await tbl.toArray();
      const idsToDelete = rows
        .filter((r) => demoIds.has(String(r.id)))
        .map((r) => String(r.id));
      if (idsToDelete.length > 0) {
        await tbl.bulkDelete(idsToDelete);
      }
    }
    await db.members.clear();
    await db.app_state.delete('demo_record_ids');
  });
}

export async function syncWithSupabase(
  client: FarmSupabaseClient,
  localFarmId: string,
  localFarmName: string,
  lastSyncedAt: string | null,
): Promise<{ pushed: number; pulled: number; syncedAt: string; pushErrors: string[] }> {
  const { cloudFarmId } = await ensureCloudFarmForUser(
    client,
    localFarmId,
    localFarmName,
  );
  // Demo seed records must NEVER be uploaded to Supabase.
  await adoptCloudFarmIdIfNeeded(cloudFarmId, localFarmId);

  // 1. Push only real user-created queue items in dependency order
  const queueItems = await db.sync_queue.orderBy('created_at').toArray();
  const pendingIds = new Set<string>();
  const pushErrors: string[] = [];
  let pushed = 0;

  for (const tableName of SYNC_TABLE_ORDER) {
    const batch = queueItems.filter((item) => item.table_name === tableName);
    if (batch.length === 0) continue;

    // The server manages farm identity and owner memberships.
    if (tableName === 'members' || tableName === 'farms') {
      for (const q of batch) {
        await db.sync_queue.delete(q.id);
      }
      continue;
    }

    const rowsToUpsert = batch.map((q) => {
      pendingIds.add(`${tableName}:${q.record_id}`);
      const clean = { ...q.payload };
      clean.farm_id = cloudFarmId;
      return clean;
    });

    const describe = (error: unknown) => {
      const err = error as { message?: string; code?: string; details?: string; hint?: string };
      return [err.message ?? 'خطأ غير معروف', err.code ? `code=${err.code}` : '', err.details ?? '', err.hint ?? '']
        .filter(Boolean)
        .join(' · ');
    };

    const markFailed = async (items: typeof batch, detail: string) => {
      for (const q of items) {
        await db.sync_queue.update(q.id, {
          attempts: q.attempts + 1,
          last_error: detail,
        });
      }
    };

    const markPushed = async (items: typeof batch) => {
      await db.transaction('rw', db.sync_queue, async () => {
        for (const q of items) {
          const current = await db.sync_queue.get(q.id);
          if (current?.created_at === q.created_at) await db.sync_queue.delete(q.id);
          pushed += 1;
        }
      });
    };

    const { error } = await client.from(tableName).upsert(rowsToUpsert, { onConflict: 'id' });

    if (!error) {
      await markPushed(batch);
      continue;
    }

    // سجل واحد بايظ مينفعش يوقف باقي الجداول: بنجرّب كل صف لوحده،
    // والصالح بيتشال من الطابور، والبايظ بس هو اللي بيفضل مستني.
    const okItems: typeof batch = [];
    const failedItems: typeof batch = [];
    let firstDetail = describe(error);

    for (const item of batch) {
      const row = { ...item.payload, farm_id: cloudFarmId };
      const single = await client.from(tableName).upsert([row], { onConflict: 'id' });
      if (single.error) {
        failedItems.push(item);
        if (firstDetail === describe(error)) firstDetail = describe(single.error);
      } else {
        okItems.push(item);
      }
    }

    if (okItems.length > 0) await markPushed(okItems);
    if (failedItems.length > 0) {
      await markFailed(failedItems, firstDetail);
      pushErrors.push(`جدول ${tableName}: ${firstDetail}`);
    }
  }

  // 2. Pull remote changes since lastSyncedAt (or full pull if first sync)
  let pulled = 0;
  const { data: farmRows, error: farmErr } = await client
    .from('farms')
    .select('*')
    .eq('id', cloudFarmId);

  if (farmErr) throw new Error(`تعذر جلب بيانات المزرعة: ${farmErr.message}`);
  if (farmRows && farmRows.length > 0) {
    await db.farms.put(farmRows[0] as never);
    pulled += farmRows.length;
  }

  for (const tableName of FARM_SCOPED_PULL_TABLES) {
    let query = client.from(tableName).select('*').eq('farm_id', cloudFarmId);
    if (lastSyncedAt) {
      query = query.gt('updated_at', lastSyncedAt);
    }
    const { data, error } = await query;
    if (error) throw new Error(`تعذر جلب ${tableName}: ${error.message}`);
    if (!data || data.length === 0) continue;

    const tbl = getDexieTable(tableName);
    const toSave: Array<Record<string, unknown>> = [];
    for (const row of data as Array<Record<string, unknown>>) {
      const id = String(row.id);
      if (pendingIds.has(`${tableName}:${id}`)) continue;
      const existing = await tbl.get(id);
      if (
        !existing ||
        String(row.updated_at ?? '') >= String(existing.updated_at ?? '')
      ) {
        toSave.push(row);
      }
    }
    if (toSave.length > 0) {
      await tbl.bulkPut(toSave);
      pulled += toSave.length;
    }
  }

  // Only remove the local demo/default rows after a complete first pull. A failed
  // pull must not leave this device with no local settings.
  await purgeDemoDataBeforeCloudSync();

  return {
    pushed,
    pulled,
    syncedAt: new Date().toISOString(),
    pushErrors,
  };
}
