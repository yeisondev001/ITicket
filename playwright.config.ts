import { defineConfig, devices } from '@playwright/test'

// Pruebas end-to-end (#30). Corren contra la app en modo demo (sin .env), así
// no dependen de Supabase ni de datos remotos. Ver tests/.

// Puerto propio: si otro proyecto ocupa el 5173, Playwright no se confunde de app.
const PUERTO = 5199
const URL_BASE = `http://localhost:${PUERTO}`

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'html',
  use: {
    baseURL: URL_BASE,
    trace: 'on-first-retry',
  },
  // Chromium cubre el flujo; Firefox y WebKit triplicaban el tiempo del CI sin
  // encontrar fallas distintas en esta app.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npm run dev -- --port ${PUERTO} --strictPort`,
    url: URL_BASE,
    reuseExistingServer: !process.env.CI,
    // El modo demo se fuerza vaciando las variables de Supabase.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
  },
})
