import { expect, test } from '@playwright/test'
import { capturar, conSesion } from './ayudas'

// Pantallas de gestión: resolver un ticket, dashboard (#28), técnicos (#14)
// y lo que cada rol puede ver.
test.describe('Gestión de incidentes', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('detalle: el técnico resuelve un ticket registrando la solución', async ({ page }) => {
    await conSesion(page, 'tecnico')
    await page.goto('/tickets/1042')
    await expect(page.getByRole('heading', { name: 'Servidor de correo no responde' })).toBeVisible()

    await page.getByRole('button', { name: 'Resolver ticket' }).click()
    const marcar = page.getByRole('button', { name: 'Marcar como resuelto' })
    await expect(marcar).toBeDisabled()

    await page.getByLabel(/Qué se hizo para resolverlo/).fill('Se reinició el servicio de correo y se liberó espacio.')
    await marcar.click()

    await expect(page.getByRole('button', { name: 'Resolver ticket' })).toBeDisabled()
    await expect(page.getByText('Se reinició el servicio de correo y se liberó espacio.').first()).toBeVisible()
    await capturar(page, 'gestion/01-ticket-resuelto', { fullPage: true })
  })

  test('dashboard: el supervisor ve tiempos, SLA y precisión de la IA', async ({ page }) => {
    await conSesion(page, 'supervisor')
    await page.goto('/dashboard')
    await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible()

    const indicadores = page.getByRole('region', { name: 'Indicadores' })
    for (const titulo of ['Tickets', 'MTTA', 'MTTR', 'Dentro del SLA', 'Precisión de la IA']) {
      await expect(indicadores.getByText(titulo, { exact: true })).toBeVisible()
    }

    await page.getByLabel('Periodo').selectOption('todo')
    await expect(page.getByText('Por estado')).toBeVisible()
    await expect(page.getByText('IA frente al técnico')).toBeVisible()
    await capturar(page, 'gestion/02-dashboard', { fullPage: true })
  })

  test('técnicos: el admin ve qué categoría queda sin técnico activo y la cubre', async ({ page }) => {
    await conSesion(page, 'administrador')
    await page.goto('/tecnicos')
    await expect(page.getByRole('heading', { name: 'Técnicos y áreas', level: 1 })).toBeVisible()

    await page.getByRole('button', { name: /^Desactivar a Juan/ }).click()
    const aviso = page.getByRole('status').filter({ hasText: 'Sin técnico activo' })
    await expect(aviso).toContainText('Otro')

    await page
      .getByRole('group', { name: 'Categorías de Starlyn' })
      .getByRole('button', { name: 'Otro' })
      .click()
    await expect(aviso).toHaveCount(0)
    await capturar(page, 'gestion/03-tecnicos', { fullPage: true })
  })

  test('roles: el usuario no ve el dashboard ni la gestión de técnicos', async ({ page }) => {
    await conSesion(page, 'usuario')
    await page.goto('/')
    const menu = page.getByRole('navigation', { name: 'Navegación principal' })
    await expect(menu.getByRole('link', { name: 'Mis tickets' })).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Dashboard' })).toHaveCount(0)
    await expect(menu.getByRole('link', { name: 'Técnicos' })).toHaveCount(0)

    await page.goto('/tecnicos')
    await expect(page.getByText('Solo el administrador gestiona los técnicos')).toBeVisible()
  })
})
