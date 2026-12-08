import { createBrowserRouter, type RouteObject } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { AppLayout, type RutaHandle } from '@/components/layout/AppLayout'
import { RutaPorRol } from '@/features/auth/components/RutaPorRol'
import { RutaProtegida } from '@/features/auth/components/RutaProtegida'
import { LoginPage } from '@/features/auth/pages/LoginPage'
import { HomePage } from '@/features/home/pages/HomePage'
import { DetalleTicketPage } from '@/features/tickets/pages/DetalleTicketPage'
import { NuevoTicketPage } from '@/features/tickets/pages/NuevoTicketPage'
import { MisTicketsPage } from '@/features/tickets/pages/MisTicketsPage'
import { TicketsPage } from '@/features/tickets/pages/TicketsPage'
import { DashboardPage } from '@/features/dashboard/pages/DashboardPage'
import { TecnicosPage } from '@/features/tecnicos/pages/TecnicosPage'
import { ServiciosPage } from '@/features/servicios/pages/ServiciosPage'
import { UsuariosPage } from '@/features/usuarios/pages/UsuariosPage'
import { EnConstruccionPage } from '@/pages/EnConstruccionPage'
import { NoEncontradoPage } from '@/pages/NoEncontradoPage'

const titulo = (texto: string): RutaHandle => ({ titulo: texto })

// Pantallas que solo abren algunos roles (los mismos que la ven en el menú).
// Técnicos muestra su propio aviso y el catálogo de servicios lo consultan todos.
const soloRoles = (seccion: string, ruta: RouteObject): RouteObject => ({
  element: <RutaPorRol seccion={seccion} />,
  children: [ruta],
})

// Rutas de la aplicación. Las internas pasan por RutaProtegida (requieren sesión)
// y las restringidas, además, por RutaPorRol.
const router = createBrowserRouter([
  // Ruta pública (sin sidebar)
  { path: 'login', element: <LoginPage /> },

  // Rutas internas: requieren sesión
  {
    element: <RutaProtegida />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <HomePage />, handle: titulo('Inicio') },
          soloRoles('tickets', { path: 'tickets', element: <TicketsPage />, handle: titulo('Tickets') }),
          { path: 'tickets/nuevo', element: <NuevoTicketPage />, handle: titulo('Nuevo ticket') },
          { path: 'tickets/:id', element: <DetalleTicketPage />, handle: titulo('Detalle del ticket') },
          // El técnico ve su panel de trabajo; el usuario, los tickets que reportó.
          soloRoles('mis-tickets', { path: 'mis-tickets', element: <MisTicketsPage />, handle: titulo('Mis tickets') }),
          soloRoles('dashboard', { path: 'dashboard', element: <DashboardPage />, handle: titulo('Dashboard') }),
          soloRoles('reportes', { path: 'reportes', element: <EnConstruccionPage />, handle: titulo('Reportes') }),
          soloRoles('usuarios', { path: 'usuarios', element: <UsuariosPage />, handle: titulo('Usuarios') }),
          { path: 'tecnicos', element: <TecnicosPage />, handle: titulo('Técnicos y áreas') },
          { path: 'servicios', element: <ServiciosPage />, handle: titulo('Servicios críticos') },
          soloRoles('configuracion', { path: 'configuracion', element: <EnConstruccionPage />, handle: titulo('Configuración') }),
          { path: 'perfil', element: <EnConstruccionPage />, handle: titulo('Perfil') },
          { path: '*', element: <NoEncontradoPage />, handle: titulo('No encontrado') },
        ],
      },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
