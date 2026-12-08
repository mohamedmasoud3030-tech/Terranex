import { describe, expect, it } from 'vitest';
import {
  batchMoneyErrorMessage,
  formatBps,
  shareMethodLabel,
  splitShares,
} from '@/features/livestock/batch-money';
import { addPartnerSchema, percentToBps } from '@/features/livestock/batch-money-schema';
import {
  addPartnerRpcArguments,
  partnerMoneyRpcArguments,
} from '@/features/livestock/batch-money-rpc';

// The same fixture as supabase/tests/99d: revenue 540000, cost 300000, result 240000.
const REVENUE = 540000n;
const COST = 300000n;

describe('partner share at close', () => {
  it('pays a fixed revenue percentage first and gives the rest to the pro-rata partner', () => {
    const [financier, operator] = splitShares(REVENUE, COST, [
      { id: 'a', basis: 'PRO_RATA', bps: null, contribution: 100000n, drawn: 20000n },
      { id: 'b', basis: 'FIXED_REVENUE', bps: 1000, contribution: 50000n, drawn: 0n },
    ]);
    expect(operator).toEqual({ id: 'b', share: 54000n, netDue: 54000n });
    expect(financier).toEqual({ id: 'a', share: 186000n, netDue: 166000n });
  });

  it('splits the remainder over pro-rata contributions only', () => {
    const shares = splitShares(REVENUE, COST, [
      { id: 'a', basis: 'PRO_RATA', bps: null, contribution: 100000n, drawn: 0n },
      { id: 'b', basis: 'PRO_RATA', bps: null, contribution: 50000n, drawn: 0n },
      { id: 'c', basis: 'FIXED_PROFIT', bps: 1000, contribution: 70000n, drawn: 0n },
    ]);
    expect(shares.map((s) => s.share)).toEqual([144000n, 72000n, 24000n]);
    expect(shares.reduce((sum, s) => sum + s.share, 0n)).toBe(240000n);
  });

  it('never uses the join date, only contributions', () => {
    const a = { id: 'a', basis: 'PRO_RATA' as const, bps: null, contribution: 100n, drawn: 0n };
    const b = { id: 'b', basis: 'PRO_RATA' as const, bps: null, contribution: 100n, drawn: 0n };
    const [first, second] = splitShares(1000n, 0n, [a, b]);
    expect(first?.share).toBe(second?.share);
  });

  it('deducts drawings from what is due and can leave a negative balance', () => {
    const [only] = splitShares(REVENUE, COST, [
      { id: 'a', basis: 'PRO_RATA', bps: null, contribution: 100n, drawn: 300000n },
    ]);
    expect(only?.netDue).toBe(-60000n);
  });
});

describe('labels and arguments', () => {
  it('shows the method used for each investor', () => {
    expect(shareMethodLabel('PRO_RATA', null)).toContain('المساهمات');
    expect(shareMethodLabel('FIXED_PROFIT', 2500)).toBe('نسبة ثابتة ٢٥٪ من الربح');
    expect(shareMethodLabel('FIXED_REVENUE', 1050)).toBe('نسبة ثابتة ١٠٫٥٪ من الإيراد');
  });

  it('formats return and margin from basis points in Arabic digits (١٦٠٪ / ٤٤٫٤٤٪)', () => {
    expect(formatBps(16000)).toBe('١٦٠٪');
    expect(formatBps(4444)).toBe('٤٤٫٤٤٪');
    expect(formatBps('-500')).toBe('-٥٪');
    expect(formatBps(null)).toBe('-');
  });

  it('converts a typed percentage to basis points', () => {
    expect(percentToBps('10')).toBe(1000);
    expect(percentToBps('12,5')).toBe(1250);
  });

  const base = {
    organizationId: '10000000-0000-4000-8000-000000000001',
    projectId: '20000000-0000-4000-8000-000000000001',
    cohortId: '30000000-0000-4000-8000-000000000001',
    partyId: '40000000-0000-4000-8000-000000000001',
    idempotencyKey: 'key-12345678',
    partnerRole: 'FINANCIER',
    joinedOn: '2026-09-01',
  };

  it('requires a percentage for a fixed share and refuses one for pro-rata', () => {
    expect(addPartnerSchema.safeParse({ ...base, shareBasis: 'FIXED_PROFIT' }).success).toBe(false);
    expect(addPartnerSchema.safeParse({ ...base, shareBasis: 'FIXED_PROFIT', fixedPercent: '101' }).success).toBe(false);
    const ok = addPartnerSchema.parse({ ...base, shareBasis: 'FIXED_REVENUE', fixedPercent: '10' });
    expect(addPartnerRpcArguments(ok)).toMatchObject({ p_share_basis: 'FIXED_REVENUE', p_share_bps: 1000 });
    const pro = addPartnerSchema.parse({ ...base, shareBasis: 'PRO_RATA', fixedPercent: '' });
    expect(addPartnerRpcArguments(pro).p_share_bps).toBeNull();
  });

  it('sends money in minor units in the project currency', () => {
    const args = partnerMoneyRpcArguments({
      ...base, partnerId: base.partyId, kind: 'FUNDING', amount: '1000.50', occurredOn: '2026-09-01',
      cashAccountId: base.partyId, note: null,
    }, 'EGP');
    expect(args.p_amount_minor_units).toBe('100050');
  });

  it('turns close blockers into simple Arabic', () => {
    expect(batchMoneyErrorMessage('cannot close the batch: 2 open slaughter booking(s)')).toContain('حجوزات');
    expect(batchMoneyErrorMessage('cannot close the batch: 5 minor units of recognized revenue is uncollected')).toContain('اتحصّلتش');
    expect(batchMoneyErrorMessage('something else')).toContain('تعذر');
  });
});

