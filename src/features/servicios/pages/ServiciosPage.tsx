import { useState } from 'react'
import { PencilIcon, PlusIcon, ShieldAlertIcon, Trash2Icon } from 'lucide-react'
import { EstadoCarga } from '@/components/feedback/EstadoCarga'
import { EstadoError } from '@/components/feedback/EstadoError'
import { EstadoVacio } from '@/components/feedback/EstadoVacio'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useUsuarioActual } from '@/hooks/useUsuarioActual'
import { PlaybookPasos } from '@/features/tickets/components/PlaybookPasos'
import { useCatalogoServicios } from '@/features/tickets/hooks/useServicios'
import { formatoMinutos } from '@/features/tickets/lib/servicios'
import { actualizarServicio, crearServicio, eliminarServicio } from '@/features/tickets/services/servicios.service'
import type { ServicioDetalle, ServicioInput } from '@/features/tickets/types/ticket.types'
import { ServicioForm } from '../components/ServicioForm'

// Catálogo de servicios críticos con su RTO, RPO y playbook de recuperación (#23).
// Todos con sesión lo consultan; solo supervisor y administrador lo editan.
export function ServiciosPage() {
  const usuario = useUsuarioActual()
  const puedeEditar = usuario.rol === 'supervisor' || usuario.rol === 'administrador'
  const { catalogo, cargado, cargando, error, recargar } = useCatalogoServicios()
  // null: ningún formulario abierto; 'nuevo' o el id del servicio que se edita.
  const [editando, setEditando] = useState<'nuevo' | number | null>(null)
  const [porEliminar, setPorEliminar] = useState<number | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [errorForm, setErrorForm] = useState<string | null>(null)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)

  if (cargando && !cargado) return <EstadoCarga texto="Cargando servicios…" />
  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />

  const abrir = (valor: 'nuevo' | number) => {
    setEditando(valor)
    setErrorForm(null)
    setErrorAccion(null)
    setPorEliminar(null)
  }

  const guardar = async (input: ServicioInput) => {
    setGuardando(true)
    setErrorForm(null)
    try {
      if (editando === 'nuevo') await crearServicio(input)
      else if (editando !== null) await actualizarServicio(editando, input)
      setEditando(null)
      recargar()
    } catch (e) {
      setErrorForm(e instanceof Error ? e.message : 'No se pudo guardar el servicio.')
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = async (id: number) => {
    setGuardando(true)
    setErrorAccion(null)
    try {
      await eliminarServicio(id)
      setPorEliminar(null)
      recargar()
    } catch (e) {
      setErrorAccion(e instanceof Error ? e.message : 'No se pudo eliminar el servicio.')
    } finally {
      setGuardando(false)
    }
  }

  const criticos = catalogo.filter((s) => s.resumen.esCritico).length
  const formulario = (inicial: ServicioDetalle | null) => (
    <ServicioForm
      inicial={inicial}
      guardando={guardando}
      error={errorForm}
      onGuardar={(input) => void guardar(input)}
      onCancelar={() => setEditando(null)}
    />
  )

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Servicios críticos</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Cada servicio tiene su RTO (tiempo máximo para volver a funcionar), su RPO (datos que se pueden perder) y el
            playbook con los pasos para recuperarlo. El playbook aparece en los tickets escalados o de servicios críticos.
          </p>
        </div>
        {puedeEditar && editando !== 'nuevo' && (
          <Button onClick={() => abrir('nuevo')}>
            <PlusIcon aria-hidden="true" />
            Nuevo servicio
          </Button>
        )}
      </div>

      {catalogo.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {catalogo.length} {catalogo.length === 1 ? 'servicio' : 'servicios'} · {criticos}{' '}
          {criticos === 1 ? 'crítico' : 'críticos'}
        </p>
      )}

      {errorAccion && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {errorAccion}
        </p>
      )}

      {editando === 'nuevo' && (
        <Card>
          <CardContent>
            <h2 className="mb-4 font-semibold">Nuevo servicio</h2>
            {formulario(null)}
          </CardContent>
        </Card>
      )}

      {catalogo.length === 0 ? (
        <Card>
          <EstadoVacio
            titulo="Todavía no hay servicios"
            descripcion={
              puedeEditar
                ? 'Registra los servicios de la organización con su playbook de recuperación.'
                : 'El supervisor o el administrador todavía no han registrado servicios.'
            }
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Servicios">
          {catalogo.map((servicio) => {
            const { id, nombre, esCritico } = servicio.resumen
            return (
              <li key={id}>
                <Card>
                  <CardContent>
                    {editando === id ? (
                      <>
                        <h2 className="mb-4 font-semibold">Editar {nombre}</h2>
                        {formulario(servicio)}
                      </>
                    ) : (
                      <div className="flex flex-col gap-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="font-semibold">{nombre}</h2>
                              {esCritico && (
                                <Badge variant="destructive">
                                  <ShieldAlertIcon aria-hidden="true" />
                                  Crítico
                                </Badge>
                              )}
                            </div>
                            {servicio.descripcion && (
                              <p className="mt-1 text-sm text-muted-foreground">{servicio.descripcion}</p>
                            )}
                          </div>
                          {puedeEditar && (
                            <div className="flex flex-wrap gap-2">
                              <Button variant="outline" size="sm" onClick={() => abrir(id)} aria-label={`Editar ${nombre}`}>
                                <PencilIcon aria-hidden="true" />
                                Editar
                              </Button>
                              {porEliminar === id ? (
                                <>
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={guardando}
                                    onClick={() => void eliminar(id)}
                                  >
                                    Sí, eliminar
                                  </Button>
                                  <Button variant="ghost" size="sm" onClick={() => setPorEliminar(null)}>
                                    No
                                  </Button>
                                </>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setErrorAccion(null)
                                    setPorEliminar(id)
                                  }}
                                  aria-label={`Eliminar ${nombre}`}
                                >
                                  <Trash2Icon aria-hidden="true" />
                                  Eliminar
                                </Button>
                              )}
                            </div>
                          )}
                        </div>

                        <dl className="grid grid-cols-2 gap-3 text-sm sm:max-w-sm">
                          <div>
                            <dt className="text-xs text-muted-foreground">RTO</dt>
                            <dd className="font-medium">{formatoMinutos(servicio.rtoMinutos)}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-muted-foreground">RPO</dt>
                            <dd className="font-medium">{formatoMinutos(servicio.rpoMinutos)}</dd>
                          </div>
                        </dl>

                        {servicio.playbook ? (
                          <details className="rounded-lg border bg-muted/30 px-4 py-3">
                            <summary className="cursor-pointer text-sm font-medium">
                              Playbook: {servicio.playbook.titulo}
                            </summary>
                            <div className="mt-3">
                              <PlaybookPasos pasos={servicio.playbook.pasos} />
                            </div>
                          </details>
                        ) : (
                          <p className="text-sm text-amber-700">Este servicio todavía no tiene playbook.</p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
