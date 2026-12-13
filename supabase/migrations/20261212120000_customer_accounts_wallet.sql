-- Cuentas de cliente y tarjeta de visitas (wallet).
--
-- Agrega:
--   * profiles       1 a 1 con auth.users; guarda nombre, teléfono y el código QR de la tarjeta.
--   * stamps         sellos ganados (1 por cita atendida, 2 por amigo invitado).
--   * redemptions    regalos canjeados (cada canje consume 10 sellos).
--   * reservations.user_id / attended_at para ligar citas a cuentas y marcar asistencia.
--
-- Reglas de seguridad:
--   * Un cliente solo puede LEER sus propios datos. Nunca puede escribir sellos ni canjes.
--   * Sellos y canjes solo los otorga el panel admin a través de la Edge Function
--     admin-reservations (service role), que llama a las funciones de abajo.
--
-- Requisito: en Authentication > Providers > Email, "Confirm email" debe estar ACTIVO.
-- claim_my_reservations() liga reservas de invitado por correo; sin confirmación,
-- alguien podría registrarse con el correo de otra persona y reclamar sus citas.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text        not null default '',
  phone       text        check (phone is null or phone ~ '^\d{10}$'),
  card_code   text        not null unique
              default ('MC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  referred_by uuid        references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint profiles_no_self_referral check (referred_by is distinct from id)
);

comment on table  public.profiles           is 'Perfil del cliente (1 a 1 con auth.users).';
comment on column public.profiles.card_code is 'Código de la tarjeta de visitas; es lo que codifica el QR.';
comment on column public.profiles.referred_by is 'Cliente que lo invitó. Recibe 2 sellos con la primera visita atendida.';

alter table public.profiles enable row level security;

drop policy if exists "Clientes leen su perfil" on public.profiles;
create policy "Clientes leen su perfil" on public.profiles
  for select to authenticated using (id = (select auth.uid()));

drop policy if exists "Clientes editan su perfil" on public.profiles;
create policy "Clientes editan su perfil" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Solo nombre y teléfono son editables por el cliente (no card_code ni referred_by).
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- Crea el perfil al registrarse (correo/contraseña o Google).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone    text := regexp_replace(coalesce(new.raw_user_meta_data ->> 'phone', ''), '\D', '', 'g');
  v_referrer uuid;
