import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { enviarCorreoEscalamiento } from './correo.ts'
import { crearHandlerNotificaciones } from './handler.ts'
import type { EventoNotificacion } from './mensajes.ts'
import { enviarMensajeTelegram } from './telegram.ts'

async function buscarDestinatarios(evento: EventoNotificacion): Promise<{ chatId: string }[]> {
  const url = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !serviceRoleKey) throw new Error('Configuración de Supabase incompleta')

  const admin = createClient(url, serviceRoleKey)
  const destinatarios: { chatId: string }[] = []

  if (evento.evento === 'ticket_asignado') {
    const { data, error } = await admin
      .from('perfiles')
      .select('telegram_chat_id')
      .eq('id', evento.record.asignado_a)
      .eq('rol', 'tecnico')
      .eq('activo', true)
      .maybeSingle()
    if (error) throw new Error('No se pudo consultar el chat del técnico asignado')
    if (data?.telegram_chat_id) destinatarios.push({ chatId: data.telegram_chat_id })
    return destinatarios
  }

  const { data: supervisores, error: errorSupervisores } = await admin
    .from('perfiles')
    .select('telegram_chat_id')
    .eq('rol', 'supervisor')
    .eq('activo', true)
    .not('telegram_chat_id', 'is', null)
  if (errorSupervisores) throw new Error('No se pudieron consultar los chats de supervisores')
  destinatarios.push(...supervisores.flatMap((perfil) =>
    perfil.telegram_chat_id ? [{ chatId: perfil.telegram_chat_id }] : []
  ))

  const tecnicoId = evento.record.asignado_a
  if (tecnicoId) {
    const { data: tecnico, error: errorTecnico } = await admin
      .from('perfiles')
      .select('telegram_chat_id')
      .eq('id', tecnicoId)
      .eq('rol', 'tecnico')
      .eq('activo', true)
      .maybeSingle()
    if (errorTecnico) throw new Error('No se pudo consultar el chat del técnico asignado')
    if (tecnico?.telegram_chat_id) destinatarios.push({ chatId: tecnico.telegram_chat_id })
  }

  return destinatarios
}

const handler = crearHandlerNotificaciones({
  obtenerSecretoInterno: () => Deno.env.get('ITICKET_INTERNAL_TOKEN'),
  obtenerTokenBot: () => Deno.env.get('TELEGRAM_BOT_TOKEN'),
  buscarDestinatarios,
  enviarMensaje: enviarMensajeTelegram,
  enviarCorreo: (ticket) =>
    enviarCorreoEscalamiento(ticket, {
      resendApiKey: Deno.env.get('RESEND_API_KEY'),
      correoSupervisor: Deno.env.get('CORREO_SUPERVISOR'),
      correoRemitente: Deno.env.get('CORREO_REMITENTE'),
    }),
})

serve(handler)
