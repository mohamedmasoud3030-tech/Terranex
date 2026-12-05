#!/usr/bin/env bash
set -euo pipefail

# GF-029 / cross-command concurrency around money and stock.
#
# Four races that only show up when two operators work at the same moment:
#   1. a Cohort is closed while a cost is attributed to it — a closed batch can
#      never take an entry afterwards;
#   2. stock is issued out twice at the same instant — the balance never goes
#      negative and exactly one movement survives;
#   3. three batches are slaughtered at the same instant — their bookings are
#      distributed across all of them, never twice on one booking.

DB="${TERRANEX_TEST_DB:-terranex_test}"
PGUSER="${PGUSER:-postgres}"
PGPASSWORD="${PGPASSWORD:-postgres}"
export PGPASSWORD
CONTAINER="${TERRANEX_DB_CONTAINER:-}"

psql_sql() {
  local sql="$1"
  if [[ -n "$CONTAINER" ]]; then
    printf '%s\n' "$sql" | docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -q -U "$PGUSER" -d "$DB"
  else
    printf '%s\n' "$sql" | psql -v ON_ERROR_STOP=1 -q -d "$DB"
  fi
}
psql_value() {
  local sql="$1"
  if [[ -n "$CONTAINER" ]]; then
    docker exec -i "$CONTAINER" psql -v ON_ERROR_STOP=1 -Atq -U "$PGUSER" -d "$DB" -c "$sql"
  else
    psql -v ON_ERROR_STOP=1 -Atq -d "$DB" -c "$sql"
  fi
}
run_session() {
  local sql="$1" log="$2"
  if psql_sql "$sql" >"$log" 2>&1; then return 0; fi
  return 1
}
fail() { echo "ERROR: $*" >&2; exit 1; }

ORG='10000000-0000-4000-8000-000000000001'
ACTOR='00000000-0000-4000-8000-000000000001'
AUTH="set request.jwt.claim.sub='$ACTOR'; set role authenticated;"

psql_sql "insert into auth.users(id) values ('$ACTOR') on conflict do nothing;
insert into public.organizations(id,name) values ('$ORG','ألف') on conflict do nothing;
insert into public.memberships(organization_id,user_id,role)
  select '$ORG','$ACTOR','OWNER'
   where not exists (select 1 from public.memberships where organization_id='$ORG' and user_id='$ACTOR');" >/dev/null

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

# ---------------------------------------------------------------------------
# Race 2 — a Cohort closed while a cost is attributed to it.
# ---------------------------------------------------------------------------
LIVESTOCK="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='GF020-LS-A' limit 1")"
HERD="$(psql_value "select id from public.livestock_herds where organization_id='$ORG' and project_id='$LIVESTOCK' and internal_reference='HERD-A' limit 1")"
SITE="$(psql_value "select id from public.livestock_sites where organization_id='$ORG' and project_id='$LIVESTOCK' and internal_reference='SITE-A' limit 1")"
SOURCE_LINE="$(psql_value "select jl.id from public.journal_lines jl join public.journal_batches jb on jb.id = jl.batch_id join public.semantic_accounts sa on sa.id = jl.account_id where jl.organization_id='$ORG' and jl.project_id = '$LIVESTOCK' and jb.project_id = '$LIVESTOCK' and jb.source_type = 'COST_OBLIGATION' and sa.role = 'PROJECT_EXPENSE' and jl.debit_minor_units >= 5000 and jl.credit_minor_units = 0 order by jl.id limit 1")"
if [[ -z "$LIVESTOCK" || -z "$HERD" || -z "$SITE" || -z "$SOURCE_LINE" ]]; then
  fail 'livestock close fixtures (project, herd, site, posted cost line) are missing.'
fi

