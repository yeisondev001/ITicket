# Pipeline de CI/CD

## Ramas

| Rama | Uso | Protección |
|---|---|---|
| `main` | Versión estable (entregas y producción) | Solo por Pull Request, sin force push ni borrado, CI obligatorio |
| `develop` | Integración del trabajo diario | Libre |
| `feature/...`, `fix/...`, `chore/...` | Trabajo de cada integrante | Libre |

Flujo: rama propia → PR a `develop` → cuando esté estable, PR de `develop` a `main`.

## CI — `.github/workflows/ci.yml`

Corre en cada Pull Request y en cada push a `develop` o `main`:

1. `npm ci` — instala dependencias exactas del `package-lock.json`
2. `npm run lint` — revisa el código con oxlint
3. `npm run build` — compila TypeScript y genera el build de Vite
4. `npm test` — pruebas unitarias con Vitest

En paralelo, el job **Pruebas de base de datos** levanta un Postgres de Supabase vacío
(`supabase db start`), le aplica todas las migraciones y corre las pruebas de RLS de
`supabase/tests/database` con pgTAP (`supabase test db`). Cada función SQL nueva debe tener
una prueba que la **ejecute**: PostgreSQL no revisa el contenido de una función `plpgsql` al
crearla, solo al llamarla.

El job **Edge Functions** revisa los tipos de cada `supabase/functions/*/index.ts` con
`deno check`. Si la función crea el cliente con los tipos de la base de datos, el CI también
detecta columnas o valores de enum que no existen (por ejemplo `"Monitoreo"` en vez de
`"monitoreo"`):

```ts
import type { Database } from '../../types/database.types.ts'
const supabase = createClient<Database>(url, clave)
```

Los tipos están en `supabase/types/database.types.ts`. Cuando una migración cambie tablas o
enums, se regeneran con:

```bash
npx supabase gen types typescript --project-id lwwokrawvwtjuekwuobd > supabase/types/database.types.ts
```

### Issue enlazado — `.github/workflows/issue-enlazado.yml`

Cada PR hacia `develop` debe decir en su descripción qué issue termina o avanza:

- `Closes #N` (o `Fixes`/`Resolves`): termina la tarea. La tarjeta pasa sola a *En revisión* y, al
  mergear, a *Hecho*.
- `Relacionado con #N`: solo la avanza; el issue sigue abierto.

El número debe ser una **tarea real del tablero**: un issue (no un PR), abierto y que esté en el
proyecto "Tablero ITicket". El check lo consulta en GitHub (`.github/scripts/verificar-issue.sh`)
y sale en rojo si ningún número cumple, por ejemplo `#999`, un PR o una tarea ya cerrada.

La plantilla de PR (`.github/pull_request_template.md`) ya trae el `Closes #` para llenar. Al
editar la descripción, el check se vuelve a revisar solo.
Los PR de `develop` a `main` no lo necesitan.

Si un paso falla, el PR queda en rojo y no se puede mergear a `main`.

## CD

### Base de datos y Edge Functions — `.github/workflows/cd-supabase.yml`

Corre solo después de que el CI pasa en un push (es decir, al hacer merge):

| Merge a | Ambiente de GitHub | Proyecto Supabase |
|---|---|---|
| `develop` | `staging` | Pruebas |
| `main` | `production` | Producción |

**Estado actual:**

| Ambiente | Proyecto Supabase | Estado |
|---|---|---|
| `staging` | `iticket-pruebas` | Configurado |
| `production` | `iticket-produccion` | Pendiente: se crea antes de la primera demo |

Un ambiente sin secretos termina en verde con un aviso, sin desplegar nada. Para encender uno:

1. Crear los proyectos en [supabase.com](https://supabase.com) (uno de pruebas y uno de producción; el plan gratis permite 2).
2. Inicializar Supabase en el repo: `npx supabase init` (crea la carpeta `supabase/`).
3. En GitHub → Settings → Environments, crear `staging` y `production`, y en cada uno agregar los secretos:
   - `SUPABASE_ACCESS_TOKEN` — token personal (supabase.com → Account → Access Tokens)
   - `SUPABASE_PROJECT_REF` — el ID del proyecto (aparece en la URL del dashboard)
   - `SUPABASE_DB_PASSWORD` — la contraseña de la base de datos de ese proyecto

Mientras falte algo, el workflow termina en verde con un aviso, sin desplegar nada.

### Frontend — Vercel

El frontend se publica en [Vercel](https://vercel.com) (plan Hobby, gratis). Se eligió sobre
Netlify porque detecta Vite solo, genera una URL de vista previa por cada PR y no pide un
workflow propio: Vercel escucha el repo directamente.

| Evento | Qué publica Vercel |
|---|---|
| Merge a `main` | Producción |
| Push a `develop` o PR abierto | Vista previa con URL propia (Vercel la comenta en el PR) |

La configuración del build está en `vercel.json`: `npm ci`, `npm run build` y la carpeta `dist`.
La regla `rewrites` manda toda ruta a `index.html` para que React Router la resuelva; sin ella,
recargar `/tickets/42` daría 404.

Variables (Vercel → proyecto → Settings → Environment Variables):

| Variable | Valor |
|---|---|
| `VITE_SUPABASE_URL` | URL del proyecto de Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clave publicable (`sb_publishable_...`), no es secreta |
| `VITE_CUENTAS_PRUEBA` | `si` para mostrar en el login el acceso rápido a las cuentas de prueba (presentación) |

**Acceso rápido para presentar el proyecto.** Con `VITE_CUENTAS_PRUEBA=si`, el login publicado
muestra un botón por rol (usuario, técnico, supervisor, administrador). La contraseña no llega al
navegador: la Edge Function `entrar-cuenta-prueba` inicia la sesión con el secret
`CUENTAS_PRUEBA_CONTRASENA` y solo acepta peticiones desde localhost y los dominios de Vercel del
proyecto. Para apagarlo sin tocar el código, se cambia en Supabase el secret
`ACCESO_PRUEBA_HABILITADO` (cualquier valor distinto de `si`); para quitar también los botones, se
borra `VITE_CUENTAS_PRUEBA` en Vercel y se vuelve a desplegar. En `iticket-produccion` (#43) no se
activa.

Mientras no exista `iticket-produccion` (#43), producción y vistas previas usan
`iticket-pruebas`. Al crearlo, se cambian las variables del ambiente *Production* en Vercel y se
vuelve a desplegar.

Las variables `VITE_*` quedan dentro del JavaScript que se descarga, así que solo pueden llevar
datos públicos. Nunca la clave `service_role` ni tokens.
