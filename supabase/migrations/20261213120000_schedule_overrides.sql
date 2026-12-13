-- Calendario de disponibilidad administrable desde /admin:
-- Permite cerrar días completos o bloquear horas específicas sin tocar código.

create table if not exists public.schedule_overrides (
  date          text primary key check (date ~ '^\d{4}-\d{2}-\d{2}$'),
  is_closed     boolean not null default false,
  blocked_times text[] not null default '{}',
  note          text,
  updated_at    timestamptz not null default now()
);

alter table public.schedule_overrides enable row level security;

-- Lectura pública: no contiene datos personales, solo días cerrados u horarios bloqueados.
-- Escritura/borrado solo con service_role (Edge Function admin-reservations).
drop policy if exists "schedule_overrides_select_public" on public.schedule_overrides;
create policy "schedule_overrides_select_public"
  on public.schedule_overrides
  for select
  to anon, authenticated
  using (true);

-- Incluye horas bloqueadas por el administrador junto con los horarios ya reservados.
create or replace function public.get_booked_times(p_date date)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select r.time
  from public.reservations r
  where r.date = p_date
    and r.status = 'confirmed'
  union
  select unnest(s.blocked_times)
  from public.schedule_overrides s
  where s.date = to_char(p_date, 'YYYY-MM-DD');
$$;

revoke execute on function public.get_booked_times(date) from public;
grant execute on function public.get_booked_times(date) to anon, authenticated;

-- Protección en base de datos: bloquea reservas en días cerrados u horarios bloqueados.
create or replace function public.enforce_schedule_override()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_override record;
begin
  select is_closed, blocked_times
  into v_override
  from public.schedule_overrides
  where date = to_char(new.date, 'YYYY-MM-DD');

  if found then
    if v_override.is_closed then
      raise exception 'Este día está cerrado para reservaciones.' using errcode = 'P0001';
    end if;
    if new.time = any(v_override.blocked_times) then
      raise exception 'Este horario no está disponible.' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists check_schedule_override on public.reservations;
create trigger check_schedule_override
  before insert on public.reservations
  for each row
  execute function public.enforce_schedule_override();
