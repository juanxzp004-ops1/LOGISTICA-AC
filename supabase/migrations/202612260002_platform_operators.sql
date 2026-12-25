-- Operador de plataforma (superadmin): único usuario autorizado a crear empresas.
--
-- 1) platform_operators marca a un usuario como operador. Solo se lee desde
--    el servidor (service_role); ningún usuario normal puede consultarla.
-- 2) platform_onboarding_events registra cada alta de empresa (auditoría).
-- 3) El operador inicial (cuenta del propietario de la plataforma) se inserta
--    una sola vez por correo, de forma idempotente.

begin;

create table public.platform_operators (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.platform_operators enable row level security;
revoke all on public.platform_operators from public, anon, authenticated;
grant select on public.platform_operators to service_role;

create table public.platform_onboarding_events (
  id uuid primary key default gen_random_uuid(),
  operator_user_id uuid not null references public.profiles(id) on delete restrict,
  company_id uuid references public.companies(id) on delete set null,
  owner_email text not null,
  created_at timestamptz not null default now()
);
alter table public.platform_onboarding_events enable row level security;
revoke all on public.platform_onboarding_events from public, anon, authenticated;
grant select on public.platform_onboarding_events to service_role;

-- Bootstrap idempotente del operador inicial.
do $$
begin
  insert into public.platform_operators (user_id)
  select id from auth.users where lower(email) = lower('juanxzp004@gmail.com')
  on conflict (user_id) do nothing;
end;
$$;

commit;
