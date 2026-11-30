import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { crearTecnicosSupabase } from './tecnicos.supabase'

type RespuestaFalsa = { data: unknown; error: unknown }

// Cliente simulado: registra cada llamada y responde lo que indique la prueba por tabla.
function clienteFalso(respuestas: Record<string, RespuestaFalsa>) {
  const llamadas: { tabla: string; metodo: string; args: unknown[] }[] = []
  const from = (tabla: string) => {
    const consulta = {
      then: (resolver: (r: unknown) => unknown) => Promise.resolve(respuestas[tabla]).then(resolver),
    } as Record<string, unknown>
    for (const metodo of ['select', 'insert', 'update', 'delete', 'eq', 'in', 'order']) {
      consulta[metodo] = (...args: unknown[]) => {
        llamadas.push({ tabla, metodo, args })
        return consulta
      }
    }
    return consulta
  }
  return { db: { from } as unknown as SupabaseClient, llamadas }
}

const ok = (data: unknown): RespuestaFalsa => ({ data, error: null })

describe('gestión de técnicos con Supabase', () => {
  it('arma la lista de técnicos con sus categorías y los usuarios candidatos', async () => {
    const { db } = clienteFalso({
      perfiles: ok([
        { id: 't1', nombre: 'Starlyn', rol: 'tecnico', activo: true },
        { id: 't2', nombre: 'Carlos', rol: 'tecnico', activo: false },
        { id: 'u1', nombre: 'María', rol: 'usuario', activo: true },
        { id: 'u2', nombre: 'Pedro', rol: 'usuario', activo: false },
      ]),
      categorias: ok([
        { id: 1, nombre: 'red' },
        { id: 7, nombre: 'otro' },
      ]),
      tecnico_categorias: ok([
        { tecnico_id: 't1', categoria_id: 1 },
        { tecnico_id: 't1', categoria_id: 7 },
      ]),
    })
    const datos = await crearTecnicosSupabase(db).cargarDatos()
    expect(datos.tecnicos).toEqual([
      { id: 't1', nombre: 'Starlyn', activo: true, categorias: [1, 7] },
      { id: 't2', nombre: 'Carlos', activo: false, categorias: [] },
    ])
    expect(datos.candidatos).toEqual([{ id: 'u1', nombre: 'María' }])
    expect(datos.categorias).toHaveLength(2)
  })

  it('asigna una categoría insertando en tecnico_categorias', async () => {
    const { db, llamadas } = clienteFalso({ tecnico_categorias: ok(null) })
    await crearTecnicosSupabase(db).asignarCategoria('t1', 7)
    expect(llamadas).toContainEqual({
      tabla: 'tecnico_categorias',
      metodo: 'insert',
      args: [{ tecnico_id: 't1', categoria_id: 7 }],
    })
  })

  it('si RLS no deja quitar la categoría, avisa en vez de fallar en silencio', async () => {
    const { db } = clienteFalso({ tecnico_categorias: ok([]) })
    await expect(crearTecnicosSupabase(db).quitarCategoria('t1', 7)).rejects.toThrow(
      'Tu rol no tiene permiso para hacer esta acción.',
    )
  })

  it('convierte a un usuario en técnico cambiando su rol', async () => {
    const { db, llamadas } = clienteFalso({ perfiles: ok([{ id: 'u1' }]) })
    await crearTecnicosSupabase(db).convertirEnTecnico('u1')
    expect(llamadas.find((l) => l.metodo === 'update')?.args).toEqual([{ rol: 'tecnico' }])
    expect(llamadas.find((l) => l.metodo === 'eq')?.args).toEqual(['id', 'u1'])
  })

  it('traduce el error del trigger al desactivar sin permiso', async () => {
    const { db } = clienteFalso({
      perfiles: { data: null, error: { code: 'P0001', message: 'Solo un administrador puede cambiar rol o activo' } },
    })
    await expect(crearTecnicosSupabase(db).cambiarActivo('t1', false)).rejects.toThrow(
      'Solo un administrador puede cambiar rol o activo',
    )
  })
})
