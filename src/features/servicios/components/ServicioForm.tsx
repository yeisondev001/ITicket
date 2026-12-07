import { useState, type FormEvent } from 'react'
import { LoaderCircleIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  aServicioInput,
  validarServicio,
  type CampoServicio,
  type ErroresServicio,
  type FormularioServicio,
} from '@/features/tickets/lib/servicios'
import type { ServicioDetalle, ServicioInput } from '@/features/tickets/types/ticket.types'

const VACIO: FormularioServicio = {
  nombre: '',
  descripcion: '',
  esCritico: false,
  rtoMinutos: '',
  rpoMinutos: '',
  tituloPlaybook: '',
  pasosPlaybook: '',
}

function formularioDesde(servicio: ServicioDetalle | null): FormularioServicio {
  if (!servicio) return VACIO
  return {
    nombre: servicio.resumen.nombre,
    descripcion: servicio.descripcion ?? '',
    esCritico: servicio.resumen.esCritico,
    rtoMinutos: String(servicio.rtoMinutos),
    rpoMinutos: String(servicio.rpoMinutos),
    tituloPlaybook: servicio.playbook?.titulo ?? '',
    pasosPlaybook: servicio.playbook?.pasos ?? '',
  }
}

interface ServicioFormProps {
  inicial: ServicioDetalle | null // null: servicio nuevo
  guardando: boolean
  error: string | null
  onGuardar: (input: ServicioInput) => void
  onCancelar: () => void
}

// Formulario de un servicio y su playbook (crear o editar).
export function ServicioForm({ inicial, guardando, error, onGuardar, onCancelar }: ServicioFormProps) {
  const [valores, setValores] = useState<FormularioServicio>(() => formularioDesde(inicial))
  const [errores, setErrores] = useState<ErroresServicio>({})
  const [intentado, setIntentado] = useState(false)
  const prefijo = inicial ? `servicio-${inicial.resumen.id}` : 'servicio-nuevo'
  const id = (campo: string) => `${prefijo}-${campo}`

  const actualizar = (cambios: Partial<FormularioServicio>) => {
    const nuevos = { ...valores, ...cambios }
    setValores(nuevos)
    if (intentado) setErrores(validarServicio(nuevos))
  }

  const enviar = (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault()
    const encontrados = validarServicio(valores)
    setIntentado(true)
    setErrores(encontrados)
    const primero = Object.keys(encontrados)[0]
    if (primero) {
      document.getElementById(id(primero))?.focus()
      return
    }
    onGuardar(aServicioInput(valores))
  }

  const campoTexto = (campo: CampoServicio, etiqueta: string, ayuda?: string, extra?: { inputMode?: 'numeric' }) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id(campo)}>{etiqueta}</Label>
      <Input
        id={id(campo)}
        value={valores[campo]}
        inputMode={extra?.inputMode}
        onChange={(e) => actualizar({ [campo]: e.target.value })}
        aria-invalid={Boolean(errores[campo])}
        aria-describedby={`${id(campo)}-ayuda`}
      />
      <p id={`${id(campo)}-ayuda`} className="text-xs">
        {errores[campo] ? (
          <span className="font-medium text-destructive">{errores[campo]}</span>
        ) : (
          ayuda && <span className="text-muted-foreground">{ayuda}</span>
        )}
      </p>
    </div>
  )

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-4" aria-label={inicial ? 'Editar servicio' : 'Nuevo servicio'}>
      <div className="grid gap-4 sm:grid-cols-2">
        {campoTexto('nombre', 'Nombre del servicio')}
        <label className="flex items-center gap-2 self-center text-sm font-medium sm:mt-5">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={valores.esCritico}
            onChange={(e) => actualizar({ esCritico: e.target.checked })}
          />
          Servicio crítico para el negocio
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id('descripcion')}>Descripción</Label>
        <Textarea
          id={id('descripcion')}
          rows={2}
          value={valores.descripcion}
          onChange={(e) => actualizar({ descripcion: e.target.value })}
          aria-invalid={Boolean(errores.descripcion)}
          aria-describedby={`${id('descripcion')}-ayuda`}
        />
        <p id={`${id('descripcion')}-ayuda`} className="text-xs font-medium text-destructive">
          {errores.descripcion}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {campoTexto('rtoMinutos', 'RTO (minutos)', 'Tiempo máximo para volver a funcionar.', { inputMode: 'numeric' })}
        {campoTexto('rpoMinutos', 'RPO (minutos)', 'Datos que se pueden perder como máximo.', { inputMode: 'numeric' })}
      </div>

      <fieldset className="flex flex-col gap-4 rounded-lg border p-4">
        <legend className="px-1 text-sm font-semibold">Playbook de recuperación</legend>
        {campoTexto('tituloPlaybook', 'Título')}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id('pasosPlaybook')}>Pasos</Label>
          <Textarea
            id={id('pasosPlaybook')}
            rows={6}
            value={valores.pasosPlaybook}
            onChange={(e) => actualizar({ pasosPlaybook: e.target.value })}
            placeholder={'Revisar el estado del servidor\nReiniciar el servicio\nAvisar a los usuarios'}
            aria-invalid={Boolean(errores.pasosPlaybook)}
            aria-describedby={`${id('pasosPlaybook')}-ayuda`}
          />
          <p id={`${id('pasosPlaybook')}-ayuda`} className="text-xs">
            {errores.pasosPlaybook ? (
              <span className="font-medium text-destructive">{errores.pasosPlaybook}</span>
            ) : (
              <span className="text-muted-foreground">Un paso por línea, en el orden en que se hacen.</span>
            )}
          </p>
        </div>
      </fieldset>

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
          {guardando ? 'Guardando…' : inicial ? 'Guardar cambios' : 'Crear servicio'}
        </Button>
      </div>
    </form>
  )
}
