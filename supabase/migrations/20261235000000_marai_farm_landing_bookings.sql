-- شاشة الحجوزات في التطبيق: قراءة حجوزات اللاندينج وتغيير حالتها من جوه التطبيق.
-- اللاندينج بيكتب في public.landing_bookings بدور مقيّد، والتطبيق (apps/marai-farm-app)
-- بيقرا ويكتب من خلال دوال security definer في marai_farm بتتأكد إن المستخدم عضو في مزرعة.
-- Idempotent: تقدر تتشغّل أكتر من مرة.

-- ١) أعمدة فورم الحجز الجديدة (نوع الطلب، القطعة، طريقة التقطيع، الكمية، الاستلام/التوصيل).
-- لو جدول الحجوزات نفسه مش موجود في القاعدة (قاعدة فاضية أو replay) بنسيب الخطوة دي
-- بملاحظة بدل ما الميجريشن يفشل ويكسر السلسلة اللي بعده.
do $$
begin
  if to_regclass('public.landing_bookings') is null then
    raise notice 'landing bookings absent: the conversion columns are not added';
    return;
  end if;

  execute 'alter table public.landing_bookings add column if not exists order_type text';
  execute 'alter table public.landing_bookings add column if not exists cut_type text';
  execute 'alter table public.landing_bookings add column if not exists cutting_style text';
  execute 'alter table public.landing_bookings add column if not exists quantity_kg numeric(6, 2)';
  execute 'alter table public.landing_bookings add column if not exists fulfillment text';
  execute 'alter table public.landing_bookings add column if not exists preferred_time text';

  execute 'comment on column public.landing_bookings.order_type is ''نوع الطلب: لحمة / خروف كامل / ذبيحة / مصنّعات''';
  execute 'comment on column public.landing_bookings.cut_type is ''نوع القطعة: كتف، رقبة، ضلوع، فخذ، موزة، ريش، ...''';
  execute 'comment on column public.landing_bookings.cutting_style is ''طريقة التقطيع: مكعبات / شرائح / مفروم / صحيح / حسب الطلب''';
  execute 'comment on column public.landing_bookings.quantity_kg is ''الكمية التقريبية بالكيلو''';
  execute 'comment on column public.landing_bookings.fulfillment is ''استلام أو توصيل''';
  execute 'comment on column public.landing_bookings.preferred_time is ''الميعاد المفضّل للاستلام أو التوصيل''';
end
$$;

-- ٢) قراءة كل الحجوزات (كل الحالات) للأعضاء.
create or replace function marai_farm.list_landing_bookings()
returns table (
  id uuid,
  name text,
  phone text,
  order_type text,
  cut_type text,
  cutting_style text,
  quantity_kg numeric,
  portion text,
  delivery_date date,
  preferred_time text,
  fulfillment text,
  note text,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog, public, marai_farm
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  if not exists (
    select 1 from marai_farm.members m
    where m.user_id = auth.uid() and m.deleted_at is null
  ) then
    raise exception 'forbidden';
  end if;

  return query
    select b.id, b.name, b.phone, b.order_type, b.cut_type, b.cutting_style,
           b.quantity_kg, b.portion, b.delivery_date, b.preferred_time,
           b.fulfillment, b.note, b.status, b.created_at
    from public.landing_bookings b
    order by case b.status
               when 'pending' then 0
               when 'confirmed' then 1
               else 2
             end,
             b.created_at desc
    limit 500;
end $$;

comment on function marai_farm.list_landing_bookings() is
  'كل حجوزات اللاندينج بتفاصيلها، للأعضاء النشطين في مزرعة، الأحدث والأجدد الأول.';

-- ٣) تغيير حالة الحجز: جديد (pending) / اتأكد (confirmed) / اتسلّم (delivered).
create or replace function marai_farm.set_landing_booking_status(p_id uuid, p_status text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, marai_farm
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  if not exists (
    select 1 from marai_farm.members m
    where m.user_id = auth.uid() and m.deleted_at is null
  ) then
    raise exception 'forbidden';
  end if;

  if p_status not in ('pending', 'confirmed', 'delivered') then
    raise exception 'invalid status: %', p_status;
  end if;

  update public.landing_bookings
     set status = p_status
   where id = p_id;

  if not found then
    raise exception 'booking not found';
  end if;

  return p_status;
end $$;

comment on function marai_farm.set_landing_booking_status(uuid, text) is
  'بتغيّر حالة حجز لاندينج (جديد / اتأكد / اتسلّم) من شاشة الحجوزات في التطبيق.';

revoke all on function marai_farm.list_landing_bookings() from public, anon;
revoke all on function marai_farm.set_landing_booking_status(uuid, text) from public, anon;
grant execute on function marai_farm.list_landing_bookings() to authenticated;
grant execute on function marai_farm.set_landing_booking_status(uuid, text) to authenticated;
