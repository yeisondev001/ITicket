import { describe, expect, it } from 'vitest'
import {
  aServicioInput,
  formatoMinutos,
  mostrarPlaybook,
  pasosDePlaybook,
  problemaDeServicio,
  validarServicio,
  type FormularioServicio,
} from './servicios'

const VALIDO: FormularioServicio = {
  nombre: ' Nómina ',
  descripcion: 'Pago de empleados',
  esCritico: true,
  rtoMinutos: '240',
  rpoMinutos: '60',
  tituloPlaybook: 'Recuperar nómina',
  pasosPlaybook: '1. Revisar el servidor\n\n2) Restaurar respaldo\n- Avisar a RR. HH.',
}

describe('validarServicio', () => {
  it('acepta un servicio completo', () => {
    expect(validarServicio(VALIDO)).toEqual({})
  })

  it('marca cada campo que falta', () => {
    const errores = validarServicio({
      ...VALIDO,
      nombre: ' ',
      descripcion: '',
      tituloPlaybook: '',
      pasosPlaybook: ' \n ',
    })
    expect(Object.keys(errores).sort()).toEqual(['descripcion', 'nombre', 'pasosPlaybook', 'tituloPlaybook'])
  })

  it('RTO y RPO deben ser minutos enteros mayores que cero', () => {
    expect(validarServicio({ ...VALIDO, rtoMinutos: '0', rpoMinutos: '1.5' })).toEqual({
      rtoMinutos: expect.any(String),
      rpoMinutos: expect.any(String),
    })
    expect(validarServicio({ ...VALIDO, rtoMinutos: '-5', rpoMinutos: 'abc' })).toHaveProperty('rtoMinutos')
  })
})

describe('aServicioInput', () => {
  it('limpia el texto, convierte los minutos y guarda un paso por línea', () => {
    expect(aServicioInput(VALIDO)).toEqual({
      nombre: 'Nómina',
      descripcion: 'Pago de empleados',
      esCritico: true,
      rtoMinutos: 240,
      rpoMinutos: 60,
      playbook: { titulo: 'Recuperar nómina', pasos: 'Revisar el servidor\nRestaurar respaldo\nAvisar a RR. HH.' },
    })
    expect(problemaDeServicio(aServicioInput(VALIDO))).toBeNull()
  })
})

describe('pasosDePlaybook', () => {
  it('quita líneas vacías y la numeración escrita a mano', () => {
    expect(pasosDePlaybook('1. Uno\r\n\n• Dos\n* Tres\n10) Cuatro')).toEqual(['Uno', 'Dos', 'Tres', 'Cuatro'])
    expect(pasosDePlaybook(null)).toEqual([])
  })
})

describe('formatoMinutos', () => {
  it('usa la unidad que se lee mejor', () => {
    expect(formatoMinutos(45)).toBe('45 min')
    expect(formatoMinutos(60)).toBe('1 h')
    expect(formatoMinutos(90)).toBe('1 h 30 min')
    expect(formatoMinutos(1440)).toBe('1 día')
    expect(formatoMinutos(2940)).toBe('2 días 1 h')
  })
})

describe('mostrarPlaybook', () => {
  const critico = { id: 1, nombre: 'Nómina', esCritico: true }
  const normal = { id: 2, nombre: 'Impresoras', esCritico: false }

  it('sin servicio no hay playbook', () => {
    expect(mostrarPlaybook({ servicio: null, estado: 'escalado', nivelEscalamiento: 2 })).toBe(false)
  })

  it('se muestra si el servicio es crítico o el ticket está escalado', () => {
    expect(mostrarPlaybook({ servicio: critico, estado: 'nuevo', nivelEscalamiento: 0 })).toBe(true)
    expect(mostrarPlaybook({ servicio: normal, estado: 'escalado', nivelEscalamiento: 1 })).toBe(true)
    expect(mostrarPlaybook({ servicio: normal, estado: 'en_progreso', nivelEscalamiento: 1 })).toBe(true)
    expect(mostrarPlaybook({ servicio: normal, estado: 'nuevo', nivelEscalamiento: 0 })).toBe(false)
  })
})