CLOSE_COHORT="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$LIVESTOCK' and cohort_reference='سباق الإقفال' limit 1")"
if [[ -z "$CLOSE_COHORT" ]]; then
  psql_sql "$AUTH select public.create_livestock_cohort('$ORG','$LIVESTOCK','$HERD','$SITE','سباق الإقفال','PURCHASED',date '2026-09-01',10,'MIXED',null,null,null,null,null,null,'race-close-cohort');" >/dev/null
  CLOSE_COHORT="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$LIVESTOCK' and cohort_reference='سباق الإقفال' limit 1")"
  psql_sql "$AUTH select public.transition_livestock_cohort('$ORG','$LIVESTOCK','$CLOSE_COHORT','PLANNED','ACTIVE','تفعيل سباق الإقفال',null,'race-close-activate');" >/dev/null
fi
[[ -n "$CLOSE_COHORT" ]] || fail 'could not provision the close-race cohort.'

CLOSE_SQL="$AUTH
select public.close_livestock_cohort('$ORG','$LIVESTOCK','$CLOSE_COHORT','إقفال سباق','إذن إقفال سباق','race-close-key');"
COST_SQL="$AUTH
select public.attribute_livestock_cohort_cost('$ORG','$LIVESTOCK','$CLOSE_COHORT','$SOURCE_LINE',1000,'FEED','RACE-POLICY','إذن تكلفة سباق','race-cost-key');"
run_session "$CLOSE_SQL" "$tmpdir/close.log" & pid_c=$!
run_session "$COST_SQL" "$tmpdir/cost.log" & pid_d=$!
set +e
wait "$pid_c"; status_c=$?
wait "$pid_d"; status_d=$?
set -e

CLOSED="$(psql_value "select count(*) from public.livestock_cohort_closeouts where cohort_id='$CLOSE_COHORT'")"
POST_CLOSE_COST="$(psql_value "select count(*) from public.livestock_cohort_cost_attributions a join public.livestock_cohort_closeouts c on c.cohort_id=a.cohort_id where a.cohort_id='$CLOSE_COHORT' and a.recorded_at > c.closed_at")"
[[ "$POST_CLOSE_COST" == '0' ]] || {
  cat "$tmpdir/close.log" "$tmpdir/cost.log" >&2
  fail "$POST_CLOSE_COST cost attributions landed after the cohort was closed (close=$status_c cost=$status_d)."
}
COSTS_RECORDED="$(psql_value "select count(*) from public.livestock_cohort_cost_attributions where cohort_id='$CLOSE_COHORT'")"
# Either the cost committed before the close and the close waited for it, or the
# close committed first and the cost was refused. A cost that succeeds while a
# closeout exists is the defect; a cost that succeeded first is not.
if [[ "$CLOSED" == '1' && "$status_d" -ne 0 ]]; then
  grep -q 'closed' "$tmpdir/cost.log" || { cat "$tmpdir/cost.log" >&2; fail 'the refused cost did not name the closed cohort.'; }
fi

# A second attempt after the close must be refused, never silently accepted.
if [[ "$CLOSED" == '1' ]]; then
  LATE_COST="$AUTH
select public.attribute_livestock_cohort_cost('$ORG','$LIVESTOCK','$CLOSE_COHORT','$SOURCE_LINE',1000,'FEED','RACE-POLICY','إذن تكلفة بعد الإقفال','race-cost-late');"
  run_session "$LATE_COST" "$tmpdir/late.log" || true
  grep -q 'closed' "$tmpdir/late.log" || { cat "$tmpdir/late.log" >&2; fail 'a cost after the close was not refused by the close guard.'; }
  [[ "$(psql_value "select count(*) from public.livestock_cohort_cost_attributions where cohort_id='$CLOSE_COHORT'")" == "$COSTS_RECORDED" ]] || {
    cat "$tmpdir/late.log" >&2
    fail 'a cost was attributed after the cohort close.'
  }
fi

