import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Alias @/ → src/ (lo usa shadcn/ui y evita rutas tipo ../../../)
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    // tests/: Playwright. supabase/functions/: pruebas de Deno (deno test).
    exclude: ['tests/**', 'node_modules/**', 'supabase/functions/**'],
    // Las pruebas unitarias corren siempre en modo demo, aunque exista .env.local.
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
  },
})