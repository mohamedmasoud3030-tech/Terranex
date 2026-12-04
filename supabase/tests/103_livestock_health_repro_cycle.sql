-- GF-027 — Livestock health due register and reproduction cycle.
-- Reuses the GF-020 harness and the GF020-LS-A fixture hierarchy created by
-- supabase/tests/58_gf020_livestock_foundation.sql.

select id gf27_project from investment_projects where internal_reference='GF020-LS-A' \gset
select id gf27_site from livestock_sites where project_id=:'gf27_project' and internal_reference='SITE-A' \gset
select id gf27_herd from livestock_herds where project_id=:'gf27_project' and internal_reference='HERD-A' \gset
select id gf27_ag_project from investment_projects where sector='AGRICULTURE' limit 1 \gset

select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.create_livestock_cohort(
  '10000000-0000-4000-8000-000000000001',%L,%L,%L,'دفعة صحة GF027',
  'BORN',current_date-20,20,'MIXED',null,null,null,null,'دليل افتتاحي',null,'gf27-cohort-health')
$q$,:'gf27_project',:'gf27_herd',:'gf27_site')) gf27_cohort \gset
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.transition_livestock_cohort(
  '10000000-0000-4000-8000-000000000001',%L,%L,'PLANNED','ACTIVE',
  'تفعيل دفعة الصحة',null,'gf27-cohort-active')
$q$,:'gf27_project',:'gf27_cohort')) gf27_cohort_active \gset

select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.create_livestock_medicine_product(
  '10000000-0000-4000-8000-000000000001',%L,'GF27-VAC','لقاح اختبار GF027','VACCINE',
  null,3,null,'gf27-vac')
$q$,:'gf27_project')) gf27_vaccine \gset
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.create_livestock_medicine_product(
  '10000000-0000-4000-8000-000000000001',%L,'GF27-MED','علاج اختبار GF027','MEDICINE',
  null,0,null,'gf27-med')
$q$,:'gf27_project')) gf27_medicine \gset

-- The vaccination that will close the booster due item.
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.record_livestock_health_event(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'VACCINATION',null,null,%L,
  1,'DOSE','INJECTION',current_date::timestamptz,'طبيب بيطري','سجل تطعيم',null,'gf27-vaccination')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_vaccine')) gf27_vaccination \gset

-- ---------------------------------------------------------------------------
-- Due register: scheduling, status derivation, product scope and isolation.
-- ---------------------------------------------------------------------------
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'VACCINATION',current_date+14,%L,
  null,'بروتوكول التحصين الدوري',null,'gf27-due-upcoming')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_vaccine')) gf27_due_upcoming \gset
select 1/case when (
 select due_status='UPCOMING' and days_until_due=14 and closure_id is null
 from livestock_health_due_items_read where id=:'gf27_due_upcoming'
) then 1 else 0 end as upcoming_due_status_is_derived;

select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'BOOSTER',current_date-5,%L,
  %L,'إعادة جرعة بعد التطعيم',null,'gf27-due-overdue')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_vaccine',:'gf27_vaccination')) gf27_due_overdue \gset
select 1/case when (
 select due_status='OVERDUE' and days_until_due=-5 and source_health_event_id=:'gf27_vaccination'
 from livestock_health_due_items_read where id=:'gf27_due_overdue'
) then 1 else 0 end as overdue_due_status_is_derived;

select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'DRY_OFF',current_date+30,null,
  null,'قرار تجفيف قبل الولادة',null,'gf27-due-dryoff')
$q$,:'gf27_project',:'gf27_cohort')) gf27_due_dryoff \gset
select 1/case when (
 select due_kind='DRY_OFF' and medicine_product_id is null and due_status='UPCOMING'
 from livestock_health_due_items_read where id=:'gf27_due_dryoff'
) then 1 else 0 end as dry_off_due_without_product;

select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'VACCINATION',current_date+7,%L,
  null,'بروتوكول خاطئ',null,'gf27-due-medicine-as-vaccine')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_medicine')) like '%requires a vaccine product%'
 then 1 else 0 end as vaccination_due_rejects_medicine_product;

select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'DRY_OFF',current_date+7,%L,
  null,'تجفيف بمنتج',null,'gf27-due-dryoff-product')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_vaccine')) like '%livestock_due_item_product_scope%'
 then 1 else 0 end as dry_off_due_rejects_product;

