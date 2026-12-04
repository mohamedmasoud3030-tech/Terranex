import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  livestockCostAttributionSchema,
  livestockSaleCollectionSchema,
} from '../src/features/livestock/schema';

const forms = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/forms.tsx',
  'utf8',
);

describe('forms send every field their schema requires', () => {
  it('requires a currency in both schemas', () => {
    expect(Object.keys(livestockSaleCollectionSchema.shape)).toContain('currency');
    expect(Object.keys(livestockCostAttributionSchema.shape)).toContain('currency');
  });
  it('collection and cost attribution forms post a currency field', () => {
    for (const name of ['SaleCollectionForm', 'CostAttributionForm']) {
      const start = forms.indexOf(`export function ${name}`);
      const end = forms.indexOf('\nexport function ', start + 10);
      expect(forms.slice(start, end)).toContain('name="currency"');
    }
  });
});
