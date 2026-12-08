import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/animals/[animalId]/page.tsx',
  'utf8',
);
const queries = readFileSync('src/features/livestock/head-file-queries.ts', 'utf8');
const animalsPage = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/animals/page.tsx',
  'utf8',
);

describe('one head, one page', () => {
  it('shows the numbers, the weights and the costs', () => {
    expect(page).toContain('الوزن الحالي');
    expect(page).toContain('الزيادة');
    expect(page).toContain('التكلفة لحد دلوقتي');
    expect(page).toContain('title="الأوزان"');
    expect(page).toContain('title="التكاليف"');
  });

  it('warns before a sale while the head is inside a withdrawal period', () => {
    expect(page).toContain('withdrawalActive');
    expect(page).toContain('فترة سحب الدواء');
    expect(page).toContain('مينفعش يتباع أو يتذبح قبل التاريخ ده');
  });

  it('shows the result once the head has left the farm', () => {
    expect(page).toContain('title="النتيجة"');
    expect(page).toContain('الهامش');
  });

  it('reads only posted facts from the existing read models', () => {
    expect(queries).toContain("from('livestock_animal_register_read')");
    expect(queries).toContain("from('livestock_head_readiness_read')");
    expect(queries).toContain("from('livestock_head_weights')");
    expect(queries).toContain("from('livestock_head_costs')");
    expect(queries).toContain("from('livestock_pens_read')");
    expect(queries).not.toContain('.insert(');
    expect(queries).not.toContain('.update(');
    expect(queries).not.toContain('.rpc(');
  });

  it('is reachable by tapping the head number in the register', () => {
    expect(animalsPage).toContain('/livestock/animals/${row.animal_id}');
    expect(page).toContain('رجوع لسجل الحيوانات');
  });
});
