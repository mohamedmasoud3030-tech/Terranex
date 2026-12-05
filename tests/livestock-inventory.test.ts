import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { livestockErrorMessage } from '../src/features/livestock/errors';
import {
  adjustmentSchema,
  createInventoryItemSchema,
  issueSchema,
  purchaseSchema,
  reorderLevelSchema,
  unitsForKind,
} from '../src/features/livestock/inventory-schema';
import {
  adjustmentRpcArguments,
  createItemRpcArguments,
  issueRpcArguments,
  purchaseRpcArguments,
  reorderLevelRpcArguments,
} from '../src/features/livestock/inventory-rpc';
import {
  COVER_ALERT_DAYS,
  arabicDays,
  coverageText,
  formatQuantity,
  headCostParts,
  inventoryAlertFor,
  inventoryAlerts,
  type HeadInventoryCostRow,
  type InventoryItemRow,
} from '../src/features/livestock/inventory';
import { sectionsFor } from '../src/features/workspace/nav';

const migration = readFileSync('supabase/migrations/20261210010000_livestock_feed_medicine_inventory.sql', 'utf8');
const migrationSql = migration.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n');

const UUID = '00000000-0000-4000-8000-000000000001';
const CTX = { organizationId: UUID, projectId: UUID, idempotencyKey: 'test-key-0001' };
const NOW = '2026-12-05T10:00:00.000Z';

const row = (patch: Partial<InventoryItemRow> = {}): InventoryItemRow => ({
  item_id: UUID, name: 'العلف المركز', kind: 'CONCENTRATE', unit: 'BAG',
  unit_price_minor_units: '85000', currency: 'EGP', supplier_name: null, reorder_level: '5.000',
  balance: '20.000', average_cost_minor_units: '85000', stock_value_minor_units: '1700000',
  stock_status: 'OK', daily_use: '5.000', days_left: 4, ...patch,
});

describe('inventory schema', () => {
  it('lets the kind decide the unit: feed in bags or kilos, medicine in bottles', () => {
    expect(unitsForKind('FEED')).toEqual(['BAG', 'KG']);
    expect(unitsForKind('CONCENTRATE')).toEqual(['BAG', 'KG']);
    expect(unitsForKind('MEDICINE')).toEqual(['BOTTLE']);
    expect(unitsForKind('VACCINE')).toEqual(['BOTTLE']);
    const base = { ...CTX, name: 'علف', price: '850' };
    expect(createInventoryItemSchema.safeParse({ ...base, kind: 'FEED', unit: 'BAG' }).success).toBe(true);
    expect(createInventoryItemSchema.safeParse({ ...base, kind: 'MEDICINE', unit: 'BOTTLE' }).success).toBe(true);
    expect(createInventoryItemSchema.safeParse({ ...base, kind: 'MEDICINE', unit: 'BAG' }).success).toBe(false);
    expect(createInventoryItemSchema.safeParse({ ...base, kind: 'FEED', unit: 'BOTTLE' }).success).toBe(false);
  });

  it('accepts a quantity above zero with up to three decimals and refuses zero and negatives', () => {
    const base = { ...CTX, itemId: UUID, cohortId: UUID, openedAt: NOW };
    for (const ok of ['1', '0.5', '12,5', '2.125']) {
      expect(issueSchema.safeParse({ ...base, quantity: ok }).success, ok).toBe(true);
    }
    for (const bad of ['0', '0.000', '-1', '1.2345', 'abc', '', '1e3']) {
      expect(issueSchema.safeParse({ ...base, quantity: bad }).success, bad).toBe(false);
    }
  });

  it('treats an empty animal as the whole batch', () => {
    const parsed = issueSchema.parse({ ...CTX, itemId: UUID, cohortId: UUID, animalId: '', quantity: '2', openedAt: NOW });
    expect(parsed.animalId).toBeNull();
  });

  it('requires a reason for an adjustment and a real instant for every movement', () => {
    const base = { ...CTX, itemId: UUID, quantity: '1', openedAt: NOW };
    expect(adjustmentSchema.safeParse({ ...base, note: '' }).success).toBe(false);
    expect(adjustmentSchema.safeParse({ ...base, note: 'شيكارة بايظة' }).success).toBe(true);
    expect(purchaseSchema.safeParse({ ...CTX, itemId: UUID, quantity: '1', openedAt: 'yesterday' }).success).toBe(false);
  });

  it('allows an empty reorder level, which means no alert level', () => {
    expect(reorderLevelSchema.safeParse({ organizationId: UUID, projectId: UUID, itemId: UUID, reorderLevel: '' }).success).toBe(true);
  });
});

