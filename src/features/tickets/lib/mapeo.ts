import type {
  ActividadTicket,
  CategoriaNombre,
  Impacto,
  PersonaResumen,
  ServicioDetalle,
  Ticket,
  TicketDetalle,
  TicketEstado,
  TicketOrigen,
  TicketPrioridad,
  Urgencia,
} from '../types/ticket.types'
import { eventosDeBitacora, type FilaBitacora } from './bitacora'

// Traduce las filas de Supabase (snake_case) a los tipos de la interfaz (camelCase).

// Las relaciones de PostgREST llegan como objeto o, según el esquema, como arreglo.
type Relacion<T> = T | T[] | null

export interface FilaTicket {
    id: number
    titulo: string
    descripcion: string
    origen: TicketOrigen
    alerta_id: string | null
    estado: TicketEstado
    impacto: Impacto | null
    urgencia: Urgencia | null
    prioridad: TicketPrioridad | null
    requiere_revision: boolean
    sla_vence_en: string | null
    nivel_escalamiento: number
    solucion: string | null
    created_at: string
    asignado_en: string | null
    resuelto_en: string | null
    cerrado_en: string | null
    updated_at: string
    categoria: Relacion<{ nombre: string }>
    servicio: Relacion<{
        id: number
        nombre: string
        es_critico: boolean
    }>
    creador: Relacion<PersonaResumen>
    asignado: Relacion<PersonaResumen>
}

export interface FilaComentario {
  id: number
  ticket_id: number
  contenido: string
  created_at: string
  autor: Relacion<{ nombre: string }>
}

export interface FilaPlaybook {
    id: number
    servicio_id: number
    titulo: string
    pasos: string
    updated_at: string
}
export interface FilaServicio {
    id: number
    nombre: string
    descripcion: string | null
    es_critico: boolean
    rto_minutos: number
    rpo_minutos: number
    playbook: Relacion<FilaPlaybook>
}

export interface FilaClasificacionIA {
    id: number
    ticket_id: number
    modelo: string
    categoria_id: number | null
    categoria: Relacion<{ nombre: string }>
    impacto: Impacto | null
    urgencia: Urgencia | null
    prioridad: TicketPrioridad | null
    confianza: number | null
    explicacion: string
    valida: boolean
    intento: number
    latencia_ms: number | null
    error: string | null
    created_at: string
}


// Columnas que pide el servicio. Los nombres de las llaves foráneas indican
// cuál de las dos relaciones con perfiles se quiere.
export const COLUMNAS_TICKET = `
  id, titulo, descripcion, origen, alerta_id, estado, impacto, urgencia, prioridad,
  requiere_revision, sla_vence_en, nivel_escalamiento, solucion,
  created_at, asignado_en, resuelto_en, cerrado_en, updated_at,
  categoria:categorias(nombre),
  servicio:servicios(id, nombre, es_critico),
  creador:perfiles!tickets_creado_por_fkey(id, nombre),
  asignado:perfiles!tickets_asignado_a_fkey(id, nombre)
`

export const COLUMNAS_SERVICIO = `
  id,
  nombre,
  descripcion,
  es_critico,
  rto_minutos,
  rpo_minutos,
  playbook:playbooks(
    id,
    servicio_id,
    titulo,
    pasos,
    updated_at
  )
`

export const COLUMNAS_CLASIFICACION_IA = `
id,
ticket_id,
modelo,
categoria_id,
categoria:categorias(nombre),
impacto,
urgencia,
prioridad,
confianza,
explicacion,
valida,
intento,
latencia_ms,
error,
created_at
`

function una<T>(relacion: Relacion<T>): T | null {
  if (Array.isArray(relacion)) return relacion[0] ?? null
  return relacion ?? null
}

