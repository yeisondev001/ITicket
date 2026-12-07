import { supabase } from '@/lib/supabase'
import { SERVICIOS_DETALLE_MOCK, TICKETS_MOCK } from '../data/tickets.mock'
import { problemaDeServicio } from '../lib/servicios'
import type { ServicioDetalle, ServicioInput, ServicioResumen } from '../types/ticket.types'
import { crearServicioSupabase } from './servicios.supabase'

// Catálogo de servicios críticos y sus playbooks (#23).
// Con Supabase usa servicios.supabase.ts; sin él, trabaja en memoria con los
// datos de prueba (modo demo), con las mismas reglas que la base.

const remoto = supabase ? crearServicioSupabase(supabase) : null

const LATENCIA_MS = 300
const esperar = () => new Promise<void>((resolver) => setTimeout(resolver, LATENCIA_MS))
const copiar = <T>(valor: T): T => structuredClone(valor)

const demo = {
  servicios: copiar(SERVICIOS_DETALLE_MOCK),
  siguienteId: Math.max(...SERVICIOS_DETALLE_MOCK.map((s) => s.resumen.id)) + 1,
}

const porNombre = (a: ServicioDetalle, b: ServicioDetalle) => a.resumen.nombre.localeCompare(b.resumen.nombre, 'es')

// Para el modo demo de tickets: el servicio elegido al crear un ticket.
export function servicioDemo(id: number | null): ServicioResumen | null {
  const servicio = demo.servicios.find((s) => s.resumen.id === id)
  return servicio ? copiar(servicio.resumen) : null
}

export async function listarServicios(): Promise<ServicioResumen[]> {
  if (remoto) return remoto.listarServicios()
  await esperar()
  return [...demo.servicios].sort(porNombre).map((s) => copiar(s.resumen))
}

export async function listarCatalogo(): Promise<ServicioDetalle[]> {
  if (remoto) return remoto.listarCatalogo()
  await esperar()
  return copiar([...demo.servicios].sort(porNombre))
}

export async function obtenerServicio(id: number): Promise<ServicioDetalle | null> {
  if (remoto) return remoto.obtenerServicio(id)
  await esperar()
  const servicio = demo.servicios.find((s) => s.resumen.id === id)
  return servicio ? copiar(servicio) : null
}

function aplicar(id: number, input: ServicioInput): ServicioDetalle {
  const problema = problemaDeServicio(input)
  if (problema) throw new Error(problema)
  const repetido = demo.servicios.some(
    (s) => s.resumen.id !== id && s.resumen.nombre.toLowerCase() === input.nombre.trim().toLowerCase(),
  )
  if (repetido) throw new Error('Ya existe un servicio con ese nombre.')
  return {
    resumen: { id, nombre: input.nombre.trim(), esCritico: input.esCritico },
    descripcion: input.descripcion.trim(),
    rtoMinutos: input.rtoMinutos,
    rpoMinutos: input.rpoMinutos,
    playbook: {
      id,
      servicioId: id,
      titulo: input.playbook.titulo.trim(),
      pasos: input.playbook.pasos.trim(),
      updatedAt: new Date().toISOString(),
    },
  }
}

export async function crearServicio(input: ServicioInput): Promise<ServicioDetalle> {
  if (remoto) return remoto.crearServicio(input)
  await esperar()
  const servicio = aplicar(demo.siguienteId, input)
  demo.siguienteId++
  demo.servicios.push(servicio)
  return copiar(servicio)
}

export async function actualizarServicio(id: number, input: ServicioInput): Promise<ServicioDetalle> {
  if (remoto) return remoto.actualizarServicio(id, input)
  await esperar()
  const i = demo.servicios.findIndex((s) => s.resumen.id === id)
  if (i === -1) throw new Error('El servicio no existe')
  demo.servicios[i] = aplicar(id, input)
  return copiar(demo.servicios[i])
}

export async function eliminarServicio(id: number): Promise<void> {
  if (remoto) return remoto.eliminarServicio(id)
  await esperar()
  const enUso = TICKETS_MOCK.filter((t) => t.servicio?.id === id).length
  if (enUso > 0) throw new Error(`No se puede eliminar: ${enUso} ticket(s) tienen este servicio`)
  demo.servicios = demo.servicios.filter((s) => s.resumen.id !== id)
}
