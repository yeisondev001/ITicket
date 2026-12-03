-- Restaura permisos y validaciones que se perdieron en 20261201175009_remote_schema.sql.
--
-- Esa migración se generó comparando con la base remota y arrastró cambios
-- hechos a mano desde la web de Supabase. No se edita (ya está aplicada): esta
-- migración la corrige. Lo que sí era intencional se deja como está: la
-- columna tickets.servicio_id, created_at en servicios y playbooks, y las
-- validaciones rto/rpo > 0.

-- ============ Permisos de la API ============

-- clasificaciones_ia: la app solo la lee. La escribe la Edge Function con
-- service_role. TRUNCATE no pasa por RLS: nadie desde la API debe tenerlo.
revoke all on table public.clasificaciones_ia from anon, authenticated;
grant select on table public.clasificaciones_ia to authenticated;

-- service_role (Edge Functions y scripts del servidor) había perdido
-- INSERT/UPDATE/DELETE en estas tablas. Se devuelve lo que Supabase le da por defecto.
grant select, insert, update, delete on table
  public.perfiles,
  public.categorias,
  public.servicios,
  public.clasificaciones_ia
to service_role;

-- La política creada desde la web daba lectura a PUBLIC (incluido anon).
-- servicios_select ya cubre a los usuarios con sesión.
drop policy if exists "Enable read access for all users" on public.servicios;

-- ============ Validaciones de servicios y playbooks ============

alter table public.servicios
  alter column es_critico set default false;

update public.playbooks set updated_at = now() where updated_at is null;
alter table public.playbooks
  alter column updated_at set not null;

-- Las validaciones se agregan NOT VALID para que la migración no falle si en
-- la base remota quedó algún dato viejo que no las cumple; después se intenta
-- validarlas. Si un dato no cumple, la validación queda pendiente (aviso en el
-- log) pero ya se aplica a toda fila nueva o modificada.
alter table public.servicios drop constraint if exists servicios_nombre_check;
alter table public.servicios
  add constraint servicios_nombre_check check (char_length(trim(nombre)) > 0) not valid;

alter table public.servicios drop constraint if exists servicios_rpo_requerido;
alter table public.servicios
  add constraint servicios_rpo_requerido check (rpo_minutos is not null) not valid;

alter table public.playbooks drop constraint if exists playbooks_servicio_requerido;
alter table public.playbooks
  add constraint playbooks_servicio_requerido check (servicio_id is not null) not valid;

alter table public.playbooks drop constraint if exists playbooks_titulo_check;
alter table public.playbooks
  add constraint playbooks_titulo_check check (titulo is not null and char_length(trim(titulo)) > 0) not valid;

alter table public.playbooks drop constraint if exists playbooks_pasos_check;
alter table public.playbooks
  add constraint playbooks_pasos_check check (pasos is not null and char_length(trim(pasos)) > 0) not valid;

do $$
declare
  v record;
begin
  for v in
    select * from (values
      ('servicios', 'servicios_nombre_check'),
      ('servicios', 'servicios_rpo_requerido'),
      ('playbooks', 'playbooks_servicio_requerido'),
      ('playbooks', 'playbooks_titulo_check'),
      ('playbooks', 'playbooks_pasos_check')
    ) as t(tabla, restriccion)
  loop
    begin
      execute format('alter table public.%I validate constraint %I', v.tabla, v.restriccion);
    exception when check_violation then
      raise notice 'Hay filas viejas en % que no cumplen %; revisarlas a mano.', v.tabla, v.restriccion;
    end;
  end loop;
end $$;
