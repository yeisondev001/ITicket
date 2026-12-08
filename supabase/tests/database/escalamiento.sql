begin;

-- Escalamiento automático por SLA (#22): public.escalar_tickets_vencidos,
-- el cron y el aviso por pg_net.

create extension if not exists "basejump@supabase_test_helpers";
select plan(18);

select tests.create_supabase_user('esc_user');
select tests.create_supabase_user('esc_tec');
select tests.create_supabase_user('esc_sup');
insert into public.perfiles (id, nombre, rol, activo, telegram_chat_id) values
  (tests.get_supabase_uid('esc_user'), 'Esc Usuario', 'usuario', true, null),
  (tests.get_supabase_uid('esc_tec'), 'Esc Técnico', 'tecnico', true, 'chat-esc-tecnico'),
  (tests.get_supabase_uid('esc_sup'), 'Esc Supervisor', 'supervisor', true, 'chat-esc-supervisor')
on conflict (id) do update set
  rol = excluded.rol,
  activo = excluded.activo,
  telegram_chat_id = excluded.telegram_chat_id;

-- Sin categoría para que la asignación automática no los toque.
-- Todos con SLA de 1 hora (sla_vence_en - created_at).
insert into public.tickets (titulo, descripcion, creado_por, estado, created_at, sla_vence_en) values
  ('EscVencido',  'd', tests.get_supabase_uid('esc_user'), 'nuevo',    now() - interval '90 minutes', now() - interval '30 minutes'),
  ('EscMuyViejo', 'd', tests.get_supabase_uid('esc_user'), 'nuevo',    now() - interval '5 hours',    now() - interval '4 hours'),
  ('EscVigente',  'd', tests.get_supabase_uid('esc_user'), 'nuevo',    now() - interval '10 minutes', now() + interval '50 minutes'),
  ('EscResuelto', 'd', tests.get_supabase_uid('esc_user'), 'resuelto', now() - interval '5 hours',    now() - interval '4 hours');
insert into public.tickets (titulo, descripcion, creado_por) values
  ('EscSinSla', 'd', tests.get_supabase_uid('esc_user'));

create temp table avisos_antes as select count(*) as n from net.http_request_queue;

-- ================= ESCALAMIENTO =================
select is(public.escalar_tickets_vencidos(), 2, '01 escala solo los tickets abiertos con el SLA vencido');

select is((select estado::text || '/' || nivel_escalamiento from public.tickets where titulo = 'EscVencido'),
  'escalado/1', '02 recién vencido: escalado, nivel 1');

select is((select nivel_escalamiento from public.tickets where titulo = 'EscMuyViejo'), 3::smallint,
  '03 vencido hace mucho: sube hasta el nivel 3 y no más');

select is((select estado::text || '/' || nivel_escalamiento from public.tickets where titulo = 'EscVigente'),
  'nuevo/0', '04 con el SLA vigente no se toca');

select is((select estado::text from public.tickets where titulo = 'EscResuelto'), 'resuelto',
  '05 un ticket resuelto no se escala');

select is((select nivel_escalamiento from public.tickets where titulo = 'EscSinSla'), 0::smallint,
  '06 sin SLA no se escala');

select is(public.escalar_tickets_vencidos(), 0, '07 correrlo otra vez no cambia nada');

-- El técnico lo retoma: en el mismo nivel no se le vuelve a escalar.
update public.tickets set estado = 'en_progreso' where titulo = 'EscVencido';
select public.escalar_tickets_vencidos();
select is((select estado::text from public.tickets where titulo = 'EscVencido'), 'en_progreso',
  '08 si el técnico lo retoma, no se escala de nuevo en el mismo nivel');

select ok(exists (
    select 1 from public.bitacora b
     where b.ticket_id = (select id from public.tickets where titulo = 'EscVencido')
       and b.actor_id is null
       and b.cambios -> 'estado' ->> 'despues' = 'escalado'
       and (b.cambios -> 'nivel_escalamiento' ->> 'despues')::int = 1),
  '09 el escalamiento queda en la bitácora a nombre del sistema');

-- ================= CRON Y PERMISOS =================
select ok(exists (select 1 from cron.job where jobname = 'escalar-tickets-sla' and command like '%escalar_tickets_vencidos%'),
  '10 la tarea programada existe');

select ok(not has_function_privilege('authenticated', 'public.escalar_tickets_vencidos()', 'execute'),
  '11 la app no puede disparar el escalamiento');

-- ================= AVISO =================
select is((select count(*) from net.http_request_queue), (select n from avisos_antes),
  '12 sin los secretos en el Vault no se manda ningún aviso');

select vault.create_secret('http://localhost:54321/', 'iticket_url_proyecto');
select vault.create_secret('token-de-prueba', 'iticket_token_interno');

update public.tickets
   set asignado_a = tests.get_supabase_uid('esc_tec'),
       sla_vence_en = now() - interval '1 minute'
 where titulo = 'EscVigente';

select is((select count(*) from net.http_request_queue), (select n + 1 from avisos_antes),
  '13 al asignar un ticket se encola el aviso al técnico');

select is(
  (select convert_from(body, 'UTF8')::jsonb ->> 'evento' from net.http_request_queue order by id desc limit 1),
  'ticket_asignado',
  '14 el evento de asignación identifica el aviso al técnico');

select public.escalar_tickets_vencidos();

select is((select count(*) from net.http_request_queue), (select n + 2 from avisos_antes),
  '15 al escalar se encola un aviso adicional');

select is(
  (select convert_from(body, 'UTF8')::jsonb ->> 'evento' from net.http_request_queue order by id desc limit 1),
  'ticket_escalado',
  '16 el escalamiento identifica el tipo de aviso');

select is(
  (select convert_from(body, 'UTF8')::jsonb -> 'record' ->> 'asignado_a' from net.http_request_queue order by id desc limit 1),
  tests.get_supabase_uid('esc_tec')::text,
  '17 el evento de escalamiento incluye al técnico asignado');

select is(
  (select url from net.http_request_queue order by id desc limit 1),
  'http://localhost:54321/functions/v1/enviar-notificacion',
  '18 el aviso va a la Edge Function enviar-notificacion');

select * from finish();
rollback;
