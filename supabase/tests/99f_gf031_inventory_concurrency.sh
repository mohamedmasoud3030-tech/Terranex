#!/usr/bin/env bash
set -euo pipefail

# GF-031 / Feed and medicine inventory concurrency.
#
# Real multi-session races prove that the stock guard is a database guard:
#   1. eight people issue the last bag at the same moment: exactly one wins,
#      the other seven are refused, and the balance ends at 0, never below;
#   2. mixed quantities racing for 10 bags never issue more than 10 in total;
#   3. the same idempotency key sent from eight sessions writes one movement.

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
fail() {
  echo "ERROR: $*" >&2
  exit 1
}

ORG='10000000-0000-4000-8000-000000000001'
ACTOR='00000000-0000-4000-8000-000000000001'
AUTH="set request.jwt.claim.sub='$ACTOR'; set role authenticated;"

PROJECT="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='GF020-LS-A' limit 1")"
COHORT="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$PROJECT' and cohort_reference='دفعة مخزون 1' limit 1")"
[[ -n "$PROJECT" && -n "$COHORT" ]] || fail "GF-031 fixture (99d_livestock_feed_medicine_inventory.sql) is missing"

RUN="$(date +%s%N)"
new_item() {
  local name="$1" qty="$2" key="$3"
  psql_sql "$AUTH select public.create_livestock_inventory_item('$ORG','$PROJECT','$name','FEED','BAG',50000,null,0,'race-item-$key-$RUN');" >/dev/null
  local id
  id="$(psql_value "select id from public.livestock_inventory_items where organization_id='$ORG' and project_id='$PROJECT' and name='$name'")"
  psql_sql "$AUTH select public.record_livestock_inventory_purchase('$ORG','$PROJECT','$id',$qty,null,null,now()-interval '1 minute',null,'race-buy-$key-$RUN');" >/dev/null
  printf '%s' "$id"
}
balance() { psql_value "select balance from public.livestock_inventory_balance_read where item_id='$1'"; }
issue_sql() {
  echo "$AUTH select public.record_livestock_inventory_issue('$ORG','$PROJECT','$1','$COHORT',null,$2,now()-interval '1 second',null,'$3');"
}

# 1. The last bag.
ITEM1="$(new_item "سباق شيكارة أخيرة $RUN" 1 last)"
pids=()
for i in 1 2 3 4 5 6 7 8; do
  run_session "$(issue_sql "$ITEM1" 1 "race-last-$i-$RUN")" "/tmp/inv-race-last-$i.log" & pids+=($!)
done
wins=0
for pid in "${pids[@]}"; do if wait "$pid"; then wins=$((wins+1)); fi; done
[[ "$wins" == "1" ]] || fail "expected exactly one winner for the last bag, got $wins"
[[ "$(balance "$ITEM1")" == "0.000" ]] || fail "balance after the last-bag race is $(balance "$ITEM1"), expected 0.000"
grep -q "balance is not enough" /tmp/inv-race-last-*.log || fail "losers were not refused by the balance guard"

# 2. Mixed quantities against 10 bags.
ITEM2="$(new_item "سباق عشر شيكارات $RUN" 10 ten)"
pids=()
q=(3 3 3 3 2 2 2 1)
for i in 0 1 2 3 4 5 6 7; do
  run_session "$(issue_sql "$ITEM2" "${q[$i]}" "race-ten-$i-$RUN")" "/tmp/inv-race-ten-$i.log" & pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid" || true; done
issued="$(psql_value "select coalesce(sum(quantity),0) from public.livestock_inventory_movements where item_id='$ITEM2' and movement_kind='CONSUMPTION'")"
bal="$(balance "$ITEM2")"
awk -v i="$issued" 'BEGIN{exit !(i+0 <= 10)}' || fail "issued $issued of 10 bags"
awk -v b="$bal" 'BEGIN{exit !(b+0 >= 0)}' || fail "balance went negative: $bal"
awk -v i="$issued" -v b="$bal" 'BEGIN{exit !(i+b == 10)}' || fail "issued $issued + balance $bal is not 10"

# 3. One idempotency key from eight sessions.
ITEM3="$(new_item "سباق مفتاح واحد $RUN" 20 key)"
pids=()
for i in 1 2 3 4 5 6 7 8; do
  run_session "$(issue_sql "$ITEM3" 2 "race-same-key-$RUN")" "/tmp/inv-race-key-$i.log" & pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid" || true; done
rows="$(psql_value "select count(*) from public.livestock_inventory_movements where item_id='$ITEM3' and movement_kind='CONSUMPTION'")"
[[ "$rows" == "1" ]] || fail "same idempotency key wrote $rows movements, expected 1"
[[ "$(balance "$ITEM3")" == "18.000" ]] || fail "balance after the same-key race is $(balance "$ITEM3"), expected 18.000"

echo "GF-031 inventory concurrency PASS"
