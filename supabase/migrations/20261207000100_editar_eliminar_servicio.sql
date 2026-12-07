-- Catálogo de servicios críticos (#23): editar y eliminar un servicio junto con
-- su playbook, en una sola transacción. Completan a crear_servicio_con_playbook
-- (20261105120300) para que la pantalla de servicios tenga el CRUD completo.
--
-- Solo supervisores y administradores, igual que las políticas de servicios y
-- playbooks. Las validaciones repiten las de crear_servicio_con_playbook y las
-- de las tablas (rto/rpo > 0, descripción obligatoria desde 20261201175009).

create or replace function public.actualizar_servicio_con_playbook(
  p_id bigint,
  p_nombre text,
  p_descripcion text,
  p_es_critico boolean,
  p_rto_minutos integer,
  p_rpo_minutos integer,
  p_titulo_playbook text,
  p_pasos_playbook text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_servicio public.servicios;
  v_playbook public.playbooks;
begin
  if coalesce(public.rol_actual()::text, '') not in ('administrador', 'supervisor') then
    raise exception 'No tienes permisos para editar servicios';
  end if;

  if nullif(trim(p_nombre), '') is null then
    raise exception 'El nombre del servicio es obligatorio';
  end if;
  if nullif(trim(p_descripcion), '') is null then
    raise exception 'La descripción del servicio es obligatoria';
  end if;
  if p_rto_minutos is null or p_rto_minutos <= 0 then
    raise exception 'El RTO debe ser mayor que cero';
  end if;
  if p_rpo_minutos is null or p_rpo_minutos <= 0 then
    raise exception 'El RPO debe ser mayor que cero';
  end if;
  if nullif(trim(p_titulo_playbook), '') is null then
    raise exception 'El título del playbook es obligatorio';
  end if;
  if nullif(trim(p_pasos_playbook), '') is null then
    raise exception 'Los pasos del playbook son obligatorios';
  end if;

  update public.servicios
     set nombre = trim(p_nombre),
         descripcion = trim(p_descripcion),
         es_critico = coalesce(p_es_critico, false),
         rto_minutos = p_rto_minutos,
         rpo_minutos = p_rpo_minutos
   where id = p_id
  returning * into v_servicio;

  if not found then
    raise exception 'El servicio no existe';
  end if;

  -- Un servicio creado desde la web de Supabase puede no tener playbook todavía.
  update public.playbooks
     set titulo = trim(p_titulo_playbook),
         pasos = trim(p_pasos_playbook)
   where servicio_id = p_id
  returning * into v_playbook;

  if not found then
    insert into public.playbooks (servicio_id, titulo, pasos)
    values (p_id, trim(p_titulo_playbook), trim(p_pasos_playbook))
    returning * into v_playbook;
  end if;

  return jsonb_build_object('servicio', to_jsonb(v_servicio), 'playbook', to_jsonb(v_playbook));
end;
$$;

-- Borra el servicio y su playbook. Si algún ticket lo usa, no se borra: el
-- ticket perdería el dato del servicio afectado (la llave es ON DELETE RESTRICT).
create or replace function public.eliminar_servicio(p_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tickets integer;
begin
  if coalesce(public.rol_actual()::text, '') not in ('administrador', 'supervisor') then
    raise exception 'No tienes permisos para eliminar servicios';
  end if;

  select count(*) into v_tickets from public.tickets where servicio_id = p_id;
  if v_tickets > 0 then
    raise exception 'No se puede eliminar: % ticket(s) tienen este servicio', v_tickets;
  end if;

  delete from public.playbooks where servicio_id = p_id;
  delete from public.servicios where id = p_id;

  if not found then
    raise exception 'El servicio no existe';
  end if;
end;
$$;

revoke all on function public.actualizar_servicio_con_playbook(bigint, text, text, boolean, integer, integer, text, text) from public, anon;
grant execute on function public.actualizar_servicio_con_playbook(bigint, text, text, boolean, integer, integer, text, text) to authenticated;

revoke all on function public.eliminar_servicio(bigint) from public, anon;
grant execute on function public.eliminar_servicio(bigint) to authenticated;
