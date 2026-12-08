import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { registerAnimalSchema } from '../src/features/livestock/animals-schema';
import { registerAnimalRpcArguments } from '../src/features/livestock/animals-rpc';

const migration = readFileSync(
  'supabase/migrations/20261228000000_livestock_animal_color.sql',
  'utf8',
);
/** Executable SQL only: comments document, they do not run. */
const migrationSql = migration
  .split('\n')
  .filter((line) => !line.trim().startsWith('--'))
  .join('\n');

const UUID = '00000000-0000-4000-8000-000000000001';
const BASE = {
  organizationId: UUID,
  projectId: UUID,
  cohortId: UUID,
  idempotencyKey: 'test-key-0001',
  ownerNumber: '100',
  entryDate: '2026-12-08',
};

describe('animal colour', () => {
  it('adds one nullable column and touches nothing that already exists', () => {
    expect(migrationSql).toContain('add column if not exists color text');
    expect(migrationSql).not.toMatch(/drop column/i);
    expect(migrationSql).not.toMatch(/alter column/i);
    expect(migrationSql).not.toMatch(/color text not null/i);
  });

  it('keeps the register command callable with its nine existing arguments', () => {
    expect(migrationSql).toContain('p_color text default null');
    expect(migrationSql).toContain('grant execute on function public.register_livestock_animal');
  });

  it('carries the colour onto the register read model last', () => {
    expect(migrationSql).toContain('x.slaughter_event_id, p.color');
  });

  it('accepts a colour and trims it', () => {
    const parsed = registerAnimalSchema.parse({ ...BASE, color: '  أبيض في أسود  ' });
    expect(parsed.color).toBe('أبيض في أسود');
  });

  it('treats an empty colour as absent', () => {
    expect(registerAnimalSchema.parse({ ...BASE, color: '   ' }).color).toBeNull();
  });

  it('rejects a colour longer than forty characters', () => {
    expect(registerAnimalSchema.safeParse({ ...BASE, color: 'ا'.repeat(41) }).success).toBe(false);
  });

  it('passes the colour to the database command', () => {
    const parsed = registerAnimalSchema.parse({ ...BASE, color: 'أبيض في أسود' });
    expect(registerAnimalRpcArguments(parsed)).toMatchObject({ p_color: 'أبيض في أسود' });
  });

  it('passes null when the owner leaves the colour empty', () => {
    const parsed = registerAnimalSchema.parse(BASE);
    expect(registerAnimalRpcArguments(parsed).p_color).toBeNull();
  });
});
