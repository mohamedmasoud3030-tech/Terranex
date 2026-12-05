import { livestockErrorMessage } from '@/features/livestock/errors';
import { describe, expect, it } from 'vitest';
import { breedCodeFor, headBreedRpcArguments, headDetailsRpcArguments } from '@/features/livestock/head-cycle-rpc';
import { HEAD_BUILTIN_BREEDS, headDetailsSchema, marketPriceSchema } from '@/features/livestock/head-cycle-schema';

const base = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  idempotencyKey: 'key-12345678',
  animalId: '33333333-3333-4333-8333-333333333333',
};

describe('head card details', () => {
  it('accepts a female with breeding state', () => {
    const r = headDetailsSchema.safeParse({ ...base, sex: 'FEMALE', reproductiveStatus: 'PREGNANT', lastBirthOn: '2026-05-01' });
    expect(r.success).toBe(true);
  });
  it('rejects breeding state on a male or unknown sex', () => {
    expect(headDetailsSchema.safeParse({ ...base, sex: 'MALE', reproductiveStatus: 'OPEN' }).success).toBe(false);
    expect(headDetailsSchema.safeParse({ ...base, reproductiveStatus: 'OPEN' }).success).toBe(false);
  });
  it('turns blank fields into null and sets age date only with an age', () => {
    const parsed = headDetailsSchema.parse({ ...base, breedCode: '', sex: 'MALE', ageMonths: '' });
    const args = headDetailsRpcArguments(parsed, '2026-12-05');
    expect(args.p_breed_code).toBeNull();
    expect(args.p_age_months_estimate).toBeNull();
    expect(args.p_age_as_of).toBeNull();
    const withAge = headDetailsRpcArguments(headDetailsSchema.parse({ ...base, ageMonths: '9' }), '2026-12-05');
    expect(withAge.p_age_months_estimate).toBe(9);
    expect(withAge.p_age_as_of).toBe('2026-12-05');
  });
  it('rejects a non numeric age', () => {
    expect(headDetailsSchema.safeParse({ ...base, ageMonths: 'x' }).success).toBe(false);
  });
});

describe('breeds and market price', () => {
  it('ships the three built-in breeds', () => {
    expect(HEAD_BUILTIN_BREEDS.map((b) => b.label)).toEqual(['بلدي', 'رومي', 'برقي']);
  });
  it('derives a stable, valid code for an Arabic label', () => {
    const code = breedCodeFor('سوداني');
    expect(code).toMatch(/^[A-Z0-9_]{2,32}$/);
    expect(breedCodeFor('سوداني')).toBe(code);
    expect(breedCodeFor('شامي')).not.toBe(code);
    expect(headBreedRpcArguments({ ...base, label: 'سوداني' }).p_code).toBe(code);
  });
  it('requires a numeric market price', () => {
    expect(marketPriceSchema.safeParse({ ...base, pricePerKg: '280' }).success).toBe(true);
    expect(marketPriceSchema.safeParse({ ...base, pricePerKg: 'abc' }).success).toBe(false);
  });
});

describe('head card error messages', () => {
  it('shows Arabic for each database refusal', () => {
    for (const msg of ['age in months must be between 0 and 300', 'head not found', 'breed not in this project list',
      'breeding state and birth date belong to a female head']) {
      expect(livestockErrorMessage(msg)).toMatch(/[\u0600-\u06FF]/);
      expect(livestockErrorMessage(msg)).not.toBe(livestockErrorMessage('something unknown'));
    }
  });
  it('form rejects a negative age with an Arabic message before reaching the database', () => {
    const r = headDetailsSchema.safeParse({ ...base, ageMonths: '-5' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe('اكتب العمر بالشهور كرقم');
  });
});
