import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorDeDatos } from '@/lib/errores'
import type { ServicioDetalle, ServicioInput, ServicioResumen } from '../types/ticket.types'
import { COLUMNAS_SERVICIO, mapearServicio, type FilaPlaybook, type FilaServicio } from '../lib/mapeo'

// Acceso real al catálogo de servicios (#23). Leer lo puede cualquier usuario
// con sesión; crear, editar y eliminar pasan por funciones de la base que
// exigen rol supervisor o administrador y tocan servicio y playbook juntos.

type ResultadoServicio = { servicio: Omit<FilaServicio, 'playbook'>; playbook: FilaPlaybook }

const parametros = (input: ServicioInput) => ({
  p_nombre: input.nombre,
  p_descripcion: input.descripcion,
  p_es_critico: input.esCritico,
  p_rto_minutos: input.rtoMinutos,
  p_rpo_minutos: input.rpoMinutos,
  p_titulo_playbook: input.playbook.titulo,
  p_pasos_playbook: input.playbook.pasos,
})

const desdeResultado = (data: unknown) => {
  const r = data as ResultadoServicio
  return mapearServicio({ ...r.servicio, playbook: r.playbook })
}

export function crearServicioSupabase(db: SupabaseClient) {
  async function listarServicios(): Promise<ServicioResumen[]> {
    const { data, error } = await db.from('servicios').select('id, nombre, es_critico').order('nombre')
    if (error) throw new ErrorDeDatos(error)

    return (data as { id: number; nombre: string; es_critico: boolean }[]).map((fila) => ({
      id: fila.id,
      nombre: fila.nombre,
      esCritico: fila.es_critico,
    }))
  }

  async function listarCatalogo(): Promise<ServicioDetalle[]> {
    const { data, error } = await db.from('servicios').select(COLUMNAS_SERVICIO).order('nombre')
    if (error) throw new ErrorDeDatos(error)
    return (data as unknown as FilaServicio[]).map(mapearServicio)
  }

  async function obtenerServicio(id: number): Promise<ServicioDetalle | null> {
    const { data, error } = await db.from('servicios').select(COLUMNAS_SERVICIO).eq('id', id).maybeSingle()
    if (error) throw new ErrorDeDatos(error)
    return data ? mapearServicio(data as unknown as FilaServicio) : null
  }

  async function crearServicio(input: ServicioInput): Promise<ServicioDetalle> {
    const { data, error } = await db.rpc('crear_servicio_con_playbook', parametros(input))
    if (error) throw new ErrorDeDatos(error)
    return desdeResultado(data)
  }

  async function actualizarServicio(id: number, input: ServicioInput): Promise<ServicioDetalle> {
    const { data, error } = await db.rpc('actualizar_servicio_con_playbook', { p_id: id, ...parametros(input) })
    if (error) throw new ErrorDeDatos(error)
    return desdeResultado(data)
  }

  async function eliminarServicio(id: number): Promise<void> {
    const { error } = await db.rpc('eliminar_servicio', { p_id: id })
    if (error) throw new ErrorDeDatos(error)
  }

  return { listarServicios, listarCatalogo, obtenerServicio, crearServicio, actualizarServicio, eliminarServicio }
}
