-- Bloquea cambios a nombre completo y teléfono en profiles una vez registrados.
-- Si una cuenta antigua (p. ej. creada antes) tiene el campo vacío, permite
-- completarlo una sola vez; después ni el frontend ni la API permiten cambiarlo.

drop policy if exists "Clientes editan su perfil" on public.profiles;
create policy "Clientes completan perfil vacío" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (full_name = '' or phone is null))
  with check (id = (select auth.uid()));

create or replace function public.lock_profile_contact_fields()
returns trigger
language plpgsql
as $$
begin
  -- Permite cambios administrativos desde service_role o SQL Editor.
  if current_setting('request.jwt.claim.role', true) = 'authenticated' then
    if old.full_name is not null and trim(old.full_name) <> '' then
      new.full_name := old.full_name;
    end if;
    if old.phone is not null and old.phone <> '' then
      new.phone := old.phone;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists lock_profile_contact_fields_trigger on public.profiles;
create trigger lock_profile_contact_fields_trigger
  before update on public.profiles
  for each row execute function public.lock_profile_contact_fields();
