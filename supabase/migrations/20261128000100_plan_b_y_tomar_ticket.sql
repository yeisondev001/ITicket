-- Plan B de la clasificación con IA y arreglo de "tomar ticket".
--
-- 1. Categoría "otro": la Edge Function crear-ticket-con-clasificacion la usa
--    cuando Gemini no responde o no da una categoría válida. Así el trigger de
--    asignación automática siempre tiene una categoría con la que buscar técnico.
-- 2. proteger_columnas_ticket: el técnico solo podía cambiar estado y solución,
--    y eso hacía fallar public.tomar_ticket (que cambia asignado_a). Ahora el
--    técnico también puede asignarse un ticket que no tiene a nadie asignado.
--    Por la API no puede hacerlo directo: la política tickets_update_tecnico
--    solo le deja actualizar tickets que ya son suyos. El único camino es
--    tomar_ticket, que además revisa que el ticket sea de sus categorías.
-- 3. tickets_select_tecnico_libres: el técnico ve los tickets sin asignar de
--    sus categorías. Sin esto no podía ver los tickets que puede tomar.

insert into public.categorias (nombre, descripcion)
values ('otro', 'Tickets que no encajan en otra categoría o que la IA no pudo clasificar')
on conflict (nombre) do nothing;

create or replace function public.proteger_columnas_ticket()
  returns trigger
  language plpgsql
  set search_path to ''
  as $function$
declare
  v_rol public.rol_usuario := public.rol_actual();
  v_permitidas text[] := array['estado','solucion','resuelto_en','cerrado_en','updated_at'];
begin
  -- Usuario: solo título y descripción
  if v_rol = 'usuario'
     and (to_jsonb(new) - array['titulo','descripcion','updated_at'])
         is distinct from
         (to_jsonb(old) - array['titulo','descripcion','updated_at']) then
    raise exception 'El usuario solo puede editar titulo y descripcion';
  end if;

  -- Técnico: estado, solución y fechas de resolución/cierre. Si está tomando
  -- un ticket libre para sí mismo, también la asignación.
  if v_rol = 'tecnico' then
    if old.asignado_a is null and new.asignado_a = (select auth.uid()) then
      v_permitidas := v_permitidas || array['asignado_a','asignado_en'];
    end if;

    if (to_jsonb(new) - v_permitidas) is distinct from (to_jsonb(old) - v_permitidas) then
      raise exception 'El tecnico solo puede cambiar estado y solucion';
    end if;
  end if;

  return new;
end $function$;

revoke all on function public.proteger_columnas_ticket() from anon, authenticated, service_role;

drop policy if exists tickets_select_tecnico_libres on public.tickets;
create policy tickets_select_tecnico_libres
  on public.tickets
  for select
  to authenticated
  using (
    (select public.rol_actual()) = 'tecnico'::public.rol_usuario
    and asignado_a is null
    and exists (
      select 1
        from public.tecnico_categorias tc
       where tc.tecnico_id = (select auth.uid())
         and tc.categoria_id = tickets.categoria_id
    )
  );
