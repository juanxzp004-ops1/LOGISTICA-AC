-- Configuración de AWS SES para el envío de correos transaccionales desde la web.
-- Los valores se insertan por separado (no se versionan en el repositorio).
-- Solo service_role puede leerlos; ningún usuario autenticado accede a esta tabla.
begin;

create table public.ses_settings (
  id int primary key default 1 check (id = 1),
  access_key_id text not null default '',
  secret_access_key text not null default '',
  region text not null default 'us-east-2',
  from_email text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.ses_settings enable row level security;
revoke all on public.ses_settings from public, anon, authenticated;
grant select on public.ses_settings to service_role;

insert into public.ses_settings (id) values (1) on conflict (id) do nothing;

commit;
