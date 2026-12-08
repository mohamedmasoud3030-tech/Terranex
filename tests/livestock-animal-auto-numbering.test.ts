import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  'supabase/migrations/20261229000000_livestock_animal_auto_numbering.sql',
  'utf8',
);
/** Executable SQL only: comments document, they do not run. */
const migrationSql = migration
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');

const actionSource = readFileSync('src/features/livestock/actions.ts', 'utf8');

describe('auto numbered animals on a new batch', () => {
  it('creates one command that numbers heads inside the cohort', () => {
    expect(migrationSql).toContain('create function public.register_livestock_animals_auto');
    expect(migrationSql).toContain("lpad(v_i::text, 3, '0')");
    expect(migrationSql).toContain('for v_i in 1..p_count loop');
  });

  it('bounds the count so a mistyped number cannot run away', () => {
    expect(migrationSql).toContain('p_count < 1 or p_count > 500');
  });

  it('keeps an existing animal number instead of overwriting it', () => {
    expect(migrationSql).toContain('when unique_violation then');
    expect(migrationSql).toContain('continue;');
    expect(migrationSql).not.toMatch(/update public\.livestock_animals/i);
    expect(migrationSql).not.toMatch(/delete from public\.livestock_animals/i);
  });

  it('is granted to signed-in members and closed to anon', () => {
    expect(migrationSql).toContain(
      'revoke all on function public.register_livestock_animals_auto',
    );
    expect(migrationSql).toContain(
      'grant execute on function public.register_livestock_animals_auto',
    );
    expect(migrationSql).toContain('to authenticated');
  });

  it('numbers the batch right after the cohort is created', () => {
    expect(actionSource).toContain("'create_livestock_cohort'");
    expect(actionSource).toContain("'register_livestock_animals_auto'");
    expect(actionSource).toContain('p_count: headcount');
  });

  it('never fails the batch because numbering failed', () => {
    const block = actionSource.slice(actionSource.indexOf('register_livestock_animals_auto'));
    expect(block.slice(0, 400)).not.toContain('return commandFailureState');
  });
});
