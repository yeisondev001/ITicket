export interface ServicioAlerta {
  id: number
  nombre: string
}

export interface TicketAlerta extends Record<string, unknown> {
  id: number
}

export interface InsertarTicketAlerta {
  alerta_id: string
  servicio_id: number
  categoria_id: number
  titulo: string
  descripcion: string
  origen: 'monitoreo'
  estado: 'nuevo'
  impacto: 'alto'
  urgencia: 'alta'
  prioridad: 'P1'
  sla_vence_en: string
}

export interface AlmacenAlertas {
  buscarTicket(alertaId: string): Promise<TicketAlerta | null>
  buscarServicio(serviceId: number): Promise<ServicioAlerta | null>
  buscarCategoria(nombre: string): Promise<number | null>
  insertarTicket(ticket: InsertarTicketAlerta): Promise<{
	ticket: TicketAlerta | null
	codigoError?: string
  }>
}

interface Dependencias {
  obtenerSecreto: () => string | undefined
  crearAlmacen: () => AlmacenAlertas
  ahora?: () => Date
}

interface AlertaEntrada {
  alertaId: string
  serviceId: number
  categoria: string
  descripcion: string
}

const MAX_CUERPO_BYTES = 16 * 1024
const MAX_ALERTA_ID = 200
const MAX_NOMBRE_CATEGORIA = 80
const MAX_DESCRIPCION = 10_000
const HORAS_SLA_P1 = 1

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

  for (let i = 0; i < longitud; i += 1) {
	diferencia |= (bytesA[i] ?? 0) ^ (bytesB[i] ?? 0)
  }

  return diferencia === 0
}

async function leerEntrada(request: Request): Promise<AlertaEntrada | null> {
  const longitud = Number(request.headers.get('content-length'))
  if (Number.isFinite(longitud) && longitud > MAX_CUERPO_BYTES) return null

  let texto: string
  try {
	texto = await request.text()
	if (new TextEncoder().encode(texto).length > MAX_CUERPO_BYTES) return null
  } catch {
	return null
  }

  let cuerpo: unknown
  try {
	cuerpo = JSON.parse(texto)
  } catch {
	return null
  }

  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return null
  const datos = cuerpo as Record<string, unknown>
  const alertaId = typeof datos.alerta_id === 'string' || typeof datos.alerta_id === 'number'
	? String(datos.alerta_id).trim()
	: ''
  const categoria = typeof datos.categoria === 'string' ? datos.categoria.trim() : ''
  const descripcion = datos.descripcion === undefined
	? 'Alerta automática recibida desde monitoreo.'
	: typeof datos.descripcion === 'string'
	  ? datos.descripcion.trim()
	  : ''

  if (
	alertaId.length === 0 || alertaId.length > MAX_ALERTA_ID ||
	!Number.isSafeInteger(datos.service_id) || Number(datos.service_id) <= 0 ||
	categoria.length === 0 || categoria.length > MAX_NOMBRE_CATEGORIA ||
	descripcion.length === 0 || descripcion.length > MAX_DESCRIPCION
  ) {
	return null
  }

  return {
	alertaId,
	serviceId: Number(datos.service_id),
	categoria,
	descripcion,
  }
}

export function crearHandlerRecibirAlerta({ obtenerSecreto, crearAlmacen, ahora = () => new Date() }: Dependencias) {
  return async (request: Request): Promise<Response> => {
	if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

	const secreto = obtenerSecreto()
	if (!secreto) return json({ error: 'La función no está configurada' }, 500)

	const token = request.headers.get('x-iticket-token') ?? ''
	if (!compararSecretos(token, secreto)) return json({ error: 'No autorizado' }, 401)

	const entrada = await leerEntrada(request)
	if (!entrada) return json({ error: 'Alerta inválida o demasiado grande' }, 400)

	try {
	  const almacen = crearAlmacen()
	  const existente = await almacen.buscarTicket(entrada.alertaId)
	  if (existente) return json({ ok: true, duplicada: true, ticket: existente }, 200)

	  const servicio = await almacen.buscarServicio(entrada.serviceId)
	  if (!servicio) return json({ error: 'El servicio indicado no existe' }, 400)

	  const categoriaId = await almacen.buscarCategoria(entrada.categoria)
	  if (categoriaId === null) return json({ error: 'La categoría indicada no existe' }, 400)

	  const ticketNuevo: InsertarTicketAlerta = {
		alerta_id: entrada.alertaId,
		servicio_id: servicio.id,
		categoria_id: categoriaId,
		titulo: `Caída de servicio: ${servicio.nombre}`.slice(0, 200),
		descripcion: entrada.descripcion,
		origen: 'monitoreo',
		estado: 'nuevo',
		impacto: 'alto',
		urgencia: 'alta',
		prioridad: 'P1',
		sla_vence_en: new Date(ahora().getTime() + HORAS_SLA_P1 * 3_600_000).toISOString(),
	  }

	  const resultado = await almacen.insertarTicket(ticketNuevo)
	  if (resultado.codigoError === '23505') {
		const duplicadoConcurrente = await almacen.buscarTicket(entrada.alertaId)
		if (duplicadoConcurrente) {
		  return json({ ok: true, duplicada: true, ticket: duplicadoConcurrente }, 200)
		}
	  }
	  if (resultado.codigoError || !resultado.ticket) {
		console.error('recibir-alerta: no se pudo insertar el ticket', resultado.codigoError ?? 'sin fila devuelta')
		return json({ error: 'No se pudo crear el ticket de monitoreo' }, 500)
	  }

	  return json({ ok: true, duplicada: false, ticket: resultado.ticket }, 201)
	} catch (error) {
	  console.error('recibir-alerta: error al procesar alerta', error)
	  return json({ error: 'Error interno al procesar la alerta' }, 500)
	}
  }
}
