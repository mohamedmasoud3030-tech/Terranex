#!/usr/bin/env bash
set -euo pipefail

# GF-031 / the booking promise is the same number whatever order the slaughters
# land in.
#
# Two identical projects hold the same booking and the same two heads. One
# project slaughters the 40 kg head then the 60 kg head; the other slaughters the
# 60 kg head then the 40 kg head. The promised weight (target_weight_kg) must be
# the portion fraction of the nominal head weight in both, must already be that
# number after the first head, and must not move when the second head lands.
#
# A quarter of a 100 kg nominal head is 25 kg, a half is 50 kg, a whole is 100 kg.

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
fail() { echo "ERROR: $*" >&2; exit 1; }

ORG='10000000-0000-4000-8000-000000000001'
ACTOR='00000000-0000-4000-8000-000000000001'
AUTH="set request.jwt.claim.sub='$ACTOR'; set role authenticated;"

psql_sql "insert into auth.users(id) values ('$ACTOR') on conflict do nothing;
insert into public.organizations(id,name) values ('$ORG','ألف') on conflict do nothing;
insert into public.memberships(organization_id,user_id,role)
  select '$ORG','$ACTOR','OWNER'
   where not exists (select 1 from public.memberships where organization_id='$ORG' and user_id='$ACTOR');" >/dev/null

# A project with a stated nominal head weight, a herd, a site, and nothing else.
provision_project() {
  local reference="$1" nominal="$2" project herd site
  project="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='$reference' limit 1")"
  if [[ -z "$project" ]]; then
    psql_sql "$AUTH select public.create_investment_project('$ORG','مشروع $reference','$reference','nominal share fixture','LIVESTOCK');" >/dev/null
    project="$(psql_value "select id from public.investment_projects where organization_id='$ORG' and internal_reference='$reference' limit 1")"
    psql_sql "$AUTH select public.create_livestock_profile('$ORG','$project','nominal share fixture','$reference-profile');" >/dev/null
    psql_sql "$AUTH select public.create_livestock_herd('$ORG','$project','قطيع $reference','HERD-$reference','CATTLE','MEAT','بلدي','$reference-herd');" >/dev/null
    psql_sql "$AUTH select public.create_livestock_site('$ORG','$project','موقع $reference','SITE-$reference','FARM','الجيزة',null,'$reference-site');" >/dev/null
  fi
  [[ -n "$project" ]] || fail "could not provision project $reference"
  if [[ -n "$nominal" ]]; then
    psql_sql "$AUTH select public.set_livestock_project_nominal_head_weight('$ORG','$project',$nominal,'$reference-nominal');" >/dev/null
  fi
  printf '%s' "$project"
}

provision_cohort() {
  local project="$1" reference="$2" animal="$3" herd site cohort
  herd="$(psql_value "select id from public.livestock_herds where organization_id='$ORG' and project_id='$project' and internal_reference='HERD-$4' limit 1")"
  site="$(psql_value "select id from public.livestock_sites where organization_id='$ORG' and project_id='$project' and internal_reference='SITE-$4' limit 1")"
  cohort="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$project' and cohort_reference='$reference' limit 1")"
  if [[ -z "$cohort" ]]; then
    psql_sql "$AUTH select public.create_livestock_cohort('$ORG','$project','$herd','$site','$reference','PURCHASED',date '2026-08-01',1,'MIXED',null,null,null,null,null,null,'$reference-cohort');" >/dev/null
    cohort="$(psql_value "select id from public.livestock_cohorts where organization_id='$ORG' and project_id='$project' and cohort_reference='$reference' limit 1")"
    psql_sql "$AUTH select public.transition_livestock_cohort('$ORG','$project','$cohort','PLANNED','ACTIVE','تفعيل','دليل التفعيل','$reference-activate');" >/dev/null
    psql_sql "$AUTH select public.register_livestock_animal('$ORG','$project','$cohort','$animal','MALE',date '2026-08-01',30,null,'$reference-animal');" >/dev/null
  fi
  [[ -n "$cohort" ]] || fail "could not provision cohort $reference"
  printf '%s' "$cohort"
}

