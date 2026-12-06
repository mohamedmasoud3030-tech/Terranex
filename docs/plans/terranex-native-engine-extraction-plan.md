# Terranex-native engine extraction — Stage 0 plan

Status: planning only. No runtime code in this document's PR.

Inputs used for this plan:

- `main` at `c9715d2` (the state this plan was written against).
- `AGENTS.md` and the repository itself, read as the authority for what exists.
- The ERPNext reference set named by issue #34 (`docs/reference/*`, `reference/erpnext/*`,
  `tools/fetch-erpnext-reference.mjs`). Those files are **not on `main`** today; they exist in
  commit `efa8f4e` ("docs: prepare Codex planning for Terranex-native engine extraction").
  Everything read from them below is quoted from that commit, not from `main`.
- `docs/OPEN_BUSINESS_DECISIONS.md` for the decision gate that blocks investor economics.

## 0. One premise that has to be settled first

The reference set assumes a **local-first, IndexedDB, no-Supabase** Terranex ("Do not add
Supabase"; "Stage 1: document binaries in IndexedDB"). The application on `main` today is a
Next.js server app on **Supabase Postgres**: 152 migrations, 180 tables, 196 views, 228
functions, RLS on the member surface, and document uploads going to Supabase Storage.

So the extraction plan below is written against the code that exists. Every ERPNext engine is
mapped onto Postgres tables, SQL functions and server actions, not onto IndexedDB stores. Where
the reference set says "local-first", read "server-side, RLS-scoped, migration-backed".

That conflict is a product decision (see §10), not something this plan can decide alone.

## 1. Current repository inventory (from actual code)

| Area | What is there |
|---|---|
| Runtime | Next.js app router, TypeScript, server actions, Supabase Postgres via `@supabase/*` |
| Schema | 152 files in `supabase/migrations`; 180 tables, 196 views, 228 functions in `public` |
| Security | RLS on member-facing tables; `security_invoker` read models; gates `supabase/checks/anon_surface.sql` and `supabase/checks/member_dependency_surface.sql` |
| Routes | ~62 routes (`docs/design/ROUTE_REVIEW.md`), 20 feature folders under `src/features` |
| Tests | 100 Vitest files (~1,700 tests), 96 SQL test files replayed by `scripts/db-test.sh` |
| Documents | `src/features/documents` uploads to Supabase Storage; invoices and booking print routes exist |
| Money | obligations (5 tables), `project_payments`, `payment_allocations`, journal (2 tables) plus a ledger view, close and controls routes |
| Inventory | livestock inventory/stock ledger (51 stock-related tables), procurement (8 tables) |
| Assets / budget | assets (4 tables), budget (4 tables) |
| Reconciliation | `bank_statement_imports`, `bank_statement_lines`, `bank_statement_reconciliation_allocations`, plus the owner bank-import route |
| Sectors | livestock (animals, cohorts, bookings, slaughter, batch money, head cycle), agriculture, real estate, procurement, portfolios, funding, governance, owner insights |

## 2. Existing capability matrix

Engine portfolio order follows the ERPNext inventory summary. "Exists" means real tables,
functions and a route — not a label.

| # | Engine | State on `main` | Evidence |
|---:|---|---|---|
| 1 | Document proof and file packages | **Partial** | `documents` tables + Storage upload + invoice/booking print; no ZIP export, no restore validation |
| 2 | Obligations, settlements, allocations, aging | **Mostly there** | 5 obligation tables, `payment_allocations`, aging view, payments functions; no controlled reversal contract |
| 3 | Shared masters and configuration | **Partial** | parties, items via inventory, organizations/roles; no accounting-period master |
| 4 | Internal posting and ledger projection | **Partial** | journal tables + ledger view; posting is sector-shaped, not a single posting engine |
| 5 | Reports, exports, bilingual print | **Partial** | per-screen tables/charts and print routes; no export engine, no report catalogue |
| 6 | Inventory, stock ledger, valuation | **Partial** | livestock stock ledger and quantity events; no general item valuation policy |
| 7 | Procurement | **Partial** | 8 tables + route; no purchase-invoice three-way match |
| 8 | Sales and collections | **Partial** | livestock bookings and delivery; no general sales order → invoice → collection flow |
| 9 | Asset lifecycle | **Partial** | 4 asset tables; no movement/value-adjustment/maintenance history |
| 10 | Projects, tasks, budgets, approvals | **Partial** | projects, budget, governance, controls; no task model |
| 11 | Contracts, schedules, renewals | **Missing** | no contract tables or functions |
| 12 | Maintenance, inspection, quality | **Missing** | no inspection or non-conformance model |
| 13 | Bank and cash reconciliation | **Partial** | bank statement import + reconciliation allocations exist; no matching rule set |
| 14 | Operational-event bridge | **Sector-specific only** | livestock quantity events exist; no cross-sector event contract |
| 15 | Staged imports and integrity repair | **Partial** | bank import only; no preview/validation framework |

## 3. Missing engine matrix

Only the gaps that block a stated engine outcome:

| Gap | Why it blocks | Smallest native answer |
|---|---|---|
| Controlled reversal | Posted money can currently be corrected by new entries but there is no single reversal contract; the audit trail depends on each sector's own rules | `reversal_of` on journal/payment rows + a function that refuses edits to posted rows |
| Accounting periods | Nothing prevents posting into a closed month except the cohort/close guards | period table + `assert_open_period(date)` called by posting functions |
| Valuation policy | Stock value is computed per sector | one explicit policy per project (FIFO or weighted average) recorded on the project |
| Export/report catalogue | Every screen prints itself | a small server-side export module (CSV/PDF) with one contract per report |
| Contract scheduler | Recurring obligations have no home | minimal contracts table + schedule generator writing obligations |
| Quality/inspection | Non-conformance cannot be recorded | inspection record attached to a stock or procurement line |
| Staged import framework | Only bank statements import | one import job table with per-row validation status |

## 4. Proposed Terranex-native boundaries

Each engine becomes one TypeScript module with a narrow contract; SQL stays the enforcement
layer, not the business API.

- `src/features/<area>/schema.ts` — zod contracts for inputs and row shapes.
- `src/features/<area>/queries.ts` — read models only, no writes.
- `src/features/<area>/actions.ts` — server actions; every write is idempotent and guarded.
- `supabase/migrations/*` — tables, functions, RLS, gates. A new engine adds tables and
  functions; it never edits an applied migration.
- Business rules live in SQL functions when they must hold under concurrency (money, stock,
  allocation) and in TypeScript when they are presentation or orchestration.

Explicit non-boundaries: no Frappe/ERPNext dependency, no Python in `src/`, no copied ERPNext
files, no second storage engine.

## 5. ERPNext reading map by stage

Read from `.reference-cache/erpnext/` (built by `tools/fetch-erpnext-reference.mjs`, pinned to
`e1f6bb70bc2ddffc923ac6430b79d2ecea422a7a`), only the files a stage needs.

| Stage | Read first | Question to answer from the reference |
|---|---|---|
| 1 Reversal + periods | accounts controller, journal entry, period closing voucher | what must be refused on a posted or closed document |
| 2 Settlement allocation | payment entry, payment reconciliation, receivables report | allocation order, partial settlement, unallocated remainder |
| 3 Masters | item, bank account, accounting period | which masters are genuinely shared vs sector-local |
| 4 Posting | general ledger, journal entry | the minimum posting contract a report can trust |
| 5 Reports/exports | report definitions, print formats | which fields a bilingual print must carry |
| 6 Inventory/valuation | stock ledger entry, valuation methods, stock reconciliation | FIFO vs weighted average consequences |
| 7 Procurement | purchase order, purchase receipt, purchase invoice | the three-way match rules |
| 8 Sales/collections | sales invoice, payment schedule, delivery note | order → delivery → invoice → collection states |
| 9 Assets | asset, asset movement, depreciation | movement history and value adjustment |
| 10 Projects/budgets | project, budget, task | budget enforcement point |
| 11 Contracts | subscription, payment schedule | schedule generation and renewal |
| 12 Quality | quality inspection | pass/fail and non-conformance |
| 13 Reconciliation | bank transaction, bank reconciliation tool | matching and clearing rules |
| 14 Event bridge | work order, stock entry | event → stock effect → money effect |

## 6. Storage and migration impact notes

- Every engine stage adds tables at the **end** of the migration chain, idempotent and guarded
  (`to_regclass` / `to_regprocedure`), like the livestock read-model migrations.
- Applied migrations are never edited. A correction is a new migration.
- Read models are views with `security_invoker=on`, granted to `authenticated`, default-deny for
  `anon`; a new view repeats that pattern and the gates prove it.
- Money columns stay integer minor units plus a currency; no floats.
- Reversal adds columns and a refusal rule; it does not rewrite posted rows.
- Periods add a table plus a guard function; existing rows are backfilled as an open period.
- Nothing in this plan needs a Supabase plan change or a destructive migration.

## 7. Business-rule test matrix

| Rule | Where it is proven |
|---|---|
| A posted entry cannot be edited, only reversed | SQL test: attempt update, expect refusal; new reversal row links the original |
| A closed period refuses new postings | SQL test per period state |
| One payment settles several obligations; one obligation takes several payments | SQL test on allocations, with the remainder asserted |
| Allocation never exceeds the obligation | SQL test at the boundary |
| Valuation policy is explicit per project | SQL test for both policies on the same fixture |
| Reversal preserves history | row-count and link assertions |
| Member reads never fail with "permission denied" | `supabase/tests/99i_member_read_paths.sql` (added) + `member_dependency_surface.sql` |
| Every new table is RLS-scoped and default-deny for anon | `anon_surface.sql` gate |
| Import rows are validated per row before commit | SQL test on the import job table |

## 8. Ordered PR sequence (one narrow stage per PR)

1. **Stage 1a** — controlled reversal contract: `reversal_of` on money rows, refusal rule on
   posted rows, reversal function, tests.
2. **Stage 1b** — accounting periods: period table, guard function wired into posting functions,
   tests.
3. **Stage 2** — settlement allocation depth: allocation ordering and unallocated remainder,
   aging statement per party.
4. **Stage 3** — shared masters: accounting period master UI, item master consolidation.
5. **Stage 4** — posting contract: one posting function per document kind, ledger projection
   proven by a report.
6. **Stage 5** — export/report catalogue: CSV + bilingual PDF export module with one contract.
7. **Stage 6** — inventory valuation policy per project.
8. **Stage 7** — procurement three-way match.
9. **Stage 8** — sales/collection flow generalisation.
10. **Stage 9** — asset movement and value adjustment history.
11. **Stage 10** — project tasks and budget enforcement point.
12. **Stage 11** — minimal contract scheduler.
13. **Stage 12** — inspection and non-conformance.
14. **Stage 13** — bank reconciliation matching rules.
15. **Stage 14** — cross-sector operational-event bridge.
16. **Stage 15** — staged import framework.

Each stage: one migration set, one feature module, SQL tests, Vitest tests, gates green,
`ROUTE_REVIEW.md` refreshed when a route changes.

## 9. Explicit deferrals and exclusions

- No full ERP UI, no chart-of-accounts editor, no multi-company consolidation.
- No manufacturing/BOM, subcontracting, POS, loyalty, portal, EDI, telephony.
- No regional tax module until a jurisdiction is chosen (seam only).
- No ERPNext runtime dependency, no Frappe app, no Python in `src/`.
- No change to the investor-economics surface: `npm run r15:admission` stays BLOCKED until
  BD-001…BD-012 are resolved by the owner (issue #155).
- No Supabase plan change, no destructive migration, no production data writes from a stage PR.

## 10. Blockers and product decisions requiring review

1. **Storage premise**: the reference set says IndexedDB and "do not add Supabase"; the app is
   Supabase Postgres today. Confirm the plan targets the current server architecture (this plan
   assumes yes).
2. **Missing reference set**: `docs/reference/*`, `reference/erpnext/*` and
   `tools/fetch-erpnext-reference.mjs` are not on `main` (they exist at `efa8f4e`). Restore them,
   or keep the plan citing that commit?
3. **Valuation policy**: FIFO or weighted average as the project default?
4. **Periods**: calendar month or farm cycle for livestock projects?
5. **Contracts**: needed before a client asks, or deferrable?
6. **Investor economics**: nothing in stages 1–15 touches it; R15 still needs BD-001…BD-012.

## 11. Recommended first implementation branch and acceptance criteria

Branch: `feat/engine-reversal-contract`.

Acceptance criteria:

- one new migration adding `reversal_of` (nullable FK to the same table) to the money rows that
  can be reversed, idempotent and guarded;
- a `reverse_*` function per document kind that inserts the mirror row and refuses when the
  original is already reversed or the period is closed;
- an update/delete refusal rule on posted rows, proven by SQL tests;
- Vitest coverage for the server action contract;
- `anon_surface`, `member_dependency_surface`, `99i_member_read_paths` still green;
- no UI change required to ship it, one small "reverse" action on the existing money screen.
