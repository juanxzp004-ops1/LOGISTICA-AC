-- Permite registrar cambios de plan sin extensión de días (days_added = 0).
begin;

alter table public.subscription_adjustments drop constraint if exists subscription_adjustments_days_added_check;
alter table public.subscription_adjustments add constraint subscription_adjustments_days_added_check check (days_added >= 0);

commit;
