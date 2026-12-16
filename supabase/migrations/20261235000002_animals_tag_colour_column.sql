-- تصحيح: هوية الرأس = رقم الأذن + لون التاج (الأذن)، مش لون جسم الرأس.
-- العمود animals.color بيوصف لون جسم الرأس (أسود، أبلق…) ومالوش علاقة بتكرار الأرقام.
-- محمد بيسجل «33 أصفر» و«33 أخضر» كرأسين بتاجين بلونين مختلفين.
-- التصحيح: عمود جديد tag_color، والفهرس الفريد بيبقى عليه، والفهرس اللي كان على color بيتشال.
-- مفيش أي تعديل على قيم color الموجودة.
-- idempotent.

begin;

alter table marai_farm.animals add column if not exists tag_color text;

comment on column marai_farm.animals.tag_color is
  'لون التاج (الأذن): أصفر، أخضر… بيفرّق بين رأسين ليهم نفس الرقم.';

drop index if exists marai_farm.idx_animals_farm_eartag_color_active;

create unique index if not exists idx_animals_farm_eartag_tagcolor_active
  on marai_farm.animals (
    farm_id,
    lower(btrim(ear_tag)),
    lower(btrim(coalesce(tag_color, '')))
  )
  where deleted_at is null;

comment on index marai_farm.idx_animals_farm_eartag_tagcolor_active is
  'رقم الأذن + لون التاج هما هوية الرأس؛ نفس الرقم بتاج بلون مختلف مسموح.';

commit;
