import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PEN_REASON_LABEL,
  filterPenHeads,
  parsePenNumbers,
  penHeadsSummary,
  penCapacity,
  penFlow,
  penFlowText,
  penReasonsForTarget,
} from '@/features/livestock/pens';

const migration = readFileSync(
  'supabase/migrations/20261233000000_livestock_pen_movements.sql',
  'utf8',
);
const actions = readFileSync('src/features/livestock/pens-actions.ts', 'utf8');
const page = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/animals/page.tsx',
  'utf8',
);
const forms = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/animals/pens-forms.tsx',
  'utf8',
);

describe('the numbers the farm types', () => {
  it('takes one number per line or a comma-separated list', () => {
    expect(parsePenNumbers('97\n26\n19')).toEqual(['97', '26', '19']);
    expect(parsePenNumbers('97, 26، 19')).toEqual(['97', '26', '19']);
  });

  it('keeps the owner numbers exactly as written, because they are not a series', () => {
    expect(parsePenNumbers('PN-7, PN-19, PN-104')).toEqual(['PN-7', 'PN-19', 'PN-104']);
  });

  it('never counts the same head twice, the way the database compares numbers', () => {
    expect(parsePenNumbers('7\n 7 \n7')).toEqual(['7']);
    expect(parsePenNumbers('pn-7\nPN 7')).toEqual(['pn-7']);
    // Different tags stay different heads: the farm wrote both.
    expect(parsePenNumbers('7\n007')).toEqual(['7', '007']);
  });

  it('ignores blank lines', () => {
    expect(parsePenNumbers('\n\n  \n12\n')).toEqual(['12']);
    expect(parsePenNumbers(null)).toEqual([]);
  });
});

describe('the reason list follows the direction', () => {
  it('offers arrivals when a barn is chosen', () => {
    expect(penReasonsForTarget(true)).toEqual(['BIRTH', 'PURCHASE', 'TRANSFER', 'OTHER']);
  });

  it('offers departures when no barn is chosen', () => {
    expect(penReasonsForTarget(false)).toEqual(['SALE', 'SLAUGHTER', 'DEATH', 'OTHER']);
  });

  it('labels every reason in the owner language', () => {
    expect(PEN_REASON_LABEL.BIRTH).toBe('ولادة');
    expect(PEN_REASON_LABEL.SLAUGHTER).toBe('ذبح');
    expect(PEN_REASON_LABEL.DEATH).toBe('نفوق');
  });
});

describe('how full a barn is', () => {
  it('shows the counted heads against the capacity', () => {
    expect(penCapacity(97, 120)).toEqual({ heads: 97, capacity: 120, over: false, text: '97 من 120 رأس' });
  });

  it('says so when the barn is over its capacity', () => {
    expect(penCapacity(20, 19).over).toBe(true);
  });

  it('still counts heads in a barn with no capacity set', () => {
    expect(penCapacity(26, null)).toEqual({ heads: 26, capacity: null, over: false, text: '26 رأس' });
  });

  it('never reports a negative or unreadable count', () => {
    expect(penCapacity(-4, 10).heads).toBe(0);
    expect(penCapacity(Number.NaN, 10).heads).toBe(0);
  });
});

describe("a barn's in and out totals", () => {
  it('adds each direction separately and keeps the reasons', () => {
    const flow = penFlow([
      { direction: 'IN', reason: 'BIRTH', heads: 2 },
      { direction: 'IN', reason: 'PURCHASE', heads: 10 },
      { direction: 'OUT', reason: 'DEATH', heads: 1 },
    ]);
    expect(flow.inHeads).toBe(12);
    expect(flow.outHeads).toBe(1);
    expect(flow.byDirection.IN.map((row) => row.reason)).toEqual(['BIRTH', 'PURCHASE']);
    expect(penFlowText(flow)).toBe('دخل 12 (ولادة 2، شراء 10) · خرج 1 (نفوق 1)');
  });

  it('says nothing when nothing happened', () => {
    expect(penFlowText(penFlow([]))).toBe('');
  });
});

