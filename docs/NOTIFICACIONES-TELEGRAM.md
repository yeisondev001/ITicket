# Notificaciones por Telegram

La Edge Function `enviar-notificacion` entrega mensajes individuales de Telegram al técnico asignado y, al escalar, a los supervisores activos y al técnico asignado. El navegador no envía mensajes ni tiene acceso a los secretos.

## Cómo funciona el envío

1. PostgreSQL detecta el evento con triggers sobre `public.tickets`:
   - al insertar un ticket que ya tenga `asignado_a` (incluida la asignación automática);
   - al cambiar `asignado_a`;
   - al cambiar un ticket a `escalado` o aumentar su `nivel_escalamiento`.
2. El trigger lee de Supabase Vault la URL del proyecto y `iticket_token_interno`, y encola una petición HTTP con `pg_net`. Es asíncrona: la escritura del ticket no espera a Telegram.
3. `enviar-notificacion` valida el encabezado `x-iticket-token` contra `ITICKET_INTERNAL_TOKEN`, consulta los perfiles activos con `telegram_chat_id` usando `SUPABASE_SERVICE_ROLE_KEY` y decide los destinatarios según el tipo de evento.
4. La función compone el texto y llama a Telegram Bot API `sendMessage`. El token del bot solo se lee de `TELEGRAM_BOT_TOKEN`, configurado en los secretos de Supabase.

El código mantiene esas responsabilidades separadas: `index.ts` conecta Supabase, `handler.ts` valida y enruta eventos, `mensajes.ts` formatea los textos y `telegram.ts` realiza la llamada HTTP a Telegram.

## Configuración inicial

1. Crea un bot con `@BotFather` y guarda el token que entrega.
2. En Supabase → **Edge Functions → Secrets**, configura `TELEGRAM_BOT_TOKEN` y `ITICKET_INTERNAL_TOKEN`. No los pongas en el frontend, el repositorio ni capturas de pantalla.
3. La migración de escalamiento utiliza Supabase Vault. Configura allí `iticket_url_proyecto` con la URL del proyecto y `iticket_token_interno` con exactamente el mismo valor de `ITICKET_INTERNAL_TOKEN`. La función no aceptará el aviso si los valores no coinciden.
4. Despliega la migración y `enviar-notificacion` mediante el flujo de CI/CD documentado en [CI-CD.md](CI-CD.md).

No se configura un `TELEGRAM_CHAT_ID` global: cada destinatario tiene su propio chat guardado en `perfiles.telegram_chat_id`.

## Asociar chats manualmente

Telegram no permite que un bot inicie una conversación privada con una persona. Cada técnico y supervisor debe:

1. Abrir el bot y enviar `/start`.
2. Un administrador obtiene el `chat.id` desde las actualizaciones del bot. En PowerShell se puede pedir el token sin mostrarlo en pantalla y consultar `getUpdates`:

   ```powershell
   $tokenSeguro = Read-Host "Token del bot" -AsSecureString
   $tokenBot = [System.Net.NetworkCredential]::new("", $tokenSeguro).Password
   $actualizaciones = Invoke-RestMethod -Uri "https://api.telegram.org/bot$tokenBot/getUpdates"
   $actualizaciones.result | ForEach-Object { $_.message.chat.id }
   ```

   Ejecuta esta consulta en un equipo de confianza. No compartas la URL completa, el token ni la respuesta completa de `getUpdates`.
3. En Supabase Table Editor, actualiza `perfiles.telegram_chat_id` con el `chat.id` correspondiente al perfil de ese técnico o supervisor. Conserva el valor como texto.

Comprueba que el perfil esté activo y que el rol sea `tecnico` o `supervisor`. Si Telegram devuelve `403`, confirma que la persona inició el bot y que el chat ID corresponde a ella.

## Reglas de destinatarios

- **Asignación:** solo el técnico activo asignado al ticket, si tiene `telegram_chat_id`.
- **Escalamiento o aumento de nivel:** todos los supervisores activos con chat configurado y el técnico activo asignado, si lo tiene. Si el mismo chat aparece más de una vez, se envía un único mensaje.
- Perfiles sin chat configurado se omiten; la respuesta y los logs de la Edge Function indican si no hubo destinatarios.
- Si algún envío falla, la función registra el resultado y responde con error para facilitar el diagnóstico. El cambio del ticket y el envío HTTP son asíncronos e independientes.

## Correo al supervisor

Al escalar un ticket, la misma función envía además un correo por Resend (`correo.ts`), independiente de Telegram: si un canal falla o no está configurado, el otro se envía igual. Las asignaciones no envían correo.

Secretos en Supabase: `RESEND_API_KEY` y `CORREO_SUPERVISOR` (varios correos separados por coma). `CORREO_REMITENTE` es opcional; por defecto es `onboarding@resend.dev`.
