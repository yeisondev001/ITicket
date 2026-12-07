import type { Rol } from '@/types/usuario'
import { CUENTAS_DEMO } from '../data/cuentas.mock'

// Cuentas de prueba del proyecto de Supabase de pruebas, una por rol. Los
// correos no son secretos; la contraseña la tiene el servidor (Edge Function
// entrar-cuenta-prueba) y nunca llega al frontend.
export const CUENTAS_PRUEBA_SUPABASE: { correo: string; rol: Rol }[] = [
  { correo: 'usuario@iticket.dev', rol: 'usuario' },
  { correo: 'tecnico@iticket.dev', rol: 'tecnico' },
  { correo: 'supervisor@iticket.dev', rol: 'supervisor' },
  { correo: 'admin@iticket.dev', rol: 'administrador' },
]

export interface CuentasDePrueba {
  visible: boolean
  cuentas: { correo: string; rol: Rol }[]
}

interface Entorno {
  usaSupabase: boolean
  // La app corre con npm run dev, o la versión publicada se compiló con
  // VITE_CUENTAS_PRUEBA=si (para presentar el proyecto).
  accesoPrueba: boolean
  // Se pasan desde fuera para que, en la versión publicada, ni los correos
  // lleguen al navegador.
  cuentasSupabase?: { correo: string; rol: Rol }[]
}

// Qué cuentas de prueba se muestran en el login:
// - modo demo: las cuentas simuladas;
// - con Supabase y acceso de prueba (local o VITE_CUENTAS_PRUEBA=si): las cuentas del proyecto de pruebas;
// - con Supabase sin acceso de prueba: ninguna.
export function cuentasDePrueba({ usaSupabase, accesoPrueba, cuentasSupabase = [] }: Entorno): CuentasDePrueba {
  if (!usaSupabase) return { visible: true, cuentas: CUENTAS_DEMO.map(({ correo, rol }) => ({ correo, rol })) }
  if (!accesoPrueba) return { visible: false, cuentas: [] }
  return { visible: true, cuentas: cuentasSupabase }
}
