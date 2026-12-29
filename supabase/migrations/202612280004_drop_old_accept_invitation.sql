-- Elimina la versión antigua sin parámetros de accept_my_company_invitation
-- (quedó duplicada al crear la nueva con parámetros) y ajusta sus permisos.
begin;
drop function if exists public.accept_my_company_invitation();
revoke all on function public.accept_my_company_invitation(text, text) from public, anon;
grant execute on function public.accept_my_company_invitation(text, text) to authenticated;
commit;
