import { describe, expect, it } from 'vitest';
import { enabledSectors, isLivestockEdition, isSectorEnabled } from '@/features/workspace/edition';

describe('product edition', () => {
  it('full product enables every sector by default', () => {
    expect(enabledSectors(undefined)).toEqual(['REAL_ESTATE', 'AGRICULTURE', 'LIVESTOCK']);
    expect(isSectorEnabled('REAL_ESTATE', undefined)).toBe(true);
    expect(isLivestockEdition(undefined)).toBe(false);
  });
  it('livestock edition enables livestock only', () => {
    expect(enabledSectors('livestock')).toEqual(['LIVESTOCK']);
    expect(isSectorEnabled('LIVESTOCK', 'livestock')).toBe(true);
    expect(isSectorEnabled('AGRICULTURE', 'livestock')).toBe(false);
    expect(isSectorEnabled('REAL_ESTATE', 'livestock')).toBe(false);
  });
  it('unknown edition value falls back to the full product', () => {
    expect(enabledSectors('anything')).toHaveLength(3);
  });
});

describe('livestock edition leak guards (source contract)', () => {
  it('pages that list cross-sector data filter by edition', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['src/app/(app)/page.tsx', 'src/app/(app)/reports/page.tsx', 'src/app/(app)/assets/page.tsx', 'src/app/(app)/inventory/page.tsx']) {
      expect(readFileSync(f, 'utf8'), f).toContain('isSectorEnabled');
    }
  });
});
