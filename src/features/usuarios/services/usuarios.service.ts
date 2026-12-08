import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import { CUENTAS_DEMO } from '@/features/auth/data/cuentas.mock'
import { supabase } from '@/lib/supabase'
import type { CambiosUsuario, Usuario, UsuarioNuevo } from '../types/usuario.types'

// Capa de datos de la gestión de usuarios. Con Supabase todo pasa por la Edge
// Function gestionar-usuarios; sin él (modo demo) trabaja en memoria.

async function llamar<T>(db: SupabaseClient, cuerpo: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke('gestionar-usuarios', { body: cuerpo })
  if (!error) return data as T
  if (error instanceof FunctionsHttpError) {
    const respuesta = await (error.context as Response).json().catch(() => null)
    if (respuesta?.error) throw new Error(respuesta.error)
  }
  throw new Error('No se pudo conectar con la gestión de usuarios. Intenta de nuevo.')
}

const demo: Usuario[] = CUENTAS_DEMO.map((cuenta) => ({ ...cuenta, activo: true }))
const esperar = () => new Promise<void>((resolver) => setTimeout(resolver, 250))

function usuarioDemo(id: string): Usuario {
  const usuario = demo.find((u) => u.id === id)
  if (!usuario) throw new Error('No existe ese usuario.')
  return usuario
}

export async function listarUsuarios(): Promise<Usuario[]> {
  if (supabase) return (await llamar<{ usuarios: Usuario[] }>(supabase, { accion: 'listar' })).usuarios
  await esperar()
  return demo.map((u) => ({ ...u }))
}

export async function crearUsuario(nuevo: UsuarioNuevo): Promise<void> {
  if (supabase) {
    await llamar(supabase, { accion: 'crear', ...nuevo })
    return
  }
  await esperar()
  const correo = nuevo.correo.trim().toLowerCase()
  if (demo.some((u) => u.correo === correo)) throw new Error('Ya existe una cuenta con ese correo.')
  demo.push({ id: `mock-nuevo-${demo.length + 1}`, nombre: nuevo.nombre.trim(), correo, rol: nuevo.rol, activo: true })
}

export async function editarUsuario(id: string, cambios: CambiosUsuario): Promise<void> {
  if (supabase) {
    await llamar(supabase, { accion: 'editar', id, ...cambios })
    return
  }
  await esperar()
  Object.assign(usuarioDemo(id), { nombre: cambios.nombre.trim(), rol: cambios.rol })
}

export async function cambiarActivoUsuario(id: string, activo: boolean): Promise<void> {
  if (supabase) {
    await llamar(supabase, { accion: 'estado', id, activo })
    return
  }
  await esperar()
  usuarioDemo(id).activo = activo
}
