-- Bitácora de auditoría de tickets (#24).
--
-- Un trigger guarda quién cambió qué y cuándo en cada alta, cambio o borrado
-- de un ticket. Nadie escribe en la bitácora desde la API: solo el trigger.
-- No tiene llave foránea a tickets para que el registro de un ticket borrado
-- se conserve.

create table public.bitacora (
  id bigint generated always as identity primary key,
  ticket_id bigint not null,
  -- null = lo hizo el sistema (pg_cron, Edge Functions con service_role).
  actor_id uuid references public.perfiles(id) on delete set null,
  accion text not null check (accion in ('creado', 'actualizado', 'eliminado')),
  -- { "columna": { "antes": ..., "despues": ... } }. asignado_nombre y
  -- categoria_nombre se agregan para mostrar el historial sin más consultas.
  cambios jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index bitacora_ticket_idx on public.bitacora (ticket_id, created_at);

alter table public.bitacora enable row level security;

-- Cada quien ve la bitácora de los tickets que ya puede ver; supervisor y
-- administrador la ven completa, incluidos los tickets borrados.
create policy bitacora_select on public.bitacora
  for select to authenticated
  using (
    (select public.rol_actual()) = any (array['supervisor', 'administrador']::public.rol_usuario[])
    or exists (select 1 from public.tickets t where t.id = bitacora.ticket_id)
  );

revoke all on table public.bitacora from anon, authenticated;
grant select on table public.bitacora to authenticated;

create or replace function public.registrar_bitacora_ticket()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_antes jsonb;
  v_despues jsonb;
  v_cambios jsonb;
begin
  if tg_op = 'DELETE' then
    insert into public.bitacora (ticket_id, actor_id, accion, cambios)
    values (old.id, v_actor, 'eliminado',
            jsonb_build_object('titulo', jsonb_build_object('antes', old.titulo, 'despues', null)));
    return old;
  end if;

  if tg_op = 'INSERT' then
    -- Al crear se guarda el estado inicial, incluida la asignación automática.
    v_antes := '{}'::jsonb;
    v_despues := jsonb_strip_nulls(jsonb_build_object(
      'estado', new.estado,
      'prioridad', new.prioridad,
      'categoria_id', new.categoria_id,
      'asignado_a', new.asignado_a,
      'origen', new.origen));
    -- La Edge Function crea el ticket con service_role: el autor es quien lo pidió.
    v_actor := coalesce(v_actor, new.creado_por);
  else
    v_antes := to_jsonb(old) - 'updated_at';
    v_despues := to_jsonb(new) - 'updated_at';
  end if;

  select coalesce(jsonb_object_agg(clave, jsonb_build_object('antes', v_antes -> clave, 'despues', v_despues -> clave)), '{}'::jsonb)
    into v_cambios
    from (select jsonb_object_keys(v_antes || v_despues) as clave) claves
   where v_antes -> clave is distinct from v_despues -> clave;

  -- Un UPDATE que no cambia nada (o solo updated_at) no deja rastro.
  if tg_op = 'UPDATE' and v_cambios = '{}'::jsonb then
    return new;
  end if;

  if v_cambios ? 'asignado_a' then
    v_cambios := v_cambios || jsonb_build_object('asignado_nombre', jsonb_build_object(
      'antes', (select p.nombre from public.perfiles p where p.id = (v_cambios -> 'asignado_a' ->> 'antes')::uuid),
      'despues', (select p.nombre from public.perfiles p where p.id = (v_cambios -> 'asignado_a' ->> 'despues')::uuid)));
  end if;

  if v_cambios ? 'categoria_id' then
    v_cambios := v_cambios || jsonb_build_object('categoria_nombre', jsonb_build_object(
      'antes', (select c.nombre from public.categorias c where c.id = (v_cambios -> 'categoria_id' ->> 'antes')::smallint),
      'despues', (select c.nombre from public.categorias c where c.id = (v_cambios -> 'categoria_id' ->> 'despues')::smallint)));
  end if;

  insert into public.bitacora (ticket_id, actor_id, accion, cambios)
  values (new.id, v_actor,
          case when tg_op = 'INSERT' then 'creado' else 'actualizado' end,
          v_cambios);
  return new;
end;
$$;

revoke all on function public.registrar_bitacora_ticket() from public, anon, authenticated, service_role;

drop trigger if exists tickets_bitacora on public.tickets;

create trigger tickets_bitacora
after insert or update or delete on public.tickets
for each row
execute function public.registrar_bitacora_ticket();
