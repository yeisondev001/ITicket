import { describe, expect, it } from 'vitest'
import type { ClasificacionIA, Ticket } from '@/features/tickets/types/ticket.types'
import {
  contarPor,
  cumplimientoSla,
  formatoDuracion,
  formatoPorcentaje,
  precisionIA,
  ticketsDelPeriodo,
  tiempoMedioAsignacion,
  tiempoMedioResolucion,
} from './metricas'

const AHORA = new Date('2026-12-05T12:00:00Z')
const haceHoras = (h: number) => new Date(AHORA.getTime() - h * 3_600_000).toISOString()

function ticket(id: number, datos: Partial<Ticket> = {}): Ticket {
  return {
    id,
    titulo: `T${id}`,
    descripcion: 'd',
    origen: 'usuario',
    alertaId: null,
    estado: 'nuevo',
    categoria: 'red',
    servicio: null,
    creadoPor: null,
    asignadoA: null,
    impacto: 'medio',
    urgencia: 'media',
    prioridad: 'P3',
    requiereRevision: false,
    slaVenceEn: null,
    nivelEscalamiento: 0,
    solucion: null,
    createdAt: haceHoras(10),
    asignadoEn: null,
    resueltoEn: null,
    cerradoEn: null,
    updatedAt: haceHoras(10),
    ...datos,
  }
}

function clasificacion(ticketId: number, datos: Partial<ClasificacionIA> = {}): ClasificacionIA {
  return {
    id: ticketId,
    ticketId,
    modelo: 'gemini',
    categoria: 'red',
    impacto: 'medio',
    urgencia: 'media',
    prioridad: 'P3',
    confianza: 0.9,
    intento: 1,
    latenciaMs: 800,
    explicacion: '',
    error: null,
    valida: true,
    createdAt: haceHoras(10),
    ...datos,
  }
}

describe('ticketsDelPeriodo', () => {
  it('filtra por fecha de creación y "todo" no filtra', () => {
    const tickets = [ticket(1, { createdAt: haceHoras(24 * 3) }), ticket(2, { createdAt: haceHoras(24 * 20) })]
    expect(ticketsDelPeriodo(tickets, '7', AHORA).map((t) => t.id)).toEqual([1])
    expect(ticketsDelPeriodo(tickets, '30', AHORA)).toHaveLength(2)
    expect(ticketsDelPeriodo(tickets, 'todo', AHORA)).toHaveLength(2)
  })
})

describe('contarPor', () => {
  it('cuenta en el orden dado, con ceros, y separa los que no tienen valor', () => {
    const tickets = [ticket(1, { prioridad: 'P1' }), ticket(2, { prioridad: 'P1' }), ticket(3, { prioridad: null })]
    const { filas, sinValor } = contarPor(tickets, (t) => t.prioridad, ['P1', 'P2'] as const)
    expect(filas).toEqual([
      { clave: 'P1', total: 2 },
      { clave: 'P2', total: 0 },
    ])
    expect(sinValor).toBe(1)
  })
})

describe('tiempos medios', () => {
  it('MTTA promedia creación → asignación de los tickets asignados', () => {
    const tickets = [
      ticket(1, { createdAt: haceHoras(10), asignadoEn: haceHoras(9) }),
      ticket(2, { createdAt: haceHoras(10), asignadoEn: haceHoras(7) }),
      ticket(3),
    ]
    expect(tiempoMedioAsignacion(tickets)).toBe(2 * 3_600_000)
  })

  it('MTTR promedia creación → resolución y es null sin resueltos', () => {
    expect(tiempoMedioResolucion([ticket(1, { createdAt: haceHoras(10), resueltoEn: haceHoras(4) })])).toBe(6 * 3_600_000)
    expect(tiempoMedioResolucion([ticket(1)])).toBeNull()
  })
})

describe('cumplimientoSla', () => {
  it('cuenta resueltos a tiempo, tarde y abiertos vencidos; ignora los que siguen en plazo', () => {
    const tickets = [
      ticket(1, { estado: 'resuelto', slaVenceEn: haceHoras(2), resueltoEn: haceHoras(3) }), // a tiempo
      ticket(2, { estado: 'resuelto', slaVenceEn: haceHoras(5), resueltoEn: haceHoras(3) }), // tarde
      ticket(3, { estado: 'escalado', slaVenceEn: haceHoras(1) }), // abierto vencido
      ticket(4, { estado: 'asignado', slaVenceEn: haceHoras(-2) }), // en plazo
      ticket(5, { estado: 'cerrado', slaVenceEn: haceHoras(2), cerradoEn: haceHoras(3) }), // cerrado a tiempo
      ticket(6),
    ]
    expect(cumplimientoSla(tickets, AHORA)).toEqual({
      dentro: 2,
      fuera: 2,
      total: 4,
      porcentaje: 50,
      vencidosAbiertos: 1,
    })
  })

  it('sin tickets decididos el porcentaje es null', () => {
    expect(cumplimientoSla([ticket(1)], AHORA).porcentaje).toBeNull()
  })
})

describe('precisionIA', () => {
  it('compara la última clasificación válida con la final, solo en tickets resueltos', () => {
    const tickets = [
      ticket(1, { estado: 'resuelto', categoria: 'red', prioridad: 'P3' }), // acierta todo
      ticket(2, { estado: 'cerrado', categoria: 'correo', prioridad: 'P3' }), // el técnico cambió la categoría
      ticket(3, { estado: 'resuelto', categoria: 'red', prioridad: 'P2' }), // la última de la IA acierta
      ticket(4, { estado: 'en_progreso' }), // abierto: no cuenta
      ticket(5, { estado: 'resuelto' }), // sin clasificación válida: no cuenta
    ]
    const clasificaciones = [
      clasificacion(1),
      clasificacion(2),
      clasificacion(3, { id: 30, prioridad: 'P3', createdAt: haceHoras(10) }),
      clasificacion(3, { id: 31, prioridad: 'P2', createdAt: haceHoras(9) }),
      clasificacion(4),
      clasificacion(5, { valida: false }),
    ]
    expect(precisionIA(tickets, clasificaciones)).toEqual({
      evaluados: 3,
      aciertosCategoria: 2,
      aciertosPrioridad: 3,
      aciertosAmbas: 2,
      porcentaje: (2 / 3) * 100,
    })
  })
})

describe('formatos', () => {
  it('muestra minutos, horas o días según el tamaño', () => {
    expect(formatoDuracion(null)).toBe('—')
    expect(formatoDuracion(45 * 60_000)).toBe('45 min')
    expect(formatoDuracion(90 * 60_000)).toBe('1.5 h')
    expect(formatoDuracion(36 * 3_600_000)).toBe('1.5 d')
  })

  it('redondea el porcentaje', () => {
    expect(formatoPorcentaje(66.6)).toBe('67 %')
    expect(formatoPorcentaje(null)).toBe('—')
  })
})
