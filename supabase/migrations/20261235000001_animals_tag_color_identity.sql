-- هوية الرأس بقت (رقم الأذن + اللون) مش رقم الأذن لوحده.
-- محمد بيسجل «33 أصفر» و«33 أخضر» كرأسين مختلفين، فالقيد القديم على رقم الأذن لوحده
-- كان بيمنع الرأس التانية. القيد الجديد بيمنع التكرار الحقيقي بس: نفس الرقم بنفس اللون.
-- idempotent: ينفع يتشغّل أكتر من مرة.

begin;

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

commit;
