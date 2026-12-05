-- GF-031 round 5: seller phone and note on the head. Runs after 99d (uses its hd_run).
select id as he_project from public.investment_projects where internal_reference='GF020-LS-A' \gset
select id as he_animal from public.livestock_animals where identifier_value='HC-01' and project_id=:'he_project' \gset

select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_contact_note('10000000-0000-4000-8000-000000000001',%L,%L,'+20 100 123 4567','عرجة خفيفة في الرجل اليمين','he-note-1xx')$q$,:'he_project',:'he_animal'))='OK' then 1 else 0 end as he_saved;
select 1/case when (select seller_phone='+20 100 123 4567' and note like 'عرجة%' from public.livestock_head_extra_read where animal_id=:'he_animal') then 1 else 0 end as he_visible_in_read_view;
select 1/case when (select count(*)=2 from public.livestock_head_details_history where animal_id=:'he_animal' and field in ('seller_phone','note') and old_value is null) then 1 else 0 end as he_first_save_history;
-- the head-details command does not wipe the note
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_details('10000000-0000-4000-8000-000000000001',%L,%L,'SHAMI','MALE','FATTENING',9,current_date,null,null,'he-det-1xx')$q$,:'he_project',:'he_animal'))='OK' then 1 else 0 end as he_details_still_saves;
select 1/case when (select note like 'عرجة%' from public.livestock_head_details where animal_id=:'he_animal') then 1 else 0 end as he_details_keep_note;
-- editing keeps the old note
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_contact_note('10000000-0000-4000-8000-000000000001',%L,%L,'+20 100 123 4567','العرجة راحت','he-note-2xx')$q$,:'he_project',:'he_animal'))='OK' then 1 else 0 end as he_note_edited;
select 1/case when exists (select 1 from public.livestock_head_details_history where animal_id=:'he_animal' and field='note' and old_value like 'عرجة%' and new_value='العرجة راحت') then 1 else 0 end as he_history_keeps_old_note;
-- refusals
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_contact_note('10000000-0000-4000-8000-000000000001',%L,%L,'abc','x','he-bad-1xxx')$q$,:'he_project',:'he_animal')) like '%phone%' then 1 else 0 end as he_bad_phone_rejected;
select 1/case when hd_run('00000000-0000-4000-8000-000000000001', format($q$
  select public.set_livestock_head_contact_note('10000000-0000-4000-8000-000000000001',%L,%L,null,repeat('x',1001),'he-bad-2xxx')$q$,:'he_project',:'he_animal')) like '%too long%' then 1 else 0 end as he_long_note_rejected;
select 1/case when hd_run('00000000-0000-4000-8000-0000000000ff', format($q$
  select public.set_livestock_head_contact_note('10000000-0000-4000-8000-000000000001',%L,%L,null,'x','he-bad-3xxx')$q$,:'he_project',:'he_animal'))='forbidden' then 1 else 0 end as he_outsider_forbidden;
select 1/case when (select note='العرجة راحت' from public.livestock_head_details where animal_id=:'he_animal') then 1 else 0 end as he_row_unchanged_after_refusals;
