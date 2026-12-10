import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { correoEscalamiento, enviarCorreoEscalamiento } from './correo.ts'
import { crearHandlerNotificaciones } from './handler.ts'

const TICKET = { id: 7, titulo: 'Caída <del> correo', prioridad: 'P1', nivel_escalamiento: 1 }
const CONFIG = { resendApiKey: 'clave-prueba', correoSupervisor: 'uno@example.com, dos@example.com' }

const escalamiento = {
  evento: 'ticket_escalado',
  record: TICKET,
  old_record: { estado: 'nuevo', nivel_escalamiento: 0 },
}

const pedido = (cuerpo: unknown) =>
  new Request('http://localhost', {
    method: 'POST',
    headers: { 'x-iticket-token': 'secreto-prueba' },
    body: JSON.stringify(cuerpo),
  })

Deno.test('la plantilla del correo escapa el título', () => {
  const { html, asunto } = correoEscalamiento(TICKET)
  assertEquals(html.includes('Caída &lt;del&gt; correo'), true)
  assertEquals(asunto, '[ITicket] Ticket escalado a nivel 1: TCK-7 Caída <del> correo')
})

Deno.test('envía el correo a todos los destinatarios', async () => {
  let destinatarios: string[] = []
  const pedir = ((_url: string | URL | Request, opciones?: RequestInit) => {
    destinatarios = JSON.parse(String(opciones?.body)).to
    return Promise.resolve(new Response('{}', { status: 200 }))
  }) as typeof fetch

  assertEquals(await enviarCorreoEscalamiento(TICKET, CONFIG, pedir), 'enviado')
  assertEquals(destinatarios, ['uno@example.com', 'dos@example.com'])
})

Deno.test('sin secretos de Resend no llama a nadie', async () => {
  let llamadas = 0
  const pedir = (() => {
    llamadas++
    return Promise.resolve(new Response('{}', { status: 200 }))
  }) as typeof fetch

  assertEquals(await enviarCorreoEscalamiento(TICKET, {}, pedir), 'sin_configurar')
  assertEquals(llamadas, 0)
})

Deno.test('al escalar el correo sale aunque Telegram falle', async () => {
  let correos = 0
  const handler = crearHandlerNotificaciones({
    obtenerSecretoInterno: () => 'secreto-prueba',
    obtenerTokenBot: () => 'token-bot-prueba',
    buscarDestinatarios: async () => [{ chatId: 'chat-supervisor-1' }],
    enviarMensaje: () => Promise.reject(new Error('sin red')),
    enviarCorreo: async () => {
      correos++
      return 'enviado'
    },
  })

  const response = await handler(pedido(escalamiento))

  assertEquals(response.status, 502)
  assertEquals((await response.json()).correo, 'enviado')
  assertEquals(correos, 1)
})

Deno.test('al escalar el correo sale aunque Telegram no esté configurado', async () => {
  const handler = crearHandlerNotificaciones({
    obtenerSecretoInterno: () => 'secreto-prueba',
    obtenerTokenBot: () => undefined,
    buscarDestinatarios: async () => [],
    enviarMensaje: async () => {},
    enviarCorreo: async () => 'enviado',
  })

  const response = await handler(pedido(escalamiento))

  assertEquals(response.status, 200)
  assertEquals((await response.json()).correo, 'enviado')
})

Deno.test('una asignación no envía correo', async () => {
  let correos = 0
  const handler = crearHandlerNotificaciones({
    obtenerSecretoInterno: () => 'secreto-prueba',
    obtenerTokenBot: () => 'token-bot-prueba',
    buscarDestinatarios: async () => [{ chatId: 'chat-tecnico-1' }],
    enviarMensaje: async () => {},
    enviarCorreo: async () => {
      correos++
      return 'enviado'
    },
  })

  await handler(pedido({ evento: 'ticket_asignado', record: { ...TICKET, asignado_a: 'tecnico-1' } }))

  assertEquals(correos, 0)
})
