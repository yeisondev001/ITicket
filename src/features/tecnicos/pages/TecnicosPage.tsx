import { useMemo, useState } from 'react'
import { CheckIcon, SearchIcon, TriangleAlertIcon, UserPlusIcon } from 'lucide-react'
import { NativeSelect } from '@/components/common/NativeSelect'
import { EstadoCarga } from '@/components/feedback/EstadoCarga'
import { EstadoError } from '@/components/feedback/EstadoError'
import { EstadoVacio } from '@/components/feedback/EstadoVacio'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useUsuarioActual } from '@/hooks/useUsuarioActual'
import { CATEGORIA_ETIQUETA } from '@/features/tickets/lib/etiquetas'
import type { CategoriaNombre } from '@/features/tickets/types/ticket.types'
import { useDatosTecnicos } from '../hooks/useDatosTecnicos'
import { categoriasSinTecnico, filtrarTecnicos } from '../lib/cobertura'
import {
  asignarCategoria,
  cambiarActivoTecnico,
  convertirEnTecnico,
  quitarCategoria,
} from '../services/tecnicos.service'
import type { CategoriaItem } from '../types/tecnico.types'

const etiqueta = (c: CategoriaItem) => CATEGORIA_ETIQUETA[c.nombre as CategoriaNombre] ?? c.nombre

// Gestión de técnicos y de las categorías que atiende cada uno (#14).
// De estas categorías depende la asignación automática de tickets.
export function TecnicosPage() {
  const usuario = useUsuarioActual()
  if (usuario.rol !== 'administrador') {
    return (
      <EstadoVacio
        titulo="Solo el administrador gestiona los técnicos"
        descripcion="Si necesitas cambiar las áreas de un técnico, pídeselo al administrador."
      />
    )
  }
  return <GestionTecnicos />
}

function GestionTecnicos() {
  const { tecnicos, categorias, candidatos, cargado, cargando, error, recargar } = useDatosTecnicos()
  const [busqueda, setBusqueda] = useState('')
  const [candidato, setCandidato] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)

  const visibles = useMemo(() => filtrarTecnicos(tecnicos, busqueda), [tecnicos, busqueda])
  const sinTecnico = useMemo(() => categoriasSinTecnico(categorias, tecnicos), [categorias, tecnicos])

  const ejecutar = async (accion: () => Promise<unknown>) => {
    setOcupado(true)
    setErrorAccion(null)
    try {
      await accion()
      recargar()
    } catch (e) {
      setErrorAccion(e instanceof Error ? e.message : 'No se pudo completar la acción.')
    } finally {
      setOcupado(false)
    }
  }

  if (cargando && !cargado) return <EstadoCarga texto="Cargando técnicos…" />
  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Técnicos y áreas</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Marca las categorías que atiende cada técnico. Los tickets nuevos se reparten solos entre los técnicos activos
          de su categoría.
        </p>
      </div>

      {sinTecnico.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <p>
            <span className="font-medium">Sin técnico activo: {sinTecnico.map(etiqueta).join(', ')}.</span> Los tickets
            de {sinTecnico.length === 1 ? 'esta categoría' : 'estas categorías'} no se asignan solos.
          </p>
        </div>
      )}

      {errorAccion && (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {errorAccion}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <SearchIcon
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Buscar técnico"
            placeholder="Buscar técnico…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="pl-8"
          />
        </div>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!candidato) return
            void ejecutar(async () => {
              await convertirEnTecnico(candidato)
              setCandidato('')
            })
          }}
        >
          <NativeSelect
            aria-label="Usuario para hacer técnico"
            value={candidato}
            onChange={(e) => setCandidato(e.target.value)}
            disabled={ocupado || candidatos.length === 0}
          >
            <option value="">{candidatos.length === 0 ? 'No hay usuarios disponibles' : 'Elegir usuario…'}</option>
            {candidatos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </NativeSelect>
          <Button type="submit" disabled={ocupado || !candidato}>
            <UserPlusIcon aria-hidden="true" />
            Hacer técnico
          </Button>
        </form>
      </div>

      {visibles.length === 0 ? (
        <Card>
          <EstadoVacio
            titulo={tecnicos.length === 0 ? 'Todavía no hay técnicos' : 'Ningún técnico coincide con la búsqueda'}
            descripcion={tecnicos.length === 0 ? 'Elige un usuario arriba para convertirlo en técnico.' : undefined}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Técnicos">
          {visibles.map((t) => (
            <li key={t.id}>
              <Card className="py-4">
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{t.nombre}</p>
                      <Badge variant={t.activo ? 'secondary' : 'outline'}>{t.activo ? 'Activo' : 'Inactivo'}</Badge>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={ocupado}
                      aria-label={`${t.activo ? 'Desactivar' : 'Activar'} a ${t.nombre}`}
                      onClick={() => void ejecutar(() => cambiarActivoTecnico(t.id, !t.activo))}
                    >
                      {t.activo ? 'Desactivar' : 'Activar'}
                    </Button>
                  </div>
                  <div className="flex flex-wrap gap-2" role="group" aria-label={`Categorías de ${t.nombre}`}>
                    {categorias.map((c) => {
                      const atiende = t.categorias.includes(c.id)
                      return (
                        <Button
                          key={c.id}
                          type="button"
                          size="sm"
                          variant={atiende ? 'default' : 'outline'}
                          aria-pressed={atiende}
                          disabled={ocupado}
                          onClick={() =>
                            void ejecutar(() =>
                              atiende ? quitarCategoria(t.id, c.id) : asignarCategoria(t.id, c.id),
                            )
                          }
                        >
                          {atiende && <CheckIcon aria-hidden="true" />}
                          {etiqueta(c)}
                        </Button>
                      )
                    })}
                  </div>
                  {!t.activo && (
                    <p className="text-xs text-muted-foreground">
                      Inactivo: no recibe tickets nuevos aunque tenga categorías.
                    </p>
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
