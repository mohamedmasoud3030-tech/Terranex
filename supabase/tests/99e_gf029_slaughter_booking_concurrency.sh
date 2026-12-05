#!/usr/bin/env bash
set -euo pipefail

# GF-029 / Slaughter and slaughter-booking concurrency.
#
# Real multi-session races prove the three things the slaughter screen can get
# wrong when two operators work at the same time:
#
#   1. one head is never slaughtered twice — not for the same animal number,
#      and not for overlapping animal sets;
#   2. the derived headcount never moves by the wrong amount — two commands on
#      one Cohort cannot both consume it, an identical replay consumes nothing
#      extra, and a future-dated event cannot hide a later overdraw;
#   3. no duplicate row appears — one customer/date/portion slot, one booking,
#      one slaughter event per idempotency key;
#   4. two batches slaughtered at the same moment distribute their bookings
#      first-come-first-served, each booking allocated to exactly one event and
#      never beyond that event's capacity.
#
# Every guard here is a database guard (per-Cohort advisory transaction lock,
# deferred temporal non-negativity backstop, unique open-slot index, animal
# exit primary key), never a disabled UI button.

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

# ---------------------------------------------------------------------------
# Base tenant fixture, so the race suite also runs against a bare replay.
# ---------------------------------------------------------------------------
psql_sql "insert into auth.users(id) values ('$ACTOR') on conflict do nothing;
insert into public.organizations(id,name) values ('$ORG','ألف') on conflict do nothing;
insert into public.memberships(organization_id,user_id,role)
  select '$ORG','$ACTOR','OWNER'
   where not exists (select 1 from public.memberships where organization_id='$ORG' and user_id='$ACTOR');" >/dev/null

# ---------------------------------------------------------------------------
# Isolated project so booking allocation is never shared with another fixture.
# ---------------------------------------------------------------------------
PROJECT="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='GF029-RACE' limit 1")"
if [[ -z "$PROJECT" ]]; then
  psql_sql "$AUTH select public.create_investment_project('$ORG','مشروع سباق الذبح','GF029-RACE','fixture for GF-029 races','LIVESTOCK');" >/dev/null
  PROJECT="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='GF029-RACE' limit 1")"
fi
HERD="$(psql_value "select id from public.livestock_herds where organization_id='$ORG' and project_id='$PROJECT' and internal_reference='HERD-RACE' limit 1")"
if [[ -z "$HERD" ]]; then
  psql_sql "$AUTH select public.create_livestock_herd('$ORG','$PROJECT','قطيع السباق','HERD-RACE','CATTLE','MEAT','بلدي','race-herd');" >/dev/null
  HERD="$(psql_value "select id from public.livestock_herds where organization_id='$ORG' and project_id='$PROJECT' and internal_reference='HERD-RACE' limit 1")"
fi
SITE="$(psql_value "select id from public.livestock_sites where organization_id='$ORG' and project_id='$PROJECT' and internal_reference='SITE-RACE' limit 1")"
if [[ -z "$SITE" ]]; then
  psql_sql "$AUTH select public.create_livestock_site('$ORG','$PROJECT','موقع السباق','SITE-RACE','FARM','الجيزة',null,'race-site');" >/dev/null
  SITE="$(psql_value "select id from public.livestock_sites where organization_id='$ORG' and project_id='$PROJECT' and internal_reference='SITE-RACE' limit 1")"
fi
if [[ -z "$PROJECT" || -z "$HERD" || -z "$SITE" ]]; then
  fail 'GF-029 concurrency prerequisites (project, herd, site) could not be provisioned.'
fi

tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT

