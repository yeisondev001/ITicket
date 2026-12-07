import { useEffect, useRef, useState } from 'react'
import { useConsulta } from '@/hooks/useConsulta'
import { crearAgrupador } from '../lib/enVivo'
import { listarTickets } from '../services/tickets.service'
import { escucharTickets, type EstadoEnVivo } from '../services/tiempoReal'

// Lista de tickets que se actualiza sola (#20): cuando otro usuario crea o
// cambia un ticket, Supabase Realtime avisa y se vuelve a pedir la lista.
export function useTickets() {
  const { datos, cargando, error, recargar } = useConsulta('tickets', listarTickets)
  const [enVivo, setEnVivo] = useState<EstadoEnVivo>('conectando')
  const anterior = useRef<EstadoEnVivo>('conectando')

  useEffect(() => {
    const agrupador = crearAgrupador(recargar, 400)
    const dejar = escucharTickets({
      alCambiar: agrupador.programar,
      alEstado: (estado) => {
        // Al volver la conexión pudo haberse perdido algún aviso: se recarga.
        if (anterior.current === 'sin_conexion' && estado === 'en_vivo') agrupador.programar()
        anterior.current = estado
        setEnVivo(estado)
      },
    })
    return () => {
      agrupador.cancelar()
      dejar()
    }
  }, [recargar])

  return { tickets: datos ?? [], cargado: datos !== null, cargando, error, recargar, enVivo }
}
