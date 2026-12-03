begin;

-- Bitácora de auditoría de tickets (#24): trigger tickets_bitacora y RLS.

create extension if not exists "basejump@supabase_test_helpers";
select plan(14);

select tests.create_supabase_user('bit_user');
select tests.create_supabase_user('bit_otro');
select tests.create_supabase_user('bit_tec');
select tests.create_supabase_user('bit_admin');

insert into public.perfiles (id, nombre, rol, activo) values
  (tests.get_supabase_uid('bit_user'),  'Bit Usuario', 'usuario',       true),
  (tests.get_supabase_uid('bit_otro'),  'Bit Otro',    'usuario',       true),
  (tests.get_supabase_uid('bit_tec'),   'Bit Tec',     'tecnico',       true),
  (tests.get_supabase_uid('bit_admin'), 'Bit Admin',   'administrador', true)
on conflict (id) do update
  set rol = excluded.rol, activo = excluded.activo, nombre = excluded.nombre;

insert into public.categorias (nombre) values ('bit-a');
insert into public.tecnico_categorias (tecnico_id, categoria_id)
values (tests.get_supabase_uid('bit_tec'), (select id from public.categorias where nombre = 'bit-a'));

-- Se crean sin sesión, como la Edge Function con service_role.
insert into public.tickets (titulo, descripcion, creado_por, categoria_id) values
  ('Bit1', 'd', tests.get_supabase_uid('bit_user'), (select id from public.categorias where nombre = 'bit-a')),
  ('Bit2', 'd', tests.get_supabase_uid('bit_user'), (select id from public.categorias where nombre = 'bit-a'));

create temp table tids as select titulo, id from public.tickets where titulo like 'Bit%';
grant all on tids to authenticated;

-- ================= CREACIÓN =================
select is(
  (select actor_id from public.bitacora
    where ticket_id = (select id from tids where titulo = 'Bit1') and accion = 'creado'),
  tests.get_supabase_uid('bit_user'),
  '01 al crear: registra como autor a quien creó el ticket');

select is(
  (select cambios -> 'asignado_a' ->> 'despues' from public.bitacora
    where ticket_id = (select id from tids where titulo = 'Bit1') and accion = 'creado'),
  tests.get_supabase_uid('bit_tec')::text,
  '02 al crear: guarda la asignación automática');

select is(
  (select cambios -> 'asignado_nombre' ->> 'despues' from public.bitacora
    where ticket_id = (select id from tids where titulo = 'Bit1') and accion = 'creado'),
  'Bit Tec',
  '03 al crear: guarda el nombre del técnico asignado');

-- Un UPDATE que solo toca updated_at no deja rastro.
update public.tickets set updated_at = now() where titulo = 'Bit1';
select is(
  (select count(*) from public.bitacora where ticket_id = (select id from tids where titulo = 'Bit1')),
  1::bigint,
  '04 un update sin cambios reales no se registra');

-- ================= CAMBIO DEL SISTEMA =================
-- Sin sesión, como lo haría una tarea programada o una Edge Function.
update public.tickets set estado = 'escalado', nivel_escalamiento = 1 where titulo = 'Bit2';
select ok(
  exists (select 1 from public.bitacora
           where ticket_id = (select id from tids where titulo = 'Bit2')
             and cambios -> 'estado' ->> 'despues' = 'escalado'
             and actor_id is null),
  '05 un cambio sin sesión queda registrado a nombre del sistema');

-- ================= TÉCNICO =================
select tests.authenticate_as('bit_tec');
update public.tickets set estado = 'en_progreso' where titulo = 'Bit1';

select ok(
  exists (select 1 from public.bitacora
           where ticket_id = (select id from tids where titulo = 'Bit1')
             and accion = 'actualizado'
             and actor_id = tests.get_supabase_uid('bit_tec')
             and cambios -> 'estado' = '{"antes": "asignado", "despues": "en_progreso"}'::jsonb),
  '06 técnico: el cambio de estado guarda quién, antes y después');

select ok(
  not exists (select 1 from public.bitacora
               where ticket_id = (select id from tids where titulo = 'Bit1')
                 and cambios ? 'updated_at'),
  '07 updated_at no aparece en los cambios');

select throws_ok(
  $$ insert into public.bitacora (ticket_id, accion) values (1, 'creado') $$,
  '42501', null,
  '08 nadie escribe en la bitácora desde la API');

select throws_ok(
  $$ update public.bitacora set accion = 'eliminado' $$,
  '42501', null,
  '09 nadie modifica la bitácora desde la API');

select throws_ok(
  $$ delete from public.bitacora $$,
  '42501', null,
  '10 nadie borra la bitácora desde la API');

-- ================= VISIBILIDAD =================
select tests.authenticate_as('bit_user');
select isnt_empty(
  $$ select 1 from public.bitacora where ticket_id = (select id from tids where titulo = 'Bit1') $$,
  '11 el creador ve la bitácora de su ticket');

select tests.authenticate_as('bit_otro');
select is_empty(
  $$ select 1 from public.bitacora where ticket_id = (select id from tids where titulo = 'Bit1') $$,
  '12 otro usuario no ve la bitácora de un ticket ajeno');

-- ================= BORRADO =================
select tests.authenticate_as('bit_admin');
delete from public.tickets where titulo = 'Bit1';

select ok(
  exists (select 1 from public.bitacora
           where ticket_id = (select id from tids where titulo = 'Bit1')
             and accion = 'eliminado'
             and actor_id = tests.get_supabase_uid('bit_admin')),
  '13 admin: el borrado queda registrado con su nombre');

select is(
  (select count(*) from public.bitacora where ticket_id = (select id from tids where titulo = 'Bit1')),
  3::bigint,
  '14 admin: el historial del ticket borrado se conserva');

select * from finish();
rollback;
