-- Escalamiento automático por SLA (#22).
--
-- La primera versión (20261021000000) la borró 20261022221339_remote_schema.sql.
-- Esta la rehace con niveles y con el aviso por Telegram.
--
-- Niveles: al vencer el SLA el ticket pasa a "escalado", nivel 1. Si sigue sin
-- resolverse, sube un nivel cada vez que pasa de nuevo el tiempo de su SLA
-- (P1: cada hora, P2: cada 4 horas...), hasta el nivel 3.
-- Cada cambio queda en la bitácora a nombre del sistema (#24).

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

create or replace function public.escalar_tickets_vencidos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
begin
  with objetivo as (
    select t.id,
           least(3, 1 + floor(
             extract(epoch from (now() - t.sla_vence_en))
             -- Duración del SLA del ticket; mínimo 15 minutos por si las fechas vienen raras.
             / greatest(extract(epoch from (t.sla_vence_en - t.created_at)), 900)
           ))::smallint as nivel
      from public.tickets t
     where t.estado in ('nuevo', 'asignado', 'en_progreso', 'escalado')
       and t.sla_vence_en is not null
       and t.sla_vence_en < now()
  )
  update public.tickets t
     set estado = 'escalado',
         nivel_escalamiento = o.nivel
    from objetivo o
   where t.id = o.id
     -- Solo sube: si el técnico ya lo retomó en este nivel, no se le vuelve a tocar.
     and t.nivel_escalamiento < o.nivel;

  get diagnostics v_total = row_count;
  return v_total;
end;
$$;

revoke all on function public.escalar_tickets_vencidos() from public, anon, authenticated, service_role;

-- Aviso por Telegram (Edge Function enviar-notificacion) cuando un ticket
-- escala o sube de nivel, sea por el cron o a mano.
--
-- La dirección del proyecto y el token interno se leen del Vault de Supabase;
-- nunca van en el código. Si faltan, no se avisa y el escalamiento sigue igual.
-- Se cargan una vez por proyecto desde el SQL Editor:
--   select vault.create_secret('https://<ref>.supabase.co', 'iticket_url_proyecto');
--   select vault.create_secret('<mismo valor que ITICKET_INTERNAL_TOKEN>', 'iticket_token_interno');
create or replace function public.avisar_escalamiento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_token text;
begin
  if new.estado <> 'escalado'
     or (old.estado = 'escalado' and new.nivel_escalamiento <= old.nivel_escalamiento) then
    return new;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'iticket_url_proyecto';
  select decrypted_secret into v_token from vault.decrypted_secrets where name = 'iticket_token_interno';
  if v_url is null or v_token is null then
    return new;
  end if;

  perform net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/enviar-notificacion',
    body := jsonb_build_object(
      'type', 'UPDATE',
      'record', jsonb_build_object(
        'id', new.id,
        'titulo', new.titulo,
        'estado', new.estado,
        'prioridad', new.prioridad,
        'nivel_escalamiento', new.nivel_escalamiento),
      'old_record', jsonb_build_object(
        'estado', old.estado,
        'nivel_escalamiento', old.nivel_escalamiento)),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-iticket-token', v_token)
  );
  return new;
end;
$$;

revoke all on function public.avisar_escalamiento() from public, anon, authenticated, service_role;

-- El webhook "enviar-notificacion" que se haya creado a mano desde la web
-- haría el mismo aviso dos veces: este trigger lo reemplaza.
drop trigger if exists "enviar-notificacion" on public.tickets;
drop trigger if exists tickets_avisar_escalamiento on public.tickets;

create trigger tickets_avisar_escalamiento
after update of estado, nivel_escalamiento on public.tickets
for each row
execute function public.avisar_escalamiento();

-- Tarea programada: cada 5 minutos. Se quita la de la versión anterior.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'vigilar-sla-tickets') then
    perform cron.unschedule('vigilar-sla-tickets');
  end if;
  if exists (select 1 from cron.job where jobname = 'escalar-tickets-sla') then
    perform cron.unschedule('escalar-tickets-sla');
  end if;
end $$;

select cron.schedule('escalar-tickets-sla', '*/5 * * * *', 'select public.escalar_tickets_vencidos();');
