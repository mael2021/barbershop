-- Al canjear el premio sorpresa al llegar al sello 10, reinicia el saldo activo
-- de la tarjeta del cliente a 0 sellos (conservando el historial de visitas y regalos).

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
    return jsonb_build_object('ok', false, 'reason', 'insufficient_stamps', 'balance', greatest(v_balance, 0));
  end if;

  insert into public.redemptions (user_id, reward, stamps_used)
  values (v_user_id, p_reward, v_balance::smallint);

  return jsonb_build_object('ok', true, 'balance', 0, 'stamps_used', v_balance);
end;
$$;
