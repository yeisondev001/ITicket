// Pruebas de la clasificación con IA (#19). Corren con `deno test` en el CI,
// sin llamar a Gemini ni a la base de datos.
import { assert, assertEquals, assertFalse, assertThrows } from 'jsr:@std/assert@1'
import {
  type Clasificacion,
  conReintentos,
  ErrorGemini,
  esAceptada,
  esPasajero,
  extraerJson,
  prioridadDe,
  prioridadFinal,
  validarClasificacion,
  venceSla,
} from './clasificacion.ts'

const VALIDA: Clasificacion = {
  categoria: 'hardware',
  impacto: 'bajo',
  urgencia: 'baja',
  confianza: 0.95,
  explicacion: 'Impresora con atasco; hay otra disponible en otro piso.',
}

const clasificacion = (cambios: Partial<Clasificacion> = {}): Clasificacion =>
  ({ ...VALIDA, ...cambios })

// --- Esquema de la respuesta de Gemini --------------------------------------

Deno.test('esquema: acepta una respuesta válida', () => {
  assertEquals(validarClasificacion(VALIDA), VALIDA)
})

Deno.test('esquema: acepta la respuesta sin confianza (queda en null)', () => {
  const { confianza: _, ...sinConfianza } = VALIDA
  assertEquals(validarClasificacion(sinConfianza).confianza, null)
})

Deno.test('esquema: recorta los espacios de la explicación', () => {
  assertEquals(validarClasificacion({ ...VALIDA, explicacion: '  Red caída.  ' }).explicacion, 'Red caída.')
})

const invalidas: [string, unknown, string][] = [
  ['null', null, 'no devolvió un objeto'],
  ['texto', 'hardware', 'no devolvió un objeto'],
  ['arreglo', [VALIDA], 'no devolvió un objeto'],
  ['categoría inventada', { ...VALIDA, categoria: 'impresoras' }, 'fuera de los catálogos'],
  ['categoría en mayúsculas', { ...VALIDA, categoria: 'Hardware' }, 'fuera de los catálogos'],
  ['impacto inválido', { ...VALIDA, impacto: 'critico' }, 'fuera de los catálogos'],
  ['urgencia inválida', { ...VALIDA, urgencia: 'urgente' }, 'fuera de los catálogos'],
  ['falta la urgencia', { ...VALIDA, urgencia: undefined }, 'fuera de los catálogos'],
  ['confianza mayor que 1', { ...VALIDA, confianza: 1.2 }, 'Confianza fuera de rango'],
  ['confianza negativa', { ...VALIDA, confianza: -0.1 }, 'Confianza fuera de rango'],
  ['explicación vacía', { ...VALIDA, explicacion: '   ' }, 'Explicación inválida'],
  ['explicación que no es texto', { ...VALIDA, explicacion: 42 }, 'Explicación inválida'],
  ['explicación demasiado larga', { ...VALIDA, explicacion: 'x'.repeat(1001) }, 'Explicación inválida'],
]

for (const [nombre, valor, mensaje] of invalidas) {
  Deno.test(`esquema: rechaza ${nombre}`, () => {
    assertThrows(() => validarClasificacion(valor), Error, mensaje)
  })
}

Deno.test('extraerJson: lee JSON solo o dentro de un bloque de código', () => {
  const texto = JSON.stringify(VALIDA)
  assertEquals(extraerJson(texto), VALIDA)
  assertEquals(extraerJson('```json\n' + texto + '\n```'), VALIDA)
  assertEquals(extraerJson('```\n' + texto + '\n```'), VALIDA)
})

Deno.test('extraerJson: falla con texto que no es JSON', () => {
  assertThrows(() => extraerJson('La categoría es hardware.'), SyntaxError)
})

// --- Reglas fijas de prioridad -----------------------------------------------

Deno.test('matriz ITIL impacto × urgencia', () => {
  const esperado = {
    alto: { alta: 'P1', media: 'P2', baja: 'P3' },
    medio: { alta: 'P2', media: 'P3', baja: 'P4' },
    bajo: { alta: 'P3', media: 'P4', baja: 'P4' },
  } as const
  for (const impacto of ['alto', 'medio', 'bajo'] as const) {
    for (const urgencia of ['alta', 'media', 'baja'] as const) {
      assertEquals(prioridadDe(impacto, urgencia, false), esperado[impacto][urgencia], `${impacto}/${urgencia}`)
    }
  }
})

Deno.test('servicio crítico: nunca queda por debajo de P2', () => {
  assertEquals(prioridadDe('bajo', 'baja', true), 'P2')
  assertEquals(prioridadDe('medio', 'media', true), 'P2')
  assertEquals(prioridadDe('alto', 'baja', true), 'P2')
})