select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'VACCINATION',current_date+7,%L,
  null,'مشروع خاطئ',null,'gf27-due-wrong-sector')
$q$,:'gf27_ag_project',:'gf27_cohort',:'gf27_vaccine')) like '%livestock project not found%'
 then 1 else 0 end as due_register_is_livestock_only;

select 1/case when gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'VACCINATION',current_date+14,%L,
  null,'بروتوكول التحصين الدوري',null,'gf27-due-upcoming')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_vaccine'))=:'gf27_due_upcoming'
 and (select count(*)=1 from livestock_health_due_items where idempotency_key='gf27-due-upcoming')
 then 1 else 0 end as due_schedule_replay_is_idempotent;

select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.schedule_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'VACCINATION',current_date+21,%L,
  null,'بيانات مختلفة',null,'gf27-due-upcoming')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_vaccine')) like '%idempotency key payload mismatch%'
 then 1 else 0 end as due_schedule_payload_mismatch_rejected;

-- ---------------------------------------------------------------------------
-- Due closures: vaccination evidence required, one closure per item.
-- ---------------------------------------------------------------------------
select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.close_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,'COMPLETED',current_date,'طبيب بيطري',
  null,null,null,'gf27-close-without-event')
$q$,:'gf27_project',:'gf27_due_overdue')) like '%requires the vaccination event%'
 then 1 else 0 end as completion_requires_vaccination_event;

select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.close_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,'COMPLETED',current_date,'طبيب بيطري',
  %L,'سجل تطعيم',null,'gf27-close-booster')
$q$,:'gf27_project',:'gf27_due_overdue',:'gf27_vaccination')) gf27_close_booster \gset
select 1/case when (
 select due_status='COMPLETED' and closure_kind='COMPLETED' and closed_on=current_date
   and closure_health_event_id=:'gf27_vaccination'
 from livestock_health_due_items_read where id=:'gf27_due_overdue'
) then 1 else 0 end as completed_due_links_the_vaccination;

select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.close_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,'COMPLETED',current_date,'طبيب بيطري',
  %L,'محاولة إغلاق ثانٍ',null,'gf27-close-booster-again')
$q$,:'gf27_project',:'gf27_due_overdue',:'gf27_vaccination')) like '%already closed%'
 then 1 else 0 end as second_closure_rejected;

select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.close_livestock_health_due(
  '10000000-0000-4000-8000-000000000001',%L,%L,'CANCELED',current_date,'مدير المزرعة',
  null,null,'أُلغي لأنه لا حاجة للتجفيف هذا الموسم','gf27-close-dryoff')
$q$,:'gf27_project',:'gf27_due_dryoff')) gf27_close_dryoff \gset
select 1/case when (
 select due_status='CANCELED' and closure_kind='CANCELED' and closure_health_event_id is null
 from livestock_health_due_items_read where id=:'gf27_due_dryoff'
) then 1 else 0 end as canceled_due_keeps_the_reason;

-- ---------------------------------------------------------------------------
-- Reproduction cycle: HEAT, and a birth that opens its own BORN Cohort.
-- ---------------------------------------------------------------------------
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.record_livestock_reproduction_event(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'HEAT',3,
  null,null,null,null,null,null,null,null,null,null,null,null,
  current_date::timestamptz,'مشرف التكاثر','ملاحظة شبق',null,'gf27-heat')
$q$,:'gf27_project',:'gf27_cohort')) gf27_heat \gset
select 1/case when (
 select event_type='HEAT' and subject_count=3 and affects_authoritative_quantity=false
 from livestock_reproduction_events_read where id=:'gf27_heat'
) then 1 else 0 end as heat_observation_recorded;

select (select current_quantity from livestock_cohort_quantity_rollforward where cohort_id=:'gf27_cohort') gf27_qty_before \gset
select gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.record_livestock_reproduction_event(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'BIRTH_OUTCOME',2,
  null,null,null,3,0,'GF022_BIRTH','مواليد GF027',%L,%L,null,null,null,
  current_date::timestamptz,'مشرف الولادة','محضر ولادة',null,'gf27-birth-offspring')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_herd',:'gf27_site')) gf27_birth \gset

