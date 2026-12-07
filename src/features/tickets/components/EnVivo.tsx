import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { BellRingIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { codigoTicket } from '../lib/etiquetas'
import type { EstadoEnVivo } from '../services/tiempoReal'
import type { Ticket } from '../types/ticket.types'

const TEXTO: Record<EstadoEnVivo, string> = {
  en_vivo: 'En vivo',
  conectando: 'Conectando…',
  sin_conexion: 'Sin conexión en vivo',
  demo: 'Modo demo',
}

const TITULO: Record<EstadoEnVivo, string> = {
  en_vivo: 'La lista se actualiza sola cuando llega o cambia un ticket.',
  conectando: 'Conectando con el servidor para recibir cambios en vivo.',
  sin_conexion: 'No llegan cambios en vivo. Se reintenta solo; recarga la página si sigue así.',
  demo: 'En modo demo la lista se actualiza con los cambios de esta pestaña.',
}

// Indicador del estado de la conexión en vivo (#20).
export function IndicadorEnVivo({ estado }: { estado: EstadoEnVivo }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs font-medium"
      title={TITULO[estado]}
    >
      <span className="relative flex size-2" aria-hidden="true">
        {estado === 'en_vivo' && (
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-500 opacity-60 motion-reduce:hidden" />
        )}
        <span
          className={cn(
            'relative inline-flex size-2 rounded-full',
            estado === 'en_vivo' && 'bg-green-600',
            estado === 'sin_conexion' && 'bg-amber-500',
            (estado === 'conectando' || estado === 'demo') && 'bg-muted-foreground/50',
          )}
        />
      </span>
      {TEXTO[estado]}
    </span>
  )
}

const DURACION_MS = 10_000

// Aviso de los tickets que acaban de llegar. Se oculta solo a los 10 segundos.
export function AvisoTicketsNuevos({ tickets, texto }: { tickets: Ticket[]; texto: (cantidad: number) => string }) {
  const clave = tickets.map((t) => t.id).join(',')
  const [cerrado, setCerrado] = useState<string | null>(null)

  useEffect(() => {
    if (!clave) return
    const temporizador = setTimeout(() => setCerrado(clave), DURACION_MS)
    return () => clearTimeout(temporizador)
  }, [clave])

  const visible = tickets.length > 0 && cerrado !== clave
  return (
    <div role="status" aria-live="polite">
      {visible && (
        <div className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <BellRingIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{texto(tickets.length)}</p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {tickets.slice(0, 3).map((t) => (
                <li key={t.id} className="truncate">
                  <Link to={`/tickets/${t.id}`} className="font-mono text-xs font-medium text-primary hover:underline">
                    {codigoTicket(t.id)}
                  </Link>{' '}
                  {t.titulo}
                </li>
              ))}
            </ul>
          </div>
          <Button variant="ghost" size="icon" aria-label="Cerrar aviso" onClick={() => setCerrado(clave)}>
            <XIcon aria-hidden="true" />
          </Button>
        </div>
      )}
    </div>
  )
}
