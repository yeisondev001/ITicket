import type { CategoriaItem, TecnicoGestion } from '../types/tecnico.types'

// Categorías que ningún técnico activo atiende. El trigger de asignación
// automática no puede repartir los tickets de esas categorías.
export function categoriasSinTecnico(categorias: CategoriaItem[], tecnicos: TecnicoGestion[]): CategoriaItem[] {
  const cubiertas = new Set(tecnicos.filter((t) => t.activo).flatMap((t) => t.categorias))
  return categorias.filter((c) => !cubiertas.has(c.id))
}

// Búsqueda por nombre sin distinguir mayúsculas ni acentos.
export function filtrarTecnicos(tecnicos: TecnicoGestion[], busqueda: string): TecnicoGestion[] {
  const texto = normalizar(busqueda.trim())
  if (!texto) return tecnicos
  return tecnicos.filter((t) => normalizar(t.nombre).includes(texto))
}

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}