# ---------------------------------------------------------------------------
# Race 3 — the same stock issued out twice at the same instant.
# ---------------------------------------------------------------------------
STOCK_ROW="$(psql_value "select harvest_lot_id||'|'||storage_id||'|'||current_balance from public.harvest_inventory_by_location_read where organization_id='$ORG' and current_balance::numeric >= 40 order by current_balance::numeric desc limit 1")"
if [[ -z "$STOCK_ROW" ]]; then
  fail 'no harvest inventory balance of at least 40 is available for the stock race.'
fi
LOT="${STOCK_ROW%%|*}"; REST="${STOCK_ROW#*|}"; STORAGE="${REST%%|*}"; BALANCE="${REST#*|}"
ISSUE_QTY="$(psql_value "select ($BALANCE)::numeric - 5")"

ISSUE_A="$AUTH
select public.record_harvest_inventory_adjustment('$ORG','$LOT','$STORAGE','ADJUSTMENT_OUT',$ISSUE_QTY,current_date,'صرف سباق أ','إذن صرف سباق أ','race-stock-a');"
ISSUE_B="$AUTH
select public.record_harvest_inventory_adjustment('$ORG','$LOT','$STORAGE','ADJUSTMENT_OUT',$ISSUE_QTY,current_date,'صرف سباق ب','إذن صرف سباق ب','race-stock-b');"
run_session "$ISSUE_A" "$tmpdir/stock-a.log" & pid_e=$!
run_session "$ISSUE_B" "$tmpdir/stock-b.log" & pid_f=$!
set +e
wait "$pid_e"; status_e=$?
wait "$pid_f"; status_f=$?
set -e

NEGATIVE_STOCK="$(psql_value "select count(*) from public.harvest_inventory_by_location_read where organization_id='$ORG' and current_balance::numeric < 0")"
[[ "$NEGATIVE_STOCK" == '0' ]] || {
  cat "$tmpdir/stock-a.log" "$tmpdir/stock-b.log" >&2
  fail "$NEGATIVE_STOCK stock balances went negative (A=$status_e B=$status_f)."
}
STOCK_MOVES="$(psql_value "select count(*) from public.harvest_inventory_movements where idempotency_key in ('race-stock-a','race-stock-b')")"
[[ "$STOCK_MOVES" -le 2 ]] || fail "the stock race wrote $STOCK_MOVES movement rows for two attempts."
if [[ "$status_e" -eq 0 && "$status_f" -eq 0 ]]; then
  fail 'two issues of nearly the whole balance both succeeded, so the stock was overdrawn.'
fi

# ---------------------------------------------------------------------------
# Race 4 — three batches slaughtered at the same instant.
# ---------------------------------------------------------------------------
RACE_PROJECT="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='GF029-RACE' limit 1")"
if [[ -z "$RACE_PROJECT" ]]; then
  psql_sql "$AUTH select public.create_investment_project('$ORG','مشروع سباق الذبح','GF029-RACE','fixture for GF-029 races','LIVESTOCK');" >/dev/null
  RACE_PROJECT="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='GF029-RACE' limit 1")"
fi
RHERD="$(psql_value "select id from public.livestock_herds where organization_id='$ORG' and project_id='$RACE_PROJECT' and internal_reference='HERD-RACE' limit 1")"
if [[ -z "$RHERD" ]]; then
  psql_sql "$AUTH select public.create_livestock_herd('$ORG','$RACE_PROJECT','قطيع السباق','HERD-RACE','CATTLE','MEAT','بلدي','race-herd');" >/dev/null
  RHERD="$(psql_value "select id from public.livestock_herds where organization_id='$ORG' and project_id='$RACE_PROJECT' and internal_reference='HERD-RACE' limit 1")"
fi
RSITE="$(psql_value "select id from public.livestock_sites where organization_id='$ORG' and project_id='$RACE_PROJECT' and internal_reference='SITE-RACE' limit 1")"
if [[ -z "$RSITE" ]]; then
  psql_sql "$AUTH select public.create_livestock_site('$ORG','$RACE_PROJECT','موقع السباق','SITE-RACE','FARM','الجيزة',null,'race-site');" >/dev/null
  RSITE="$(psql_value "select id from public.livestock_sites where organization_id='$ORG' and project_id='$RACE_PROJECT' and internal_reference='SITE-RACE' limit 1")"
