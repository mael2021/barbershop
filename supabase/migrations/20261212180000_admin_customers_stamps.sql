-- Panel admin mejorado: listado de clientes registrados, visitas, regalos canjeados
-- y botones para agregar (+1) o quitar (-1) sellos directamente.

-- Permitir ajustes manuales de -1 sello como respaldo (cuando un cliente solo tiene
-- sellos de referido de +2 y el admin necesita restar exactamente 1).
alter table public.stamps drop constraint if exists stamps_amount_check;
alter table public.stamps drop constraint if exists stamps_source_check;
alter table public.stamps drop constraint if exists stamps_amount_matches_source;

alter table public.stamps
  add constraint stamps_amount_check check (amount in (-1, 1, 2)),
  add constraint stamps_source_check check (source in ('visit', 'referral', 'adjustment')),
  add constraint stamps_amount_matches_source check (
    (source = 'visit' and amount = 1)
    or (source = 'referral' and amount = 2)
    or (source = 'adjustment' and amount = -1)
  );

-- Lista todos los usuarios registrados con sus estadísticas de visitas, sellos y regalos.
create or replace function public.admin_list_customers()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'email', coalesce(u.email, ''),
        'full_name', coalesce(nullif(trim(p.full_name), ''), nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(trim(u.raw_user_meta_data ->> 'name'), ''), ''),
        'phone', p.phone,
        'card_code', p.card_code,
        'created_at', coalesce(u.created_at, p.created_at),
        'last_sign_in_at', u.last_sign_in_at,
        'visits_count', coalesce(s.visits_count, 0),
        'referral_stamps', coalesce(s.referral_stamps, 0),
        'balance', greatest(coalesce(s.total_stamps, 0) - coalesce(r.stamps_spent, 0), 0),
        'redemptions_count', coalesce(r.redemptions_count, 0),
        'rewards_history', coalesce(r.rewards_history, '[]'::jsonb),
        'last_visit_at', s.last_visit_at,
        'referred_by', p.referred_by,
        'referral_awarded', exists (select 1 from public.stamps st2 where st2.referred_user_id = p.id)
      )
      order by u.last_sign_in_at desc nulls last, coalesce(u.created_at, p.created_at) desc
    ),
    '[]'::jsonb
  )
  from public.profiles p
  left join auth.users u on u.id = p.id
  left join lateral (
    select
      count(*) filter (where st.source = 'visit')::integer as visits_count,
      coalesce(sum(st.amount) filter (where st.source = 'referral'), 0)::integer as referral_stamps,
      coalesce(sum(st.amount), 0)::integer as total_stamps,
      max(st.created_at) filter (where st.source = 'visit') as last_visit_at
    from public.stamps st
    where st.user_id = p.id
  ) s on true
  left join lateral (
    select
      count(*)::integer as redemptions_count,
      coalesce(sum(rd.stamps_used), 0)::integer as stamps_spent,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', rd.id,
            'reward', rd.reward,
            'stamps_used', rd.stamps_used,
            'created_at', rd.created_at
          )
          order by rd.created_at desc
        ),
        '[]'::jsonb
      ) as rewards_history
    from public.redemptions rd
    where rd.user_id = p.id
  ) r on true;
$$;

-- Suma +1 sello de visita a un cliente desde el panel admin.
create or replace function public.admin_add_stamp(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referrer uuid;
  v_visits   integer;
begin
  select referred_by into v_referrer
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'user_not_found');
  end if;

  insert into public.stamps (user_id, amount, source)
  values (p_user_id, 1, 'visit');

  if v_referrer is not null then
    insert into public.stamps (user_id, amount, source, referred_user_id)
    values (v_referrer, 2, 'referral', p_user_id)
    on conflict (referred_user_id) do nothing;
  end if;

  select count(*)::integer into v_visits
  from public.stamps
  where user_id = p_user_id and source = 'visit';

  return jsonb_build_object(
    'ok', true,
    'balance', public.wallet_balance(p_user_id),
    'visits_count', v_visits
  );
end;
$$;

