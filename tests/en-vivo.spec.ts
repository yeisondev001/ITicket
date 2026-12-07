import { expect, test, type Page } from '@playwright/test'
import { capturar, conSesion } from './ayudas'

// Panel en vivo (#20). Con Supabase los avisos llegan por Realtime; en modo
// demo, por los cambios en memoria. Aquí se simula que otro usuario reporta un
// ticket mientras la pantalla está abierta, sin recargar la página.
async function otroUsuarioReporta(page: Page, titulo: string) {
  await page.evaluate(async (tituloTicket) => {
    // Mismo módulo que usa la app (servidor de desarrollo de Vite).
    const ruta = '/src/features/tickets/services/tickets.service.ts'
    const servicio = await import(/* @vite-ignore */ ruta)
    await servicio.crearTicket(
      { titulo: tituloTicket, descripcion: 'No abre ninguna página.', servicioId: null, categoria: 'red' },
      { id: 'mock-usuario-2', nombre: 'Pedro Gómez' },
    )
  }, titulo)
}

test.describe('Panel en vivo', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('la lista de tickets muestra el ticket nuevo sin recargar', async ({ page }) => {
    await conSesion(page, 'supervisor')
    await page.goto('/tickets')
    await expect(page.getByText('Modo demo')).toBeVisible()
    await expect(page.getByRole('table')).toBeVisible()
    // Al abrir la pantalla, lo que ya existía no cuenta como nuevo.
    await expect(page.getByText('Llegó un ticket nuevo')).toHaveCount(0)

    await otroUsuarioReporta(page, 'Se cayó el internet en contabilidad')

    await expect(page.getByRole('status').filter({ hasText: 'Llegó un ticket nuevo' })).toContainText(
      'Se cayó el internet en contabilidad',
    )
    await expect(page.getByRole('table').getByText('Se cayó el internet en contabilidad')).toBeVisible()
    await capturar(page, 'gestion/07-ticket-en-vivo')
  })

  test('el técnico ve llegar un ticket sin asignar de su categoría', async ({ page }) => {
    await conSesion(page, 'tecnico')
    await page.goto('/mis-tickets')
    await expect(page.getByRole('heading', { name: 'Tu cola de trabajo' })).toBeVisible()

    await otroUsuarioReporta(page, 'No hay red en el tercer piso')

    await expect(page.getByRole('status').filter({ hasText: 'Tienes un ticket nuevo' })).toContainText(
      'No hay red en el tercer piso',
    )
    await expect(page.getByText('No hay red en el tercer piso').last()).toBeVisible()
  })
})
