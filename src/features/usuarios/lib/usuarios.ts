import { ROL_ETIQUETA } from '@/types/usuario'
import type { Usuario, UsuarioNuevo } from '../types/usuario.types'

// Sin tildes ni mayúsculas, para que "maria" encuentre "María".
const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

// Busca en nombre, correo y rol.
export function buscarUsuarios(usuarios: Usuario[], busqueda: string): Usuario[] {
  const buscado = normalizar(busqueda.trim())
  if (!buscado) return usuarios
  return usuarios.filter((u) => normalizar(`${u.nombre} ${u.correo} ${ROL_ETIQUETA[u.rol]}`).includes(buscado))
}

export type ErroresUsuario = Partial<Record<'nombre' | 'correo' | 'contrasena', string>>

// Al editar solo se valida el nombre: el correo y la contraseña no se cambian.
export function validarUsuario(valores: UsuarioNuevo, esNuevo: boolean): ErroresUsuario {
  const errores: ErroresUsuario = {}
  const nombre = valores.nombre.trim()
  if (!nombre) errores.nombre = 'Escribe el nombre.'
  else if (nombre.length > 100) errores.nombre = 'Máximo 100 caracteres.'
  if (!esNuevo) return errores
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valores.correo.trim())) errores.correo = 'Escribe un correo válido.'
  if (valores.contrasena.length < 8) errores.contrasena = 'Mínimo 8 caracteres.'
  return errores
}