-- Quita 1 sello a un cliente desde el panel admin.
-- Prioriza borrar el último sello manual de visita (deshacer limpio); si pertenecía a una
-- cita, limpia attended_at; si solo tenía sellos de referido, registra un ajuste de -1.
create or replace function public.admin_remove_stamp(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance        integer;
  v_stamp_id       bigint;
  v_reservation_id bigint;
  v_visits         integer;
begin
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'user_not_found');
  end if;

  v_balance := public.wallet_balance(p_user_id);
  if v_balance <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'no_stamps', 'balance', 0);
  end if;

  select id, reservation_id into v_stamp_id, v_reservation_id
  from public.stamps
  where user_id = p_user_id and source = 'visit'
  order by (reservation_id is null) desc, created_at desc, id desc
  limit 1;

  if v_stamp_id is not null then
    delete from public.stamps where id = v_stamp_id;
    if v_reservation_id is not null then
      update public.reservations set attended_at = null where id = v_reservation_id;
    end if;
  else
    insert into public.stamps (user_id, amount, source)
    values (p_user_id, -1, 'adjustment');
  end if;

  select count(*)::integer into v_visits
  from public.stamps
  where user_id = p_user_id and source = 'visit';

  return jsonb_build_object(
    'ok', true,
    'balance', greatest(public.wallet_balance(p_user_id), 0),
    'visits_count', v_visits
  );
end;
$$;

-- Enriquece wallet_by_card para incluir id, visitas y canjes en el escáner QR.
create or replace function public.wallet_by_card(p_card_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'full_name', p.full_name,
    'card_code', p.card_code,
    'balance', greatest(public.wallet_balance(p.id), 0),
    'visits_count', (select count(*)::integer from public.stamps s where s.user_id = p.id and s.source = 'visit'),
    'redemptions_count', (select count(*)::integer from public.redemptions r where r.user_id = p.id)
  )
  from public.profiles p
  where p.card_code = upper(trim(p_card_code));
$$;

-- Otorga +2 sellos de referido a AMBOS usuarios (el cliente invitado y el amigo que lo invitó).
-- Cada cliente invitado solo puede recibir este bono una vez (índice único en referred_user_id).
create or replace function public.admin_award_referral_both(
  p_invited_user_id uuid,
  p_inviter_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_found_count integer;
begin
  if p_invited_user_id is null or p_inviter_user_id is null or p_invited_user_id = p_inviter_user_id then
    return jsonb_build_object('ok', false, 'reason', 'invalid_users');
  end if;

  -- Bloquear ambos perfiles en orden determinístico para evitar deadlocks.
  select count(*)::integer into v_found_count
  from (
    select id
    from public.profiles
    where id in (p_invited_user_id, p_inviter_user_id)
    order by id
    for update
  ) locked;

  if v_found_count <> 2 then
    return jsonb_build_object('ok', false, 'reason', 'user_not_found');
  end if;

  if exists (select 1 from public.stamps where referred_user_id = p_invited_user_id) then
    return jsonb_build_object('ok', false, 'reason', 'already_awarded');
  end if;

  update public.profiles
  set referred_by = coalesce(referred_by, p_inviter_user_id)
  where id = p_invited_user_id;

  -- +2 sellos para quien invitó (ligado a referred_user_id para evitar duplicados).
  insert into public.stamps (user_id, amount, source, referred_user_id)
  values (p_inviter_user_id, 2, 'referral', p_invited_user_id);

  -- +2 sellos para el amigo invitado.
  insert into public.stamps (user_id, amount, source)
  values (p_invited_user_id, 2, 'referral');

  return jsonb_build_object(
    'ok', true,
    'invited_balance', greatest(public.wallet_balance(p_invited_user_id), 0),
    'inviter_balance', greatest(public.wallet_balance(p_inviter_user_id), 0)
  );
end;
$$;

revoke execute on function public.admin_list_customers()               from public, anon, authenticated;
revoke execute on function public.admin_add_stamp(uuid)                from public, anon, authenticated;
revoke execute on function public.admin_remove_stamp(uuid)             from public, anon, authenticated;
revoke execute on function public.admin_award_referral_both(uuid, uuid) from public, anon, authenticated;

grant execute on function public.admin_list_customers()                to service_role;
grant execute on function public.admin_add_stamp(uuid)                 to service_role;
grant execute on function public.admin_remove_stamp(uuid)              to service_role;
grant execute on function public.admin_award_referral_both(uuid, uuid) to service_role;
