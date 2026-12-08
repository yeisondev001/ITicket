import { useState } from 'react'
import { PencilIcon, PlusIcon } from 'lucide-react'
import { EstadoCarga } from '@/components/feedback/EstadoCarga'
import { EstadoError } from '@/components/feedback/EstadoError'
import { EstadoVacio } from '@/components/feedback/EstadoVacio'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useConsulta } from '@/hooks/useConsulta'
import { useUsuarioActual } from '@/hooks/useUsuarioActual'
import { ROL_ETIQUETA } from '@/types/usuario'
import { UsuarioForm } from '../components/UsuarioForm'
import { buscarUsuarios } from '../lib/usuarios'
import { cambiarActivoUsuario, crearUsuario, editarUsuario, listarUsuarios } from '../services/usuarios.service'
import type { Usuario, UsuarioNuevo } from '../types/usuario.types'

// Gestión de usuarios y roles (#13). Solo entra el administrador (RutaPorRol);
// en el servidor lo vuelve a comprobar la función gestionar-usuarios.
export function UsuariosPage() {
  const yo = useUsuarioActual()
  const { datos, cargando, error, recargar } = useConsulta('gestion-usuarios', listarUsuarios)
  const [busqueda, setBusqueda] = useState('')
  // null: ningún formulario abierto; 'nuevo' o el id del usuario que se edita.
  const [editando, setEditando] = useState<string | null>(null)
  const [porDesactivar, setPorDesactivar] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState<string | null>(null)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)

  if (cargando && !datos) return <EstadoCarga texto="Cargando usuarios…" />
  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />

  const usuarios = datos ?? []
  const visibles = buscarUsuarios(usuarios, busqueda)
  const activos = usuarios.filter((u) => u.activo).length

  const abrir = (valor: string) => {
    setEditando(valor)
    setErrorForm(null)
    setErrorAccion(null)
    setPorDesactivar(null)
  }

  const guardar = async (valores: UsuarioNuevo) => {
    setGuardando(true)
    setErrorForm(null)
    try {
      if (editando === 'nuevo') await crearUsuario(valores)
      else if (editando) await editarUsuario(editando, { nombre: valores.nombre, rol: valores.rol })
      setEditando(null)
      recargar()
    } catch (e) {
      setErrorForm(e instanceof Error ? e.message : 'No se pudo guardar el usuario.')
    } finally {
      setGuardando(false)
    }
  }

  const cambiarActivo = async (usuario: Usuario) => {
    setGuardando(true)
    setErrorAccion(null)
    try {
      await cambiarActivoUsuario(usuario.id, !usuario.activo)
      setPorDesactivar(null)
      recargar()
    } catch (e) {
      setErrorAccion(e instanceof Error ? e.message : 'No se pudo cambiar el estado del usuario.')
    } finally {
      setGuardando(false)
    }
  }

  const formulario = (inicial: Usuario | null) => (
    <UsuarioForm
      inicial={inicial}
      esPropio={inicial?.id === yo.id}
      guardando={guardando}
      error={errorForm}
      onGuardar={(valores) => void guardar(valores)}
      onCancelar={() => setEditando(null)}
    />
  )

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Crea cuentas, asigna roles y desactiva a quien ya no deba entrar.
          </p>
        </div>
        {editando !== 'nuevo' && (
          <Button onClick={() => abrir('nuevo')}>
            <PlusIcon aria-hidden="true" />
            Nuevo usuario
          </Button>
        )}
      </div>

      {editando === 'nuevo' && (
        <Card>
          <CardContent>
            <h2 className="mb-4 font-semibold">Nuevo usuario</h2>
            {formulario(null)}
          </CardContent>
        </Card>
      )}

      <Input
        type="search"
        aria-label="Buscar usuarios"
        placeholder="Buscar por nombre, correo o rol"
        value={busqueda}
        onChange={(e) => setBusqueda(e.target.value)}
        className="sm:max-w-sm"
      />
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {visibles.length} de {usuarios.length} · {activos} activos
      </p>

      {errorAccion && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {errorAccion}
        </p>
      )}

      {visibles.length === 0 ? (
        <Card>
          <EstadoVacio titulo="Sin resultados" descripcion="Ningún usuario coincide con la búsqueda." />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Usuarios">
          {visibles.map((usuario) => (
            <li key={usuario.id}>
              <Card>
                <CardContent>
                  {editando === usuario.id ? (
                    <>
                      <h2 className="mb-4 font-semibold">Editar {usuario.nombre}</h2>
                      {formulario(usuario)}
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="font-semibold">{usuario.nombre}</h2>
                          <Badge variant="secondary">{ROL_ETIQUETA[usuario.rol]}</Badge>
                          <Badge variant={usuario.activo ? 'outline' : 'destructive'}>
                            {usuario.activo ? 'Activo' : 'Inactivo'}
                          </Badge>
                          {usuario.id === yo.id && <span className="text-xs text-muted-foreground">(tú)</span>}
                        </div>
                        <p className="mt-1 break-all text-sm text-muted-foreground">{usuario.correo}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => abrir(usuario.id)}
                          aria-label={`Editar ${usuario.nombre}`}
                        >
                          <PencilIcon aria-hidden="true" />
                          Editar
                        </Button>
                        {usuario.id === yo.id ? null : !usuario.activo ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={guardando}
                            onClick={() => void cambiarActivo(usuario)}
                            aria-label={`Activar ${usuario.nombre}`}
                          >
                            Activar
                          </Button>
                        ) : porDesactivar === usuario.id ? (
                          <>
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={guardando}
                              onClick={() => void cambiarActivo(usuario)}
                            >
                              Sí, desactivar
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setPorDesactivar(null)}>
                              No
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setErrorAccion(null)
                              setPorDesactivar(usuario.id)
                            }}
                            aria-label={`Desactivar ${usuario.nombre}`}
                          >
                            Desactivar
                          </Button>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
