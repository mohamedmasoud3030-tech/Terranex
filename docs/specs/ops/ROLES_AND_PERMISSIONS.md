# Organization roles and permissions

Four roles, one vocabulary across `memberships` and `organization_invites`:

| Role | May | May not |
| --- | --- | --- |
| `OWNER` | Everything: money, profit, settings, people, owner-only commands | — |
| `MEMBER` | Office work: money and operational reads; owner-only commands stay owner-only | Owner-only commands |
| `FARM_WORKER` | Weight, feed, vaccination/health, births, mortality, movement, site and herd records | Money, profit, invoices, capital, sales, cost attribution |
| `VET` | Vaccination, treatment, observation, due items, withdrawal | Weight, feed, births, money |

`OWNER` is not inviteable: a role invite carries `MEMBER`, `FARM_WORKER` or `VET`.

## Where it is enforced

`supabase/migrations/20261208150000_organization_roles_and_permissions.sql`

1. **Read gate.** Every existing SELECT policy on an organization-scoped table
   keeps its own condition and gains `public.can_view_money(organization_id)`.
   The operational allowlist inside the migration stays readable by every
   active member: farms, sites, herds, cohorts, animals, weights, health, feed,
   quantity events, movements, placements, parties. Everything else — ledgers,
   invoices, costs, capital, distributions, results — is money and returns no
   row to `FARM_WORKER` or `VET`. Deny is the default: a table added later
   without being listed is money.
2. **Write guards.** Triggers on the tables themselves, so every write path is
   covered, present and future:
   - `role_guard_livestock_operation` — owner, member, farm worker.
   - `role_guard_health_record` — the above plus vet.
   - `role_guard_money_write` — owner, member.
   A session with no authenticated user (migration, fixture, service job) is not
   a role and is left alone.
3. **Commands.** `create_organization_role_invite(org, role, note, key)` and
   `set_organization_member_role(org, user, role)` are owner-only, validate the
   role, refuse self-demotion, and write an audit event.

The interface mirrors the same rules (`src/features/roles.ts`): navigation hides
money destinations and money workspace sections from farm roles. That is
presentation, not the defence — a direct URL still returns nothing, because the
database refuses the rows.

## Adding a user

Settings → «المستخدمون والأدوار». The owner picks the role, creates a one-time
invite link, and sends it. The invitee accepts and joins with exactly that role.
The same screen changes an existing member's role.

## Verification

- `npm run db:test` — `supabase/tests/120_organization_roles_and_permissions.sql`
  proves a worker records weight and vaccination but reads no cash account, no
  ledger and no cost obligation; a vet records treatment but cannot record
  weight or create a site; a member keeps money access; role changes are audited.
- `npm test` — `tests/organization-roles.test.ts` proves the interface hides the
  same surfaces for the same roles.
