import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync('supabase/migrations/20261230000000_livestock_pens.sql', 'utf8');
const actions = readFileSync('src/features/livestock/pens-actions.ts', 'utf8');
const page = readFileSync(
  'src/app/(app)/projects/[projectId]/livestock/animals/page.tsx',
  'utf8',
);

describe('pens in the data model', () => {
  it('keeps the pen as a place, with the batch still the accounting unit', () => {
    expect(migration).toContain('create table if not exists public.livestock_pens');
    expect(migration).toContain('add column if not exists pen_id uuid');
    expect(migration).toContain('livestock animal tables absent');
    expect(migration).toContain('add column if not exists pen_since date');
  });

  it('counts heads per pen from the animal profiles', () => {
    expect(migration).toContain('create view public.livestock_pens_read');
    expect(migration).toMatch(/count\(pr\.animal_id\)::integer as heads/);
  });

  it('writes only through the two functions, with default-deny RLS', () => {
    expect(migration).toContain('alter table public.livestock_pens enable row level security');
    expect(migration).toContain('alter table public.livestock_pens force row level security');
    expect(migration).toContain('revoke all on public.livestock_pens from public, anon, authenticated');
    expect(migration).toContain('grant select on public.livestock_pens to authenticated');
    expect(migration).toContain('create function public.create_livestock_pen(');
    expect(migration).toContain('create function public.assign_livestock_animal_pen(');
  });

  it('checks membership and the project before writing', () => {
    expect(migration).toContain('if not public.is_active_member(p_organization_id) then raise exception');
    expect(migration).toContain('perform public.gf020_require_project(p_organization_id, p_project_id);');
  });

  it('refuses a pen from another project and an animal without a profile', () => {
    expect(migration).toContain('livestock pen not found in this project');
    expect(migration).toContain('livestock animal profile not found in this project');
  });

  it('takes the same pen name as an update instead of a duplicate', () => {
    expect(migration).toContain('on conflict (project_id, name) do update');
  });
});

describe('pen commands from the app', () => {
  it('calls the two functions and nothing else', () => {
    expect(actions).toContain("client.rpc('create_livestock_pen'");
    expect(actions).toContain("client.rpc('assign_livestock_animal_pen'");
    expect(actions).not.toContain('.from(');
  });

  it('puts the pen section on the animals screen', () => {
    expect(page).toContain("{ href: '#pens', label: 'الحظائر' }");
    expect(page).toContain('<PenForm');
    expect(page).toContain('<PenAssignForm');
  });
});

describe('bookings parked for phase two', () => {
  const nav = readFileSync('src/features/workspace/nav.tsx', 'utf8');

  it('keeps bookings out of the phase-one animals tabs without deleting the panel', () => {
    expect(nav).toContain("export function isHiddenInPhaseOne");
    expect(page).toContain("isHiddenInPhaseOne('livestock-bookings') ? [] : [{ href: '#bookings', label: 'الحجوزات' }]");
    // The panel itself stays in the file, ready for phase two.
    expect(page).toContain("'#bookings': <Section id=\"bookings\"");
  });
});
