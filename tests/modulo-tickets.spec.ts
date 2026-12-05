import { expect, test } from '@playwright/test'
import { capturar, conSesion } from './ayudas'

// Recorre el login y el módulo de tickets con los datos de prueba y verifica
// lo esencial de cada pantalla. Con CAPTURAS=1 guarda las capturas del informe.
const conSesionDeTecnico = (page: Parameters<typeof conSesion>[0]) => conSesion(page, 'tecnico')

test.describe('Login y módulo de tickets', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('inicio', async ({ page }) => {
    await conSesionDeTecnico(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Starlyn')
    await capturar(page, 'avance-2/00-inicio', { fullPage: true })
  })

  test('login: valida los campos y muestra un mensaje claro si fallan las credenciales', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible()
    await capturar(page, 'avance-2/01-login')

    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    await expect(page.getByText('Escribe tu correo.')).toBeVisible()
    await expect(page.getByText('Escribe tu contraseña.')).toBeVisible()
    await capturar(page, 'avance-2/02-login-validacion')

    await page.getByLabel('Correo').fill('tecnico@iticket.dev')
    await page.getByLabel('Contraseña', { exact: true }).fill('incorrecta')
    await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.')
  })

  test('login: redirige según el rol y permite cerrar sesión', async ({ page }) => {
    const entrar = async (correo: string) => {
      await page.goto('/login')
      await page.getByLabel('Correo').fill(correo)
      await page.getByLabel('Contraseña', { exact: true }).fill('iticket123')
      await page.getByRole('button', { name: 'Iniciar sesión' }).click()
    }
    const salir = async () => {
      await page.getByRole('button', { name: 'Cerrar sesión' }).click()
      await expect(page).toHaveURL('/login')
    }

    await entrar('tecnico@iticket.dev')
    await expect(page).toHaveURL('/mis-tickets')
    await expect(page.getByRole('heading', { name: 'Tu cola de trabajo' })).toBeVisible()
    await salir()

    await entrar('supervisor@iticket.dev')
    await expect(page).toHaveURL('/tickets')
    await salir()

    await entrar('usuario@iticket.dev')
    await expect(page).toHaveURL('/mis-tickets')
    await expect(page.getByRole('heading', { name: 'Mis tickets', level: 1 })).toBeVisible()
    await capturar(page, 'avance-2/03-mis-tickets-usuario', { fullPage: true })
    await salir()

    // Sin sesión, las páginas internas mandan al login.
    await page.goto('/tickets')
    await expect(page).toHaveURL('/login')
  })

  test('lista de tickets: vistas y búsqueda', async ({ page }) => {
    await conSesionDeTecnico(page)
    await page.goto('/tickets')
    await expect(page.getByRole('heading', { name: 'Tickets', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'TCK-1042' })).toBeVisible()
    await capturar(page, 'avance-2/04-lista-tickets', { fullPage: true })

    await page.getByRole('tab', { name: /SLA en riesgo/ }).click()
    await expect(page.getByRole('link', { name: 'TCK-1039' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'TCK-1041' })).toHaveCount(0)

    await page.getByRole('tab', { name: /Todos/ }).click()
    await page.getByLabel('Buscar tickets por ID o título').fill('impresora')
    await expect(page.getByRole('link', { name: 'TCK-1040' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'TCK-1042' })).toHaveCount(0)
  })

  test('nuevo ticket: valida y confirma con el número de ticket', async ({ page }) => {
    await conSesionDeTecnico(page)
    await page.goto('/tickets/nuevo')
    await page.getByRole('button', { name: 'Crear ticket' }).click()
    await expect(page.getByText('Escribe un título de al menos 3 caracteres.')).toBeVisible()
    await expect(page.getByText('Cuéntanos qué está pasando.')).toBeVisible()
    await capturar(page, 'avance-2/05-nuevo-ticket-validacion', { fullPage: true })

    await page.getByLabel('Título').fill('No funciona el correo en Finanzas')
    await page.getByLabel('Descripción').fill('Desde las 9:00 nadie en Finanzas puede enviar correos.')
    await page.getByRole('button', { name: 'Crear ticket' }).click()
    await expect(page.getByRole('heading', { name: /Ticket TCK-\d+ creado/ })).toBeVisible()
    await capturar(page, 'avance-2/06-nuevo-ticket-confirmacion', { fullPage: true })
  })

  test('detalle del ticket: agrega un comentario', async ({ page }) => {
    await conSesionDeTecnico(page)
    await page.goto('/tickets/1042')
    await expect(page.getByRole('heading', { name: 'Servidor de correo no responde' })).toBeVisible()
    await page.getByLabel('Agregar comentario').fill('Servicio reiniciado, monitoreando.')
    await page.getByRole('button', { name: 'Comentar' }).click()
    await expect(page.getByText('Servicio reiniciado, monitoreando.')).toBeVisible()
    await capturar(page, 'avance-2/07-detalle-ticket', { fullPage: true })
  })

  test('panel del técnico: toma un ticket sin asignar', async ({ page }) => {
    await conSesionDeTecnico(page)
    await page.goto('/mis-tickets')
    await expect(page.getByRole('heading', { name: 'Tu cola de trabajo' })).toBeVisible()
    await page.getByRole('button', { name: 'Tomar TCK-1040' }).click()
    await expect(page.getByRole('button', { name: 'Tomar TCK-1040' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Impresora del segundo piso no imprime' })).toBeVisible()
    await capturar(page, 'avance-2/08-panel-tecnico', { fullPage: true })
  })

  test('celular: el menú lateral se abre como panel', async ({ page }) => {
    await conSesionDeTecnico(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/tickets')
    await page.getByRole('button', { name: 'Abrir menú' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await capturar(page, 'avance-2/09-celular-menu')
  })
})