begin
  select id into v_referrer
  from public.profiles
  where card_code = upper(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')));

  insert into public.profiles (id, full_name, phone, referred_by)
  values (
    new.id,
    left(trim(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')), 120),
    case when v_phone ~ '^\d{10}$' then v_phone end,
    v_referrer
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Perfiles para usuarios que ya existían (p. ej. la cuenta admin de Google).
insert into public.profiles (id, full_name)
select u.id, left(trim(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', '')), 120)
from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- reservations: liga con cuentas + asistencia
-- ---------------------------------------------------------------------------
alter table public.reservations
  add column if not exists user_id     uuid references auth.users (id) on delete set null,
  add column if not exists attended_at timestamptz;

comment on column public.reservations.user_id     is 'Cuenta del cliente. NULL = reserva como invitado.';
comment on column public.reservations.attended_at is 'Momento en que el barbero marcó la cita como atendida.';

create index if not exists reservations_user_id_idx
  on public.reservations (user_id) where user_id is not null;

-- Políticas ADITIVAS (no quitan acceso existente): un cliente con sesión puede crear
-- reservas a su nombre y leer las suyas. No cambian el acceso actual de anon.
drop policy if exists "Clientes leen sus reservas" on public.reservations;
create policy "Clientes leen sus reservas" on public.reservations
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Clientes reservan a su nombre" on public.reservations;
create policy "Clientes reservan a su nombre" on public.reservations
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'confirmed' and attended_at is null);

-- Disponibilidad sin exponer datos personales: solo devuelve las horas ocupadas.
-- La usa el formulario de reservas tanto con sesión como sin ella.
create or replace function public.get_booked_times(p_date date)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select r.time from public.reservations r where r.date = p_date and r.status = 'confirmed';
$$;

revoke execute on function public.get_booked_times(date) from public;
grant execute on function public.get_booked_times(date) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- stamps y redemptions
-- ---------------------------------------------------------------------------
create table if not exists public.stamps (
  id               bigint generated always as identity primary key,
  user_id          uuid        not null references public.profiles (id) on delete cascade,
  amount           smallint    not null check (amount in (1, 2)),
  source           text        not null check (source in ('visit', 'referral')),
  reservation_id   bigint      unique references public.reservations (id) on delete set null,
  referred_user_id uuid        unique references public.profiles (id) on delete set null,
  created_at       timestamptz not null default now(),
  constraint stamps_amount_matches_source check (
    (source = 'visit' and amount = 1) or (source = 'referral' and amount = 2)
  )
);

comment on table public.stamps is 'Sellos de la tarjeta. visit = cita atendida (1), referral = amigo invitado (2).';

create index if not exists stamps_user_id_idx on public.stamps (user_id);

create table if not exists public.redemptions (
  id          bigint generated always as identity primary key,
  user_id     uuid        not null references public.profiles (id) on delete cascade,
  reward      text        not null check (reward in ('Cera', 'Corte gratis')),
  stamps_used smallint    not null default 10 check (stamps_used > 0),
  created_at  timestamptz not null default now()
);

comment on table public.redemptions is 'Regalos sorpresa canjeados en caja.';

create index if not exists redemptions_user_id_idx on public.redemptions (user_id);

alter table public.stamps      enable row level security;
alter table public.redemptions enable row level security;

drop policy if exists "Clientes leen sus sellos" on public.stamps;
create policy "Clientes leen sus sellos" on public.stamps
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Clientes leen sus canjes" on public.redemptions;
create policy "Clientes leen sus canjes" on public.redemptions
  for select to authenticated using (user_id = (select auth.uid()));

revoke insert, update, delete on public.stamps, public.redemptions from anon, authenticated;
grant select on public.stamps, public.redemptions to authenticated;

-- ---------------------------------------------------------------------------
-- Lógica de sellos (solo service role, salvo donde se indica)
-- ---------------------------------------------------------------------------
create or replace function public.wallet_balance(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select sum(amount) from public.stamps where user_id = p_user_id), 0)::integer
       - coalesce((select sum(stamps_used) from public.redemptions where user_id = p_user_id), 0)::integer;
$$;

-- Otorga el sello de una cita atendida y, si es la primera visita de un invitado
-- por otro cliente, los 2 sellos del referido. Idempotente (índices únicos).
create or replace function public.award_reservation_stamps(p_reservation_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id  uuid;
  v_attended timestamptz;
  v_referrer uuid;
begin
  select user_id, attended_at into v_user_id, v_attended
  from public.reservations where id = p_reservation_id;

  if v_user_id is null or v_attended is null then
    return;
  end if;

  insert into public.profiles (id) values (v_user_id) on conflict (id) do nothing;

  insert into public.stamps (user_id, amount, source, reservation_id)
  values (v_user_id, 1, 'visit', p_reservation_id)
  on conflict (reservation_id) do nothing;

  select referred_by into v_referrer from public.profiles where id = v_user_id;
  if v_referrer is not null then
    insert into public.stamps (user_id, amount, source, referred_user_id)
    values (v_referrer, 2, 'referral', v_user_id)
    on conflict (referred_user_id) do nothing;
  end if;
end;
$$;

create or replace function public.mark_reservation_attended(p_reservation_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  update public.reservations
  set attended_at = coalesce(attended_at, now())
  where id = p_reservation_id
  returning user_id into v_user_id;

  if not found then
    return jsonb_build_object('found', false);
  end if;

  perform public.award_reservation_stamps(p_reservation_id);

  return jsonb_build_object(
    'found', true,
    'has_account', v_user_id is not null,
    'balance', case when v_user_id is null then null else public.wallet_balance(v_user_id) end
  );
end;
$$;

create or replace function public.wallet_by_card(p_card_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('full_name', p.full_name, 'card_code', p.card_code, 'balance', public.wallet_balance(p.id))
  from public.profiles p
  where p.card_code = upper(trim(p_card_code));
$$;

-- Suma 1 sello directo escaneando el QR en caja (p. ej. cliente sin reserva previa).
-- Si es la primera visita de un cliente invitado, también otorga los 2 sellos al amigo.
create or replace function public.award_walkin_stamp(p_card_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id  uuid;
  v_referrer uuid;
begin
  select id, referred_by into v_user_id, v_referrer
  from public.profiles
  where card_code = upper(trim(p_card_code))
  for update;

  if v_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'card_not_found');
  end if;

  insert into public.stamps (user_id, amount, source)
  values (v_user_id, 1, 'visit');

  if v_referrer is not null then
    insert into public.stamps (user_id, amount, source, referred_user_id)
    values (v_referrer, 2, 'referral', v_user_id)
    on conflict (referred_user_id) do nothing;
  end if;

  return jsonb_build_object('ok', true, 'balance', public.wallet_balance(v_user_id));
end;
$$;

create or replace function public.redeem_reward(p_card_code text, p_reward text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_balance integer;
begin
  select id into v_user_id
  from public.profiles
  where card_code = upper(trim(p_card_code))
  for update;

  if v_user_id is null then
    return jsonb_build_object('ok', false, 'reason', 'card_not_found');
  end if;

  v_balance := public.wallet_balance(v_user_id);
  if v_balance < 10 then
    return jsonb_build_object('ok', false, 'reason', 'insufficient_stamps', 'balance', v_balance);
  end if;

  insert into public.redemptions (user_id, reward, stamps_used) values (v_user_id, p_reward, 10);

  return jsonb_build_object('ok', true, 'balance', v_balance - 10);
end;
$$;

-- Llamable por el CLIENTE: liga a su cuenta las reservas que hizo como invitado
-- con su correo confirmado y otorga los sellos de las que ya fueron atendidas.
create or replace function public.claim_my_reservations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text;
  v_count integer := 0;
  r       record;
begin
  if v_uid is null then
    return 0;
  end if;

  select lower(email) into v_email
  from auth.users
  where id = v_uid and email_confirmed_at is not null;

  if v_email is null then
    return 0;
  end if;

  for r in
    update public.reservations
    set user_id = v_uid
    where user_id is null and lower(trim(email)) = v_email
    returning id
  loop
    perform public.award_reservation_stamps(r.id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- Llamable por el CLIENTE: guarda quién lo invitó cuando se registró con Google
-- (OAuth no permite mandar metadatos). Solo funciona en cuentas nuevas sin sellos.
create or replace function public.apply_referral_code(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_referrer uuid;
begin
  if v_uid is null then
    return false;
  end if;

  select id into v_referrer from public.profiles where card_code = upper(trim(p_code)) and id <> v_uid;
  if v_referrer is null then
    return false;
  end if;

  update public.profiles
  set referred_by = v_referrer
  where id = v_uid
    and referred_by is null
    and created_at > now() - interval '1 day'
    and not exists (select 1 from public.stamps s where s.user_id = v_uid);

  return found;
end;
$$;

-- Permisos de las funciones: por defecto Supabase da EXECUTE a anon/authenticated.
revoke execute on function public.handle_new_user()                     from public, anon, authenticated;
revoke execute on function public.wallet_balance(uuid)                  from public, anon, authenticated;
revoke execute on function public.award_reservation_stamps(bigint)      from public, anon, authenticated;
revoke execute on function public.mark_reservation_attended(bigint)     from public, anon, authenticated;
revoke execute on function public.wallet_by_card(text)                  from public, anon, authenticated;
revoke execute on function public.award_walkin_stamp(text)              from public, anon, authenticated;
revoke execute on function public.redeem_reward(text, text)             from public, anon, authenticated;
revoke execute on function public.claim_my_reservations()               from public, anon;
revoke execute on function public.apply_referral_code(text)             from public, anon;

grant execute on function public.wallet_balance(uuid)                   to service_role;
grant execute on function public.award_reservation_stamps(bigint)       to service_role;
grant execute on function public.mark_reservation_attended(bigint)      to service_role;
grant execute on function public.wallet_by_card(text)                   to service_role;
grant execute on function public.award_walkin_stamp(text)               to service_role;
grant execute on function public.redeem_reward(text, text)              to service_role;
grant execute on function public.claim_my_reservations()                to authenticated;
grant execute on function public.apply_referral_code(text)              to authenticated;
