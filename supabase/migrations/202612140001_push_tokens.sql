-- Tokens de notificaciones push (Expo Push) por dispositivo y usuario.
-- El envío desde el servidor usa service_role; la app registra/elimina su token
-- mediante RPC autorizadas (no accede directamente a la tabla).
begin;

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null default 'android' check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens(user_id);
alter table public.push_tokens enable row level security;
create trigger push_tokens_touch before update on public.push_tokens
for each row execute function public.touch_updated_at();

revoke all on public.push_tokens from public, anon, authenticated;
grant select on public.push_tokens to service_role;

create function public.register_push_token(p_expo_push_token text, p_platform text default 'android')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_token text := trim(coalesce(p_expo_push_token, ''));
  v_platform text := case when p_platform = 'ios' then 'ios' else 'android' end;
begin
  if v_actor is null then
    raise exception 'Autenticación requerida' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_actor and p.is_active) then
    raise exception 'La cuenta no está activa' using errcode = '42501';
  end if;
  if length(v_token) < 10 or length(v_token) > 500 then
    raise exception 'Token de notificación inválido' using errcode = '22023';
  end if;
  -- Si el mismo teléfono cambia de cuenta, el token pasa al usuario actual.
  delete from public.push_tokens where expo_push_token = v_token and user_id <> v_actor;
  insert into public.push_tokens(user_id, expo_push_token, platform)
  values (v_actor, v_token, v_platform)
  on conflict (expo_push_token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();
end; $$;

create function public.unregister_push_token(p_expo_push_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Autenticación requerida' using errcode = '42501';
  end if;
  delete from public.push_tokens
   where user_id = v_actor and expo_push_token = trim(coalesce(p_expo_push_token, ''));
end; $$;

revoke all on function public.register_push_token(text, text) from public, anon;
revoke all on function public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text) to authenticated, service_role;
grant execute on function public.unregister_push_token(text) to authenticated, service_role;

commit;
