import type { Rol } from '@/types/usuario'

export interface Usuario {
  id: string
  nombre: string
  correo: string
  rol: Rol
  activo: boolean
}

export interface UsuarioNuevo {
  nombre: string
  correo: string
  rol: Rol
  contrasena: string
}

export type CambiosUsuario = Pick<Usuario, 'nombre' | 'rol'>
