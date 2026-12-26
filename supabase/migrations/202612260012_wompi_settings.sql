-- Configuración de Wompi (claves de checkout/webhook). Las claves NO se guardan
-- en esta migración: se insertan después con SQL de administración (runtime),
-- igual que ses_settings. Solo service_role puede leerlas.
begin;

create table if not exists public.wompi_settings (
  id integer primary key default 1 check (id = 1),
  public_key text not null default '',
  private_key text not null default '',
  events_secret text not null default '',
  integrity_secret text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.wompi_settings enable row level security;
revoke all on public.wompi_settings from public, anon, authenticated;
grant select on public.wompi_settings to service_role;

insert into public.wompi_settings (id)
values (1)
on conflict (id) do nothing;

commit;
