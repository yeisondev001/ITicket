import { describe, expect, it, vi } from 'vitest'
import { rolesDeRuta } from '@/config/navegacion'
import { atender, type Operaciones } from '../../../../supabase/functions/gestionar-usuarios/handler.ts'
import type { Usuario } from '../types/usuario.types'
import { buscarUsuarios, validarUsuario } from './usuarios'

const USUARIOS: Usuario[] = [
  { id: '1', nombre: 'María López', correo: 'maria@iticket.dev', rol: 'usuario', activo: true },
  { id: '2', nombre: 'Starlyn', correo: 'starlyn@iticket.dev', rol: 'tecnico', activo: true },
]

const operaciones = (): Operaciones => ({
  listar: vi.fn(async () => []),
  crearCuenta: vi.fn(async () => 'nuevo-id'),
  borrarCuenta: vi.fn(async () => {}),
  actualizarPerfil: vi.fn(async () => {}),
  bloquearCuenta: vi.fn(async () => {}),
})

const NUEVO = { accion: 'crear', nombre: 'Ana', correo: 'Ana@iticket.dev', rol: 'tecnico', contrasena: 'temporal123' }

describe('búsqueda y validación de usuarios', () => {
  it('busca por nombre sin tildes, por correo y por rol', () => {
    expect(buscarUsuarios(USUARIOS, 'maria').map((u) => u.id)).toEqual(['1'])
    expect(buscarUsuarios(USUARIOS, 'starlyn@').map((u) => u.id)).toEqual(['2'])
    expect(buscarUsuarios(USUARIOS, 'técnico').map((u) => u.id)).toEqual(['2'])
    expect(buscarUsuarios(USUARIOS, '  ')).toHaveLength(2)
  })

  it('exige correo y contraseña solo al crear', () => {
    const vacio = { nombre: '', correo: '', rol: 'usuario' as const, contrasena: '' }
    expect(Object.keys(validarUsuario(vacio, true))).toEqual(['nombre', 'correo', 'contrasena'])
    expect(Object.keys(validarUsuario(vacio, false))).toEqual(['nombre'])
  })

  it('solo el administrador tiene la ruta de usuarios', () => {
    expect(rolesDeRuta('usuarios')).toEqual(['administrador'])
  })
})

describe('función gestionar-usuarios', () => {
  it('crea la cuenta y le asigna el rol', async () => {
    const ops = operaciones()
    await expect(atender(NUEVO, 'admin', ops)).resolves.toEqual({ id: 'nuevo-id' })
    expect(ops.crearCuenta).toHaveBeenCalledWith('ana@iticket.dev', 'temporal123', 'Ana')
    expect(ops.actualizarPerfil).toHaveBeenCalledWith('nuevo-id', { nombre: 'Ana', rol: 'tecnico' })
  })

  it('borra la cuenta si no se pudo asignar el rol', async () => {
    const ops = operaciones()
    ops.actualizarPerfil = vi.fn(async () => {
      throw new Error('falló')
    })
    await expect(atender(NUEVO, 'admin', ops)).rejects.toThrow('falló')
    expect(ops.borrarCuenta).toHaveBeenCalledWith('nuevo-id')
  })

  it('rechaza roles inventados y contraseñas cortas', async () => {
    const ops = operaciones()
    await expect(atender({ ...NUEVO, rol: 'root' }, 'admin', ops)).rejects.toThrow('rol')
    await expect(atender({ ...NUEVO, contrasena: '123' }, 'admin', ops)).rejects.toThrow('8 caracteres')
    expect(ops.crearCuenta).not.toHaveBeenCalled()
  })

  it('no deja al administrador quitarse el acceso', async () => {
    const ops = operaciones()
    await expect(atender({ accion: 'estado', id: 'admin', activo: false }, 'admin', ops)).rejects.toThrow('propia')
    await expect(atender({ accion: 'editar', id: 'admin', nombre: 'A', rol: 'usuario' }, 'admin', ops)).rejects.toThrow(
      'administrador',
    )
    expect(ops.actualizarPerfil).not.toHaveBeenCalled()
  })

  it('al desactivar también bloquea el inicio de sesión', async () => {
    const ops = operaciones()
    await atender({ accion: 'estado', id: '2', activo: false }, 'admin', ops)
    expect(ops.actualizarPerfil).toHaveBeenCalledWith('2', { activo: false })
    expect(ops.bloquearCuenta).toHaveBeenCalledWith('2', true)
  })
})
