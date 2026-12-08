export async function enviarMensajeTelegram(
  tokenBot: string,
  chatId: string,
  texto: string,
  realizarFetch: typeof fetch = fetch,
): Promise<void> {
  const respuesta = await realizarFetch(`https://api.telegram.org/bot${tokenBot}/sendMessage`, {
	method: 'POST',
	headers: { 'Content-Type': 'application/json' },
	body: JSON.stringify({ chat_id: chatId, text: texto, parse_mode: 'HTML' }),
	signal: AbortSignal.timeout(10_000),
  })

  if (!respuesta.ok) throw new Error('Telegram rechazó el mensaje')

  const resultado: unknown = await respuesta.json()
  if (!resultado || typeof resultado !== 'object' || !('ok' in resultado) || resultado.ok !== true) {
	throw new Error('Telegram no confirmó el envío')
  }
}
