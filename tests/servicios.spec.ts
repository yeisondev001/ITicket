import { expect, test } from '@playwright/test'
import { capturar, conSesion } from './ayudas'

// Catálogo de servicios críticos y playbooks de recuperación (#23).
test.describe('Servicios críticos', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('el supervisor registra un servicio con su playbook', async ({ page }) => {
    await conSesion(page, 'supervisor')
    await page.goto('/servicios')
    await expect(page.getByRole('heading', { name: 'Servicios críticos', level: 1 })).toBeVisible()
    const lista = page.getByRole('list', { name: 'Servicios' })
    await expect(lista.getByRole('heading', { name: 'Sistema de nómina' })).toBeVisible()

    await page.getByRole('button', { name: 'Nuevo servicio' }).click()
    const form = page.getByRole('form', { name: 'Nuevo servicio' })
    await form.getByRole('button', { name: 'Crear servicio' }).click()
    await expect(form.getByText('Escribe el nombre del servicio.')).toBeVisible()

    await form.getByLabel('Nombre del servicio').fill('Telefonía IP')
    await form.getByLabel('Servicio crítico para el negocio').check()
    await form.getByLabel('Descripción').fill('Centralita y teléfonos de las oficinas.')
    await form.getByLabel('RTO (minutos)').fill('90')
    await form.getByLabel('RPO (minutos)').fill('30')
    await form.getByLabel('Título').fill('Recuperar la telefonía')
    await form.getByLabel('Pasos').fill('1. Revisar la centralita\n2. Reiniciar el servicio SIP')
    await form.getByRole('button', { name: 'Crear servicio' }).click()

    const nuevo = lista.getByRole('listitem').filter({ hasText: 'Telefonía IP' })
    await expect(nuevo).toBeVisible()
    await expect(nuevo.getByText('1 h 30 min')).toBeVisible()
    await nuevo.getByText('Playbook: Recuperar la telefonía').click()
    await expect(nuevo.getByText('Reiniciar el servicio SIP')).toBeVisible()
    await capturar(page, 'gestion/05-servicios', { fullPage: true })
  })

  test('no se elimina un servicio que usan los tickets', async ({ page }) => {
    await conSesion(page, 'administrador')
    await page.goto('/servicios')
    await page.getByRole('button', { name: 'Eliminar Sistema de nómina' }).click()
    await page.getByRole('button', { name: 'Sí, eliminar' }).click()
    await expect(page.getByRole('alert')).toContainText('No se puede eliminar')
    await expect(page.getByRole('heading', { name: 'Sistema de nómina' })).toBeVisible()
  })

  test('el ticket escalado muestra el playbook de su servicio', async ({ page }) => {
    await conSesion(page, 'tecnico')
    await page.goto('/tickets/1039')
    await expect(page.getByRole('heading', { name: 'No puedo acceder al sistema de nómina' })).toBeVisible()
    const playbook = page.getByRole('region', { name: 'Playbook de recuperación' })
    await expect(playbook.getByText('Recuperar el sistema de nómina')).toBeVisible()
    await expect(playbook.getByRole('listitem')).toHaveCount(4)
    await capturar(page, 'gestion/06-playbook-en-ticket', { fullPage: true })
  })

  test('el usuario elige el servicio afectado al reportar', async ({ page }) => {
    await conSesion(page, 'usuario')
    await page.goto('/tickets/nuevo')
    const servicio = page.getByLabel('Servicio afectado (opcional)')
    await expect(servicio.getByRole('option', { name: 'VPN corporativa (crítico)' })).toBeAttached()
    await servicio.selectOption({ label: 'VPN corporativa (crítico)' })
    await page.getByLabel(/Título/).fill('No conecta la VPN desde casa')
    await page.getByLabel(/Descripción/).fill('Desde esta mañana la VPN rechaza mi conexión.')
    await page.getByRole('button', { name: 'Crear ticket' }).click()
    await page.getByRole('link', { name: 'Ver ticket' }).click()

    // Servicio crítico: P2 como mínimo y el playbook a la vista.
    await expect(page.getByText('VPN corporativa (crítico)')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Playbook de recuperación' })).toContainText('Recuperar la VPN corporativa')
  })
})