book() {
  local project="$1" customer="$2" portion="$3" key="$4" id
  id="$(psql_value "select id from public.livestock_slaughter_bookings where organization_id='$ORG' and project_id='$project' and idempotency_key='$key' limit 1")"
  if [[ -z "$id" ]]; then
    psql_sql "$AUTH select public.create_livestock_slaughter_booking('$ORG','$project','$customer','$portion',date '2026-12-01','PER_PORTION',400000,40000,null,'$key');" >/dev/null
    id="$(psql_value "select id from public.livestock_slaughter_bookings where organization_id='$ORG' and project_id='$project' and idempotency_key='$key' limit 1")"
  fi
  [[ -n "$id" ]] || fail "could not create the booking $key"
  printf '%s' "$id"
}

slaughter() {
  local project="$1" cohort="$2" weight="$3" animal="$4" key="$5"
  psql_sql "$AUTH select public.record_livestock_slaughter('$ORG','$project','$cohort',1,now(),$weight,'CARCASS',array['$animal'],null,'$key');" >/dev/null
}

target_of() { psql_value "select target_weight_kg from public.livestock_slaughter_bookings where id='$1'"; }
allocated_of() { psql_value "select allocated_weight_kg from public.livestock_slaughter_bookings where id='$1'"; }
status_of() { psql_value "select status from public.livestock_slaughter_bookings where id='$1'"; }

# ---------------------------------------------------------------------------
# Scenario A — the 40 kg head lands first, then the 60 kg head.
# ---------------------------------------------------------------------------
PA="$(provision_project 'GF031-ORDER-A' 100)"
CA1="$(provision_cohort "$PA" 'GF031-A-1' 'OA-1' 'GF031-ORDER-A')"
CA2="$(provision_cohort "$PA" 'GF031-A-2' 'OA-2' 'GF031-ORDER-A')"
BA="$(book "$PA" 'عميل ترتيب أ' WHOLE 'gf031-book-a')"
[[ "$(target_of "$BA")" == '100.000' ]] || fail "the whole booking was promised $(target_of "$BA") kg instead of the 100 kg nominal share."
slaughter "$PA" "$CA1" 40 OA-1 gf031-a-slaughter-40
[[ "$(target_of "$BA")" == '100.000' ]] || fail "the promise moved to $(target_of "$BA") kg after the 40 kg head."
[[ "$(allocated_of "$BA")" == '40.000' ]] || fail "the 40 kg head gave $(allocated_of "$BA") kg instead of 40."
[[ "$(status_of "$BA")" == 'PARTIAL' ]] || fail "the booking is $(status_of "$BA") after half of its share instead of PARTIAL."
slaughter "$PA" "$CA2" 60 OA-2 gf031-a-slaughter-60
[[ "$(target_of "$BA")" == '100.000' ]] || fail "the promise moved to $(target_of "$BA") kg after the 60 kg head."
[[ "$(allocated_of "$BA")" == '100.000' ]] || fail "the booking holds $(allocated_of "$BA") kg instead of its promised 100."
[[ "$(status_of "$BA")" == 'ALLOCATED' ]] || fail "the booking is $(status_of "$BA") instead of ALLOCATED."

