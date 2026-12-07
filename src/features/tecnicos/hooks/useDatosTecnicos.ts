import { useConsulta } from '@/hooks/useConsulta'
import { cargarDatosTecnicos } from '../services/tecnicos.service'

export function useDatosTecnicos() {
  const { datos, ...resto } = useConsulta('gestion-tecnicos', cargarDatosTecnicos)
  return {
    tecnicos: datos?.tecnicos ?? [],
    categorias: datos?.categorias ?? [],
    candidatos: datos?.candidatos ?? [],
    cargado: datos !== null,
    ...resto,
  }
}
