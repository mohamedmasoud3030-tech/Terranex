-- هوية الرأس بقت (رقم الأذن + اللون) مش رقم الأذن لوحده.
-- محمد بيسجل «33 أصفر» و«33 أخضر» كرأسين مختلفين، فالقيد القديم على رقم الأذن لوحده
-- كان بيمنع الرأس التانية. القيد الجديد بيمنع التكرار الحقيقي بس: نفس الرقم بنفس اللون.
-- idempotent: ينفع يتشغّل أكتر من مرة.
-- ملاحظة: العمود ده (color = لون الجسم) اتلغى بعد كده لصالح tag_color في
-- 20261235000002. لو العمود مش موجود (قاعدة فاضية أو قاعدة اتشالت منها النسخة القديمة)
-- الميجريشن بيسيبها وخلاص بدل ما يفشل.

begin;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'marai_farm' and table_name = 'animals' and column_name = 'color'
  ) then
    drop index if exists marai_farm.idx_animals_farm_eartag_active;

    create unique index if not exists idx_animals_farm_eartag_color_active
      on marai_farm.animals (
        farm_id,
        lower(btrim(ear_tag)),
        lower(btrim(coalesce(color, '')))
      )
      where deleted_at is null;

    comment on index marai_farm.idx_animals_farm_eartag_color_active is
      'رقم الأذن + اللون هما هوية الرأس؛ نفس الرقم بلون مختلف مسموح.';
  end if;
end
$$;

commit;
