import type { ActividadTicket, CategoriaNombre, TicketEstado, TicketPrioridad } from '../types/ticket.types'
import { CATEGORIA_ETIQUETA, ESTADO_ETIQUETA, PRIORIDAD_ETIQUETA } from './etiquetas'

// Bitácora de auditoría (#24): el trigger tickets_bitacora guarda cada cambio
// de un ticket como { columna: { antes, despues } }. Aquí se traduce a los
// eventos que se muestran en el historial.

interface Cambio {
  antes: unknown
  despues: unknown
}

type Actor = { id: string; nombre: string }

export interface FilaBitacora {
  id: number
  ticket_id: number
  accion: 'creado' | 'actualizado' | 'eliminado'
  cambios: Record<string, Cambio | undefined>
  created_at: string
  actor: Actor | Actor[] | null
}

export const COLUMNAS_BITACORA = 'id, ticket_id, accion, cambios, created_at, actor:perfiles(id, nombre)'

const texto = (valor: unknown): string | null => (typeof valor === 'string' && valor !== '' ? valor : null)

function edicion(cambios: FilaBitacora['cambios']): string | null {
  const partes = [cambios.titulo && 'el título', cambios.descripcion && 'la descripción'].filter(Boolean)
  return partes.length > 0 ? `editó ${partes.join(' y ')}` : null
}

export function eventosDeBitacora(filas: FilaBitacora[]): ActividadTicket[] {
  const eventos: ActividadTicket[] = []

  for (const fila of filas) {
    const actor = Array.isArray(fila.actor) ? (fila.actor[0] ?? null) : fila.actor
    const { cambios } = fila
    const autor = actor?.nombre ?? 'Sistema'
    const base = (sufijo: string) => ({
      id: `${fila.ticket_id}-b${fila.id}-${sufijo}`,
      ticketId: fila.ticket_id,
      createdAt: fila.created_at,
    })

    if (fila.accion === 'creado') {
      const deMonitoreo = cambios.origen?.despues === 'monitoreo'
      eventos.push({
        ...base('creado'),
        tipo: 'creado',
        autor: actor?.nombre ?? (deMonitoreo ? 'Monitoreo' : 'Sistema'),
        descripcion: 'creó el ticket',
      })
      const asignado = texto(cambios.asignado_nombre?.despues)
      if (asignado) {
        eventos.push({ ...base('asignado'), tipo: 'asignado', autor: 'Sistema', descripcion: `asignó el ticket a ${asignado}` })
      }
      continue
    }
    if (fila.accion !== 'actualizado') continue

    const estado = cambios.estado?.despues as TicketEstado | undefined
    const nivel = cambios.nivel_escalamiento?.despues
    const solucion = texto(cambios.solucion?.despues)

    if (estado === 'resuelto') {
      eventos.push({
        ...base('estado'),
        tipo: 'resuelto',
        autor,
        descripcion: 'lo marcó como resuelto',
        comentario: solucion ?? undefined,
      })
    } else if (estado === 'escalado' || (nivel !== undefined && !estado)) {
      eventos.push({
        ...base('estado'),
        tipo: 'escalado',
        autor,
        descripcion: typeof nivel === 'number' ? `escaló el ticket a nivel ${nivel}` : 'escaló el ticket',
      })
    } else if (estado === 'cerrado') {
      eventos.push({ ...base('estado'), tipo: 'estado', autor, descripcion: 'cerró el ticket' })
    } else if (estado) {
      eventos.push({
        ...base('estado'),
        tipo: 'estado',
        autor,
        descripcion: `cambió el estado a ${ESTADO_ETIQUETA[estado] ?? estado}`,
      })
    }

    if (cambios.asignado_a) {
      const nuevo = cambios.asignado_a.despues
      const nombre = texto(cambios.asignado_nombre?.despues) ?? 'otro técnico'
      let descripcion = `asignó el ticket a ${nombre}`
      if (!nuevo) descripcion = 'quitó la asignación'
      else if (actor && actor.id === nuevo) descripcion = 'tomó el ticket'
      eventos.push({ ...base('asignado'), tipo: 'asignado', autor, descripcion })
    }

    const prioridad = texto(cambios.prioridad?.despues) as TicketPrioridad | null
    if (prioridad) {
      eventos.push({
        ...base('prioridad'),
        tipo: 'clasificado',
        autor,
        descripcion: `cambió la prioridad a ${PRIORIDAD_ETIQUETA[prioridad] ?? prioridad} (${prioridad})`,
      })
    }

    const categoria = texto(cambios.categoria_nombre?.despues)
    if (categoria) {
      eventos.push({
        ...base('categoria'),
        tipo: 'clasificado',
        autor,
        descripcion: `cambió la categoría a ${CATEGORIA_ETIQUETA[categoria as CategoriaNombre] ?? categoria}`,
      })
    }

    if (solucion && estado !== 'resuelto') {
      eventos.push({ ...base('solucion'), tipo: 'editado', autor, descripcion: 'actualizó la solución', comentario: solucion })
    }

    const editado = edicion(cambios)
    if (editado) eventos.push({ ...base('editado'), tipo: 'editado', autor, descripcion: editado })
  }

  return eventos
}
