begin;

-- Catálogo de servicios (#23): editar y eliminar un servicio con su playbook
-- (20261207000100_editar_eliminar_servicio.sql).

create extension if not exists "basejump@supabase_test_helpers";
select plan(13);

select tests.create_supabase_user('srv_sup');
select tests.create_supabase_user('srv_tec');
insert into public.perfiles (id, nombre, rol, activo) values
  (tests.get_supabase_uid('srv_sup'), 'Srv Supervisor', 'supervisor', true),
  (tests.get_supabase_uid('srv_tec'), 'Srv Técnico', 'tecnico', true)
on conflict (id) do update set rol = excluded.rol, activo = excluded.activo;

-- Un servicio creado desde la web, sin playbook, y otro que usa un ticket.
insert into public.servicios (nombre, descripcion, es_critico, rto_minutos, rpo_minutos) values
  ('SrvSinPlaybook', 'd', false, 60, 30),
  ('SrvConTicket', 'd', true, 30, 15);
insert into public.tickets (titulo, descripcion, creado_por, servicio_id)
values ('SrvTicket', 'd', tests.get_supabase_uid('srv_sup'),
        (select id from public.servicios where nombre = 'SrvConTicket'));

select tests.authenticate_as('srv_sup');

select public.crear_servicio_con_playbook('SrvNomina', 'Pago de empleados', true, 240, 60, 'Recuperar nómina', 'Paso 1');
create temp table srv as select id from public.servicios where nombre = 'SrvNomina';
grant select on srv to authenticated;

-- ================= EDITAR =================
select lives_ok(
  $$ select public.actualizar_servicio_con_playbook((select id from srv), 'SrvNomina2', 'Pago', false, 120, 30, 'Plan nuevo', E'Paso 1\nPaso 2') $$,
  '01 el supervisor edita el servicio y su playbook');

select is((select nombre || '/' || es_critico || '/' || rto_minutos || '/' || rpo_minutos from public.servicios where id = (select id from srv)),
  'SrvNomina2/false/120/30', '02 se guardan nombre, criticidad, RTO y RPO');

select is((select titulo || '|' || pasos from public.playbooks where servicio_id = (select id from srv)),
  E'Plan nuevo|Paso 1\nPaso 2', '03 se actualiza el playbook');

select lives_ok(
  $$ select public.actualizar_servicio_con_playbook((select id from public.servicios where nombre = 'SrvSinPlaybook'), 'SrvSinPlaybook', 'd', false, 60, 30, 'Plan', 'Paso') $$,
  '04 editar un servicio sin playbook no falla');

select is((select count(*)::int from public.playbooks p join public.servicios s on s.id = p.servicio_id where s.nombre = 'SrvSinPlaybook'),
  1, '05 y le crea su playbook');

select throws_ok(
  $$ select public.actualizar_servicio_con_playbook((select id from srv), 'X', 'd', false, 0, 30, 'T', 'P') $$,
  'P0001', 'El RTO debe ser mayor que cero', '06 el RTO debe ser mayor que cero');

select throws_ok(
  $$ select public.actualizar_servicio_con_playbook((select id from srv), 'X', '  ', false, 10, 10, 'T', 'P') $$,
  'P0001', 'La descripción del servicio es obligatoria', '07 la descripción es obligatoria');

select throws_ok(
  $$ select public.actualizar_servicio_con_playbook(-1, 'X', 'd', false, 10, 10, 'T', 'P') $$,
  'P0001', 'El servicio no existe', '08 un servicio que no existe da error');

-- ================= ELIMINAR =================
select throws_ok(
  $$ select public.eliminar_servicio((select id from public.servicios where nombre = 'SrvConTicket')) $$,
  'P0001', 'No se puede eliminar: 1 ticket(s) tienen este servicio', '09 no se borra un servicio que usa un ticket');

select lives_ok($$ select public.eliminar_servicio((select id from srv)) $$, '10 se borra un servicio sin tickets');

select is((select count(*)::int from public.servicios where id = (select id from srv))
        + (select count(*)::int from public.playbooks where servicio_id = (select id from srv)),
  0, '11 se van el servicio y su playbook');

-- ================= PERMISOS =================
select tests.authenticate_as('srv_tec');

select throws_ok(
  $$ select public.eliminar_servicio((select id from public.servicios where nombre = 'SrvSinPlaybook')) $$,
  'P0001', 'No tienes permisos para eliminar servicios', '12 un técnico no puede eliminar servicios');

select tests.clear_authentication();

select ok(not has_function_privilege('anon', 'public.actualizar_servicio_con_playbook(bigint, text, text, boolean, integer, integer, text, text)', 'execute')
      and not has_function_privilege('anon', 'public.eliminar_servicio(bigint)', 'execute'),
  '13 anon no puede ejecutar las funciones');

select * from finish();
rollback;