describe('inventory rpc arguments', () => {
  it('sends the price as minor units in the project currency and a missing reorder level as zero', () => {
    const input = createInventoryItemSchema.parse({
      ...CTX, name: 'علف مركز', kind: 'CONCENTRATE', unit: 'BAG', price: '850,50', supplierName: '', reorderLevel: '',
    });
    expect(createItemRpcArguments(input, 'EGP')).toEqual({
      p_organization_id: UUID, p_project_id: UUID, p_idempotency_key: 'test-key-0001',
      p_name: 'علف مركز', p_kind: 'CONCENTRATE', p_unit: 'BAG',
      p_unit_price_minor_units: '85050', p_supplier_name: null, p_reorder_level: '0',
    });
  });

  it('leaves the purchase price null when the farmer keeps the last price', () => {
    const input = purchaseSchema.parse({ ...CTX, itemId: UUID, quantity: '10,5', price: '', supplierName: '', openedAt: NOW, note: '' });
    const args = purchaseRpcArguments(input, 'EGP');
    expect(args.p_unit_price_minor_units).toBeNull();
    expect(args.p_quantity).toBe('10.5');
    expect(args.p_effective_at).toBe(NOW);
  });

  it('never sends a price or a currency with an issue: the database fixes the cost', () => {
    const input = issueSchema.parse({ ...CTX, itemId: UUID, cohortId: UUID, animalId: '', quantity: '2', openedAt: NOW });
    const args = issueRpcArguments(input);
    expect(Object.keys(args).sort()).toEqual([
      'p_animal_id', 'p_cohort_id', 'p_effective_at', 'p_idempotency_key', 'p_item_id',
      'p_note', 'p_organization_id', 'p_project_id', 'p_quantity',
    ]);
    expect(args.p_animal_id).toBeNull();
  });

  it('keeps the adjustment reason and the reorder level in the call', () => {
    const adjust = adjustmentSchema.parse({ ...CTX, itemId: UUID, quantity: '1', openedAt: NOW, note: 'تالف' });
    expect(adjustmentRpcArguments(adjust).p_note).toBe('تالف');
    const reorder = reorderLevelSchema.parse({ organizationId: UUID, projectId: UUID, itemId: UUID, reorderLevel: '' });
    expect(reorderLevelRpcArguments(reorder).p_reorder_level).toBe('0');
  });
});

describe('alerts and cover', () => {
  it('says the concentrate runs out after 4 days, in the farmer words', () => {
    expect(inventoryAlertFor(row())?.message).toBe('العلف المركز هيخلص بعد 4 أيام');
  });

  it('writes Arabic day counts correctly', () => {
    expect(arabicDays(1)).toBe('يوم');
    expect(arabicDays(2)).toBe('يومين');
    expect(arabicDays(4)).toBe('4 أيام');
    expect(arabicDays(10)).toBe('10 أيام');
    expect(arabicDays(11)).toBe('11 يوم');
  });

  it('reads an empty stock as finished and a zero-day cover as today', () => {
    expect(inventoryAlertFor(row({ stock_status: 'OUT', balance: '0.000', days_left: 0 }))).toMatchObject({
      tone: 'danger', message: 'العلف المركز خلص',
    });
    expect(inventoryAlertFor(row({ days_left: 0 }))?.message).toBe('العلف المركز هيخلص النهاردة');
  });

  it('raises nothing when the cover is long, or unknown and above the reorder level', () => {
    expect(inventoryAlertFor(row({ days_left: COVER_ALERT_DAYS + 1 }))).toBeNull();
    expect(inventoryAlertFor(row({ days_left: null }))).toBeNull();
  });

  it('raises the reorder-level alert even when no use is recorded', () => {
    expect(inventoryAlertFor(row({ stock_status: 'LOW', days_left: null, balance: '4.000' }))).toMatchObject({
      tone: 'warning', message: 'العلف المركز وصل لحد إعادة الطلب (باقي 4 شيكارة)',
    });
  });

  it('colours by urgency and orders the most urgent first', () => {
    const rows = [
      row({ item_id: 'a', name: 'أ', days_left: 6 }),
      row({ item_id: 'b', name: 'ب', days_left: 2 }),
      row({ item_id: 'c', name: 'ج', stock_status: 'OUT', balance: '0', days_left: 0 }),
      row({ item_id: 'd', name: 'د', days_left: 30 }),
    ];
    const alerts = inventoryAlerts(rows);
    expect(alerts.map((a) => a.itemId)).toEqual(['c', 'b', 'a']);
    expect(alerts.map((a) => a.tone)).toEqual(['danger', 'danger', 'warning']);
  });

  it('does not claim a cover when nothing was used', () => {
    expect(coverageText(row({ days_left: null, daily_use: null }))).toContain('معروفش');
    expect(coverageText(row({ days_left: 8 }))).toBe('يكفي حوالي 8 أيام');
    expect(coverageText(row({ stock_status: 'OUT', days_left: 0 }))).toBe('خلص');
  });

  it('shows quantities without trailing zeros', () => {
    expect(formatQuantity('28.000')).toBe('28');
    expect(formatQuantity('1.500')).toBe('1.5');
    expect(formatQuantity('0')).toBe('0');
    expect(formatQuantity(null)).toBe('0');
  });
});