# ---------------------------------------------------------------------------
# Scenario B — the same heads, the other way round.
# ---------------------------------------------------------------------------
PB="$(provision_project 'GF031-ORDER-B' 100)"
CB1="$(provision_cohort "$PB" 'GF031-B-1' 'OB-1' 'GF031-ORDER-B')"
CB2="$(provision_cohort "$PB" 'GF031-B-2' 'OB-2' 'GF031-ORDER-B')"
BB="$(book "$PB" 'عميل ترتيب ب' WHOLE 'gf031-book-b')"
[[ "$(target_of "$BB")" == '100.000' ]] || fail "the second whole booking was promised $(target_of "$BB") kg instead of 100."
slaughter "$PB" "$CB1" 60 OB-1 gf031-b-slaughter-60
[[ "$(target_of "$BB")" == '100.000' ]] || fail "the promise followed the 60 kg head first and became $(target_of "$BB") kg."
[[ "$(allocated_of "$BB")" == '60.000' ]] || fail "the 60 kg head gave $(allocated_of "$BB") kg instead of 60."
[[ "$(status_of "$BB")" == 'PARTIAL' ]] || fail "the booking is $(status_of "$BB") after part of its share instead of PARTIAL."
slaughter "$PB" "$CB2" 40 OB-2 gf031-b-slaughter-40
[[ "$(target_of "$BB")" == '100.000' ]] || fail "the promise moved to $(target_of "$BB") kg after the second head."
[[ "$(allocated_of "$BB")" == '100.000' ]] || fail "the booking holds $(allocated_of "$BB") kg instead of its promised 100."
[[ "$(status_of "$BB")" == 'ALLOCATED' ]] || fail "the booking is $(status_of "$BB") instead of ALLOCATED."

[[ "$(target_of "$BA")" == "$(target_of "$BB")" ]] || fail 'the same booking was promised two different weights depending on the order of the slaughters.'

# ---------------------------------------------------------------------------
# Scenario C — a quarter of a nominal head is a quarter of the promise, not a
# quarter of whichever head landed first.
# ---------------------------------------------------------------------------
PC="$(provision_project 'GF031-ORDER-C' 100)"
CC1="$(provision_cohort "$PC" 'GF031-C-1' 'OC-1' 'GF031-ORDER-C')"
BC="$(book "$PC" 'عميل ربع ترتيب' QUARTER 'gf031-book-c')"
[[ "$(target_of "$BC")" == '25.000' ]] || fail "the quarter booking was promised $(target_of "$BC") kg instead of 25."
slaughter "$PC" "$CC1" 60 OC-1 gf031-c-slaughter-60
[[ "$(target_of "$BC")" == '25.000' ]] || fail "the quarter promise moved to $(target_of "$BC") kg after a 60 kg head."
[[ "$(allocated_of "$BC")" == '25.000' ]] || fail "the quarter booking holds $(allocated_of "$BC") kg instead of 25."
[[ "$(status_of "$BC")" == 'ALLOCATED' ]] || fail "the quarter booking is $(status_of "$BC") instead of ALLOCATED."

# ---------------------------------------------------------------------------
# Scenario D — a project with no nominal weight and no slaughter yet has no
# promise to make: the booking is created without one and gets it from the
# first head, once.
# ---------------------------------------------------------------------------
PD="$(provision_project 'GF031-ORDER-D' '')"
CD1="$(provision_cohort "$PD" 'GF031-D-1' 'OD-1' 'GF031-ORDER-D')"
BD="$(book "$PD" 'عميل بدون وزن اسمي' HALF 'gf031-book-d')"
[[ -z "$(target_of "$BD")" ]] || fail "a booking in a project with no nominal weight was promised $(target_of "$BD") kg out of nothing."
slaughter "$PD" "$CD1" 80 OD-1 gf031-d-slaughter-80
[[ "$(target_of "$BD")" == '40.000' ]] || fail "the bootstrap promise is $(target_of "$BD") kg instead of half of the 80 kg head."
slaughter "$PD" "$CD1" 80 OD-1 gf031-d-slaughter-80-replay 2>/dev/null || true
[[ "$(target_of "$BD")" == '40.000' ]] || fail "the bootstrap promise moved to $(target_of "$BD") kg."

# ---------------------------------------------------------------------------
# The promise never exceeds one head's share, and no booking is handed more meat
# than it was promised.
# ---------------------------------------------------------------------------
OVER="$(psql_value "select count(*) from public.livestock_slaughter_bookings where organization_id='$ORG' and project_id in ('$PA','$PB','$PC','$PD') and coalesce(allocated_weight_kg,0) > coalesce(target_weight_kg,0) + 0.001")"
[[ "$OVER" == '0' ]] || fail "$OVER bookings were handed more meat than their promise."

echo 'GF-031 nominal share PASS: a booking is promised the portion fraction of the nominal head weight, the same promise whichever slaughter lands first, and the promise never moves afterwards.'
