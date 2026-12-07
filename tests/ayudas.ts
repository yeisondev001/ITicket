import type { Page } from '@playwright/test'

// Ayudas comunes de las pruebas end-to-end. La app corre en modo demo: las
// cuentas de prueba son las de src/features/auth/data/cuentas.mock.ts.

export const CUENTAS = {
  usuario: { id: 'mock-usuario-1', nombre: 'María López', rol: 'usuario' },
  tecnico: { id: 'mock-tecnico-1', nombre: 'Starlyn', rol: 'tecnico' },
  supervisor: { id: 'mock-supervisor-1', nombre: 'Laura Méndez', rol: 'supervisor' },
  administrador: { id: 'mock-admin-1', nombre: 'Admin ITicket', rol: 'administrador' },
} as const

// Abre la app con la sesión ya iniciada (sin pasar por el login).
export async function conSesion(page: Page, rol: keyof typeof CUENTAS) {
  await page.addInitScript((usuario) => {
    sessionStorage.setItem('iticket.sesion', JSON.stringify(usuario))
  }, CUENTAS[rol])
}

// Las capturas para los informes se toman solo si se piden:
//   CAPTURAS=1 npx playwright test
// Así correr las pruebas (o el CI) no cambia las imágenes guardadas en el repo.
export async function capturar(page: Page, ruta: string, opciones: { fullPage?: boolean } = {}) {
  if (!process.env.CAPTURAS) return
  await page.screenshot({ path: `capturas/${ruta}.png`, ...opciones })
}