export function mapearTicket(fila: FilaTicket): Ticket {
    const creador = una(fila.creador)
    const asignado = una(fila.asignado)
    const servicio = una(fila.servicio)

    return {
        id: fila.id,
        titulo: fila.titulo,
        descripcion: fila.descripcion,
        origen: fila.origen,
        alertaId: fila.alerta_id,
        estado: fila.estado,
        categoria: (una(fila.categoria)?.nombre as CategoriaNombre | undefined) ?? null,
        servicio: servicio
            ? {
                id: servicio.id,
                nombre: servicio.nombre,
                esCritico: servicio.es_critico,
            }
            : null,
        creadoPor: creador
            ? { id: creador.id, nombre: creador.nombre }
            : null,
        asignadoA: asignado
            ? { id: asignado.id, nombre: asignado.nombre }
            : null,
        impacto: fila.impacto,
        urgencia: fila.urgencia,
        prioridad: fila.prioridad,
        requiereRevision: fila.requiere_revision,
        slaVenceEn: fila.sla_vence_en,
        nivelEscalamiento: fila.nivel_escalamiento,
        solucion: fila.solucion,
        createdAt: fila.created_at,
        asignadoEn: fila.asignado_en,
        resueltoEn: fila.resuelto_en,
        cerradoEn: fila.cerrado_en,
        updatedAt: fila.updated_at,
    }
}

export function mapearServicio(fila: FilaServicio): ServicioDetalle {
    const playbook = una(fila.playbook)

    return {
        resumen: {
            id: fila.id,
            nombre: fila.nombre,
            esCritico: fila.es_critico
        },
        descripcion: fila.descripcion,
        rtoMinutos: fila.rto_minutos,
        rpoMinutos: fila.rpo_minutos,
        playbook: playbook
            ? {
                id: playbook.id,
                servicioId: playbook.servicio_id,
                titulo: playbook.titulo,
                pasos: playbook.pasos,
                updatedAt: playbook.updated_at,
            }
            : null,
    }
}

export function mapearClasificacion(
    fila: FilaClasificacionIA,
): NonNullable<TicketDetalle['clasificacion']> {
    const categoria = Array.isArray(fila.categoria)
        ? fila.categoria[0]
        : fila.categoria

    return {
        id: fila.id,
        ticketId: fila.ticket_id,
        modelo: fila.modelo,
        categoria: (categoria?.nombre as CategoriaNombre | undefined) ?? null,
        impacto: fila.impacto,
        urgencia: fila.urgencia,
        prioridad: fila.prioridad,
        confianza: fila.confianza,
        explicacion: fila.explicacion,
        valida: fila.valida,
        intento: fila.intento,
        latenciaMs: fila.latencia_ms,
        error: fila.error,
        createdAt: fila.created_at,
    }
}

// Historial del ticket: la bitácora de auditoría (#24) más los comentarios.
// Los tickets anteriores a la bitácora, o el modo demo, se arman con las fechas
// del ticket para no quedar vacíos.
export function armarActividad(
  ticket: Ticket,
  comentarios: FilaComentario[],
  bitacora: FilaBitacora[] = [],
): ActividadTicket[] {
  const actividad = eventosDeBitacora(bitacora)
  const hay = (tipo: ActividadTicket['tipo']) => actividad.some((a) => a.tipo === tipo)

  if (!hay('creado')) {
    actividad.push({
      id: `${ticket.id}-creado`,
      ticketId: ticket.id,
      tipo: 'creado',
      autor: ticket.creadoPor?.nombre ?? 'Monitoreo',
      descripcion: 'creó el ticket',
      createdAt: ticket.createdAt,
    })
  }
  if (!hay('asignado') && ticket.asignadoA && ticket.asignadoEn) {
    actividad.push({
      id: `${ticket.id}-asignado`,
      ticketId: ticket.id,
      tipo: 'asignado',
      autor: ticket.asignadoA.nombre,
      descripcion: 'quedó asignado al ticket',
      createdAt: ticket.asignadoEn,
    })
  }
  for (const c of comentarios) {
    actividad.push({
      id: `${ticket.id}-c${c.id}`,
      ticketId: ticket.id,
      tipo: 'comentario',
      autor: una(c.autor)?.nombre ?? 'Usuario',
      descripcion: 'comentó',
      comentario: c.contenido,
      createdAt: c.created_at,
    })
  }
  if (!hay('resuelto') && ticket.resueltoEn) {
    actividad.push({
      id: `${ticket.id}-resuelto`,
      ticketId: ticket.id,
      tipo: 'resuelto',
      autor: ticket.asignadoA?.nombre ?? 'Soporte',
      descripcion: 'lo marcó como resuelto',
      comentario: ticket.solucion ?? undefined,
      createdAt: ticket.resueltoEn,
    })
  }
  return actividad.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
