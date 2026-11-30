// Tipos de la pantalla de gestión de técnicos y sus áreas (#14).

// Fila de la tabla categorias.
export interface CategoriaItem {
  id: number
  nombre: string
}

// Perfil con rol técnico y las categorías (ids) que atiende (tabla tecnico_categorias).
export interface TecnicoGestion {
  id: string
  nombre: string
  activo: boolean
  categorias: number[]
}

// Usuario activo que se puede convertir en técnico.
export interface PersonaCandidata {
  id: string
  nombre: string
}

export interface DatosTecnicos {
  tecnicos: TecnicoGestion[]
  categorias: CategoriaItem[]
  candidatos: PersonaCandidata[]
}
