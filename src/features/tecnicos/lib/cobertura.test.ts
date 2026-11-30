import { describe, expect, it } from 'vitest'
import type { TecnicoGestion } from '../types/tecnico.types'
import { categoriasSinTecnico, filtrarTecnicos } from './cobertura'

const categorias = [
  { id: 1, nombre: 'red' },
  { id: 2, nombre: 'correo' },
  { id: 3, nombre: 'otro' },
]

const tecnicos: TecnicoGestion[] = [
  { id: 'a', nombre: 'Starlyn', activo: true, categorias: [1] },
  { id: 'b', nombre: 'José Martínez', activo: false, categorias: [2] },
]

describe('categoriasSinTecnico', () => {
  it('devuelve las categorías que ningún técnico activo atiende', () => {
    expect(categoriasSinTecnico(categorias, tecnicos).map((c) => c.nombre)).toEqual(['correo', 'otro'])
  })

  it('un técnico inactivo no cubre sus categorías', () => {
    const activos = tecnicos.map((t) => ({ ...t, activo: true }))
    expect(categoriasSinTecnico(categorias, activos).map((c) => c.nombre)).toEqual(['otro'])
  })
})

describe('filtrarTecnicos', () => {
  it('sin búsqueda devuelve todos', () => {
    expect(filtrarTecnicos(tecnicos, '  ')).toHaveLength(2)
  })

  it('busca sin distinguir mayúsculas ni acentos', () => {
    expect(filtrarTecnicos(tecnicos, 'jose martinez').map((t) => t.id)).toEqual(['b'])
    expect(filtrarTecnicos(tecnicos, 'STAR').map((t) => t.id)).toEqual(['a'])
  })
})
