import { expect, test } from '@playwright/test'
import { conSesion } from './ayudas'

test.describe('Gestión de usuarios (#13)', () => {
  test('el administrador busca, crea, edita y desactiva', async ({ page }) => {
    await conSesion(page, 'administrador')
    await page.goto('/usuarios')
    const lista = page.getByRole('list', { name: 'Usuarios' })

    await page.getByRole('searchbox', { name: 'Buscar usuarios' }).fill('maria')
    await expect(lista.getByRole('listitem')).toHaveCount(1)
    await page.getByRole('searchbox', { name: 'Buscar usuarios' }).fill('')

    await page.getByRole('button', { name: 'Nuevo usuario' }).click()
    const nuevo = page.getByRole('form', { name: 'Nuevo usuario' })
    await nuevo.getByLabel('Nombre').fill('Pedro Prueba')
    await nuevo.getByLabel('Correo').fill('pedro@iticket.dev')
    await nuevo.getByLabel('Contraseña temporal').fill('temporal123')
    await nuevo.getByRole('button', { name: 'Crear usuario' }).click()
    await expect(lista.getByText('pedro@iticket.dev')).toBeVisible()

    await page.getByRole('button', { name: 'Editar Pedro Prueba' }).click()
    const editar = page.getByRole('form', { name: 'Editar usuario' })
    await editar.getByLabel('Rol').selectOption('supervisor')
    await editar.getByRole('button', { name: 'Guardar cambios' }).click()
    const fila = lista.getByRole('listitem').filter({ hasText: 'pedro@iticket.dev' })
    await expect(fila.getByText('Supervisor', { exact: true })).toBeVisible()

    await page.getByRole('button', { name: 'Desactivar Pedro Prueba' }).click()
    await page.getByRole('button', { name: 'Sí, desactivar' }).click()
    await expect(fila.getByText('Inactivo')).toBeVisible()
  })

  test('otro rol no puede abrir la pantalla', async ({ page }) => {
    await conSesion(page, 'tecnico')
    await page.goto('/usuarios')
    await expect(page).toHaveURL(/\/mis-tickets$/)
  })
})
