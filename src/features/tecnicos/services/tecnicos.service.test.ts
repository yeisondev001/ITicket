import { describe, expect, it } from 'vitest'
import { categoriasDelTecnico } from '@/features/tickets/services/tickets.service'
import {
  asignarCategoria,
  cambiarActivoTecnico,
  cargarDatosTecnicos,
  convertirEnTecnico,
  quitarCategoria,
} from './tecnicos.service'

// Modo demo (sin Supabase): los cambios se guardan en memoria y el módulo de
// tickets los ve, así el panel del técnico muestra las categorías nuevas.
describe('gestión de técnicos en modo demo', () => {
  it('lista los técnicos de prueba con sus categorías', async () => {
    const datos = await cargarDatosTecnicos()
    expect(datos.tecnicos.map((t) => t.nombre)).toContain('Starlyn')
    expect(datos.categorias.map((c) => c.nombre)).toContain('otro')
    expect(datos.candidatos.length).toBeGreaterThan(0)
  })

  it('asignar y quitar una categoría se refleja en el panel del técnico', async () => {
    const { tecnicos, categorias } = await cargarDatosTecnicos()
    const starlyn = tecnicos.find((t) => t.nombre === 'Starlyn')!
    const seguridad = categorias.find((c) => c.nombre === 'seguridad')!

    await asignarCategoria(starlyn.id, seguridad.id)
    expect(await categoriasDelTecnico(starlyn.id)).toContain('seguridad')

    await quitarCategoria(starlyn.id, seguridad.id)
    expect(await categoriasDelTecnico(starlyn.id)).not.toContain('seguridad')
  })

  it('desactiva y convierte usuarios en técnicos', async () => {
    const antes = await cargarDatosTecnicos()
    const persona = antes.candidatos[0]
    await convertirEnTecnico(persona.id)
    await cambiarActivoTecnico(persona.id, false)

    const despues = await cargarDatosTecnicos()
    expect(despues.candidatos.map((p) => p.id)).not.toContain(persona.id)
    expect(despues.tecnicos.find((t) => t.id === persona.id)).toMatchObject({ activo: false, categorias: [] })
  })
})
