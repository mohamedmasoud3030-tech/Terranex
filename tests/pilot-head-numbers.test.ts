import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  HEAD_ENTRY_CHUNK,
  MAX_HEAD_NUMBERS,
  chunk,
  headIdempotencyKey,
  normalizeHeadNumber,
  parseHeadNumbers,
} from '@/app/(pilot)/pilot/head/numbers';

/**
 * The owner's own head numbers.
 *
 * He has 97 heads and writes their numbers himself, so the entry has to take a
 * whole pasted list in one go, keep every number exactly as written, drop the
 * repeats instead of creating the same head twice, and never fall back to
 * numbering heads for him.
 */

const listOf = (count: number) => Array.from({ length: count }, (_, index) => String(1000 + index)).join('\n');

describe('normalizeHeadNumber', () => {
  it('matches the database rule for two numbers being the same head', () => {
    expect(normalizeHeadNumber(' a-1 ')).toBe('A1');
    expect(normalizeHeadNumber('A 1')).toBe('A1');
    expect(normalizeHeadNumber('101')).toBe('101');
  });
});

describe('parseHeadNumbers', () => {
  it('takes a whole batch in one paste', () => {
    const parsed = parseHeadNumbers(listOf(97));
    expect(parsed.numbers).toHaveLength(97);
    expect(parsed.numbers[0]).toBe('1000');
    expect(parsed.numbers[96]).toBe('1096');
    expect(parsed.duplicates).toBe(0);
    expect(parsed.invalid).toEqual([]);
    expect(parsed.overLimit).toBe(0);
  });

  it('reads whatever separates his numbers', () => {
    const parsed = parseHeadNumbers('101, 102\r\n103\t104;105\n\n  106  ');
    expect(parsed.numbers).toEqual(['101', '102', '103', '104', '105', '106']);
  });

  it('keeps the number exactly as he wrote it', () => {
    const parsed = parseHeadNumbers('A-12\nb 7\n٠١٢');
    expect(parsed.numbers).toEqual(['A-12', 'b 7', '٠١٢']);
  });

  it('drops a number he wrote twice instead of creating the head twice', () => {
    const parsed = parseHeadNumbers('101\n101\nA-1\na 1\n102');
    expect(parsed.numbers).toEqual(['101', 'A-1', '102']);
    expect(parsed.duplicates).toBe(2);
  });

  it('refuses a number longer than the database accepts and keeps the rest', () => {
    const parsed = parseHeadNumbers(`101\n${'9'.repeat(101)}\n102`);
    expect(parsed.numbers).toEqual(['101', '102']);
    expect(parsed.invalid).toHaveLength(1);
  });

  it('stops at the batch ceiling and reports what it dropped', () => {
    const parsed = parseHeadNumbers(listOf(MAX_HEAD_NUMBERS + 5));
    expect(parsed.numbers).toHaveLength(MAX_HEAD_NUMBERS);
    expect(parsed.overLimit).toBe(5);
  });

  it('returns nothing for an empty paste', () => {
    expect(parseHeadNumbers('   \n\n ').numbers).toEqual([]);
  });
});

describe('headIdempotencyKey', () => {
  const cohort = '8d1e3f4a-0000-4000-8000-000000000001';

  it('is stable for the same number, so a replay finds the same head', () => {
    expect(headIdempotencyKey(cohort, '101')).toBe(headIdempotencyKey(cohort, ' 101 '));
    expect(headIdempotencyKey(cohort, 'A-1')).toBe(headIdempotencyKey(cohort, 'a 1'));
  });

  it('differs between numbers and stays inside the database key limits', () => {
    const first = headIdempotencyKey(cohort, '101');
    const second = headIdempotencyKey(cohort, '102');
    expect(first).not.toBe(second);
    for (const key of [first, second]) {
      expect(key.length).toBeGreaterThanOrEqual(8);
      expect(key.length).toBeLessThanOrEqual(120);
    }
  });
});

describe('chunk', () => {
  it('splits 97 heads into ten rounds so one save is not ninety-seven waits', () => {
    const groups = chunk(Array.from({ length: 97 }, (_, index) => index), HEAD_ENTRY_CHUNK);
    expect(groups).toHaveLength(10);
    expect(groups[9]).toHaveLength(7);
  });
});

describe('the head entry action', () => {
  const source = readFileSync('src/app/(pilot)/pilot/head/actions.ts', 'utf8');

  it('registers each head with the number the owner typed', () => {
    expect(source).toContain("client.rpc('register_livestock_animal'");
    expect(source).toContain('p_owner_number: number');
  });

  it('never numbers heads for him', () => {
    expect(source).not.toContain('register_livestock_animals_auto');
  });

  it('saves in parallel rounds and skips what is already on the batch', () => {
    expect(source).toContain('HEAD_ENTRY_CHUNK');
    expect(source).toContain('chunk(toSave');
    expect(source).toContain('getCohortHeads');
  });
});
