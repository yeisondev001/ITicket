import { Navigate, Outlet } from 'react-router'
import { rolesDeRuta } from '@/config/navegacion'
import { useUsuarioActual } from '@/hooks/useUsuarioActual'
import { rutaInicialPorRol } from '../lib/rutaInicial'

// Deja pasar solo a los roles que ven esa opción en el menú (#11). Es una ayuda
// de la interfaz: los datos los protegen las políticas RLS y las funciones.
export function RutaPorRol({ seccion }: { seccion: string }) {
  const { rol } = useUsuarioActual()
  if (!rolesDeRuta(seccion).includes(rol)) return <Navigate to={rutaInicialPorRol(rol)} replace />
  return <Outlet />
}