describe('cost per head', () => {
  const base: HeadInventoryCostRow = {
    animal_id: UUID, owner_number: 'K-101', cohort_id: UUID, currency: 'EGP',
    feed_direct_minor_units: '270000', feed_batch_share_minor_units: '20000',
    medicine_direct_minor_units: '24000', medicine_batch_share_minor_units: '4000',
    total_inventory_cost_minor_units: '318000',
  };

  it('splits own use from the batch share and keeps the total the database computed', () => {
    expect(headCostParts(base)).toEqual({ direct: 294000n, share: 24000n, total: 318000n });
    expect(headCostParts(base).direct + headCostParts(base).share!).toBe(headCostParts(base).total);
  });

  it('keeps an unknown share unknown instead of turning it into zero', () => {
    expect(headCostParts({
      ...base, feed_batch_share_minor_units: null, medicine_batch_share_minor_units: null,
      total_inventory_cost_minor_units: null,
    })).toEqual({ direct: 294000n, share: null, total: null });
  });
});

describe('database contract (migration text)', () => {
  it('computes the balance from movements and never stores it', () => {
    expect(migrationSql).not.toMatch(/\b(balance|on_hand|current_quantity)\s+numeric/i);
    expect(migrationSql).toContain('create view public.livestock_inventory_balance_read');
    expect(migrationSql).toContain("sum(quantity) filter (where movement_kind = 'PURCHASE')");
  });

  it('refuses an issue above the balance with a row lock, so two people cannot take the last bag', () => {
    expect(migrationSql).toContain('for update');
    expect(migrationSql).toContain('inventory balance is not enough');
    expect(migrationSql).toContain('before insert on public.livestock_inventory_movements');
  });

  it('keeps movements immutable and fixes the issue price in the trigger', () => {
    expect(migrationSql).toContain('before update or delete on public.livestock_inventory_movements');
    expect(migrationSql).toContain('new.unit_price_minor_units := ');
  });

  it('returns NULL cover days when nothing was consumed', () => {
    expect(migrationSql).toContain('floor(b.balance::numeric / u.daily_use)');
    expect(migrationSql).not.toMatch(/coalesce\(\s*u\.daily_use/);
  });

  it('is default-deny: RLS forced, reads through invoker views, writes through commands only', () => {
    expect(migrationSql).toContain('force row level security');
    expect(migrationSql).toContain("grant select on public.%I to authenticated");
    expect(migrationSql).not.toMatch(/grant (insert|update|delete)[^;]*livestock_inventory/i);
    expect(migrationSql.match(/with \(security_invoker=on\)/g)?.length).toBe(5);
    expect(migrationSql).toContain('from public, anon, authenticated');
  });

  it('posts no journal entry and is additive only', () => {
    expect(migrationSql).not.toMatch(/insert into public\.journal_/i);
    expect(migrationSql).not.toMatch(/\bdrop (table|function|view)\b/i);
    expect(migrationSql).not.toMatch(/\balter table public\.(?!livestock_inventory|%I)/i);
  });
});

describe('errors and navigation', () => {
  it('turns the database refusals into plain Arabic', () => {
    expect(livestockErrorMessage('inventory balance is not enough: balance 3 requested 4')).toContain('أكبر من الرصيد');
    expect(livestockErrorMessage('inventory item unit does not fit its kind')).toContain('الوحدة لا تناسب');
    expect(livestockErrorMessage('inventory adjustment needs a reason')).toContain('سبب');
    expect(livestockErrorMessage('inventory cannot be issued to an Animal that already left the farm')).toContain('خرج');
  });

  it('does not add a sidebar tab: the inventory sits under the animals section so the farm keeps its short navigation', () => {
    const sections = [...sectionsFor('LIVESTOCK')];
    expect(sections.some((section) => section.id.includes('inventory'))).toBe(false);
    for (const file of ['inventory/page.tsx', 'inventory/issue/page.tsx']) {
      const page = readFileSync(`src/app/(app)/projects/[projectId]/livestock/${file}`, 'utf8');
      expect(page).toContain('active="livestock-animals"');
    }
  });
});

describe('forward-upgrade fixtures', () => {
  it('keep the GF-031 migration out of the pre-GF-014/015/016 boundary databases', () => {
    for (const file of [
      'supabase/tests/43_gf014_field_activity_forward_upgrade.sh',
      'supabase/tests/45_gf015_input_application_forward_upgrade.sh',
      'supabase/tests/49_gf016_harvest_inventory_forward_upgrade.sh',
    ]) {
      // The boundary lists end on the 2026121* family prefix, which covers both
      // GF-030 (20261210000000) and the GF-031 inventory migration
      // (20261210010000), plus every later 2026121x migration.
      expect(readFileSync(file, 'utf8')).toContain('|2026121*.sql) continue ;;');
    }
  });
});
