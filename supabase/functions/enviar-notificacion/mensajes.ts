export interface TicketMensaje {
  id: number
  titulo: string
  prioridad?: string | null
  nivel_escalamiento?: number | null
}

export type EventoNotificacion =
  | { evento: 'ticket_asignado'; record: TicketMensaje & { asignado_a: string } }
  | {
	  evento: 'ticket_escalado'
	  record: TicketMensaje & { asignado_a?: string | null }
	  old_record: { estado?: string | null; nivel_escalamiento?: number | null }
	}

const escaparHtml = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function crearMensajeNotificacion(evento: EventoNotificacion): string {
  const { id, titulo, prioridad } = evento.record
  const tituloSeguro = escaparHtml(titulo)
  const prioridadTexto = prioridad ? ` · ${escaparHtml(prioridad)}` : ''

  if (evento.evento === 'ticket_asignado') {
	return `<b>Nuevo ticket asignado</b>\n\n<b>${tituloSeguro}</b>\nTCK-${id}${prioridadTexto}`
  }

  const nivel = evento.record.nivel_escalamiento ?? 0
  return `<b>Ticket escalado${nivel > 0 ? ` a nivel ${nivel}` : ''}</b>\n\n<b>${tituloSeguro}</b>\nTCK-${id}${prioridadTexto}`
}
