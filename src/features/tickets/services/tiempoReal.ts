import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

// Avisos en vivo de cambios en la tabla tickets (#20).
// Con Supabase usa Realtime (postgres_changes, filtrado por las políticas RLS);
// en modo demo, los cambios que hace la misma pestaña.

export type EstadoEnVivo = 'conectando' | 'en_vivo' | 'sin_conexion' | 'demo'

export interface Oyentes {
  alCambiar: () => void
  alEstado: (estado: EstadoEnVivo) => void
}

let contador = 0

export function escucharTicketsSupabase(db: SupabaseClient, { alCambiar, alEstado }: Oyentes): () => void {
  alEstado('conectando')
  // Nombre único: varias pantallas pueden escuchar a la vez.
  const canal = db
    .channel(`tickets-en-vivo-${++contador}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tickets' }, () => alCambiar())
    .subscribe((estado) => {
      if (estado === 'SUBSCRIBED') alEstado('en_vivo')
      else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT' || estado === 'CLOSED') alEstado('sin_conexion')
    })
  return () => {
    void db.removeChannel(canal)
  }
}

// Modo demo: tickets.service avisa aquí después de cada cambio en memoria.
const oyentesDemo = new Set<() => void>()

export function avisarCambioDemo() {
  for (const oyente of oyentesDemo) oyente()
}

export function escucharTicketsDemo({ alCambiar, alEstado }: Oyentes): () => void {
  alEstado('demo')
  oyentesDemo.add(alCambiar)
  return () => {
    oyentesDemo.delete(alCambiar)
  }
}

// Escucha con Supabase si está configurado; si no, en modo demo.
export function escucharTickets(oyentes: Oyentes): () => void {
  return supabase ? escucharTicketsSupabase(supabase, oyentes) : escucharTicketsDemo(oyentes)
}
