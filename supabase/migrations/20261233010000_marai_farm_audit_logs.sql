-- marai_farm.audit_logs — سجل التصحيحات
-- Idempotent: ينشئ الجدول لو مش موجود، ويضيف أي عمود ناقص، ويظبط الصلاحيات.
-- التطبيق (apps/marai-farm-app) بيبعت: id, farm_id, table_name, record_id,
-- field_name, old_value, new_value, reason, edited_at, created_at, updated_at, deleted_at.

create schema if not exists marai_farm;

create table if not exists marai_farm.audit_logs (
  id uuid primary key,
  farm_id uuid not null,
  table_name text not null,
  record_id uuid not null,
  field_name text not null,
  old_value text not null default '',
  new_value text not null default '',
  reason text not null default '',
  edited_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table marai_farm.audit_logs add column if not exists farm_id uuid;
alter table marai_farm.audit_logs add column if not exists table_name text;
alter table marai_farm.audit_logs add column if not exists record_id uuid;
alter table marai_farm.audit_logs add column if not exists field_name text;
alter table marai_farm.audit_logs add column if not exists old_value text;
alter table marai_farm.audit_logs add column if not exists new_value text;
alter table marai_farm.audit_logs add column if not exists reason text;
alter table marai_farm.audit_logs add column if not exists edited_at timestamptz;
alter table marai_farm.audit_logs add column if not exists created_at timestamptz;
alter table marai_farm.audit_logs add column if not exists updated_at timestamptz;
alter table marai_farm.audit_logs add column if not exists deleted_at timestamptz;

alter table marai_farm.audit_logs enable row level security;

grant usage on schema marai_farm to authenticated;
grant select, insert, update, delete on marai_farm.audit_logs to authenticated;

-- العضوية (marai_farm.members) بتتحط من سكيما التطبيق نفسها، مش من الميجريشنز.
-- لو القاعدة لسه مفيهاش العضوية (قاعدة فاضية أو replay) بنسيب الـpolicy وخلاص
-- بدل ما الميجريشن يفشل ويكسر السلسلة كلها.
do $$
begin
  if to_regclass('marai_farm.members') is not null and not exists (
    select 1 from pg_policies
    where schemaname = 'marai_farm' and tablename = 'audit_logs' and policyname = 'audit_logs_member_all'
  ) then
    create policy audit_logs_member_all on marai_farm.audit_logs
      for all
      to authenticated
      using (
        exists (
          select 1 from marai_farm.members m
          where m.user_id = auth.uid()
            and m.farm_id = audit_logs.farm_id
            and m.deleted_at is null
        )
      )
      with check (
        exists (
          select 1 from marai_farm.members m
          where m.user_id = auth.uid()
            and m.farm_id = audit_logs.farm_id
            and m.deleted_at is null
        )
      );
  end if;
end
$$;
