import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import {
  ErrorRespuestaGemini,
  ErrorReintentosGemini,
  ejecutarConReintentosGemini,
  MODELO_GEMINI_PRINCIPAL,
} from './reintentos_gemini.ts'

Deno.test('reintenta errores temporales y conserva el historial de intentos', async () => {
  const modelosUsados: string[] = []
  let cantidad = 0

  const resultado = await ejecutarConReintentosGemini(async (modelo) => {
	modelosUsados.push(modelo)
	cantidad += 1
	if (cantidad === 1) throw new ErrorRespuestaGemini(503)
	return 'clasificacion correcta'
  }, async () => {})

  assertEquals(resultado.resultado, 'clasificacion correcta')
  assertEquals(modelosUsados, [MODELO_GEMINI_PRINCIPAL, MODELO_GEMINI_PRINCIPAL])
  assertEquals(resultado.intentos.length, 2)
  assertEquals(resultado.intentos[0].error, 'Gemini respondió HTTP 503')
  assertEquals(resultado.intentos[1].error, null)
})

Deno.test('usa un modelo de respaldo si el principal responde 404', async () => {
  const modelosUsados: string[] = []

  const resultado = await ejecutarConReintentosGemini(async (modelo) => {
	modelosUsados.push(modelo)
	if (modelosUsados.length === 1) throw new ErrorRespuestaGemini(404)
	return 'clasificacion correcta'
  }, async () => {})

  assertEquals(modelosUsados, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'])
  assertEquals(resultado.modelo, 'gemini-3.1-flash-lite')
  assertEquals(resultado.intentos[0].error, 'Gemini respondió HTTP 404')
  assertEquals(resultado.intentos[1].error, null)
})

Deno.test('no reintenta errores de solicitud permanentes', async () => {
  let cantidad = 0

  try {
	await ejecutarConReintentosGemini(async () => {
	  cantidad += 1
	  throw new ErrorRespuestaGemini(400)
	}, async () => {})
	throw new Error('Se esperaba el error de clasificación')
  } catch (error) {
	if (!(error instanceof ErrorReintentosGemini)) throw error
	assertEquals(error.intentos.length, 1)
	assertEquals(error.intentos[0].error, 'Gemini respondió HTTP 400')
  }

  assertEquals(cantidad, 1)
})

Deno.test('limita los reintentos a tres intentos con espera incremental', async () => {
  let cantidad = 0
  const esperas: number[] = []

  try {
    await ejecutarConReintentosGemini(async () => {
      cantidad += 1
      throw new Error('Error temporal de red')
    }, async (milisegundos) => {
      esperas.push(milisegundos)
    })
    throw new Error('Se esperaba el error de clasificación')
  } catch (error) {
    if (!(error instanceof ErrorReintentosGemini)) throw error
    assertEquals(error.intentos.length, 3)
  }

  assertEquals(cantidad, 3)
  assertEquals(esperas, [300, 600])
})
