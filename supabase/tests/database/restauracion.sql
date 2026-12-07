begin;

-- Permisos y validaciones restaurados en 20261203160000 (se habían perdido en
-- 20261201175009_remote_schema.sql).

select plan(13);

-- ================= PERMISOS =================
select ok(has_table_privilege('authenticated', 'public.clasificaciones_ia', 'SELECT'),
  '01 la app puede leer clasificaciones_ia');
select ok(not has_table_privilege('authenticated', 'public.clasificaciones_ia', 'INSERT'),
  '02 la app no escribe en clasificaciones_ia');
select ok(not has_table_privilege('authenticated', 'public.clasificaciones_ia', 'TRUNCATE'),
  '03 la app no puede vaciar clasificaciones_ia');
select ok(not has_table_privilege('anon', 'public.clasificaciones_ia', 'SELECT'),
  '04 sin sesión no se lee clasificaciones_ia');

select ok(
  has_table_privilege('service_role', 'public.perfiles', 'INSERT, UPDATE, DELETE')
  and has_table_privilege('service_role', 'public.categorias', 'INSERT, UPDATE, DELETE')
  and has_table_privilege('service_role', 'public.servicios', 'INSERT, UPDATE, DELETE')
  and has_table_privilege('service_role', 'public.clasificaciones_ia', 'INSERT, UPDATE, DELETE'),
  '05 las Edge Functions (service_role) pueden escribir en sus tablas');

select is_empty(
  $$ select 1 from pg_policies where tablename = 'servicios' and policyname = 'Enable read access for all users' $$,
  '06 no queda la política que abría servicios a cualquiera');

-- ================= VALIDACIONES =================
insert into public.servicios (nombre, descripcion, rto_minutos, rpo_minutos)
values ('Servicio restauración', 'Prueba', 60, 30);

select is((select es_critico from public.servicios where nombre = 'Servicio restauración'), false,
  '07 un servicio nuevo no es crítico salvo que se diga');

select throws_ok(
  $$ insert into public.servicios (nombre, descripcion, rto_minutos, rpo_minutos) values ('   ', 'x', 60, 30) $$,
  '23514', null,
  '08 un servicio necesita nombre');

select throws_ok(
  $$ insert into public.servicios (nombre, descripcion, rto_minutos) values ('Sin RPO', 'x', 60) $$,
  '23514', null,
  '09 un servicio necesita RPO');

select throws_ok(
  $$ insert into public.playbooks (servicio_id, titulo, pasos)
     values ((select id from public.servicios where nombre = 'Servicio restauración'), '  ', 'Paso 1') $$,
  '23514', null,
  '10 un playbook necesita título');

select throws_ok(
  $$ insert into public.playbooks (servicio_id, titulo, pasos)
     values ((select id from public.servicios where nombre = 'Servicio restauración'), 'Recuperar', null) $$,
  '23514', null,
  '11 un playbook necesita pasos');

select throws_ok(
  $$ insert into public.playbooks (titulo, pasos) values ('Sin servicio', 'Paso 1') $$,
  '23514', null,
  '12 un playbook necesita servicio');

select lives_ok(
  $$ insert into public.playbooks (servicio_id, titulo, pasos)
     values ((select id from public.servicios where nombre = 'Servicio restauración'), 'Recuperar', 'Paso 1') $$,
  '13 un playbook completo se guarda');

select * from finish();
rollback;
