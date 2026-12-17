-- تصحيح: هوية الرأس = رقم الأذن + لون التاج (الأذن)، مش لون جسم الرأس.
-- العمود animals.color بيوصف لون جسم الرأس (أسود، أبلق…) ومالوش علاقة بتكرار الأرقام.
-- محمد بيسجل «33 أصفر» و«33 أخضر» كرأسين بتاجين بلونين مختلفين.
-- التصحيح: عمود جديد tag_color، والفهرس الفريد بيبقى عليه، والفهرس اللي كان على color بيتشال.
-- مفيش أي تعديل على قيم color الموجودة.
-- idempotent. لو جدول الرؤوس مش موجود في القاعدة (قاعدة فاضية أو replay) بنسيب الخطوة
-- بملاحظة بدل ما الميجريشن يفشل.

begin;

do $$
begin
  if to_regclass('marai_farm.animals') is null then
    raise notice 'farm animals absent: the tag colour column is not added';
    return;
  end if;

  execute $ddl$alter table marai_farm.animals add column if not exists tag_color text$ddl$;

  execute $ddl$comment on column marai_farm.animals.tag_color is 'لون التاج (الأذن): أصفر، أخضر… بيفرّق بين رأسين ليهم نفس الرقم.'$ddl$;

  execute $ddl$drop index if exists marai_farm.idx_animals_farm_eartag_color_active$ddl$;

  execute $ddl$create unique index if not exists idx_animals_farm_eartag_tagcolor_active
    on marai_farm.animals (
      farm_id,
      lower(btrim(ear_tag)),
      lower(btrim(coalesce(tag_color, '')))
    )
    where deleted_at is null$ddl$;

  execute $ddl$comment on index marai_farm.idx_animals_farm_eartag_tagcolor_active is 'رقم الأذن + لون التاج هما هوية الرأس؛ نفس الرقم بتاج بلون مختلف مسموح.'$ddl$;
end
$$;

commit;
