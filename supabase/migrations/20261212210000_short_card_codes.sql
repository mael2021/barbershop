-- Códigos de tarjeta cortos y únicos: MC-XXXXX (5 caracteres después de "MC-",
-- sin letras ambiguas O/0 ni I/1).
-- 32^5 = 33,554,432 combinaciones únicas, con verificación de unicidad + UNIQUE en profiles.card_code.

create or replace function public.generate_card_code()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code     text;
  v_i        integer;
  v_pos      integer;
begin
  loop
    v_code := 'MC-';
    for v_i in 1..5 loop
      v_pos := 1 + floor(random() * length(v_alphabet))::integer;
      v_code := v_code || substr(v_alphabet, v_pos, 1);
    end loop;

    exit when not exists (select 1 from public.profiles where card_code = v_code);
  end loop;

  return v_code;
end;
$$;

revoke execute on function public.generate_card_code() from public, anon, authenticated;

alter table public.profiles
  alter column card_code set default public.generate_card_code();

-- Actualiza también los códigos existentes al formato MC-XXXXX (5 caracteres después de "MC-").
update public.profiles
set card_code = public.generate_card_code()
where length(card_code) <> 8;
