import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { crearHandlerNotificaciones } from './handler.ts'
import type { EventoNotificacion } from './mensajes.ts'

const eventoAsignado = {
  evento: 'ticket_asignado',
  record: { id: 21, titulo: 'Correo <no disponible>', prioridad: 'P2', asignado_a: 'tecnico-1' },
}

Deno.test('avisa individualmente al técnico asignado', async () => {
  const enviados: { chatId: string; texto: string }[] = []
  const handler = crearHandlerNotificaciones({
	obtenerSecretoInterno: () => 'secreto-prueba',
	obtenerTokenBot: () => 'token-bot-prueba',
	buscarDestinatarios: async () => [{ chatId: 'chat-tecnico-1' }],
	enviarMensaje: async (_token, chatId, texto) => {
	  enviados.push({ chatId, texto })
	},
  })

  const response = await handler(new Request('http://localhost', {
	method: 'POST',
	headers: { 'x-iticket-token': 'secreto-prueba' },
	body: JSON.stringify(eventoAsignado),
  }))

  assertEquals(response.status, 200)
  assertEquals(await response.json(), { ok: true, enviados: 1 })
  assertEquals(enviados, [{
	chatId: 'chat-tecnico-1',
	texto: '<b>Nuevo ticket asignado</b>\n\n<b>Correo &lt;no disponible&gt;</b>\nTCK-21 · P2',
  }])
})

Deno.test('al escalar avisa a los supervisores y al técnico sin duplicar chats', async () => {
  const enviados: string[] = []
  const evento: EventoNotificacion = {
	evento: 'ticket_escalado',
	record: {
	  id: 44,
	  titulo: 'Servicio caído',
	  prioridad: 'P1',
	  nivel_escalamiento: 2,
	  asignado_a: 'tecnico-2',
	},
	old_record: { estado: 'escalado', nivel_escalamiento: 1 },
  }
  const handler = crearHandlerNotificaciones({
	obtenerSecretoInterno: () => 'secreto-prueba',
	obtenerTokenBot: () => 'token-bot-prueba',
	buscarDestinatarios: async () => [
	  { chatId: 'chat-supervisor-1' },
	  { chatId: 'chat-tecnico-2' },
	  { chatId: 'chat-supervisor-1' },
	],
	enviarMensaje: async (_token, chatId) => { enviados.push(chatId) },
  })

  const response = await handler(new Request('http://localhost', {
	method: 'POST',
	headers: { 'x-iticket-token': 'secreto-prueba' },
	body: JSON.stringify(evento),
  }))

  assertEquals(response.status, 200)
  assertEquals(await response.json(), { ok: true, enviados: 2 })
  assertEquals(enviados, ['chat-supervisor-1', 'chat-tecnico-2'])
})

Deno.test('ignora actualizaciones de escalamiento que no aumentan el nivel', async () => {
  let destinatariosConsultados = false
  const handler = crearHandlerNotificaciones({
	obtenerSecretoInterno: () => 'secreto-prueba',
	obtenerTokenBot: () => 'token-bot-prueba',
	buscarDestinatarios: async () => {
	  destinatariosConsultados = true
	  return []
	},
	enviarMensaje: async () => {},
  })

  const response = await handler(new Request('http://localhost', {
	method: 'POST',
	headers: { 'x-iticket-token': 'secreto-prueba' },
	body: JSON.stringify({
	  evento: 'ticket_escalado',
	  record: { id: 44, titulo: 'Servicio', nivel_escalamiento: 2 },
	  old_record: { estado: 'escalado', nivel_escalamiento: 2 },
	}),
  }))

  assertEquals(response.status, 200)
  assertEquals(await response.json(), { ok: true, enviados: 0, omitidos: true })
  assertEquals(destinatariosConsultados, false)
})

Deno.test('rechaza un secreto interno incorrecto sin buscar destinatarios', async () => {
  let destinatariosConsultados = false
  const handler = crearHandlerNotificaciones({
	obtenerSecretoInterno: () => 'secreto-prueba',
	obtenerTokenBot: () => 'token-bot-prueba',
	buscarDestinatarios: async () => {
	  destinatariosConsultados = true
	  return []
	},
	enviarMensaje: async () => {},
  })

  const response = await handler(new Request('http://localhost', {
	method: 'POST',
	headers: { 'x-iticket-token': 'incorrecto' },
	body: JSON.stringify(eventoAsignado),
  }))

  assertEquals(response.status, 401)
  assertEquals(destinatariosConsultados, false)
})
