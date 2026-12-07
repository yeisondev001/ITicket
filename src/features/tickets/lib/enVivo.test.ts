import { afterEach, describe, expect, it, vi } from 'vitest'
import { TICKETS_MOCK } from '../data/tickets.mock'
import { crearAgrupador, ticketsNuevos } from './enVivo'

describe('crearAgrupador', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('una ráfaga de cambios produce una sola recarga', () => {
    vi.useFakeTimers()
    const accion = vi.fn()
    const agrupador = crearAgrupador(accion, 400)
    agrupador.programar()
    vi.advanceTimersByTime(300)
    agrupador.programar()
    agrupador.programar()
    vi.advanceTimersByTime(399)
    expect(accion).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(accion).toHaveBeenCalledTimes(1)
  })

  it('cancelar evita la recarga pendiente', () => {
    vi.useFakeTimers()
    const accion = vi.fn()
    const agrupador = crearAgrupador(accion, 400)
    agrupador.programar()
    agrupador.cancelar()
    vi.advanceTimersByTime(1000)
    expect(accion).not.toHaveBeenCalled()
  })
})

describe('ticketsNuevos', () => {
  const [a, b, c] = TICKETS_MOCK

  it('devuelve solo los que no estaban antes', () => {
    expect(ticketsNuevos([a, b], [c, a, b]).map((t) => t.id)).toEqual([c.id])
  })

  it('un cambio de estado o un ticket borrado no cuentan como nuevos', () => {
    expect(ticketsNuevos([a, b], [{ ...a, estado: 'resuelto' }])).toEqual([])
  })
})
