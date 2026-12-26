-- Códigos de recuperación de contraseña (OTP de 6 dígitos + token temporal).
-- Solo service_role puede leer/escribir. Nunca se guarda el código en texto
-- plano: se guarda SHA-256(email + ":" + código).
begin;

create table public.password_reset_codes (
  email text primary key,
  code_hash text not null,
  reset_token_hash text,
  attempts int not null default 0,
  expires_at timestamptz not null,
  token_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.password_reset_codes enable row level security;
revoke all on public.password_reset_codes from public, anon, authenticated;
grant select, insert, update, delete on public.password_reset_codes to service_role;

-- Devuelve el id del usuario de auth por correo (solo service_role).
-- Permite no revelar si el correo existe y encontrar al usuario para
-- actualizar su contraseña.
create or replace function public.auth_user_id_by_email(p_email text)
returns uuid language sql security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
$$;
revoke all on function public.auth_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.auth_user_id_by_email(text) to service_role;

-- Revoca todas las sesiones activas de un usuario (al restablecer la contraseña).
create or replace function public.auth_revoke_sessions(p_user_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = p_user_id;
$$;
revoke all on function public.auth_revoke_sessions(uuid) from public, anon, authenticated;
grant execute on function public.auth_revoke_sessions(uuid) to service_role;

commit;