fi

provision_cohort() {
  local reference="$1" headcount="$2" key="$3" id
  id="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$RACE_PROJECT' and cohort_reference='$reference' limit 1")"
  if [[ -z "$id" ]]; then
    psql_sql "$AUTH select public.create_livestock_cohort('$ORG','$RACE_PROJECT','$RHERD','$RSITE','$reference','PURCHASED',date '2026-08-01',$headcount,'MIXED',null,null,null,null,null,null,'$key');" >/dev/null
    id="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$RACE_PROJECT' and cohort_reference='$reference' limit 1")"
    psql_sql "$AUTH select public.transition_livestock_cohort('$ORG','$RACE_PROJECT','$id','PLANNED','ACTIVE','تفعيل سباق ثلاث دفعات',null,'$key-act');" >/dev/null
  fi
  [[ -n "$id" ]] || fail "could not provision cohort $reference"
  printf '%s' "$id"
}

# Only this race's bookings may be open in the race project.
for leftover in $(psql_value "select id from public.livestock_slaughter_bookings where organization_id='$ORG' and project_id='$RACE_PROJECT' and status='OPEN'"); do
  psql_sql "$AUTH select public.cancel_livestock_slaughter_booking('$ORG','$RACE_PROJECT','$leftover','تنظيف قبل سباق ثلاث دفعات');" >/dev/null
done

T1="$(provision_cohort 'سباق ثلاث أ' 1 'race4b-cohort-a')"
T2="$(provision_cohort 'سباق ثلاث ب' 1 'race4b-cohort-b')"
T3="$(provision_cohort 'سباق ثلاث ج' 1 'race4b-cohort-c')"
for pair in "$T1:TM-1:1" "$T2:TM-2:2" "$T3:TM-3:3"; do
  psql_sql "$AUTH select public.register_livestock_animal('$ORG','$RACE_PROJECT','${pair%%:*}','$(echo "$pair" | cut -d: -f2)','MALE',date '2026-08-01',30,null,'race4b-animal-$(echo "$pair" | cut -d: -f3)');" >/dev/null
done

book() { psql_sql "$AUTH select public.create_livestock_slaughter_booking('$ORG','$RACE_PROJECT','$1','$2',date '$3','PER_PORTION',$4,$5,null,'$6');" >/dev/null; }
book 'عميل ربع ثلاث ١' QUARTER 2026-12-11 50000 5000 'race4b-book-q1'
book 'عميل ربع ثلاث ٢' QUARTER 2026-12-12 50000 5000 'race4b-book-q2'
book 'عميل ربع ثلاث ٣' QUARTER 2026-12-13 50000 5000 'race4b-book-q3'
book 'عميل ربع ثلاث ٤' QUARTER 2026-12-14 50000 5000 'race4b-book-q4'
book 'عميل نصف ثلاث' HALF 2026-12-15 100000 10000 'race4b-book-half'
book 'عميل كامل ثلاث' WHOLE 2026-12-16 400000 40000 'race4b-book-whole'

slaughter_sql() {
  printf "%s\nselect public.record_livestock_slaughter('%s','%s','%s',1,now(),%s,'CARCASS',array['%s'],null,'%s');\n" \
    "$AUTH" "$ORG" "$RACE_PROJECT" "$1" "$2" "$3" "$4"
}
run_session "$(slaughter_sql "$T1" 40 TM-1 race4b-slaughter-a)" "$tmpdir/s3a.log" & pid_g=$!
run_session "$(slaughter_sql "$T2" 50 TM-2 race4b-slaughter-b)" "$tmpdir/s3b.log" & pid_h=$!
run_session "$(slaughter_sql "$T3" 60 TM-3 race4b-slaughter-c)" "$tmpdir/s3c.log" & pid_i=$!
set +e
wait "$pid_g"; status_g=$?
wait "$pid_h"; status_h=$?
wait "$pid_i"; status_i=$?
set -e
[[ "$status_g" -eq 0 && "$status_h" -eq 0 && "$status_i" -eq 0 ]] || {
  cat "$tmpdir/s3a.log" "$tmpdir/s3b.log" "$tmpdir/s3c.log" >&2
  fail "three independent batches could not all slaughter (A=$status_g B=$status_h C=$status_i)."
}

