import { supabase } from '@/lib/supabase'
import { ANA, CARLOS, CATEGORIAS_POR_TECNICO, JUAN, STARLYN } from '@/features/tickets/data/tickets.mock'
import { CATEGORIAS } from '@/features/tickets/lib/etiquetas'
import type { CategoriaNombre } from '@/features/tickets/types/ticket.types'
import type { DatosTecnicos, PersonaCandidata } from '../types/tecnico.types'
import { crearTecnicosSupabase } from './tecnicos.supabase'

// Capa de datos de la gestión de técnicos. Con Supabase usa las consultas de
// tecnicos.supabase.ts; sin él (modo demo) trabaja en memoria sobre los mismos
// datos de prueba que el módulo de tickets, así el panel del técnico refleja
// los cambios.

const remoto = supabase ? crearTecnicosSupabase(supabase) : null

const LATENCIA_MS = 250
const esperar = () => new Promise<void>((resolver) => setTimeout(resolver, LATENCIA_MS))

const CATEGORIAS_DEMO = CATEGORIAS.map((nombre, i) => ({ id: i + 1, nombre }))
const idCategoria = (nombre: CategoriaNombre) => CATEGORIAS_DEMO.find((c) => c.nombre === nombre)!.id
const nombreCategoria = (id: number) => CATEGORIAS_DEMO.find((c) => c.id === id)?.nombre as CategoriaNombre | undefined

const demo = {
  tecnicos: [STARLYN, CARLOS, ANA, JUAN].map((p) => ({ ...p, activo: true })),
  candidatos: [
    { id: 'mock-usuario-1', nombre: 'María López' },
    { id: 'mock-usuario-2', nombre: 'Pedro Gómez' },
  ] as PersonaCandidata[],
}

function tecnicoDemo(id: string) {
  const tecnico = demo.tecnicos.find((t) => t.id === id)
  if (!tecnico) throw new Error('No existe ese técnico.')
  return tecnico
}

export async function cargarDatosTecnicos(): Promise<DatosTecnicos> {
  if (remoto) return remoto.cargarDatos()
  await esperar()
  return {
    tecnicos: demo.tecnicos.map((t) => ({
      ...t,
      categorias: (CATEGORIAS_POR_TECNICO[t.id] ?? []).map(idCategoria),
    })),
    categorias: [...CATEGORIAS_DEMO],
    candidatos: [...demo.candidatos],
  }
}

export async function asignarCategoria(tecnicoId: string, categoriaId: number): Promise<void> {
  if (remoto) return remoto.asignarCategoria(tecnicoId, categoriaId)
  await esperar()
  tecnicoDemo(tecnicoId)
  const nombre = nombreCategoria(categoriaId)
  if (!nombre) throw new Error('No existe esa categoría.')
  const actuales = CATEGORIAS_POR_TECNICO[tecnicoId] ?? []
  if (!actuales.includes(nombre)) CATEGORIAS_POR_TECNICO[tecnicoId] = [...actuales, nombre]
}

export async function quitarCategoria(tecnicoId: string, categoriaId: number): Promise<void> {
  if (remoto) return remoto.quitarCategoria(tecnicoId, categoriaId)
  await esperar()
  tecnicoDemo(tecnicoId)
  const nombre = nombreCategoria(categoriaId)
  CATEGORIAS_POR_TECNICO[tecnicoId] = (CATEGORIAS_POR_TECNICO[tecnicoId] ?? []).filter((c) => c !== nombre)
}

export async function cambiarActivoTecnico(tecnicoId: string, activo: boolean): Promise<void> {
  if (remoto) return remoto.cambiarActivo(tecnicoId, activo)
  await esperar()
  tecnicoDemo(tecnicoId).activo = activo
}

export async function convertirEnTecnico(personaId: string): Promise<void> {
  if (remoto) return remoto.convertirEnTecnico(personaId)
  await esperar()
  const persona = demo.candidatos.find((p) => p.id === personaId)
  if (!persona) throw new Error('Esa persona no está disponible.')
  demo.candidatos = demo.candidatos.filter((p) => p.id !== personaId)
  demo.tecnicos.push({ ...persona, activo: true })
  CATEGORIAS_POR_TECNICO[persona.id] = []
}
