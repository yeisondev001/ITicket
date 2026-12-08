-- Notificaciones de Telegram por perfil (#26).
-- Cada técnico y supervisor recibe el aviso en su chat privado configurado en perfiles.

create or replace function public.encolar_aviso_telegram(p_evento jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_token text;
begin
  select decrypted_secret into v_url
	from vault.decrypted_secrets
   where name = 'iticket_url_proyecto';
  select decrypted_secret into v_token
	from vault.decrypted_secrets
   where name = 'iticket_token_interno';

  if v_url is null or v_token is null then
	raise warning 'No se encoló la notificación de Telegram: faltan secretos de Vault';
	return;
  end if;

  perform net.http_post(
	url := rtrim(v_url, '/') || '/functions/v1/enviar-notificacion',
	body := p_evento,
	headers := jsonb_build_object(
	  'Content-Type', 'application/json',
	  'x-iticket-token', v_token)
  );
end;
$$;

revoke all on function public.encolar_aviso_telegram(jsonb)
  from public, anon, authenticated, service_role;

create or replace function public.avisar_asignacion_tecnico()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.asignado_a is null then
	return new;
  end if;

  if tg_op = 'UPDATE' then
	if new.asignado_a is not distinct from old.asignado_a then
	  return new;
	end if;
  end if;

  perform public.encolar_aviso_telegram(jsonb_build_object(
	'evento', 'ticket_asignado',
	'record', jsonb_build_object(
	  'id', new.id,
	  'titulo', new.titulo,
	  'prioridad', new.prioridad,
	  'asignado_a', new.asignado_a)
  ));

  return new;
end;
$$;

revoke all on function public.avisar_asignacion_tecnico()
  from public, anon, authenticated, service_role;

drop trigger if exists tickets_avisar_asignacion_despues_insert on public.tickets;
create trigger tickets_avisar_asignacion_despues_insert
after insert on public.tickets
for each row
execute function public.avisar_asignacion_tecnico();

drop trigger if exists tickets_avisar_asignacion_despues_update on public.tickets;
create trigger tickets_avisar_asignacion_despues_update
after update of asignado_a on public.tickets
for each row
execute function public.avisar_asignacion_tecnico();

create or replace function public.avisar_escalamiento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado <> 'escalado'
	 or (old.estado = 'escalado' and new.nivel_escalamiento <= old.nivel_escalamiento) then
	return new;
  end if;

  perform public.encolar_aviso_telegram(jsonb_build_object(
	'evento', 'ticket_escalado',
	'record', jsonb_build_object(
	  'id', new.id,
	  'titulo', new.titulo,
	  'estado', new.estado,
	  'prioridad', new.prioridad,
	  'nivel_escalamiento', new.nivel_escalamiento,
	  'asignado_a', new.asignado_a),
	'old_record', jsonb_build_object(
	  'estado', old.estado,
	  'nivel_escalamiento', old.nivel_escalamiento)
  ));

  return new;
end;
$$;

revoke all on function public.avisar_escalamiento()
  from public, anon, authenticated, service_role;

drop trigger if exists tickets_avisar_escalamiento on public.tickets;
create trigger tickets_avisar_escalamiento
after update of estado, nivel_escalamiento on public.tickets
for each row
execute function public.avisar_escalamiento();
