import { useConsulta } from '@/hooks/useConsulta'
import { listarCatalogo, listarServicios, obtenerServicio } from '../services/servicios.service'

// Lista corta (id, nombre, crítico) para elegir el servicio de un ticket.
export function useServicios() {
  const { datos, ...resto } = useConsulta('servicios', listarServicios)
  return { servicios: datos ?? [], ...resto }
}

// Catálogo completo con RTO, RPO y playbook (pantalla de servicios).
export function useCatalogoServicios() {
  const { datos, ...resto } = useConsulta('servicios:catalogo', listarCatalogo)
  return { catalogo: datos ?? [], cargado: datos !== null, ...resto }
}

// Un servicio con su playbook; sin id no consulta nada.
export function useServicio(id: number | null) {
  const { datos, ...resto } = useConsulta(`servicio:${id ?? 'ninguno'}`, () =>
    id === null ? Promise.resolve(null) : obtenerServicio(id),
  )
  return { servicio: datos, ...resto }
}