provision_cohort() {
  local reference="$1" headcount="$2" key="$3" id
  id="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$PROJECT' and cohort_reference='$reference' limit 1")"
  if [[ -z "$id" ]]; then
    psql_sql "$AUTH select public.create_livestock_cohort('$ORG','$PROJECT','$HERD','$SITE','$reference','PURCHASED',date '2026-08-01',$headcount,'MIXED',null,null,null,null,null,null,'$key');" >/dev/null
    id="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$PROJECT' and cohort_reference='$reference' limit 1")"
    psql_sql "$AUTH select public.transition_livestock_cohort('$ORG','$PROJECT','$id','PLANNED','ACTIVE','تفعيل سباق GF-029',null,'$key-act');" >/dev/null
  fi
  [[ -n "$id" ]] || fail "could not provision cohort $reference"
  printf '%s' "$id"
}
register_animal() {
  psql_sql "$AUTH select public.register_livestock_animal('$ORG','$PROJECT','$1','$2','MALE',date '2026-08-01',30,null,'$3');" >/dev/null
}
quantity_of() {
  psql_value "select current_quantity from public.livestock_cohort_quantity_rollforward where cohort_id='$1'"
}
slaughter_sql() { # cohort heads effective_at weight animals key
  printf "%s\nselect public.record_livestock_slaughter('%s','%s','%s',%s,%s,%s,'CARCASS',%s,null,'%s');\n" \
    "$AUTH" "$ORG" "$PROJECT" "$1" "$2" "$3" "$4" "$5" "$6"
}
book_sql() { # customer portion booked_on price deposit key
  printf "%s\nselect public.create_livestock_slaughter_booking('%s','%s','%s','%s',date '%s','PER_PORTION',%s,%s,null,'%s');\n" \
    "$AUTH" "$ORG" "$PROJECT" "$1" "$2" "$3" "$4" "$5" "$6"
}

# Leftovers from an earlier standalone run must not join these races.
for leftover in $(psql_value "select id from public.livestock_slaughter_bookings where organization_id='$ORG' and project_id='$PROJECT' and status='OPEN'"); do
  psql_sql "$AUTH select public.cancel_livestock_slaughter_booking('$ORG','$PROJECT','$leftover','تنظيف قبل سباق GF-029');" >/dev/null
done

# ---------------------------------------------------------------------------
# Race 1 — the same head, two sessions at the same moment.
# ---------------------------------------------------------------------------
C1="$(provision_cohort 'سباق الرأس' 4 'race1-cohort')"
register_animal "$C1" 'SH-1' 'race1-animal-1'
register_animal "$C1" 'SH-2' 'race1-animal-2'
register_animal "$C1" 'SH-3' 'race1-animal-3'
register_animal "$C1" 'SH-4' 'race1-animal-4'
[[ "$(quantity_of "$C1")" == '4' ]] || fail "race-1 cohort did not start at 4 heads (got $(quantity_of "$C1"))."

run_session "$(slaughter_sql "$C1" 1 "now()" 25 "array['SH-1']" 'race1-slaughter-a')" "$tmpdir/r1a.log" & pid_a=$!
run_session "$(slaughter_sql "$C1" 1 "now()" 25 "array['SH-1']" 'race1-slaughter-b')" "$tmpdir/r1b.log" & pid_b=$!
set +e
wait "$pid_a"; status_a=$?
wait "$pid_b"; status_b=$?
set -e

if ! { [[ "$status_a" -eq 0 && "$status_b" -ne 0 ]] || [[ "$status_a" -ne 0 && "$status_b" -eq 0 ]]; }; then
  cat "$tmpdir/r1a.log" "$tmpdir/r1b.log" >&2 || true
  fail "the same head was slaughtered by two sessions (A=$status_a B=$status_b)."
fi
R1_LOSER="$tmpdir/r1a.log"; [[ "$status_a" -ne 0 ]] || R1_LOSER="$tmpdir/r1b.log"
grep -q 'slaughter animal already left the farm' "$R1_LOSER" \
  || { cat "$R1_LOSER" >&2; fail 'the losing slaughter did not fail on the animal already having left the farm.'; }
[[ "$(quantity_of "$C1")" == '3' ]] || fail "race 1 left the cohort at $(quantity_of "$C1") heads instead of 3."
[[ "$(psql_value "select count(*) from public.livestock_slaughter_events where cohort_id='$C1'")" == '1' ]] \
  || fail 'race 1 wrote more than one slaughter event.'
[[ "$(psql_value "select count(*) from public.livestock_quantity_events where cohort_id='$C1' and event_type='SLAUGHTER'")" == '1' ]] \
  || fail 'race 1 wrote more than one SLAUGHTER quantity event.'
[[ "$(psql_value "select count(*) from public.livestock_animal_exits x join public.livestock_animals a on a.id=x.animal_id where a.project_id='$PROJECT' and a.identifier_normalized='SH1'")" == '1' ]] \
  || fail 'race 1 did not leave exactly one exit row for the slaughtered head.'

