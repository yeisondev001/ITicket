import { useState, type FormEvent } from 'react'
import { LoaderCircleIcon } from 'lucide-react'
import { NativeSelect } from '@/components/common/NativeSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROL_ETIQUETA, ROLES, type Rol } from '@/types/usuario'
import { validarUsuario, type ErroresUsuario } from '../lib/usuarios'
import type { Usuario, UsuarioNuevo } from '../types/usuario.types'

interface UsuarioFormProps {
  inicial: Usuario | null // null: usuario nuevo
  esPropio: boolean // el administrador no puede cambiar su propio rol
  guardando: boolean
  error: string | null
  onGuardar: (valores: UsuarioNuevo) => void
  onCancelar: () => void
}

export function UsuarioForm({ inicial, esPropio, guardando, error, onGuardar, onCancelar }: UsuarioFormProps) {
  const [valores, setValores] = useState<UsuarioNuevo>(() => ({
    nombre: inicial?.nombre ?? '',
    correo: inicial?.correo ?? '',
    rol: inicial?.rol ?? 'usuario',
    contrasena: '',
  }))
  const [errores, setErrores] = useState<ErroresUsuario>({})
  const esNuevo = inicial === null
  const id = (campo: string) => `usuario-${inicial?.id ?? 'nuevo'}-${campo}`

  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    const encontrados = validarUsuario(valores, esNuevo)
    setErrores(encontrados)
    const primero = Object.keys(encontrados)[0]
    if (primero) {
      document.getElementById(id(primero))?.focus()
      return
    }
    onGuardar(valores)
  }

  const campo = (nombre: keyof ErroresUsuario, etiqueta: string, type = 'text') => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id(nombre)}>{etiqueta}</Label>
      <Input
        id={id(nombre)}
        type={type}
        autoComplete={type === 'password' ? 'new-password' : 'off'}
        value={valores[nombre]}
        onChange={(e) => setValores({ ...valores, [nombre]: e.target.value })}
        aria-invalid={Boolean(errores[nombre])}
        aria-describedby={`${id(nombre)}-error`}
      />
      <p id={`${id(nombre)}-error`} className="text-xs font-medium text-destructive">
        {errores[nombre]}
      </p>
    </div>
  )

  return (
    <form
      onSubmit={enviar}
      noValidate
      className="flex flex-col gap-4"
      aria-label={esNuevo ? 'Nuevo usuario' : 'Editar usuario'}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {campo('nombre', 'Nombre')}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id('rol')}>Rol</Label>
          <NativeSelect
            id={id('rol')}
            value={valores.rol}
            disabled={esPropio}
            onChange={(e) => setValores({ ...valores, rol: e.target.value as Rol })}
          >
            {ROLES.map((rol) => (
              <option key={rol} value={rol}>
                {ROL_ETIQUETA[rol]}
              </option>
            ))}
          </NativeSelect>
        </div>
        {esNuevo && campo('correo', 'Correo', 'email')}
        {esNuevo && campo('contrasena', 'Contraseña temporal', 'password')}
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Button>
        <Button type="submit" disabled={guardando}>
          {guardando && <LoaderCircleIcon className="animate-spin" aria-hidden="true" />}
          {guardando ? 'Guardando…' : esNuevo ? 'Crear usuario' : 'Guardar cambios'}
        </Button>
      </div>
    </form>
  )
}
