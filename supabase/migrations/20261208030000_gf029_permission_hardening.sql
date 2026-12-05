-- GF-029 permission hardening.
--
-- The GF-029 batch already enabled + forced RLS on its four tables, revoked
-- browser DML, exposed reads through security_invoker views and kept writes
-- behind SECURITY DEFINER commands that require an active membership. One
-- object was left on PostgreSQL's default function ACL: EXECUTE to PUBLIC,
-- which includes anon.
--
--   * gf029_booking_duplicate_guard() is a trigger function, so a direct call
--     is refused by PostgreSQL itself ("trigger functions can only be called
--     as triggers"). The grant is still wider than needed: default-deny means
--     no role holds EXECUTE unless the product needs it.
--
-- Additive only. No table, view, policy or data is changed here.

revoke all on function public.gf029_booking_duplicate_guard()
  from public, anon, authenticated;

-- Re-assert default-deny for anon across the whole GF-029 surface. These are
-- no-ops today except the guard above; they keep the intent explicit if a
-- later migration re-creates or re-grants one of these objects.
revoke all on function
  public.gf029_booking_terms_guard(),
  public.gf029_slaughter_quantity_guard(),
  public.gf029_booking_duplicate_guard(),
  public.register_livestock_animal(uuid,uuid,uuid,text,text,date,numeric,text,text),
  public.record_livestock_slaughter(uuid,uuid,uuid,integer,timestamptz,numeric,text,text[],text,text),
  public.mark_livestock_animals_exit(uuid,uuid,uuid,text[],text,date,text,text),
  public.create_livestock_slaughter_booking(uuid,uuid,text,text,date,text,bigint,bigint,text,text),
  public.cancel_livestock_slaughter_booking(uuid,uuid,uuid,text),
  public.deliver_livestock_slaughter_booking(uuid,uuid,uuid,date,numeric,text)
from public, anon;

comment on function public.gf029_booking_duplicate_guard() is
  'Rejects a second open booking for the same customer, date and portion. Trigger-only: no role holds EXECUTE (GF-029 hardening).';