# ---------------------------------------------------------------------------
# Race 1b — overlapping animal sets: SH-2 must not be slaughtered by both.
# ---------------------------------------------------------------------------
C1B="$(provision_cohort 'سباق التشارك' 4 'race1b-cohort')"
register_animal "$C1B" 'OV-1' 'race1b-animal-1'
register_animal "$C1B" 'OV-2' 'race1b-animal-2'
register_animal "$C1B" 'OV-3' 'race1b-animal-3'
register_animal "$C1B" 'OV-4' 'race1b-animal-4'

run_session "$(slaughter_sql "$C1B" 2 "now()" 40 "array['OV-1','OV-2']" 'race1b-slaughter-a')" "$tmpdir/r1ba.log" & pid_c=$!
run_session "$(slaughter_sql "$C1B" 2 "now()" 40 "array['OV-2','OV-3']" 'race1b-slaughter-b')" "$tmpdir/r1bb.log" & pid_d=$!
set +e
wait "$pid_c"; status_c=$?
wait "$pid_d"; status_d=$?
set -e

if ! { [[ "$status_c" -eq 0 && "$status_d" -ne 0 ]] || [[ "$status_c" -ne 0 && "$status_d" -eq 0 ]]; }; then
  cat "$tmpdir/r1ba.log" "$tmpdir/r1bb.log" >&2 || true
  fail "overlapping animal sets both slaughtered (A=$status_c B=$status_d)."
fi
[[ "$(quantity_of "$C1B")" == '2' ]] || fail "race 1b left the cohort at $(quantity_of "$C1B") heads instead of 2."
[[ "$(psql_value "select count(*) from public.livestock_animal_exits x join public.livestock_animals a on a.id=x.animal_id where a.project_id='$PROJECT' and a.identifier_normalized='OV2'")" == '1' ]] \
  || fail 'race 1b left a shared head with more than one exit row.'

# ---------------------------------------------------------------------------
# Race 2 — the same customer, date and portion, two sessions.
# ---------------------------------------------------------------------------
run_session "$(book_sql 'عميل تكرار' QUARTER 2026-12-20 50000 10000 'race2-booking-a')" "$tmpdir/r2a.log" & pid_e=$!
run_session "$(book_sql 'عميل تكرار' QUARTER 2026-12-20 50000 10000 'race2-booking-b')" "$tmpdir/r2b.log" & pid_f=$!
set +e
wait "$pid_e"; status_e=$?
wait "$pid_f"; status_f=$?
set -e

if ! { [[ "$status_e" -eq 0 && "$status_f" -ne 0 ]] || [[ "$status_e" -ne 0 && "$status_f" -eq 0 ]]; }; then
  cat "$tmpdir/r2a.log" "$tmpdir/r2b.log" >&2 || true
  fail "two concurrent identical bookings were both accepted (A=$status_e B=$status_f)."
fi
R2_LOSER="$tmpdir/r2a.log"; [[ "$status_e" -ne 0 ]] || R2_LOSER="$tmpdir/r2b.log"
grep -Eq 'duplicate livestock booking|livestock_slaughter_bookings_unique_open_slot' "$R2_LOSER" \
  || { cat "$R2_LOSER" >&2; fail 'the losing booking did not fail on the open-slot guard.'; }
