// Correo de escalamiento al supervisor por Resend (#27). Va aparte de Telegram:
// si un canal falla o no está configurado, el otro se envía igual.
import type { TicketMensaje } from './mensajes.ts'

export interface ConfiguracionCorreo {
  resendApiKey?: string
  correoSupervisor?: string // uno o varios separados por coma
  correoRemitente?: string
}

export type ResultadoCorreo = 'enviado' | 'fallido' | 'sin_configurar'

const REMITENTE_POR_DEFECTO = 'ITicket <onboarding@resend.dev>'

// El título lo escribe el usuario: se escapa antes de meterlo en HTML.
const escapar = (texto: string) => texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function correoEscalamiento(ticket: TicketMensaje) {
  const nivel = ticket.nivel_escalamiento ?? 0
  const encabezado = `Ticket escalado${nivel > 0 ? ` a nivel ${nivel}` : ''}`
  const filas: [string, string][] = [
    ['Ticket', `TCK-${ticket.id}`],
    ['Título', ticket.titulo],
    ['Prioridad', ticket.prioridad || 'Sin definir'],
    ['Nivel de escalamiento', String(nivel)],
  ]
  const cierre = 'El ticket no se atendió dentro de su SLA. Revísalo en ITicket.'
  return {
    // El asunto va en una sola línea.
    asunto: `[ITicket] ${encabezado}: TCK-${ticket.id} ${ticket.titulo}`.replace(/\s+/g, ' ').slice(0, 150),
    texto: `${encabezado}\n\n${filas.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${cierre}`,
    html:
      `<div style="font-family:sans-serif;color:#111">` +
      `<h2 style="color:#b91c1c">${encabezado}</h2>` +
      `<table cellpadding="6">` +
      filas.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${escapar(v)}</td></tr>`).join('') +
      `</table><p>${cierre}</p></div>`,
  }
}

// Nunca lanza: devuelve el resultado para que no afecte el envío por Telegram.
export async function enviarCorreoEscalamiento(
  ticket: TicketMensaje,
  config: ConfiguracionCorreo,
  realizarFetch: typeof fetch = fetch,
): Promise<ResultadoCorreo> {
  const destinatarios = (config.correoSupervisor ?? '').split(',').map((c) => c.trim()).filter(Boolean)
  if (!config.resendApiKey || destinatarios.length === 0) return 'sin_configurar'

  const { asunto, texto, html } = correoEscalamiento(ticket)
  try {
    const respuesta = await realizarFetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.resendApiKey}` },
      body: JSON.stringify({
        from: config.correoRemitente || REMITENTE_POR_DEFECTO,
        to: destinatarios,
        subject: asunto,
        text: texto,
        html,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (respuesta.ok) return 'enviado'
    console.error(`Resend rechazó el correo (${respuesta.status}): ${await respuesta.text()}`)
  } catch (error) {
    console.error(`No se pudo conectar con Resend: ${error instanceof Error ? error.name : 'error'}`)
  }
  return 'fallido'
}
