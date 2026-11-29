import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The pilot pack is the operator's only guide to a real engagement, so a stale
 * sentence in it is worse than a missing one: it sends someone looking for a
 * screen that no longer exists, or tells them a blocked step is available.
 *
 * These assertions hold the pack to what can be checked without a live
 * environment: its own links, the date it claims facts for, the policy
 * boundary the product actually ships, and the locked mapping registry.
 */
const PACK_DIRS = ['docs/pilot-readiness', 'docs/runbooks'];

function markdownFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return markdownFiles(full);
    return full.endsWith('.md') ? [full] : [];
  });
}

const files = PACK_DIRS.flatMap(markdownFiles);

const OPENING_CODES = [
  'OPENING_BANK_CASH',
  'OPENING_DEVELOPMENT_WIP',
  'OPENING_CUSTOMER_RECEIVABLE',
  'OPENING_SUPPLIER_PAYABLE',
  'OPENING_CONTRIBUTED_CAPITAL',
  'OPENING_DISTRIBUTION_PAYABLE',
];

const status = readFileSync(
  'docs/pilot-readiness/12_PRE_PILOT_ACTIVATION_AND_INTAKE_STATUS.md',
  'utf8',
);
const intake = readFileSync('docs/pilot-readiness/13_GUIDED_REAL_PROJECT_INTAKE.md', 'utf8');

describe('the pilot pack stays true to the product', () => {
  it('resolves every internal link', () => {
    const broken: string[] = [];
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
        const target = match[1].trim();
        if (/^(https?:|mailto:)/.test(target)) continue;
        if (!existsSync(normalize(join(dirname(file), target)))) {
          broken.push(`${file} -> ${target}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it('dates the environment verification instead of stating counts as current', () => {
    expect(status).toContain('at activation on');
    expect(status).toContain('at activation, 2026-08-13');
    expect(status).toContain('npm run db:test');
  });

  it('never presents ownership or allocation weights as an intake step', () => {
    expect(intake).not.toMatch(/weights summing to 100%/);
    expect(intake).toContain('Not an intake step');
    expect(intake).toContain('BD-004');
    expect(intake).toContain('BD-006');
  });

  it('names only the six locked opening mapping codes', () => {
    // Prose words that share the OPENING_ prefix but are not mapping codes.
    const NOT_A_CODE = new Set([
      'OPENING_IMPORT',
      'OPENING_IMPORT_',
      'OPENING_BALANCES',
      'OPENING_BALANCE_CONTROL_PACK',
    ]);
    const seen = new Set<string>();
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(/OPENING_[A-Z_]+/g)) {
        if (!NOT_A_CODE.has(match[0])) seen.add(match[0]);
      }
    }
    // A seventh code in the pack would mean someone invented a mapping.
    expect([...seen].sort()).toEqual([...OPENING_CODES].sort());
  });
});