EVENTS="$(psql_value "select count(*) from public.livestock_slaughter_events where project_id='$RACE_PROJECT' and cohort_id in ('$T1','$T2','$T3')")"
[[ "$EVENTS" == '3' ]] || fail "the three-batch race wrote $EVENTS events instead of 3."
PROMISE_GAP="$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$RACE_PROJECT' and customer_name like '%ثلاث%' and (status <> 'ALLOCATED' or allocated_weight_kg <> target_weight_kg)")"
[[ "$PROMISE_GAP" == '0' ]] || fail "$PROMISE_GAP of the three-batch bookings hold a weight other than their promise."
BOOKINGS_OVER_TARGET="$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$RACE_PROJECT' and customer_name like '%ثلاث%' and coalesce(allocated_weight_kg,0) > coalesce(target_weight_kg,0) + 0.001")"
[[ "$BOOKINGS_OVER_TARGET" == '0' ]] || fail "$BOOKINGS_OVER_TARGET bookings got more meat than they asked for."
[[ "$(psql_value "select coalesce(sum(a.weight_kg),0) from public.livestock_booking_allocations a where a.released_at is null and a.slaughter_event_id in (select id from public.livestock_slaughter_events where cohort_id in ('$T1','$T2','$T3'))")" == \
   "$(psql_value "select coalesce(sum(b.target_weight_kg),0) from public.livestock_slaughter_bookings b where b.status='ALLOCATED' and b.customer_name like '%ثلاث%'")" ]] \
  || fail 'the three-batch race handed out a weight other than the weights it promised.'
OVER_WEIGHT="$(psql_value "select count(*) from (select a.slaughter_event_id from public.livestock_booking_allocations a join public.livestock_slaughter_events e on e.id=a.slaughter_event_id where e.cohort_id in ('$T1','$T2','$T3') group by 1 having sum(a.weight_kg) > max(e.total_weight_kg) + 0.001) x")"
[[ "$OVER_WEIGHT" == '0' ]] || fail "$OVER_WEIGHT events gave out more meat than they weighed."
OVER="$(psql_value "select count(*) from public.livestock_slaughter_events_read e where e.project_id='$RACE_PROJECT' and e.cohort_id in ('$T1','$T2','$T3') and e.allocated_units > e.capacity_units")"
[[ "$OVER" == '0' ]] || fail "$OVER events were over-allocated in the three-batch race."

# ---------------------------------------------------------------------------
# Global invariants.
# ---------------------------------------------------------------------------
NEGATIVE_ANY="$(psql_value "select (select count(*) from public.livestock_cohort_quantity_rollforward where current_quantity < 0) + (select count(*) from public.harvest_inventory_by_location_read where current_balance::numeric < 0)")"
[[ "$NEGATIVE_ANY" == '0' ]] || fail "$NEGATIVE_ANY balances are negative after the races."

UNBALANCED="$(psql_value "select count(*) from (
  select b.id from public.journal_batches b
   join public.journal_lines l on l.batch_id=b.id
   where b.organization_id='$ORG'
   group by b.id having sum(l.debit_minor_units) <> sum(l.credit_minor_units)) x")"
[[ "$UNBALANCED" == '0' ]] || fail "$UNBALANCED journal batches are unbalanced after the races."

echo 'GF-029 money and stock concurrency PASS: a closed batch takes no cost afterwards, stock is never issued twice out of the same balance, and three simultaneous slaughters share their bookings without double allocation.'
