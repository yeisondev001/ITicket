export const MODELO_GEMINI_PRINCIPAL = 'gemini-3.5-flash-lite'
const MODELO_GEMINI_RESPALDO = 'gemini-3.1-flash-lite'
const MAX_INTENTOS = 3
const ESPERA_INICIAL_MS = 300

export interface IntentoGemini {
  modelo: string
  error: string | null
  latenciaMs: number
}

export interface ResultadoGemini<T> {
  resultado: T
  modelo: string
  intentos: IntentoGemini[]
}

export class ErrorRespuestaGemini extends Error {
  constructor(readonly status: number) {
	super(`Gemini respondió HTTP ${status}`)
	this.name = 'ErrorRespuestaGemini'
  }
}

export class ErrorReintentosGemini extends Error {
  constructor(readonly intentos: IntentoGemini[], causa: unknown) {
	super(causa instanceof Error ? causa.message : 'Error desconocido al clasificar', { cause: causa })
	this.name = 'ErrorReintentosGemini'
  }
}

function obtenerStatus(error: unknown): number | null {
  if (error instanceof ErrorRespuestaGemini) return error.status
  if (error && typeof error === 'object' && 'status' in error && typeof error.status === 'number') {
	return error.status
  }
  return null
}

function sePuedeReintentar(error: unknown): boolean {
  const status = obtenerStatus(error)
  if (status === null) return true
  return status === 408 || status === 429 || status >= 500
}

export async function ejecutarConReintentosGemini<T>(
  operar: (modelo: string) => Promise<T>,
  esperar: (milisegundos: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<ResultadoGemini<T>> {
  const intentos: IntentoGemini[] = []
  let modelo = MODELO_GEMINI_PRINCIPAL

  for (let numeroIntento = 1; numeroIntento <= MAX_INTENTOS; numeroIntento += 1) {
	const inicio = Date.now()
	try {
	  const resultado = await operar(modelo)
	  intentos.push({ modelo, error: null, latenciaMs: Date.now() - inicio })
	  return { resultado, modelo, intentos }
	} catch (error) {
	  intentos.push({
		modelo,
		error: error instanceof Error ? error.message : 'Error desconocido al clasificar',
		latenciaMs: Date.now() - inicio,
	  })

	  const status = obtenerStatus(error)
	  if (status === 404 && modelo === MODELO_GEMINI_PRINCIPAL) {
		modelo = MODELO_GEMINI_RESPALDO
	  } else if (!sePuedeReintentar(error) || numeroIntento === MAX_INTENTOS) {
		throw new ErrorReintentosGemini(intentos, error)
	  } else {
		await esperar(ESPERA_INICIAL_MS * 2 ** (numeroIntento - 1))
	  }
	}
  }

  throw new ErrorReintentosGemini(intentos, new Error('Se agotaron los intentos de clasificación'))
}