select 1/case when (
 select offspring_cohort_id is not null and birth_quantity_event_id is null
   and offspring_cohort_reference='مواليد GF027'
 from livestock_reproduction_events_read where id=:'gf27_birth'
) then 1 else 0 end as birth_links_an_offspring_cohort;

select 1/case when (
 select count(*)=1 from livestock_cohorts
 where project_id=:'gf27_project' and cohort_reference='مواليد GF027'
   and origin_type='BORN' and opening_headcount=0
) then 1 else 0 end as offspring_cohort_opens_as_born;

select 1/case when (
 select c.current_quantity=3 from livestock_cohort_quantity_rollforward c
 join livestock_cohorts l on l.id=c.cohort_id
 where l.project_id=:'gf27_project' and l.cohort_reference='مواليد GF027'
) then 1 else 0 end as offspring_cohort_holds_the_live_births;

select 1/case when (
 select current_quantity=:'gf27_qty_before'::integer
 from livestock_cohort_quantity_rollforward where cohort_id=:'gf27_cohort'
) then 1 else 0 end as dam_cohort_quantity_untouched;

select 1/case when (
 select count(*)=1 from livestock_quantity_events q
 join livestock_cohorts l on l.id=q.cohort_id
 where l.cohort_reference='مواليد GF027' and q.event_type='BIRTH' and q.quantity=3
) then 1 else 0 end as offspring_quantity_is_one_gf022_birth;

select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.record_livestock_reproduction_event(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'BIRTH_OUTCOME',1,
  null,null,null,1,0,'GF022_BIRTH','مواليد ناقصة',null,null,null,null,null,
  current_date::timestamptz,'مشرف الولادة','محضر',null,'gf27-birth-incomplete')
$q$,:'gf27_project',:'gf27_cohort')) like '%reference, herd and site together%'
 then 1 else 0 end as offspring_trio_is_all_or_none;

select 1/case when gf20_catch('00000000-0000-4000-8000-000000000001',format($q$
 select public.record_livestock_reproduction_event(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'HEAT',1,
  null,null,null,null,null,null,'مواليد على واقعة شبق',%L,%L,null,null,null,
  current_date::timestamptz,'مشرف التكاثر',null,null,'gf27-heat-offspring')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_herd',:'gf27_site')) like '%only valid on a birth outcome%'
 then 1 else 0 end as offspring_cohort_is_birth_only;

select 1/case when gf20_run('00000000-0000-4000-8000-000000000001',format($q$
 select public.record_livestock_reproduction_event(
  '10000000-0000-4000-8000-000000000001',%L,%L,null,'BIRTH_OUTCOME',2,
  null,null,null,3,0,'GF022_BIRTH','مواليد GF027',%L,%L,null,null,null,
  current_date::timestamptz,'مشرف الولادة','محضر ولادة',null,'gf27-birth-offspring')
$q$,:'gf27_project',:'gf27_cohort',:'gf27_herd',:'gf27_site'))=:'gf27_birth'
 and (select count(*)=1 from livestock_cohorts where project_id=:'gf27_project' and cohort_reference='مواليد GF027')
 and (select count(*)=1 from livestock_quantity_events q join livestock_cohorts l on l.id=q.cohort_id
      where l.cohort_reference='مواليد GF027' and q.event_type='BIRTH')
 then 1 else 0 end as birth_replay_creates_nothing;

-- ---------------------------------------------------------------------------
-- Least privilege: read models are readable, the tables are not writable.
-- ---------------------------------------------------------------------------
select 1/case when not has_table_privilege('authenticated','public.livestock_health_due_items','INSERT')
 and not has_table_privilege('authenticated','public.livestock_health_due_closures','INSERT')
 and has_table_privilege('authenticated','public.livestock_health_due_items_read','SELECT')
 then 1 else 0 end as due_tables_are_read_only;

select 1/case when has_function_privilege('authenticated',
  'public.schedule_livestock_health_due(uuid,uuid,uuid,uuid,text,date,uuid,uuid,text,text,text)','EXECUTE')
 and has_function_privilege('authenticated',
  'public.close_livestock_health_due(uuid,uuid,uuid,text,date,text,uuid,text,text,text)','EXECUTE')
 and not has_function_privilege('anon',
  'public.schedule_livestock_health_due(uuid,uuid,uuid,uuid,text,date,uuid,uuid,text,text,text)','EXECUTE')
 then 1 else 0 end as due_commands_are_member_only;
