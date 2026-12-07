// Reglas de la clasificación con IA (#18, #19), separadas del Deno.serve para
// poder probarlas sin Gemini ni base de datos (clasificacion.test.ts).

export const CATEGORIAS = ['red', 'hardware', 'software', 'accesos', 'correo', 'seguridad', 'otro'] as const
export const IMPACTOS = ['alto', 'medio', 'bajo'] as const
export const URGENCIAS = ['alta', 'media', 'baja'] as const
export const PRIORIDADES = ['P1', 'P2', 'P3', 'P4'] as const
export const SLA_HORAS = { P1: 1, P2: 4, P3: 24, P4: 72 } as const
export const UMBRAL_CONFIANZA = 0.75
export const CATEGORIA_RESPALDO = 'otro'
export const PRIORIDAD_RESPALDO = 'P3'

export type Categoria = typeof CATEGORIAS[number]
export type Impacto = typeof IMPACTOS[number]
export type Urgencia = typeof URGENCIAS[number]
export type Prioridad = typeof PRIORIDADES[number]

export type Clasificacion = {
  categoria: Categoria | null
  impacto: Impacto | null
  urgencia: Urgencia | null
  confianza: number | null
  explicacion: string
}

function esUnoDe<T extends readonly string[]>(valor: unknown, valores: T): valor is T[number] {
  return typeof valor === 'string' && valores.includes(valor)
}

// Matriz ITIL impacto × urgencia. Un servicio crítico nunca queda por debajo
// de P2.
export function prioridadDe(impacto: Impacto, urgencia: Urgencia, servicioCritico: boolean): Prioridad {
  const matriz: Record<Impacto, Record<Urgencia, Prioridad>> = {
    alto: { alta: 'P1', media: 'P2', baja: 'P3' },
    medio: { alta: 'P2', media: 'P3', baja: 'P4' },
    bajo: { alta: 'P3', media: 'P4', baja: 'P4' },
  }
  const base = matriz[impacto][urgencia]
  if (servicioCritico && (base === 'P3' || base === 'P4')) return 'P2'
  return base
}

// La clasificación se acepta solo con confianza suficiente.
export function esAceptada(clasificacion: Clasificacion | null): boolean {
  return Boolean(clasificacion && clasificacion.confianza !== null && clasificacion.confianza >= UMBRAL_CONFIANZA)
}

// Prioridad final del ticket. Plan B: sin clasificación aceptada y completa,
// prioridad media (P3, o P2 si el servicio es crítico) para que tenga SLA igual.
export function prioridadFinal(clasificacion: Clasificacion | null, servicioCritico: boolean): Prioridad {
  if (esAceptada(clasificacion) && clasificacion?.impacto && clasificacion.urgencia) {
    return prioridadDe(clasificacion.impacto, clasificacion.urgencia, servicioCritico)
  }
  return servicioCritico ? 'P2' : PRIORIDAD_RESPALDO
}

export function venceSla(prioridad: Prioridad, desde: Date): string {
  return new Date(desde.getTime() + SLA_HORAS[prioridad] * 60 * 60 * 1000).toISOString()
}

// Acepta el JSON tal cual o envuelto en un bloque ```json.
export function extraerJson(texto: string): unknown {
  const limpio = texto.trim().replace(/^```(json)?\s*/i, '').replace(/```$/, '').trim()
  return JSON.parse(limpio)
}

// Esquema de la respuesta de Gemini: lo que no cumpla se rechaza y el ticket
// sigue por el plan B.
export function validarClasificacion(valor: unknown): Clasificacion {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw new Error('Gemini no devolvió un objeto')
  const dato = valor as Record<string, unknown>
  const confianza = typeof dato.confianza === 'number' && Number.isFinite(dato.confianza) ? dato.confianza : null
  if (confianza !== null && (confianza < 0 || confianza > 1)) throw new Error('Confianza fuera de rango')
  if (!esUnoDe(dato.categoria, CATEGORIAS) || !esUnoDe(dato.impacto, IMPACTOS) || !esUnoDe(dato.urgencia, URGENCIAS)) {
    throw new Error('Gemini devolvió valores fuera de los catálogos permitidos')
  }
  if (typeof dato.explicacion !== 'string' || dato.explicacion.trim().length === 0 || dato.explicacion.length > 1000) {
    throw new Error('Explicación inválida')
  }
  return {
    categoria: dato.categoria,
    impacto: dato.impacto,
    urgencia: dato.urgencia,
    confianza,
    explicacion: dato.explicacion.trim(),
  }
}

// Error HTTP de Gemini. Guarda el código para decidir si vale la pena reintentar.
export class ErrorGemini extends Error {
  constructor(readonly status: number) {
    super(`Gemini respondió HTTP ${status}`)
    this.name = 'ErrorGemini'
  }
}

// Se reintenta lo pasajero: límite de uso (429), modelo saturado o caído (5xx),
// tiempo agotado o fallo de red. Un 404 (modelo que no existe), una clave
// inválida o una respuesta mal formada no se arreglan reintentando.
export function esPasajero(error: unknown): boolean {
  if (error instanceof ErrorGemini) return error.status === 429 || error.status >= 500
  if (error instanceof DOMException) return error.name === 'TimeoutError' || error.name === 'AbortError'
  return error instanceof TypeError // fetch lanza TypeError cuando falla la red
}

export const ESPERAS_REINTENTO_MS = [700, 1500] as const

export type Resultado<T> =
  | { ok: true; valor: T; intentos: number }
  | { ok: false; error: unknown; intentos: number }

// Llama a `accion` y, si falla por algo pasajero, la repite tras cada espera.
// Con las esperas por defecto son 3 intentos como máximo.
export async function conReintentos<T>(
  accion: (intento: number) => Promise<T>,
  esperas: readonly number[] = ESPERAS_REINTENTO_MS,
  dormir: (ms: number) => Promise<void> = (ms) => new Promise((resolver) => setTimeout(resolver, ms)),
): Promise<Resultado<T>> {
  for (let intento = 1; ; intento++) {
    try {
      return { ok: true, valor: await accion(intento), intentos: intento }
    } catch (error) {
      const espera = esperas[intento - 1]
      if (espera === undefined || !esPasajero(error)) return { ok: false, error, intentos: intento }
      await dormir(espera)
    }
  }
}