[[ "$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$PROJECT' and lower(btrim(customer_name))='عميل تكرار' and booked_on=date '2026-12-20' and portion='QUARTER'")" == '1' ]] \
  || fail 'race 2 left more than one booking row for the same customer/date/portion.'

# ---------------------------------------------------------------------------
# Race 2b — the same submission twice (same idempotency key): one row, one id.
# ---------------------------------------------------------------------------
run_session "$(book_sql 'عميل مفتاح' HALF 2026-12-21 70000 5000 'race2b-booking-same')" "$tmpdir/r2c.log" & pid_g=$!
run_session "$(book_sql 'عميل مفتاح' HALF 2026-12-21 70000 5000 'race2b-booking-same')" "$tmpdir/r2d.log" & pid_h=$!
set +e
wait "$pid_g"; status_g=$?
wait "$pid_h"; status_h=$?
set -e
[[ "$status_g" -eq 0 && "$status_h" -eq 0 ]] || { cat "$tmpdir/r2c.log" "$tmpdir/r2d.log" >&2; fail 'an identical booking replay failed instead of returning the first booking.'; }
ID_C="$(grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$tmpdir/r2c.log" | head -1)"
ID_D="$(grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$tmpdir/r2d.log" | head -1)"
[[ -n "$ID_C" && "$ID_C" == "$ID_D" ]] || fail "the booking replay returned two different ids ($ID_C / $ID_D)."
[[ "$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$PROJECT' and lower(btrim(customer_name))='عميل مفتاح' and booked_on=date '2026-12-21' and portion='HALF'")" == '1' ]] \
  || fail 'the booking replay created more than one row.'

# ---------------------------------------------------------------------------
# Race 3 — two batches slaughtered at the same moment, bookings distributed.
# ---------------------------------------------------------------------------
for leftover in $(psql_value "select id from public.livestock_slaughter_bookings where organization_id='$ORG' and project_id='$PROJECT' and status='OPEN'"); do
  psql_sql "$AUTH select public.cancel_livestock_slaughter_booking('$ORG','$PROJECT','$leftover','تنظيف قبل سباق الدفعتين');" >/dev/null
done
C3A="$(provision_cohort 'سباق دفعة أ' 1 'race3-cohort-a')"
C3B="$(provision_cohort 'سباق دفعة ب' 1 'race3-cohort-b')"
register_animal "$C3A" 'BT-1' 'race3-animal-1'
register_animal "$C3B" 'BT-2' 'race3-animal-2'

# 2 + 1 + 1 + 1 + 1 = 6 units; each event carries 4 units, so both must allocate.
psql_sql "$AUTH $(book_sql 'عميل نصف' HALF 2026-12-01 100000 10000 'race3-book-half')" >/dev/null
psql_sql "$AUTH $(book_sql 'عميل ربع ١' QUARTER 2026-12-02 50000 5000 'race3-book-q1')" >/dev/null
psql_sql "$AUTH $(book_sql 'عميل ربع ٢' QUARTER 2026-12-03 50000 5000 'race3-book-q2')" >/dev/null
psql_sql "$AUTH $(book_sql 'عميل ربع ٣' QUARTER 2026-12-04 50000 5000 'race3-book-q3')" >/dev/null
psql_sql "$AUTH $(book_sql 'عميل ربع ٤' QUARTER 2026-12-05 50000 5000 'race3-book-q4')" >/dev/null
[[ "$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$PROJECT' and status='OPEN'")" == '5' ]] \
  || fail 'race 3 did not start with five open bookings.'

run_session "$(slaughter_sql "$C3A" 1 "now()" 40 "array['BT-1']" 'race3-slaughter-a')" "$tmpdir/r3a.log" & pid_i=$!
run_session "$(slaughter_sql "$C3B" 1 "now()" 60 "array['BT-2']" 'race3-slaughter-b')" "$tmpdir/r3b.log" & pid_j=$!
set +e
wait "$pid_i"; status_i=$?
wait "$pid_j"; status_j=$?
set -e
[[ "$status_i" -eq 0 && "$status_j" -eq 0 ]] || { cat "$tmpdir/r3a.log" "$tmpdir/r3b.log" >&2; fail "two different batches could not both slaughter (A=$status_i B=$status_j)."; }

[[ "$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$PROJECT' and status='OPEN'")" == '0' ]] \
  || fail 'race 3 left bookings unallocated although the two events had enough capacity.'
[[ "$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$PROJECT' and status='ALLOCATED' and slaughter_event_id is null")" == '0' ]] \
  || fail 'race 3 allocated a booking without a slaughter event.'
[[ "$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$PROJECT' and status='ALLOCATED' and slaughter_event_id not in (select id from public.livestock_slaughter_events where project_id='$PROJECT')")" == '0' ]] \
  || fail 'race 3 allocated a booking to an event outside the project.'
[[ "$(psql_value "select count(*) from public.livestock_slaughter_events where project_id='$PROJECT' and cohort_id in ('$C3A','$C3B')")" == '2' ]] \
  || fail 'race 3 did not write exactly one event per batch.'
[[ "$(psql_value "select count(*) from public.livestock_slaughter_bookings where project_id='$PROJECT' and slaughter_event_id in (select id from public.livestock_slaughter_events where cohort_id in ('$C3A','$C3B')) and allocated_weight_kg <> target_weight_kg")" == '0' ]] \
  || fail 'race 3 left a booking holding a weight other than its promise.'
[[ "$(psql_value "select coalesce(sum(a.weight_kg),0) from public.livestock_booking_allocations a where a.released_at is null and a.slaughter_event_id in (select id from public.livestock_slaughter_events where cohort_id in ('$C3A','$C3B'))")" == \
   "$(psql_value "select coalesce(sum(b.target_weight_kg),0) from public.livestock_slaughter_bookings b where b.status='ALLOCATED' and b.slaughter_event_id in (select id from public.livestock_slaughter_events where cohort_id in ('$C3A','$C3B'))")" ]] \
  || fail 'race 3 handed out a weight other than the weights it promised.'

OVER_CAPACITY="$(psql_value "select count(*) from public.livestock_slaughter_events_read e where e.project_id='$PROJECT' and e.cohort_id in ('$C3A','$C3B') and e.allocated_units > e.capacity_units")"
[[ "$OVER_CAPACITY" == '0' ]] || fail 'race 3 allocated more units than an event carries.'
WEIGHT_OVER="$(psql_value "select count(*) from (
  select e.id, e.total_weight_kg::numeric as w,
         coalesce(sum(a.weight_kg),0) as given
    from public.livestock_slaughter_events e
    left join public.livestock_booking_allocations a on a.slaughter_event_id=e.id and a.released_at is null
   where e.project_id='$PROJECT' and e.cohort_id in ('$C3A','$C3B')
   group by e.id, e.total_weight_kg) x where x.given > x.w + 0.001")"
[[ "$WEIGHT_OVER" == '0' ]] || fail 'race 3 handed out more weight than a slaughter event recorded.'

# ---------------------------------------------------------------------------
# Race 4 — two commands on one Cohort cannot both consume it (4 heads, 3 + 3).
# ---------------------------------------------------------------------------
C4="$(provision_cohort 'سباق الكمية' 4 'race4-cohort')"
register_animal "$C4" 'QT-1' 'race4-animal-1'
register_animal "$C4" 'QT-2' 'race4-animal-2'
register_animal "$C4" 'QT-3' 'race4-animal-3'
register_animal "$C4" 'QT-4' 'race4-animal-4'

run_session "$(slaughter_sql "$C4" 3 "now()" 90 "array['QT-1','QT-2','QT-3']" 'race4-slaughter-a')" "$tmpdir/r4a.log" & pid_k=$!
run_session "$(slaughter_sql "$C4" 3 "now()" 90 "array['QT-2','QT-3','QT-4']" 'race4-slaughter-b')" "$tmpdir/r4b.log" & pid_l=$!
set +e
wait "$pid_k"; status_k=$?
wait "$pid_l"; status_l=$?
set -e
if ! { [[ "$status_k" -eq 0 && "$status_l" -ne 0 ]] || [[ "$status_k" -ne 0 && "$status_l" -eq 0 ]]; }; then
  cat "$tmpdir/r4a.log" "$tmpdir/r4b.log" >&2 || true
  fail "two slaughters over-consumed one cohort (A=$status_k B=$status_l)."
fi
R4_LOSER="$tmpdir/r4a.log"; [[ "$status_k" -ne 0 ]] || R4_LOSER="$tmpdir/r4b.log"
grep -Eq 'exceeds the current derived quantity|as-of quantity cannot go below zero|already left the farm' "$R4_LOSER" \
  || { cat "$R4_LOSER" >&2; fail 'the losing slaughter did not fail on the derived-quantity ceiling.'; }
[[ "$(quantity_of "$C4")" == '1' ]] || fail "race 4 left the cohort at $(quantity_of "$C4") heads instead of 1."
[[ "$(psql_value "select count(*) from public.livestock_slaughter_events where cohort_id='$C4'")" == '1' ]] \
  || fail 'race 4 wrote more than one slaughter event.'

# ---------------------------------------------------------------------------
# Race 5 — the same slaughter submitted twice (same idempotency key).
# ---------------------------------------------------------------------------
C5="$(provision_cohort 'سباق المفتاح' 3 'race5-cohort')"
register_animal "$C5" 'KY-1' 'race5-animal-1'
# An identical replay must carry the identical payload, timestamp included.
REPLAY_AT="'2026-12-05 10:00:00+00'::timestamptz"
run_session "$(slaughter_sql "$C5" 1 "$REPLAY_AT" 20 "array['KY-1']" 'race5-slaughter-same')" "$tmpdir/r5a.log" & pid_m=$!
run_session "$(slaughter_sql "$C5" 1 "$REPLAY_AT" 20 "array['KY-1']" 'race5-slaughter-same')" "$tmpdir/r5b.log" & pid_n=$!
set +e
wait "$pid_m"; status_m=$?
wait "$pid_n"; status_n=$?
set -e
[[ "$status_m" -eq 0 && "$status_n" -eq 0 ]] || { cat "$tmpdir/r5a.log" "$tmpdir/r5b.log" >&2; fail 'an identical slaughter replay failed instead of returning the first event.'; }
EID_M="$(grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$tmpdir/r5a.log" | head -1)"
EID_N="$(grep -oE '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' "$tmpdir/r5b.log" | head -1)"
[[ -n "$EID_M" && "$EID_M" == "$EID_N" ]] || fail "the slaughter replay returned two different events ($EID_M / $EID_N)."
[[ "$(quantity_of "$C5")" == '2' ]] || fail "the slaughter replay consumed an extra head (cohort at $(quantity_of "$C5"))."
[[ "$(psql_value "select count(*) from public.livestock_slaughter_events where cohort_id='$C5'")" == '1' ]] \
  || fail 'the slaughter replay wrote a second event.'

# ---------------------------------------------------------------------------
# Race 6 — a future-dated event committed first must not let an earlier-dated
# command overdraw the same cohort afterwards.
# ---------------------------------------------------------------------------
C6="$(provision_cohort 'سباق التاريخ' 4 'race6-cohort')"
register_animal "$C6" 'DT-1' 'race6-animal-1'
register_animal "$C6" 'DT-2' 'race6-animal-2'
register_animal "$C6" 'DT-3' 'race6-animal-3'
register_animal "$C6" 'DT-4' 'race6-animal-4'
{
  printf '%s\n' "$AUTH" 'begin;'
  slaughter_sql "$C6" 3 "now() + interval '3 seconds'" 90 "array['DT-1','DT-2','DT-3']" 'race6-slaughter-later'
  printf '%s\n' 'select pg_sleep(2);' 'commit;'
} > "$tmpdir/r6a.sql"
{
  printf '%s\n' "$AUTH" 'select pg_sleep(0.5);'
  slaughter_sql "$C6" 3 "now()" 90 "array['DT-2','DT-3','DT-4']" 'race6-slaughter-earlier'
} > "$tmpdir/r6b.sql"
run_session "$(cat "$tmpdir/r6a.sql")" "$tmpdir/r6a.log" & pid_o=$!
run_session "$(cat "$tmpdir/r6b.sql")" "$tmpdir/r6b.log" & pid_p=$!
set +e
wait "$pid_o"; status_o=$?
wait "$pid_p"; status_p=$?
set -e
[[ "$status_o" -eq 0 ]] || { cat "$tmpdir/r6a.log" >&2; fail 'the future-dated slaughter should be the winner of race 6.'; }
[[ "$status_p" -ne 0 ]] || { cat "$tmpdir/r6b.log" >&2; fail 'a backdated slaughter overdrew the cohort after a future-dated event.'; }
grep -Eq 'as-of quantity cannot go below zero|exceeds the current derived quantity' "$tmpdir/r6b.log" \
  || { cat "$tmpdir/r6b.log" >&2; fail 'the backdated slaughter did not fail on the temporal quantity guard.'; }
[[ "$(quantity_of "$C6")" == '4' ]] || fail "race 6 changed the current headcount (got $(quantity_of "$C6"))."
[[ "$(psql_value "select public.livestock_cohort_quantity_as_of('$C6', now() + interval '5 seconds')")" == '1' ]] \
  || fail 'race 6 left an invalid future headcount.'

# ---------------------------------------------------------------------------
# Race 7 — the same owner number registered by two sessions.
# ---------------------------------------------------------------------------
C7="$(provision_cohort 'سباق التسجيل' 2 'race7-cohort')"
REG_A="$AUTH
select public.register_livestock_animal('$ORG','$PROJECT','$C7','RG-1','MALE',date '2026-08-01',30,null,'race7-register-a');"
REG_B="$AUTH
select public.register_livestock_animal('$ORG','$PROJECT','$C7','RG-1','MALE',date '2026-08-01',30,null,'race7-register-b');"
run_session "$REG_A" "$tmpdir/r7a.log" & pid_q=$!
run_session "$REG_B" "$tmpdir/r7b.log" & pid_r=$!
set +e
wait "$pid_q"; status_q=$?
wait "$pid_r"; status_r=$?
set -e
if ! { [[ "$status_q" -eq 0 && "$status_r" -ne 0 ]] || [[ "$status_q" -ne 0 && "$status_r" -eq 0 ]]; }; then
  cat "$tmpdir/r7a.log" "$tmpdir/r7b.log" >&2 || true
  fail "the same owner number was registered twice (A=$status_q B=$status_r)."
fi
R7_LOSER="$tmpdir/r7a.log"; [[ "$status_q" -ne 0 ]] || R7_LOSER="$tmpdir/r7b.log"
grep -q 'already exists' "$R7_LOSER" || { cat "$R7_LOSER" >&2; fail 'the losing registration did not fail on the identifier guard.'; }
[[ "$(psql_value "select count(*) from public.livestock_animals where project_id='$PROJECT' and identifier_normalized='RG1'")" == '1' ]] \
  || fail 'race 7 left more than one animal row for one owner number.'

# ---------------------------------------------------------------------------
# Project-wide invariants after every race.
# ---------------------------------------------------------------------------
NEGATIVE="$(psql_value "select count(*) from public.livestock_cohort_quantity_rollforward r join public.livestock_cohorts c on c.id=r.cohort_id where c.project_id='$PROJECT' and r.current_quantity < 0")"
[[ "$NEGATIVE" == '0' ]] || fail "$NEGATIVE cohorts in the race project hold a negative headcount."

DUPLICATE_SLOT="$(psql_value "select count(*) from (
  select organization_id, project_id, lower(btrim(customer_name)), booked_on, portion
    from public.livestock_slaughter_bookings
   where project_id='$PROJECT' and status <> 'CANCELED'
   group by 1,2,3,4,5 having count(*) > 1) x")"
[[ "$DUPLICATE_SLOT" == '0' ]] || fail "$DUPLICATE_SLOT duplicate open booking slots survived the races."

DOUBLE_ALLOCATED="$(psql_value "select count(*) from (
  select id from public.livestock_slaughter_bookings
   where project_id='$PROJECT' and slaughter_event_id is not null
   group by id having count(distinct slaughter_event_id) > 1) x")"
[[ "$DOUBLE_ALLOCATED" == '0' ]] || fail "$DOUBLE_ALLOCATED bookings point at more than one slaughter event."

HEAD_MISMATCH="$(psql_value "select count(*) from (
  select e.id,
         e.heads::bigint as heads,
         (select count(*) from public.livestock_animal_exits x where x.slaughter_event_id=e.id) as exits
    from public.livestock_slaughter_events e
   where e.project_id='$PROJECT') x where x.heads <> x.exits")"
[[ "$HEAD_MISMATCH" == '0' ]] || fail "$HEAD_MISMATCH slaughter events do not have exactly one animal exit per head."

ORPHAN_QUANTITY="$(psql_value "select count(*) from public.livestock_quantity_events q where q.event_type='SLAUGHTER' and q.cohort_id in (select id from public.livestock_cohorts where project_id='$PROJECT') and not exists (select 1 from public.livestock_slaughter_events e where e.quantity_event_id=q.id)")"
[[ "$ORPHAN_QUANTITY" == '0' ]] || fail "$ORPHAN_QUANTITY SLAUGHTER quantity events have no slaughter event."

echo 'GF-029 slaughter and booking concurrency PASS: one head is slaughtered once, the derived headcount moves exactly once per command, identical replays write nothing, duplicate booking slots are rejected, and two simultaneous batches distribute their bookings without over-allocating.'
