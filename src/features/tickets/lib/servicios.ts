import type { ServicioInput, Ticket } from '../types/ticket.types'

// Reglas del catálogo de servicios (#23). Son las mismas que aplican las
// funciones crear/actualizar_servicio_con_playbook en la base.

// Valores del formulario: los números llegan como texto desde los inputs.
export interface FormularioServicio {
  nombre: string
  descripcion: string
  esCritico: boolean
  rtoMinutos: string
  rpoMinutos: string
  tituloPlaybook: string
  pasosPlaybook: string
}

export type CampoServicio = Exclude<keyof FormularioServicio, 'esCritico'>
export type ErroresServicio = Partial<Record<CampoServicio, string>>

const minutosValidos = (texto: string) => /^\d+$/.test(texto.trim()) && Number(texto) > 0

export function validarServicio(f: FormularioServicio): ErroresServicio {
  const errores: ErroresServicio = {}
  if (!f.nombre.trim()) errores.nombre = 'Escribe el nombre del servicio.'
  if (!f.descripcion.trim()) errores.descripcion = 'Describe para qué sirve el servicio.'
  if (!minutosValidos(f.rtoMinutos)) errores.rtoMinutos = 'Escribe los minutos, mayor que cero.'
  if (!minutosValidos(f.rpoMinutos)) errores.rpoMinutos = 'Escribe los minutos, mayor que cero.'
  if (!f.tituloPlaybook.trim()) errores.tituloPlaybook = 'Ponle un título al playbook.'
  if (pasosDePlaybook(f.pasosPlaybook).length === 0) errores.pasosPlaybook = 'Escribe al menos un paso.'
  return errores
}

export function aServicioInput(f: FormularioServicio): ServicioInput {
  return {
    nombre: f.nombre.trim(),
    descripcion: f.descripcion.trim(),
    esCritico: f.esCritico,
    rtoMinutos: Number(f.rtoMinutos),
    rpoMinutos: Number(f.rpoMinutos),
    playbook: { titulo: f.tituloPlaybook.trim(), pasos: pasosDePlaybook(f.pasosPlaybook).join('\n') },
  }
}

// Primer problema de un servicio ya armado (para el modo demo), o null.
export function problemaDeServicio(input: ServicioInput): string | null {
  if (!input.nombre.trim()) return 'El nombre del servicio es obligatorio'
  if (!input.descripcion.trim()) return 'La descripción del servicio es obligatoria'
  if (!(input.rtoMinutos > 0)) return 'El RTO debe ser mayor que cero'
  if (!(input.rpoMinutos > 0)) return 'El RPO debe ser mayor que cero'
  if (!input.playbook.titulo.trim()) return 'El título del playbook es obligatorio'
  if (!input.playbook.pasos.trim()) return 'Los pasos del playbook son obligatorios'
  return null
}

// Un paso por línea. Quita la numeración o viñeta que se haya escrito a mano
// ("1.", "2)", "-", "•") porque la pantalla ya los numera.
export function pasosDePlaybook(texto: string | null | undefined): string[] {
  return (texto ?? '')
    .split(/\r?\n/)
    .map((linea) => linea.trim().replace(/^(\d+[.)]|[-*•])\s*/, '').trim())
    .filter(Boolean)
}

// 45 → "45 min", 90 → "1 h 30 min", 1440 → "1 día", 2940 → "2 días 1 h".
export function formatoMinutos(minutos: number): string {
  if (minutos < 60) return `${minutos} min`
  if (minutos < 1440) {
    const h = Math.floor(minutos / 60)
    const m = minutos % 60
    return m ? `${h} h ${m} min` : `${h} h`
  }
  const d = Math.floor(minutos / 1440)
  const h = Math.floor((minutos % 1440) / 60)
  const dias = `${d} ${d === 1 ? 'día' : 'días'}`
  return h ? `${dias} ${h} h` : dias
}

// El playbook se muestra en el detalle cuando el ticket afecta un servicio y,
// además, el servicio es crítico o el ticket ya fue escalado.
export function mostrarPlaybook(ticket: Pick<Ticket, 'servicio' | 'estado' | 'nivelEscalamiento'>): boolean {
  if (!ticket.servicio) return false
  return ticket.servicio.esCritico || ticket.estado === 'escalado' || ticket.nivelEscalamiento > 0
}
