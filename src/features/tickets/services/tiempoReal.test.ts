import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { avisarCambioDemo, escucharTicketsDemo, escucharTicketsSupabase, type EstadoEnVivo } from './tiempoReal'

// Canal simulado de Supabase Realtime.
function clienteFalso() {
  let alEvento: (() => void) | null = null
  let alSuscribir: ((estado: string) => void) | null = null
  const filtros: unknown[] = []
  const canal = {
    on: (_tipo: string, filtro: unknown, cb: () => void) => {
      filtros.push(filtro)
      alEvento = cb
      return canal
    },
    subscribe: (cb: (estado: string) => void) => {
      alSuscribir = cb
      return canal
    },
  }
  const db = { channel: vi.fn(() => canal), removeChannel: vi.fn(async () => 'ok') }
  return {
    db: db as unknown as SupabaseClient,
    removeChannel: db.removeChannel,
    filtros,
    emitir: () => alEvento?.(),
    estado: (e: string) => alSuscribir?.(e),
  }
}

describe('escucharTicketsSupabase', () => {
  it('escucha todos los cambios de public.tickets y reporta el estado', () => {
    const falso = clienteFalso()
    const estados: EstadoEnVivo[] = []
    const alCambiar = vi.fn()
    const dejar = escucharTicketsSupabase(falso.db, { alCambiar, alEstado: (e) => estados.push(e) })

    expect(falso.filtros).toEqual([{ event: '*', schema: 'public', table: 'tickets' }])
    falso.estado('SUBSCRIBED')
    falso.emitir()
    falso.estado('CHANNEL_ERROR')
    expect(estados).toEqual(['conectando', 'en_vivo', 'sin_conexion'])
    expect(alCambiar).toHaveBeenCalledTimes(1)

    dejar()
    expect(falso.removeChannel).toHaveBeenCalledTimes(1)
  })
})

describe('escucharTicketsDemo', () => {
  it('avisa los cambios hechos en memoria hasta que se deja de escuchar', () => {
    const alCambiar = vi.fn()
    const alEstado = vi.fn()
    const dejar = escucharTicketsDemo({ alCambiar, alEstado })
    expect(alEstado).toHaveBeenCalledWith('demo')
    avisarCambioDemo()
    dejar()
    avisarCambioDemo()
    expect(alCambiar).toHaveBeenCalledTimes(1)
  })
})
