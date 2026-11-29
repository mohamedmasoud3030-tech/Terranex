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

  it('names project routes under the project, not at the root', () => {
    // Project surfaces live at /projects/{id}/<surface>; a bare `/cash` or
    // `/pilot` in the pack would send an operator to a not-found page.
    const surfaceRoot = 'src/app/(app)/projects/[projectId]';
    const surfaces = new Set(
      readdirSync(surfaceRoot).filter((name) =>
        existsSync(join(surfaceRoot, name, 'page.tsx')),
      ),
    );
    expect(surfaces.size).toBeGreaterThan(10);

    // Routes that legitimately sit at the root of the app shell.
    const rootRoutes = new Set(
      readdirSync('src/app/(app)')
        .concat(readdirSync('src/app'))
        .filter((name) => existsSync(join('src/app/(app)', name, 'page.tsx')) ||
          existsSync(join('src/app', name, 'page.tsx'))),
    );

    const bare: string[] = [];
    const missing: string[] = [];
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(/`(\/[a-zA-Z0-9{}/_-]*)`/g)) {
        const route = match[1].replace(/\/+$/, '');
        const project = route.match(/^\/projects\/\{id\}\/([a-z0-9-]+)$/);
        if (project) {
          if (!surfaces.has(project[1])) missing.push(`${file} -> ${route}`);
          continue;
        }
        const root = route.match(/^\/([a-z0-9-]+)$/);
        if (root && surfaces.has(root[1]) && !rootRoutes.has(root[1])) {
          bare.push(`${file} -> ${route}`);
        }
      }
    }
    expect(missing).toEqual([]);
    expect(bare).toEqual([]);
    expect(intake).toContain('Every project surface below is reached under');
  });

  it('pre-fills the coverage tracker from the contract, dataset for dataset', () => {
    // The tracker is the operator's checklist. If the contract gains a dataset
    // and the tracker does not, a required delivery silently goes unasked for.
    const contract = readFileSync('docs/pilot-readiness/02_DATA_INTAKE_CONTRACT.md', 'utf8');
    const declared = [
      ...contract.matchAll(/^## (DS-\d\d) — (.+)$/gm),
    ].map((match) => {
      const body = contract.slice(match.index);
      const section = body.slice(0, body.indexOf('\n## ', 1) + 1 || undefined);
      const mandatory = section.match(/^\| Mandatory \| (.+?) \|$/m);
      return [match[1], match[2].trim(), mandatory?.[1].trim() ?? 'MISSING'];
    });
    expect(declared).toHaveLength(17);
    expect(declared.filter((row) => row[2] === 'MISSING')).toEqual([]);

    const tracker = readFileSync(
      'docs/pilot-readiness/templates/source-data-coverage-tracker.csv',
      'utf8',
    )
      .trim()
      .split('\n');
    expect(tracker[0]).toBe(
      'dataset_id,dataset_name,mandatory_status,delivered,delivery_reference,as_of_date,' +
        'declared_control_total_minor_units,currency,quality_gate_result,rejection_reason,' +
        'evidence_reference',
    );
    // Every row carries the same eleven columns; a comma inside an unquoted
    // field would change the count and is caught here rather than mid-pilot.
    const rows = tracker.slice(1).map((line) => {
      const cells = line.split(',');
      expect(cells).toHaveLength(11);
      return cells.slice(0, 3);
    });
    expect(rows).toEqual(declared);
    expect(contract).toContain('is pre-filled with one row per dataset in this contract');
  });

  it('publishes the opening mapping registry the migration actually locks', () => {
    // A mapping reviewer works from doc 03, not from SQL. If the pack table and
    // the registry disagree on a side or a party requirement, the reviewer
    // approves a mapping the staging command will reject line by line.
    const migration = readFileSync(
      'supabase/migrations/20260812000200_s7_opening_import.sql',
      'utf8',
    );
    const registry = [
      ...migration.matchAll(
        /\('(OPENING_[A-Z_]+)','[A-Z_]+','[^']*','(DEBIT|CREDIT)',(true|false),(true|false)\)/g,
      ),
    ].map((m) => [m[1], m[2].toLowerCase(), m[3] === 'true', m[4] === 'true'] as const);
    expect(registry).toHaveLength(6);

    const control = readFileSync(
      'docs/pilot-readiness/03_OPENING_BALANCE_CONTROL_PACK.md',
      'utf8',
    );
    const published = [
      ...control.matchAll(
        /^\| `(OPENING_[A-Z_]+)` \| (debit|credit) \| (no|DS-03 party) \| (no|the project cash account) \|$/gm,
      ),
    ].map((m) => [m[1], m[2], m[3] !== 'no', m[4] !== 'no'] as const);
    expect(published).toEqual(registry);

    const worksheet = readFileSync(
      'docs/pilot-readiness/templates/opening-import-worksheet.csv',
      'utf8',
    ).split('\n')[0];
    expect(worksheet).toBe(
      'row_ref,mapping_code,party_reference,cash_account_reference,' +
        'debit_minor_units,credit_minor_units,description',
    );
  });

  it('documents every rejection reason the staging command can return', () => {
    // A row rejected for a reason the contract does not list sends the operator
    // hunting for a rule that exists only in SQL.
    const migration = readFileSync(
      'supabase/migrations/20260812000200_s7_opening_import.sql',
      'utf8',
    );
    const emitted = [
      ...new Set([...migration.matchAll(/v_reason := '([A-Z_]+)'/g)].map((m) => m[1])),
    ].sort();
    expect(emitted).toHaveLength(13);

    const contract = readFileSync('docs/pilot-readiness/02_DATA_INTAKE_CONTRACT.md', 'utf8');
    const sentence = contract.match(/\*\*Rejection conditions:\*\* the (\w+) product reasons — ([^.]+)\./);
    expect(sentence).not.toBeNull();
    const documented = [...sentence![2].matchAll(/`([A-Z_]+)`/g)].map((m) => m[1]).sort();
    expect(documented).toEqual(emitted);
    expect(sentence![1]).toBe('thirteen');

    // The runbook an operator opens mid-incident carries the same table.
    const runbook = readFileSync('docs/runbooks/FAILED_OPENING_IMPORT.md', 'utf8');
    const section = runbook.slice(
      runbook.indexOf('### Interpreting the thirteen rejection reasons'),
    );
    const explained = [
      ...new Set(
        [...section.slice(0, section.indexOf('\n### ', 1)).matchAll(/^\| `([A-Z_]+)` \|/gm)].map(
          (m) => m[1],
        ),
      ),
    ].sort();
    expect(explained).toEqual(emitted);
    expect(runbook).toContain('Interpreting the thirteen rejection reasons');
  });
});
