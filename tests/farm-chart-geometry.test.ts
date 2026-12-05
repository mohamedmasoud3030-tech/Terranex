import { describe, expect, it } from 'vitest';
import { barPercent, linePoints, widest } from '@/features/livestock/chart-geometry';

describe('farm chart geometry', () => {
  it('scales bars to the widest value and never hides a positive value', () => {
    const max = widest(['9600000', '8000000']);
    expect(barPercent('9600000', max)).toBe(100);
    expect(barPercent('8000000', max)).toBe(83);
    expect(barPercent('1', max)).toBe(3);
    expect(barPercent('0', max)).toBe(0);
    expect(barPercent('-5', max)).toBe(0);
  });

  it('keeps a single point in the middle and a flat line level', () => {
    expect(linePoints(['250.0'], 340, 190)).toEqual([{ x: 170, y: 95 }]);
    const flat = linePoints(['250.0', '250.0'], 340, 190);
    expect(flat.map((p) => p.y)).toEqual([95, 95]);
  });

  it('puts a higher value higher on the screen and keeps points inside the box', () => {
    const pts = linePoints(['212.0', '231.5', '289.0'], 340, 190, 34);
    expect(pts[2].y).toBeLessThan(pts[0].y);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(34);
      expect(p.x).toBeLessThanOrEqual(306);
      expect(p.y).toBeGreaterThanOrEqual(34);
      expect(p.y).toBeLessThanOrEqual(156);
    }
  });

  it('returns nothing for no data', () => {
    expect(linePoints([], 340, 190)).toEqual([]);
    expect(widest([])).toBe(0);
  });
});
