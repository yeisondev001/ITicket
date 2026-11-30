import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorDeDatos } from '@/lib/errores'
import type { DatosTecnicos } from '../types/tecnico.types'

interface FilaPerfil {
  id: string
  nombre: string
  rol: string
  activo: boolean
}

// Consultas de la gestión de técnicos. Los permisos los pone la base:
// solo el administrador puede cambiar rol o activo (perfiles_update_admin y
// el trigger proteger_columnas_perfil) y asignar categorías (tec_cat_admin).
export function crearTecnicosSupabase(db: SupabaseClient) {
  async function cargarDatos(): Promise<DatosTecnicos> {
    const [perfiles, categorias, asignaciones] = await Promise.all([
      db.from('perfiles').select('id, nombre, rol, activo').in('rol', ['tecnico', 'usuario']).order('nombre'),
      db.from('categorias').select('id, nombre').order('nombre'),
      db.from('tecnico_categorias').select('tecnico_id, categoria_id'),
    ])
    if (perfiles.error) throw new ErrorDeDatos(perfiles.error)
    if (categorias.error) throw new ErrorDeDatos(categorias.error)
    if (asignaciones.error) throw new ErrorDeDatos(asignaciones.error)

    const filas = perfiles.data as FilaPerfil[]
    const porTecnico = new Map<string, number[]>()
    for (const a of asignaciones.data as { tecnico_id: string; categoria_id: number }[]) {
      porTecnico.set(a.tecnico_id, [...(porTecnico.get(a.tecnico_id) ?? []), a.categoria_id])
    }

    return {
      tecnicos: filas
        .filter((p) => p.rol === 'tecnico')
        .map((p) => ({ id: p.id, nombre: p.nombre, activo: p.activo, categorias: porTecnico.get(p.id) ?? [] })),
      categorias: categorias.data as { id: number; nombre: string }[],
      candidatos: filas.filter((p) => p.rol === 'usuario' && p.activo).map((p) => ({ id: p.id, nombre: p.nombre })),
    }
  }

  async function asignarCategoria(tecnicoId: string, categoriaId: number): Promise<void> {
    const { error } = await db.from('tecnico_categorias').insert({ tecnico_id: tecnicoId, categoria_id: categoriaId })
    if (error) throw new ErrorDeDatos(error)
  }

  async function quitarCategoria(tecnicoId: string, categoriaId: number): Promise<void> {
    const { data, error } = await db
      .from('tecnico_categorias')
      .delete()
      .eq('tecnico_id', tecnicoId)
      .eq('categoria_id', categoriaId)
      .select('tecnico_id')
    if (error) throw new ErrorDeDatos(error)
    // Si RLS no lo permite, Supabase no da error: simplemente no borra nada.
    if (!data || data.length === 0) throw new ErrorDeDatos({ code: '42501' })
  }

  async function actualizarPerfil(id: string, cambios: { activo?: boolean; rol?: 'tecnico' }): Promise<void> {
    const { data, error } = await db.from('perfiles').update(cambios).eq('id', id).select('id')
    if (error) throw new ErrorDeDatos(error)
    if (!data || data.length === 0) throw new ErrorDeDatos({ code: '42501' })
  }

  return {
    cargarDatos,
    asignarCategoria,
    quitarCategoria,
    cambiarActivo: (id: string, activo: boolean) => actualizarPerfil(id, { activo }),
    convertirEnTecnico: (id: string) => actualizarPerfil(id, { rol: 'tecnico' }),
  }
}
