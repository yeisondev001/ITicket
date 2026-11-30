import { describe, expect, it } from 'vitest'
import { eventosDeBitacora, type FilaBitacora } from './bitacora'
import { armarActividad, mapearTicket, type FilaTicket } from './mapeo'

const starlyn = { id: 't1', nombre: 'Starlyn' }
const maria = { id: 'u1', nombre: 'María' }

function fila(id: number, datos: Partial<FilaBitacora>): FilaBitacora {
  return {
    id,
    ticket_id: 7,
    accion: 'actualizado',
    cambios: {},
    created_at: `2026-11-30T10:0${id}:00Z`,
    actor: null,
    ...datos,
  }
}

describe('eventosDeBitacora', () => {
  it('la creación muestra quién lo creó y a quién se asignó solo', () => {
    const eventos = eventosDeBitacora([
      fila(1, {
        accion: 'creado',
        actor: maria,
        cambios: {
          estado: { antes: null, despues: 'asignado' },
          asignado_a: { antes: null, despues: 't1' },
          asignado_nombre: { antes: null, despues: 'Starlyn' },
        },
      }),
    ])
    expect(eventos.map((e) => [e.tipo, e.autor, e.descripcion])).toEqual([
      ['creado', 'María', 'creó el ticket'],
      ['asignado', 'Sistema', 'asignó el ticket a Starlyn'],
    ])
  })

  it('un ticket del monitoreo sin autor sale a nombre de Monitoreo', () => {
    const [evento] = eventosDeBitacora([
      fila(1, { accion: 'creado', cambios: { origen: { antes: null, despues: 'monitoreo' } } }),
    ])
    expect(evento.autor).toBe('Monitoreo')
  })

  it('traduce cambios de estado, resolución y escalamiento', () => {
    const eventos = eventosDeBitacora([
      fila(1, { actor: [starlyn], cambios: { estado: { antes: 'asignado', despues: 'en_progreso' } } }),
      fila(2, {
        cambios: {
          estado: { antes: 'en_progreso', despues: 'escalado' },
          nivel_escalamiento: { antes: 0, despues: 1 },
        },
      }),
      fila(3, {
        actor: starlyn,
        cambios: {
          estado: { antes: 'escalado', despues: 'resuelto' },
          solucion: { antes: null, despues: 'Se cambió el cable' },
        },
      }),
    ])
    expect(eventos.map((e) => [e.tipo, e.autor, e.descripcion])).toEqual([
      ['estado', 'Starlyn', 'cambió el estado a En progreso'],
      ['escalado', 'Sistema', 'escaló el ticket a nivel 1'],
      ['resuelto', 'Starlyn', 'lo marcó como resuelto'],
    ])
    expect(eventos[2].comentario).toBe('Se cambió el cable')
  })

  it('distingue tomar el ticket de que otro lo asigne', () => {
    const eventos = eventosDeBitacora([
      fila(1, { actor: starlyn, cambios: { asignado_a: { antes: null, despues: 't1' } } }),
      fila(2, {
        actor: { id: 'adm', nombre: 'Admin' },
        cambios: {
          asignado_a: { antes: 't1', despues: 't2' },
          asignado_nombre: { antes: 'Starlyn', despues: 'Carlos' },
        },
      }),
    ])
    expect(eventos.map((e) => e.descripcion)).toEqual(['tomó el ticket', 'asignó el ticket a Carlos'])
  })

  it('reporta prioridad, categoría y ediciones; ignora columnas internas', () => {
    const eventos = eventosDeBitacora([
      fila(1, {
        actor: maria,
        cambios: {
          prioridad: { antes: 'P3', despues: 'P2' },
          categoria_id: { antes: 1, despues: 2 },
          categoria_nombre: { antes: 'red', despues: 'correo' },
        },
      }),
      fila(2, { actor: maria, cambios: { titulo: { antes: 'a', despues: 'b' }, descripcion: { antes: 'c', despues: 'd' } } }),
      fila(3, { cambios: { sla_vence_en: { antes: null, despues: '2026-12-01T00:00:00Z' } } }),
    ])
    expect(eventos.map((e) => e.descripcion)).toEqual([
      'cambió la prioridad a Alta (P2)',
      'cambió la categoría a Correo',
      'editó el título y la descripción',
    ])
  })
})

const ticketFila: FilaTicket = {
  id: 7,
  titulo: 'Impresora sin papel',
  descripcion: 'No imprime',
  origen: 'usuario',
  alerta_id: null,
  estado: 'resuelto',
  impacto: 'medio',
  urgencia: 'alta',
  prioridad: 'P2',
  requiere_revision: false,
  sla_vence_en: null,
  nivel_escalamiento: 0,
  solucion: 'Papel nuevo',
  created_at: '2026-11-30T10:00:00Z',
  asignado_en: '2026-11-30T10:00:00Z',
  resuelto_en: '2026-11-30T10:03:00Z',
  cerrado_en: null,
  updated_at: '2026-11-30T10:03:00Z',
  categoria: { nombre: 'hardware' },
  servicio: null,
  creador: maria,
  asignado: starlyn,
}

describe('armarActividad con bitácora', () => {
  it('usa la bitácora y no repite los eventos que se sacaban de las fechas', () => {
    const actividad = armarActividad(
      mapearTicket(ticketFila),
      [],
      [
        fila(0, {
          accion: 'creado',
          actor: maria,
          cambios: {
            asignado_a: { antes: null, despues: 't1' },
            asignado_nombre: { antes: null, despues: 'Starlyn' },
          },
        }),
        fila(3, { actor: starlyn, cambios: { estado: { antes: 'asignado', despues: 'resuelto' } } }),
      ],
    )
    expect(actividad.map((a) => a.tipo)).toEqual(['creado', 'asignado', 'resuelto'])
  })

  it('sin bitácora (tickets viejos o modo demo) sigue armando el historial con las fechas', () => {
    const actividad = armarActividad(mapearTicket(ticketFila), [])
    expect(actividad.map((a) => a.tipo)).toEqual(['creado', 'asignado', 'resuelto'])
  })
})
