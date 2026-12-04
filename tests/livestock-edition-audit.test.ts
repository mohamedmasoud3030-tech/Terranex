import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { projectsInEdition, rowsInEdition } from '@/features/workspace/edition';

const projects = [
  { id: 'p-re', sector: 'REAL_ESTATE' },
  { id: 'p-ag', sector: 'AGRICULTURE' },
  { id: 'p-ls', sector: 'LIVESTOCK' },
];

describe('livestock edition: organization-wide lists', () => {
  it('keeps only livestock projects in the livestock edition', () => {
    expect(projectsInEdition(projects, 'livestock').map((p) => p.id)).toEqual(['p-ls']);
    expect(projectsInEdition(projects, undefined)).toHaveLength(3);
  });

  it('drops rows of hidden-sector projects, keeps organization-level rows', () => {
    const rows = [
      { project_id: 'p-re', n: 1 },
      { project_id: 'p-ag', n: 2 },
      { project_id: 'p-ls', n: 3 },
      { project_id: null, n: 4 },
    ];
    expect(rowsInEdition(rows, projects, 'livestock').map((r) => r.n)).toEqual([3, 4]);
  });

  it('full product returns every row untouched', () => {
    const rows = [{ project_id: 'p-re' }, { project_id: 'p-ls' }];
    expect(rowsInEdition(rows, projects, undefined)).toHaveLength(2);
  });

  it('org-wide pages route their rows through the edition filter', () => {
    for (const f of ['invoices', 'documents', 'transactions', 'journal', 'owner', 'owner/ask']) {
      const src = readFileSync(`src/app/(app)/${f}/page.tsx`, 'utf8');
      expect(src.includes('rowsInEdition') || src.includes('loadOwnerScopedData'), f).toBe(true);
    }
    expect(readFileSync('src/app/(app)/intake/page.tsx', 'utf8')).toContain('projectsInEdition');
  });
});

describe('livestock edition: no stale sector copy', () => {
  it('livestock project surfaces no longer claim feed, health or reproduction are absent', () => {
    const page = readFileSync('src/app/(app)/projects/[projectId]/livestock/page.tsx', 'utf8');
    expect(page).not.toContain('لا حيوانات فردية أو RFID أو صحة أو علاج');
    const ops = readFileSync('src/app/(app)/projects/[projectId]/livestock/operations/page.tsx', 'utf8');
    expect(ops).not.toContain('لا مبيعات ولا مشترين');
  });

  it('livestock sector blurb does not offer poultry', () => {
    const copy = readFileSync('src/features/plain-language/copy.ts', 'utf8');
    expect(copy).not.toContain('دواجن');
  });

  it('pasture is not offered for new operating sites in the livestock edition', () => {
    const forms = readFileSync('src/app/(app)/projects/[projectId]/livestock/forms.tsx', 'utf8');
    expect(forms).toContain("type === 'PASTURE'");
  });

  it('birth form tells the operator births join the same batch', () => {
    const forms = readFileSync('src/app/(app)/projects/[projectId]/livestock/forms.tsx', 'utf8');
    expect(forms).toContain('تُضاف الولادات إلى عدد هذه الدفعة');
  });
});

describe('livestock edition: owner weekly cash is not misleading', () => {
  it('hides organization-wide weekly cash when other-sector projects exist', () => {
    const owner = readFileSync('src/app/(app)/owner/page.tsx', 'utf8');
    expect(owner.match(/hiddenSectorProjects \? null/g)?.length).toBe(2);
    const ask = readFileSync('src/app/(app)/owner/ask/page.tsx', 'utf8');
    expect(ask).toContain("answer.id === 'cash-in'");
  });
});
