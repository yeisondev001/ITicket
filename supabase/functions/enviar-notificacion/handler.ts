import type { ResultadoCorreo } from './correo.ts'
import { crearMensajeNotificacion, type EventoNotificacion, type TicketMensaje } from './mensajes.ts'

interface Destinatario {
  chatId: string
}

interface DependenciasNotificaciones {
  obtenerSecretoInterno: () => string | undefined
  obtenerTokenBot: () => string | undefined
  buscarDestinatarios: (evento: EventoNotificacion) => Promise<Destinatario[]>
  enviarMensaje: (tokenBot: string, chatId: string, texto: string) => Promise<void>
  // Correo al supervisor; solo se usa en los escalamientos.
  enviarCorreo?: (ticket: TicketMensaje) => Promise<ResultadoCorreo>
}

const json = (cuerpo: unknown, status: number) =>
  new Response(JSON.stringify(cuerpo), {
	status,
	headers: { 'Content-Type': 'application/json' },
  })

function compararSecretos(a: string, b: string): boolean {
  const codificador = new TextEncoder()
  const bytesA = codificador.encode(a)
  const bytesB = codificador.encode(b)
  let diferencia = bytesA.length ^ bytesB.length
  const longitud = Math.max(bytesA.length, bytesB.length)

  for (let indice = 0; indice < longitud; indice += 1) {
	diferencia |= (bytesA[indice] ?? 0) ^ (bytesB[indice] ?? 0)
  }

  return diferencia === 0
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor)
}

function validarEvento(valor: unknown): EventoNotificacion | null {
  if (!esObjeto(valor) || !esObjeto(valor.record)) return null

  const record = valor.record
  if (!Number.isSafeInteger(record.id) || Number(record.id) <= 0 || typeof record.titulo !== 'string') return null

  const ticket = {
	id: Number(record.id),
	titulo: record.titulo,
	prioridad: typeof record.prioridad === 'string' ? record.prioridad : null,
	nivel_escalamiento: Number.isSafeInteger(record.nivel_escalamiento)
	  ? Number(record.nivel_escalamiento)
	  : 0,
  }

  if (valor.evento === 'ticket_asignado') {
    if (typeof record.asignado_a !== 'string' || record.asignado_a.length === 0) return null
    return { evento: valor.evento, record: { ...ticket, asignado_a: record.asignado_a } }
  }

  if (valor.evento !== 'ticket_escalado' || !esObjeto(valor.old_record)) return null

  return {
	evento: valor.evento,
	record: { ...ticket, asignado_a: typeof record.asignado_a === 'string' ? record.asignado_a : null },
	old_record: {
	  estado: typeof valor.old_record.estado === 'string' ? valor.old_record.estado : null,
	  nivel_escalamiento: Number.isSafeInteger(valor.old_record.nivel_escalamiento)
		? Number(valor.old_record.nivel_escalamiento)
		: 0,
	},
  }
}

function esEscalamientoNuevo(evento: EventoNotificacion): boolean {
  if (evento.evento !== 'ticket_escalado') return true
  return evento.old_record.estado !== 'escalado' ||
	(evento.record.nivel_escalamiento ?? 0) > (evento.old_record.nivel_escalamiento ?? 0)
}

async function avisarPorTelegram(
  dependencias: DependenciasNotificaciones,
  evento: EventoNotificacion,
): Promise<Response> {
  const tokenBot = dependencias.obtenerTokenBot()
  if (!tokenBot) return json({ error: 'Falta TELEGRAM_BOT_TOKEN en los secretos de Supabase' }, 500)

  try {
    const destinatarios = await dependencias.buscarDestinatarios(evento)
    const unicos = [...new Set(destinatarios.map((destinatario) => destinatario.chatId).filter(Boolean))]
    if (unicos.length === 0) {
      console.warn('enviar-notificacion: no hay destinatarios con chat de Telegram configurado')
      return json({ ok: true, enviados: 0, omitidos: true }, 200)
    }

    const resultados = await Promise.allSettled(
      unicos.map((chatId) => dependencias.enviarMensaje(tokenBot, chatId, crearMensajeNotificacion(evento))),
    )
    const enviados = resultados.filter((resultado) => resultado.status === 'fulfilled').length
    const fallidos = resultados.length - enviados

    if (fallidos > 0) {
      console.error(`enviar-notificacion: falló el envío a ${fallidos} de ${resultados.length} chats`)
      return json({ error: 'No se pudieron enviar todos los avisos', enviados, fallidos }, 502)
    }

    return json({ ok: true, enviados }, 200)
  } catch (error) {
    console.error('enviar-notificacion: error procesando el evento', error)
    return json({ error: 'No se pudo procesar la notificación' }, 500)
  }
}

export function crearHandlerNotificaciones(dependencias: DependenciasNotificaciones) {
  return async (request: Request): Promise<Response> => {
	if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

	const secreto = dependencias.obtenerSecretoInterno()
	if (!secreto) return json({ error: 'La función no está configurada' }, 500)
	if (!compararSecretos(request.headers.get('x-iticket-token') ?? '', secreto)) {
	  return json({ error: 'No autorizado' }, 401)
	}

	let cuerpo: unknown
	try {
	  cuerpo = await request.json()
	} catch {
	  return json({ error: 'JSON inválido' }, 400)
	}

	const evento = validarEvento(cuerpo)
	if (!evento) return json({ error: 'Evento de notificación inválido' }, 400)
	if (!esEscalamientoNuevo(evento)) return json({ ok: true, enviados: 0, omitidos: true }, 200)

    const correoPendiente = evento.evento === 'ticket_escalado'
      ? dependencias.enviarCorreo?.(evento.record)
      : undefined
    const [telegram, correo] = await Promise.all([avisarPorTelegram(dependencias, evento), correoPendiente])
    if (!correo || correo === 'sin_configurar') return telegram

    // Con correo: falla si el correo falla; sin bot de Telegram basta con que el correo salga.
    let status = telegram.status
    if (correo === 'fallido') status = 502
    else if (!dependencias.obtenerTokenBot()) status = 200
    return json({ ...(await telegram.json()), correo }, status)
  }
}