describe('the barn ledger in the database', () => {
  it('keeps one append-only row per head per movement', () => {
    expect(migration).toContain('create table if not exists public.livestock_pen_movements');
    expect(migration).toContain('livestock_pen_movements_touches_a_pen');
    expect(migration).toContain('livestock_pen_movements_changes_place');
    expect(migration).toContain('livestock_pen_movements_reason_matches_direction');
    expect(migration).toContain('livestock pen movements are append-only');
  });

  it('takes the owner numbers as they are and writes the archive with the move', () => {
    expect(migration).toContain('create function public.record_livestock_pen_moves(');
    expect(migration).toContain('p_animal_numbers text[]');
    expect(migration).toContain('insert into public.livestock_pen_movements(');
    expect(migration).toContain('update public.livestock_animal_profiles pr');
  });

  it('refuses a reason that does not match the direction the head travelled', () => {
    expect(migration).toContain('livestock pen entry reason must be birth, purchase or other');
    expect(migration).toContain('livestock pen exit reason must be sale, slaughter, death or other');
    expect(migration).toContain('livestock pen transfer reason must be transfer or other');
    expect(migration).toContain('must all enter or all leave the same way');
  });

  it('closes the head place when the head leaves the farm, from any screen', () => {
    expect(migration).toContain('create function public.livestock_animal_exit_pen_guard()');
    expect(migration).toContain('after insert on public.livestock_animal_exits');
    expect(migration).toContain("when 'SOLD' then 'SALE'");
    expect(migration).toContain("when 'DEAD' then 'DEATH'");
  });

  it('reads back as the barn now, the barn archive, and the in/out totals', () => {
    expect(migration).toContain('create view public.livestock_pen_heads_read');
    expect(migration).toContain('create view public.livestock_pen_archive_read');
    expect(migration).toContain('create view public.livestock_pen_flow_read');
    expect(migration).toContain('security_invoker=on');
  });

  it('stays default-deny: members read, the command writes, anon reaches nothing', () => {
    expect(migration).toContain('alter table public.livestock_pen_movements enable row level security');
    expect(migration).toContain('alter table public.livestock_pen_movements force row level security');
    expect(migration).toContain(
      'revoke all on public.livestock_pen_movements from public, anon, authenticated',
    );
    expect(migration).toContain('if not public.is_active_member(p_organization_id) then raise exception');
    expect(migration).toContain('perform public.gf020_require_project(p_organization_id, p_project_id);');
  });

  it('lets the place move while the entry facts stay append-only', () => {
    expect(migration).toContain('create function public.livestock_animal_profile_pen_guard()');
    expect(migration).toContain('livestock animal profile entry facts are append-only');
    expect(migration).toContain('drop trigger if exists livestock_animal_profiles_no_change');
  });

  it('keeps the old per-head assign working, now through the ledger', () => {
    expect(migration).toContain('create or replace function public.assign_livestock_animal_pen(');
    expect(migration).toContain('perform public.record_livestock_pen_moves(');
  });
});

describe('the barn screen', () => {
  it('records the move through one command and nothing else', () => {
    expect(actions).toContain("client.rpc('record_livestock_pen_moves'");
    expect(actions).not.toContain('.from(');
  });

  it('lets him see and filter the barn by sex and species, without renaming his barn', () => {
    expect(page).toContain('<PenHeadsList heads={heads} />');
    expect(forms).toContain('filterPenHeads(heads, { sex, species })');
    expect(forms).toContain('إناث');
  });

  it('shows the numbers inside each barn, its totals and its archive', () => {
    expect(page).toContain('<PenMoveForm');
    expect(page).toContain('getPenHeads(projectId)');
    expect(page).toContain('getPenArchive(projectId)');
    expect(page).toContain('getPenFlow(projectId)');
    expect(page).toContain('الأرقام اللي جواه');
    expect(page).toContain('أرشيف العنبر');
  });

  it('shows the live counted headcount, never a fixed number', () => {
    expect(page).toContain('penCapacity(pen.heads, pen.capacity_heads)');
    expect(page).not.toMatch(/heads:\s*97/);
  });
});

describe('what stands in a barn, in the owner terms', () => {
  const heads = [
    { animal_id: 'a1', owner_number: 'PN-7', sex: 'FEMALE', species: 'CATTLE' },
    { animal_id: 'a2', owner_number: 'PN-19', sex: 'FEMALE', species: 'BUFFALO' },
    { animal_id: 'a3', owner_number: 'PN-104', sex: 'MALE', species: 'CATTLE' },
    { animal_id: 'a4', owner_number: 'PN-5', sex: 'UNKNOWN', species: 'BUFFALO' },
  ];

  it('counts females, males and the species split from the animals standing there', () => {
    const summary = penHeadsSummary(heads);
    expect(summary.total).toBe(4);
    expect(summary.females).toBe(2);
    expect(summary.males).toBe(1);
    expect(summary.unknownSex).toBe(1);
    expect(summary.bySpecies).toEqual([
      { species: 'BUFFALO', heads: 2 },
      { species: 'CATTLE', heads: 2 },
    ]);
  });

  it('filters to the females, which is what his fourth barn is', () => {
    const females = filterPenHeads(heads, { sex: 'FEMALE', species: null });
    expect(females.map((head) => head.owner_number)).toEqual(['PN-7', 'PN-19']);
  });

  it('filters to female cattle and female buffalo, the two species in that barn', () => {
    expect(filterPenHeads(heads, { sex: 'FEMALE', species: 'CATTLE' })).toHaveLength(1);
    expect(filterPenHeads(heads, { sex: 'FEMALE', species: 'BUFFALO' })).toHaveLength(1);
  });

  it('shows everything when nothing is picked', () => {
    expect(filterPenHeads(heads, { sex: null, species: null })).toHaveLength(4);
  });
});
