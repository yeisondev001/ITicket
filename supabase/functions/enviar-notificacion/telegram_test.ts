import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import { enviarMensajeTelegram } from './telegram.ts'

Deno.test('envía el mensaje al chat especificado por Bot API', async () => {
  const solicitudes: Request[] = []
  await enviarMensajeTelegram('token-prueba', 'chat-123', 'Mensaje de prueba', async (input, init) => {
	solicitudes.push(new Request(input, init))
	return Response.json({ ok: true })
  })

  const solicitud = solicitudes[0]
  assertEquals(solicitud?.url, 'https://api.telegram.org/bottoken-prueba/sendMessage')
  assertEquals(await solicitud?.json(), {
	chat_id: 'chat-123',
	text: 'Mensaje de prueba',
	parse_mode: 'HTML',
  })
})

Deno.test('propaga como error una respuesta rechazada por Telegram', async () => {
  await assertRejects(
	() => enviarMensajeTelegram('token-prueba', 'chat-123', 'Mensaje', async () => Response.json({ ok: false })),
	Error,
	'Telegram no confirmó el envío',
  )
})
