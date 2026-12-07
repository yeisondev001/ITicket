import { useState } from 'react'
import { ticketsNuevos } from '../lib/enVivo'
import type { Ticket } from '../types/ticket.types'

// Tickets que entraron a `lista` desde la última vez que cambió su contenido
// (por ejemplo, uno que acaban de asignarme). Empieza a comparar cuando `listo`
// es true (los datos de la lista ya cargaron): la primera carga no cuenta.
export function useNuevos(lista: Ticket[], listo: boolean): Ticket[] {
  // Ordenada: que la lista se reordene (por el SLA, cada segundo) no es un cambio.
  const clave = lista.map((t) => t.id).sort((a, b) => a - b).join(',')
  const [estado, setEstado] = useState<{ clave: string | null; lista: Ticket[]; nuevos: Ticket[] }>({
    clave: null,
    lista: [],
    nuevos: [],
  })
  if (listo && clave !== estado.clave) {
    setEstado({ clave, lista, nuevos: estado.clave === null ? [] : ticketsNuevos(estado.lista, lista) })
  }
  return estado.nuevos
}
