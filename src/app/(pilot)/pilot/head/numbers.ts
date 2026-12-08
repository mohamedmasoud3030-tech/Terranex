/**
 * The owner's own head numbers, read the way he writes them.
 *
 * Nothing here numbers anything: every line he types is one head carrying
 * exactly that number. The only transformation is the one the database itself
 * uses to decide whether two numbers are the same head (upper case, no spaces,
 * no dashes), and it is used for comparison only — the value that gets stored
 * is the text he wrote.
 */

export const MAX_HEAD_NUMBERS = 500;
export const MAX_NUMBER_LENGTH = 100;
/** How many heads one round of saves sends at once, so 97 heads stay quick. */
export const HEAD_ENTRY_CHUNK = 10;

/** The database's identity rule: `upper(regexp_replace(trim(x), '[[:space:]-]+', ''))`. */
export function normalizeHeadNumber(value: string): string {
  return value.trim().toUpperCase().replace(/[\s-]+/gu, '');
}

export type ParsedHeadNumbers = Readonly<{
  /** The numbers to save, in his order, exactly as written. */
  numbers: string[];
  /** How many he wrote twice (same head under the database's own rule). */
  duplicates: number;
  /** Numbers that cannot be a head number, first ten kept for the message. */
  invalid: string[];
  /** How many were dropped because the list is longer than one save allows. */
  overLimit: number;
}>;

export function parseHeadNumbers(raw: string): ParsedHeadNumbers {
  const seen = new Set<string>();
  const numbers: string[] = [];
  const invalid: string[] = [];
  let duplicates = 0;
  let overLimit = 0;
  for (const piece of raw.split(/[\n,;\t]+/u)) {
    const value = piece.trim();
    if (!value) continue;
    const key = normalizeHeadNumber(value);
    if (!key || key.length > MAX_NUMBER_LENGTH) {
      if (invalid.length < 10) invalid.push(value);
      continue;
    }
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    if (numbers.length >= MAX_HEAD_NUMBERS) {
      overLimit += 1;
      continue;
    }
    seen.add(key);
    numbers.push(value);
  }
  return { numbers, duplicates, invalid, overLimit };
}

/** A stable key per number, so pasting the same list twice finds the same heads. */
export function headIdempotencyKey(cohortId: string, number: string): string {
  return `pilot-head-${cohortId}-${hash36(normalizeHeadNumber(number))}`;
}

export function chunk<T>(items: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

/** FNV-1a over the number, base36: short, stable, and safe inside a key. */
function hash36(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, '0');
}
