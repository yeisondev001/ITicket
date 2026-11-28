begin;

-- Asignación automática (trigger tickets_asignar_automaticamente) y
-- public.tomar_ticket. Reemplaza el borrador que estaba en supabase/snippets.

create extension if not exists "basejump@supabase_test_helpers";
select plan(12);

-- Usuarios
select tests.create_supabase_user('asig_user');
select tests.create_supabase_user('asig_tecA');
select tests.create_supabase_user('asig_tecB');
select tests.create_supabase_user('asig_tecC');

insert into public.perfiles (id, nombre, rol, activo) values
  (tests.get_supabase_uid('asig_user'), 'Usuario', 'usuario', true),
  (tests.get_supabase_uid('asig_tecA'), 'Tec A',   'tecnico', true),
  (tests.get_supabase_uid('asig_tecB'), 'Tec B',   'tecnico', true),
  (tests.get_supabase_uid('asig_tecC'), 'Tec C',   'tecnico', true)
on conflict (id) do update
  set rol = excluded.rol, activo = excluded.activo, nombre = excluded.nombre;

-- cat_a: tecA y tecB. cat_b: al principio nadie. cat_c: nadie.
insert into public.categorias (nombre) values ('asig-a'), ('asig-b'), ('asig-c');
create temp table cats as select nombre, id from public.categorias where nombre like 'asig-%';

insert into public.tecnico_categorias (tecnico_id, categoria_id) values
  (tests.get_supabase_uid('asig_tecA'), (select id from cats where nombre = 'asig-a')),
  (tests.get_supabase_uid('asig_tecB'), (select id from cats where nombre = 'asig-a'));

-- tecA ya tiene dos tickets abiertos (asignados a mano: el trigger no los toca).
insert into public.tickets (titulo, descripcion, creado_por, categoria_id, asignado_a, estado) values
  ('Carga1', 'd', tests.get_supabase_uid('asig_user'), (select id from cats where nombre = 'asig-a'), tests.get_supabase_uid('asig_tecA'), 'asignado'),
  ('Carga2', 'd', tests.get_supabase_uid('asig_user'), (select id from cats where nombre = 'asig-a'), tests.get_supabase_uid('asig_tecA'), 'en_progreso');

-- Tickets nuevos, sin asignar: el trigger decide.
insert into public.tickets (titulo, descripcion, creado_por, categoria_id) values
  ('Nuevo',  'd', tests.get_supabase_uid('asig_user'), (select id from cats where nombre = 'asig-a')),
  ('Libre',  'd', tests.get_supabase_uid('asig_user'), (select id from cats where nombre = 'asig-b')),
  ('Ajeno',  'd', tests.get_supabase_uid('asig_user'), (select id from cats where nombre = 'asig-c'));
insert into public.tickets (titulo, descripcion, creado_por) values
  ('SinCat', 'd', tests.get_supabase_uid('asig_user'));

create temp table tids as select titulo, id from public.tickets;
grant all on tids to authenticated;

-- ================= TRIGGER =================
select is((select asignado_a from public.tickets where titulo = 'Nuevo'),
  tests.get_supabase_uid('asig_tecB'),
  '01 trigger: asigna al técnico con menos tickets abiertos');

select is((select estado::text from public.tickets where titulo = 'Nuevo'), 'asignado',
  '02 trigger: el ticket pasa a asignado');

select ok((select asignado_en is not null from public.tickets where titulo = 'Nuevo'),
  '03 trigger: guarda asignado_en');

select is((select asignado_a from public.tickets where titulo = 'SinCat'), null::uuid,
  '04 trigger: sin categoría no asigna');

select is((select asignado_a from public.tickets where titulo = 'Libre'), null::uuid,
  '05 trigger: sin técnicos en la categoría no asigna');

select ok(exists (select 1 from public.categorias where nombre = 'otro'),
  '06 existe la categoría otro (plan B de la IA)');

-- Ahora tecC cubre cat_b, donde está "Libre" sin asignar.
insert into public.tecnico_categorias (tecnico_id, categoria_id)
values (tests.get_supabase_uid('asig_tecC'), (select id from cats where nombre = 'asig-b'));

-- ================= TOMAR TICKET =================
select tests.authenticate_as('asig_tecC');

select is((select count(*) from public.tickets where titulo = 'Libre'), 1::bigint,
  '07 técnico: ve los tickets libres de sus categorías');

select is_empty($$ select 1 from public.tickets where titulo = 'Ajeno' $$,
  '08 técnico: no ve tickets libres de otras categorías');

select throws_ok(
  $$ select public.tomar_ticket((select id from tids where titulo = 'Ajeno')) $$,
  'P0001', 'El ticket ya fue tomado o no pertenece a una categoría permitida',
  '09 técnico: no toma tickets de otra categoría');

select lives_ok(
  $$ select public.tomar_ticket((select id from tids where titulo = 'Libre')) $$,
  '10 técnico: toma un ticket libre de su categoría');

select is((select asignado_a from public.tickets where titulo = 'Libre'),
  tests.get_supabase_uid('asig_tecC'),
  '11 técnico: el ticket queda a su nombre');

select throws_ok(
  $$ select public.tomar_ticket((select id from tids where titulo = 'Libre')) $$,
  'P0001', 'El ticket ya fue tomado o no pertenece a una categoría permitida',
  '12 técnico: no puede tomar un ticket ya tomado');

select * from finish();
rollback;