describe('fixed share cap', () => {
  it('never pays a fixed share above the available profit', () => {
    const [fixed] = splitShares(100000n, 60000n, [
      { id: 'f', basis: 'FIXED_REVENUE', bps: 9000, contribution: 100000n, drawn: 0n },
    ]);
    expect(fixed?.share).toBe(40000n);
  });

  it('gives later fixed partners only what is left and the pro-rata pool nothing', () => {
    const shares = splitShares(100000n, 60000n, [
      { id: 'p', basis: 'PRO_RATA', bps: null, contribution: 100n, drawn: 0n },
      { id: 'a', basis: 'FIXED_PROFIT', bps: 7000, contribution: 0n, drawn: 0n },
      { id: 'b', basis: 'FIXED_REVENUE', bps: 5000, contribution: 0n, drawn: 0n },
    ]);
    expect(shares.map((s) => s.share)).toEqual([0n, 28000n, 12000n]);
    expect(shares.reduce((sum, s) => sum + s.share, 0n)).toBeLessThanOrEqual(40000n);
  });

  it('pays nothing on a loss and leaves profit unallocated when everyone is fixed', () => {
    expect(splitShares(10n, 50n, [{ id: 'f', basis: 'FIXED_PROFIT', bps: 5000, contribution: 1n, drawn: 0n }])[0]?.share).toBe(0n);
    const [half] = splitShares(1000n, 0n, [{ id: 'f', basis: 'FIXED_PROFIT', bps: 5000, contribution: 1n, drawn: 0n }]);
    expect(half?.share).toBe(500n);
  });
});

// «سجّل مصروف على الدفعة» refuses with the owner's own words, never a code.
describe('recording a batch expense', () => {
  it.each([
    ['livestock batch expense amount must be greater than zero', 'اكتب مبلغ أكبر من صفر.'],
    ['livestock batch expense category must be one of the farm categories', 'اختار نوع المصروف: أكل، دوا، عمالة، نقل، أو تاني.'],
    ['livestock batch expense date cannot be in the future', 'التاريخ ما ينفعش يكون في المستقبل.'],
    ['livestock batch expense needs a description of 3 to 500 characters', 'اكتب وصف للمصروف (٣ حروف على الأقل).'],
    ['livestock batch expense needs a cash account on the project', 'مفيش خزنة مسجلة للمشروع. سجّل الخزنة الأول.'],
    ['livestock batch expense needs one cash account on the project, found several', 'فيه أكتر من خزنة للمشروع. حدّد الخزنة الأول.'],
    ['livestock cohort not found', 'الدفعة مش موجودة.'],
  ])('turns %s into Arabic', (raw, arabic) => {
    expect(batchMoneyErrorMessage(raw)).toBe(arabic);
  });

  it('never shows the database words to the owner', () => {
    for (const raw of ['livestock batch expense amount must be greater than zero', 'found several']) {
      const shown = batchMoneyErrorMessage(raw);
      expect(shown).not.toMatch(/[a-z]{4,}/);
      expect(shown).toMatch(/[\u0600-\u06FF]/);
    }
  });
});
