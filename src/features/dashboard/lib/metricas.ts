import { estaAbierto } from '@/features/tickets/lib/etiquetas'
import type { ClasificacionIA, Ticket } from '@/features/tickets/types/ticket.types'

// Indicadores del dashboard (#28). Funciones puras: reciben los tickets y la
// hora actual, así se prueban sin depender del reloj.

export type Periodo = '7' | '30' | '90' | 'todo'

const DIA_MS = 24 * 60 * 60 * 1000
const ms = (iso: string) => new Date(iso).getTime()

export function ticketsDelPeriodo(tickets: Ticket[], periodo: Periodo, ahora: Date): Ticket[] {
  if (periodo === 'todo') return tickets
  const desde = ahora.getTime() - Number(periodo) * DIA_MS
  return tickets.filter((t) => ms(t.createdAt) >= desde)
}

export interface Conteo<K extends string> {
  clave: K
  total: number
}

// Cuenta los tickets por una clave, en el orden dado (incluye las que tienen 0).
// Los que no tienen valor se devuelven aparte en sinValor.
export function contarPor<K extends string>(
  tickets: Ticket[],
  obtener: (t: Ticket) => K | null,
  orden: readonly K[],
): { filas: Conteo<K>[]; sinValor: number } {
  const totales = new Map<K, number>(orden.map((k) => [k, 0]))
  let sinValor = 0
  for (const t of tickets) {
    const clave = obtener(t)
    if (clave === null) sinValor++
    else totales.set(clave, (totales.get(clave) ?? 0) + 1)
  }
  return { filas: [...totales].map(([clave, total]) => ({ clave, total })), sinValor }
}

function promedio(valores: number[]): number | null {
  if (valores.length === 0) return null
  return valores.reduce((a, b) => a + b, 0) / valores.length
}

// MTTA: tiempo medio desde que se crea el ticket hasta que queda asignado a un técnico.
export function tiempoMedioAsignacion(tickets: Ticket[]): number | null {
  return promedio(tickets.filter((t) => t.asignadoEn).map((t) => ms(t.asignadoEn!) - ms(t.createdAt)))
}

// MTTR: tiempo medio desde que se crea el ticket hasta que se resuelve.
export function tiempoMedioResolucion(tickets: Ticket[]): number | null {
  return promedio(tickets.filter((t) => t.resueltoEn).map((t) => ms(t.resueltoEn!) - ms(t.createdAt)))
}

export interface CumplimientoSla {
  dentro: number
  fuera: number
  total: number
  porcentaje: number | null
  vencidosAbiertos: number
}

// Cuenta los tickets cuyo SLA ya se decidió: resueltos (a tiempo o tarde) y
// abiertos con el SLA vencido (fuera). Los abiertos aún en plazo no cuentan.
export function cumplimientoSla(tickets: Ticket[], ahora: Date): CumplimientoSla {
  let dentro = 0
  let fuera = 0
  let vencidosAbiertos = 0
  for (const t of tickets) {
    if (!t.slaVenceEn) continue
    const fin = t.resueltoEn ?? t.cerradoEn
    if (fin) {
      if (ms(fin) <= ms(t.slaVenceEn)) dentro++
      else fuera++
    } else if (estaAbierto(t.estado) && ms(t.slaVenceEn) < ahora.getTime()) {
      fuera++
      vencidosAbiertos++
    }
  }
  const total = dentro + fuera
  return { dentro, fuera, total, porcentaje: total > 0 ? (dentro / total) * 100 : null, vencidosAbiertos }
}

export interface PrecisionIA {
  evaluados: number
  aciertosCategoria: number
  aciertosPrioridad: number
  aciertosAmbas: number
  porcentaje: number | null
}

// Compara la última clasificación válida de la IA con la clasificación final
// del ticket. Solo cuenta tickets resueltos o cerrados: ahí el técnico ya
// confirmó o corrigió la categoría y la prioridad.
export function precisionIA(tickets: Ticket[], clasificaciones: ClasificacionIA[]): PrecisionIA {
  const ultima = new Map<number, ClasificacionIA>()
  for (const c of clasificaciones) {
    if (!c.valida) continue
    const previa = ultima.get(c.ticketId)
    if (!previa || ms(c.createdAt) > ms(previa.createdAt)) ultima.set(c.ticketId, c)
  }

  let evaluados = 0
  let aciertosCategoria = 0
  let aciertosPrioridad = 0
  let aciertosAmbas = 0
  for (const t of tickets) {
    if (estaAbierto(t.estado)) continue
    const ia = ultima.get(t.id)
    if (!ia) continue
    evaluados++
    const categoria = ia.categoria === t.categoria
    const prioridad = ia.prioridad === t.prioridad
    if (categoria) aciertosCategoria++
    if (prioridad) aciertosPrioridad++
    if (categoria && prioridad) aciertosAmbas++
  }
  return {
    evaluados,
    aciertosCategoria,
    aciertosPrioridad,
    aciertosAmbas,
    porcentaje: evaluados > 0 ? (aciertosAmbas / evaluados) * 100 : null,
  }
}

const NUMERO = new Intl.NumberFormat('es-DO', { maximumFractionDigits: 1 })

export function formatoDuracion(duracionMs: number | null): string {
  if (duracionMs === null) return '—'
  const minutos = duracionMs / 60_000
  if (minutos < 60) return `${Math.max(0, Math.round(minutos))} min`
  const horas = minutos / 60
  if (horas < 24) return `${NUMERO.format(horas)} h`
  return `${NUMERO.format(horas / 24)} d`
}

export function formatoPorcentaje(valor: number | null): string {
  return valor === null ? '—' : `${Math.round(valor)} %`
}