Deno.test('servicio crítico: no baja una prioridad que ya es mayor', () => {
  assertEquals(prioridadDe('alto', 'alta', true), 'P1')
  assertEquals(prioridadDe('alto', 'media', true), 'P2')
})

Deno.test('umbral de confianza: se acepta desde 0.75', () => {
  assert(esAceptada(clasificacion({ confianza: 0.75 })))
  assertFalse(esAceptada(clasificacion({ confianza: 0.74 })))
  assertFalse(esAceptada(clasificacion({ confianza: null })))
  assertFalse(esAceptada(null))
})

Deno.test('prioridad final: usa la matriz si la clasificación es aceptada', () => {
  assertEquals(prioridadFinal(clasificacion({ impacto: 'alto', urgencia: 'alta' }), false), 'P1')
  assertEquals(prioridadFinal(clasificacion(), false), 'P4')
  assertEquals(prioridadFinal(clasificacion(), true), 'P2')
})

Deno.test('plan B: sin IA o con confianza baja, P3 (P2 si el servicio es crítico)', () => {
  assertEquals(prioridadFinal(null, false), 'P3')
  assertEquals(prioridadFinal(null, true), 'P2')
  assertEquals(prioridadFinal(clasificacion({ impacto: 'alto', urgencia: 'alta', confianza: 0.5 }), false), 'P3')
})

Deno.test('SLA: suma las horas de la prioridad', () => {
  const desde = new Date('2026-12-07T15:00:00.000Z')
  assertEquals(venceSla('P1', desde), '2026-12-07T16:00:00.000Z')
  assertEquals(venceSla('P2', desde), '2026-12-07T19:00:00.000Z')
  assertEquals(venceSla('P3', desde), '2026-12-08T15:00:00.000Z')
  assertEquals(venceSla('P4', desde), '2026-12-10T15:00:00.000Z')
})

// --- Reintento ----------------------------------------------------------------

const sinEsperar = () => Promise.resolve()

Deno.test('errores pasajeros: 429, 5xx, tiempo agotado y fallo de red', () => {
  assert(esPasajero(new ErrorGemini(429)))
  assert(esPasajero(new ErrorGemini(500)))
  assert(esPasajero(new ErrorGemini(503)))
  assert(esPasajero(new DOMException('tiempo agotado', 'TimeoutError')))
  assert(esPasajero(new TypeError('error sending request')))
})

Deno.test('errores definitivos: 400, 403, 404 y respuesta inválida', () => {
  assertFalse(esPasajero(new ErrorGemini(400)))
  assertFalse(esPasajero(new ErrorGemini(403)))
  assertFalse(esPasajero(new ErrorGemini(404)))
  assertFalse(esPasajero(new Error('Gemini devolvió valores fuera de los catálogos permitidos')))
  assertFalse(esPasajero(new SyntaxError('Unexpected token')))
})

Deno.test('reintento: si sale bien a la primera, un solo intento', async () => {
  const resultado = await conReintentos(() => Promise.resolve('ok'), [10, 10], sinEsperar)
  assertEquals(resultado, { ok: true, valor: 'ok', intentos: 1 })
})

Deno.test('reintento: Gemini saturado (503) y luego responde', async () => {
  const esperas: number[] = []
  let llamadas = 0
  const resultado = await conReintentos(
    () => (++llamadas < 3 ? Promise.reject(new ErrorGemini(503)) : Promise.resolve('ok')),
    [700, 1500],
    (ms) => (esperas.push(ms), Promise.resolve()),
  )
  assertEquals(resultado, { ok: true, valor: 'ok', intentos: 3 })
  assertEquals(esperas, [700, 1500])
})

Deno.test('reintento: se rinde después del último intento', async () => {
  let llamadas = 0
  const resultado = await conReintentos(() => (llamadas++, Promise.reject(new ErrorGemini(503))), [10, 10], sinEsperar)
  assertEquals(llamadas, 3)
  assertFalse(resultado.ok)
  assertEquals(resultado.intentos, 3)
  if (!resultado.ok) assertEquals((resultado.error as Error).message, 'Gemini respondió HTTP 503')
})

Deno.test('reintento: un 404 no se reintenta', async () => {
  let llamadas = 0
  const resultado = await conReintentos(() => (llamadas++, Promise.reject(new ErrorGemini(404))), [10, 10], sinEsperar)
  assertEquals(llamadas, 1)
  assertEquals(resultado.intentos, 1)
  assertFalse(resultado.ok)
})

Deno.test('reintento: una respuesta mal formada no se reintenta', async () => {
  let llamadas = 0
  const resultado = await conReintentos(
    () => (llamadas++, Promise.reject(new Error('Explicación inválida'))),
    [10, 10],
    sinEsperar,
  )
  assertEquals(llamadas, 1)
  assertFalse(resultado.ok)
})
