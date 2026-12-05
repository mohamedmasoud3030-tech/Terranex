-- Make room for the booking workflow's own definition of the bookings read.
--
-- 20261208030000 (head cycle) and 20261209010000 (booking workflow) each do
-- create or replace on livestock_slaughter_bookings_read with different column
-- names, and PostgreSQL refuses a rename through create or replace. Dropping
-- the view here lets the workflow's create or replace build it from scratch,
-- and 20261213000000 then rebuilds the one consolidated shape at the end of
-- the chain. No older migration is edited.

drop view if exists public.livestock_slaughter_bookings_read;
