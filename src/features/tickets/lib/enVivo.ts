import type { Ticket } from '../types/ticket.types'

// Lógica del panel en vivo (#20), separada de React para poder probarla.

// Un cambio en un ticket suele llegar en ráfaga (el insert, la asignación
// automática, la clasificación...). Se espera un momento y se recarga una vez.
export function crearAgrupador(accion: () => void, esperaMs: number) {
  let temporizador: ReturnType<typeof setTimeout> | null = null
  return {
    programar() {
      if (temporizador) clearTimeout(temporizador)
      temporizador = setTimeout(() => {
        temporizador = null
        accion()
      }, esperaMs)
    },
    cancelar() {
      if (temporizador) clearTimeout(temporizador)
      temporizador = null
    },
  }
}

// Tickets de la lista nueva que no estaban en la anterior.
export function ticketsNuevos(anteriores: Ticket[], actuales: Ticket[]): Ticket[] {
  const conocidos = new Set(anteriores.map((t) => t.id))
  return actuales.filter((t) => !conocidos.has(t.id))
}
