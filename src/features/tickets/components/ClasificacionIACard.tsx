import { useState, type FormEvent } from 'react'
import { NativeSelect } from '@/components/common/NativeSelect'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SparklesIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type {
  CategoriaNombre,
  ClasificacionIA,
  CorreccionClasificacionInput,
  Impacto,
  Ticket,
  Urgencia,
} from '../types/ticket.types'
import { CATEGORIAS, CATEGORIA_ETIQUETA } from '../lib/etiquetas'

const IMPACTOS: Impacto[] = ['alto', 'medio', 'bajo']
const URGENCIAS: Urgencia[] = ['alta', 'media', 'baja']
const NIVEL: Record<Impacto | Urgencia, string> = {
  alto: 'Alto',
  medio: 'Medio',
  bajo: 'Bajo',
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
}

interface ClasificacionIACardProps {
  clasificacion: ClasificacionIA | null
  ticket: Pick<Ticket, 'categoria' | 'impacto' | 'urgencia' | 'prioridad' | 'requiereRevision'>
  puedeCorregir: boolean
  guardando: boolean
  onCorregir: (correccion: CorreccionClasificacionInput) => Promise<boolean>
}

// Lo que propuso la IA se muestra aparte de los valores finales del ticket.
export function ClasificacionIACard({
      clasificacion,
      ticket,
      puedeCorregir,
      guardando,
      onCorregir,
}: ClasificacionIACardProps) 
{
  const [editando, setEditando] = useState(false)
  const [categoria, setCategoria] = useState<CategoriaNombre | ''>('')
  const [impacto, setImpacto] = useState<Impacto | ''>('')
  const [urgencia, setUrgencia] = useState<Urgencia | ''>('')
  const [motivo, setMotivo] = useState('')
  const requiereRevision = ticket.requiereRevision

  async function guardar(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()

  if (!categoria || !impacto || !urgencia) return

  const guardado = await onCorregir({
    categoria,
    impacto,
    urgencia,
    motivo: motivo.trim(),
  })

  if (guardado) setEditando(false)
}

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <SparklesIcon className="size-4 text-indigo-700" aria-hidden="true" />
          Clasificación sugerida por IA
        </CardTitle>
        {clasificacion && (
          <CardDescription>
            Confianza{' '}
                <span className="font-mono font-medium text-foreground">
                    {clasificacion.confianza === null
                        ? 'No disponible'
                        : `${Math.round(clasificacion.confianza * 100)}%`}
                </span>
          </CardDescription>
        )}
        {puedeCorregir && !editando && (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              disabled={guardando}
              onClick={() => {
                setCategoria(ticket.categoria ?? '')
                setImpacto(ticket.impacto ?? '')
                setUrgencia(ticket.urgencia ?? '')
                setMotivo('')
                setEditando(true)
              }}
            >
              Corregir clasificación
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {!clasificacion ? (
          <p className="text-sm text-muted-foreground">Este ticket todavía no tiene clasificación.</p>
        ) : (
          <>
            {requiereRevision && (
              <p className="rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
                La confianza es baja: un técnico debe revisar esta clasificación.
              </p>
            )}
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Dato etiqueta="Categoría" valor={clasificacion.categoria ? CATEGORIA_ETIQUETA[clasificacion.categoria] : '—'} />
              <Dato etiqueta="Impacto" valor={clasificacion.impacto ? NIVEL[clasificacion.impacto] : '—'} />
              <Dato etiqueta="Urgencia" valor={clasificacion.urgencia ? NIVEL[clasificacion.urgencia] : '—'} />
              <Dato etiqueta="Prioridad (matriz)" valor={clasificacion.prioridad ?? '—'} />
            </dl>
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm leading-relaxed">“{clasificacion.explicacion}”</p>
            <p className="text-xs text-muted-foreground">Modelo: {clasificacion.modelo}</p>
          </>
        )}
        <section aria-label="Clasificación actual del ticket" className="flex flex-col gap-2 border-t pt-4">
          <h3 className="text-sm font-medium">Clasificación actual del ticket</h3>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Dato
              etiqueta="Categoría"
              valor={ticket.categoria ? CATEGORIA_ETIQUETA[ticket.categoria] : '—'}
            />
            <Dato
              etiqueta="Impacto"
              valor={ticket.impacto ? NIVEL[ticket.impacto] : '—'}
            />
            <Dato
              etiqueta="Urgencia"
              valor={ticket.urgencia ? NIVEL[ticket.urgencia] : '—'}
            />
            <Dato etiqueta="Prioridad" valor={ticket.prioridad ?? '—'} />
          </dl>
        </section>
        {editando && (
          <form className="flex flex-col gap-3 border-t pt-4" onSubmit={guardar}>
            <div className="flex flex-col gap-1">
              <Label htmlFor="corregir-categoria">Categoría</Label>
              <NativeSelect
                id="corregir-categoria"
                required
                value={categoria}
                disabled={guardando}
                onChange={(e) => setCategoria(e.target.value as CategoriaNombre | '')}
              >
                <option value="">Selecciona una categoría</option>
                {CATEGORIAS.map((valor) => (
                  <option key={valor} value={valor}>
                    {CATEGORIA_ETIQUETA[valor]}
                  </option>
                ))}
              </NativeSelect>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <Label htmlFor="corregir-impacto">Impacto</Label>
                <NativeSelect
                  id="corregir-impacto"
                  required
                  value={impacto}
                  disabled={guardando}
                  onChange={(e) => setImpacto(e.target.value as Impacto | '')}
                >
                  <option value="">Selecciona el impacto</option>
                  {IMPACTOS.map((valor) => (
                    <option key={valor} value={valor}>{NIVEL[valor]}</option>
                  ))}
                </NativeSelect>
              </div>

              <div className="flex flex-col gap-1">
                <Label htmlFor="corregir-urgencia">Urgencia</Label>
                <NativeSelect
                  id="corregir-urgencia"
                  required
                  value={urgencia}
                  disabled={guardando}
                  onChange={(e) => setUrgencia(e.target.value as Urgencia | '')}
                >
                  <option value="">Selecciona la urgencia</option>
                  {URGENCIAS.map((valor) => (
                    <option key={valor} value={valor}>{NIVEL[valor]}</option>
                  ))}
                </NativeSelect>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Label htmlFor="motivo-correccion">Motivo de la corrección</Label>
              <Textarea
                id="motivo-correccion"
                required
                minLength={3}
                maxLength={1000}
                value={motivo}
                disabled={guardando}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Explica por qué la clasificación actual es incorrecta."
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={guardando}
                onClick={() => setEditando(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={guardando || motivo.trim().length < 3}>
                Guardar corrección
              </Button>
            </div>
          </form>
        )}  
      </CardContent>

    </Card>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="rounded-lg border p-3">
      <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
      <dd className="mt-1 font-medium">{valor}</dd>
    </div>
  )
}