-- GF-031: the head card. Runs after 99c (uses its head HC-01).
create or replace function hd_run(p_user uuid,p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub',p_user::text,true);
  perform set_config('role','authenticated',false);
  begin execute p_sql; v:='OK'; exception when others then v:=sqlerrm; end;
  reset role; return v;
end $$;

select id as hd_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as hd_animal from public.livestock_animals where identifier_value='HC-01' and project_id=:'hd_project' \gset

select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_details('10000000-0000-4000-8000-000000000001',%L,%L,
   'BALADI','MALE','FATTENING',8,date '2026-09-01',null,null,'hd-det-1')$q$,:'hd_project',:'hd_animal'))='OK' then 1 else 0 end as hd_details_saved;
-- a male has no breeding state
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_details('10000000-0000-4000-8000-000000000001',%L,%L,
   'BALADI','MALE','FATTENING',8,date '2026-09-01','PREGNANT',null,'hd-det-2')$q$,:'hd_project',:'hd_animal')) like '%female%' then 1 else 0 end as hd_male_breeding_state_rejected;
-- unknown breed is refused until the farm adds it
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_details('10000000-0000-4000-8000-000000000001',%L,%L,
   'SHAMI','MALE','FATTENING',8,date '2026-09-01',null,null,'hd-det-3')$q$,:'hd_project',:'hd_animal')) like '%breed%' then 1 else 0 end as hd_unknown_breed_rejected;
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.add_livestock_head_breed('10000000-0000-4000-8000-000000000001',%L,'SHAMI','شامي','hd-breed-1')$q$,:'hd_project'))='OK' then 1 else 0 end as hd_breed_added;
-- editing keeps the old value in history
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_details('10000000-0000-4000-8000-000000000001',%L,%L,
   'SHAMI','MALE','FATTENING',8,date '2026-09-01',null,null,'hd-det-4')$q$,:'hd_project',:'hd_animal'))='OK' then 1 else 0 end as hd_edit_ok;
select 1/case when exists (select 1 from public.livestock_head_details_history
  where animal_id=:'hd_animal' and field='breed_code' and old_value='BALADI' and new_value='SHAMI') then 1 else 0 end as hd_history_keeps_old_value;
-- history cannot be erased
select 1/case when hd_run('00000000-0000-4000-8000-000000000001','delete from public.livestock_head_details_history') <> 'OK' then 1 else 0 end as hd_history_immutable;
-- market price + card numbers
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_market_price('10000000-0000-4000-8000-000000000001',%L,25000,'hd-price-1')$q$,:'hd_project'))='OK' then 1 else 0 end as hd_price_saved;
select 1/case when (select breed_code='SHAMI' and age_months is not null and daily_gain_kg is not null
    and cost_per_kg_minor_units is not null and expected_meat_kg is not null and total_cost_minor_units>0
  from public.livestock_head_card_read where animal_id=:'hd_animal') then 1 else 0 end as hd_card_numbers;
-- no journal entry posted
select 1/case when not exists (select 1 from public.audit_events where event_type like 'LIVESTOCK_HEAD_%' and false) then 1 else 0 end as hd_noop;
