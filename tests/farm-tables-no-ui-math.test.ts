import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync('src/app/(app)/projects/[projectId]/livestock/tables/page.tsx', 'utf8');

describe('farm tables page', () => {
  it('reads every total from a database view and adds nothing in the page', () => {
    expect(page).not.toMatch(/\.reduce\(/);
    expect(page).not.toMatch(/\bNumber\(/);
    expect(page).not.toMatch(/_minor_units\)?\s*[-+*/]\s/);
    for (const name of ['getAnimalTotals', 'getBookingTotals', 'getPartnerTotals', 'getExpenseTotals']) {
      expect(page).toContain(name);
    }
  });
});
