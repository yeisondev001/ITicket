import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts'
import {
  crearHandlerRecibirAlerta,
  type AlmacenAlertas,
  type InsertarTicketAlerta,
  type TicketAlerta,
} from './handler.ts'

const payload = {
  alerta_id: 'monitor-evt-1001',
  service_id: 7,
  categoria: 'red',
  descripcion: 'El endpoint de salud no responde.',
}

function crearAlmacenFalso(overrides: Partial<AlmacenAlertas> = {}) {
  const insertados: InsertarTicketAlerta[] = []
  const ticket: TicketAlerta = { id: 501, ...payload }
  const almacen: AlmacenAlertas = {
	buscarTicket: async () => null,
	buscarServicio: async (id) => id === 7 ? { id, nombre: 'API de pagos' } : null,
	buscarCategoria: async (nombre) => nombre === 'red' ? 3 : null,
	insertarTicket: async (entrada) => {
	  insertados.push(entrada)
	  return { ticket: { ...ticket, ...entrada } }
	},
	...overrides,
  }
  return { almacen, insertados }
}

function crearRequest(body: unknown, token = 'token-prueba') {
  return new Request('http://localhost/recibir-alerta', {
	method: 'POST',
	headers: { 'content-type': 'application/json', 'x-iticket-token': token },
	body: JSON.stringify(body),
  })
}

Deno.test('alerta simulada autenticada crea ticket P1 con servicio, categoría y SLA', async () => {
  const { almacen, insertados } = crearAlmacenFalso()
  const handler = crearHandlerRecibirAlerta({
	obtenerSecreto: () => 'token-prueba',
	crearAlmacen: () => almacen,
	ahora: () => new Date('2026-12-07T12:00:00.000Z'),
  })

  const response = await handler(crearRequest(payload))
  const body = await response.json()

  assertEquals(response.status, 201)
  assertEquals(body.ok, true)
  assertEquals(body.duplicada, false)
  assertEquals(insertados.length, 1)
  assertEquals(insertados[0], {
	alerta_id: 'monitor-evt-1001',
	servicio_id: 7,
	categoria_id: 3,
	titulo: 'Caída de servicio: API de pagos',
	descripcion: 'El endpoint de salud no responde.',
	origen: 'monitoreo',
	estado: 'nuevo',
	impacto: 'alto',
	urgencia: 'alta',
	prioridad: 'P1',
	sla_vence_en: '2026-12-07T13:00:00.000Z',
  })
})

Deno.test('rechaza token incorrecto sin acceder al almacén', async () => {
  let almacenCreado = false
  const handler = crearHandlerRecibirAlerta({
	obtenerSecreto: () => 'token-prueba',
	crearAlmacen: () => {
	  almacenCreado = true
	  return crearAlmacenFalso().almacen
	},
  })

  const response = await handler(crearRequest(payload, 'token-incorrecto'))
  assertEquals(response.status, 401)
  assertEquals(almacenCreado, false)
})

Deno.test('requiere alerta_id y rechaza payload inválido', async () => {
  const { almacen, insertados } = crearAlmacenFalso()
  const handler = crearHandlerRecibirAlerta({
	obtenerSecreto: () => 'token-prueba',
	crearAlmacen: () => almacen,
  })

  const response = await handler(crearRequest({ ...payload, alerta_id: '' }))
  assertEquals(response.status, 400)
  assertEquals(insertados.length, 0)
})

Deno.test('devuelve el ticket existente si la alerta ya se procesó', async () => {
  const ticketExistente: TicketAlerta = { id: 501, alerta_id: payload.alerta_id }
  const { almacen, insertados } = crearAlmacenFalso({
	buscarTicket: async () => ticketExistente,
  })
  const handler = crearHandlerRecibirAlerta({
	obtenerSecreto: () => 'token-prueba',
	crearAlmacen: () => almacen,
  })

  const response = await handler(crearRequest(payload))
  const body = await response.json()
  assertEquals(response.status, 200)
  assertEquals(body.duplicada, true)
  assertEquals(body.ticket.id, 501)
  assertEquals(insertados.length, 0)
})

Deno.test('no crea ticket si el servicio no está en catálogo', async () => {
  const { almacen, insertados } = crearAlmacenFalso({
	buscarServicio: async () => null,
  })
  const handler = crearHandlerRecibirAlerta({
	obtenerSecreto: () => 'token-prueba',
	crearAlmacen: () => almacen,
  })

  const response = await handler(crearRequest(payload))
  assertEquals(response.status, 400)
  assertEquals(insertados.length, 0)
})

Deno.test('no crea ticket si la categoría no está en catálogo', async () => {
  const { almacen, insertados } = crearAlmacenFalso({
	buscarCategoria: async () => null,
  })
  const handler = crearHandlerRecibirAlerta({
	obtenerSecreto: () => 'token-prueba',
	crearAlmacen: () => almacen,
  })

  const response = await handler(crearRequest(payload))
  assertEquals(response.status, 400)
  assertEquals(insertados.length, 0)
})
