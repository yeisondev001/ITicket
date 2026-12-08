<div align="center">

# ITicket

**Plataforma web con inteligencia artificial para la gestión de incidentes de TI y la continuidad de negocio**

[![CI](https://github.com/yeisondev001/ITicket/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/yeisondev001/ITicket/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)
![Estado](https://img.shields.io/badge/estado-en%20desarrollo-orange)

Proyecto Final · Instituto Tecnológico de Las Américas (ITLA)<br>
Tema pre-aprobado No. 28: *Sistema de Gestión de Incidentes y Continuidad de Negocio*

</div>

---

## Tabla de contenido

- [Descripción](#descripción)
- [Funcionalidades](#funcionalidades)
- [Arquitectura](#arquitectura)
- [Stack tecnológico](#stack-tecnológico)
- [Puesta en marcha](#puesta-en-marcha)
- [Estructura del repositorio](#estructura-del-repositorio)
- [Flujo de trabajo](#flujo-de-trabajo)
- [CI/CD](#cicd)
- [Documentación](#documentación)
- [Planificación](#planificación)
- [Equipo](#equipo)

## Descripción

En muchas organizaciones, los incidentes tecnológicos se reportan por correo, mensajes o
registros manuales. Eso dificulta saber qué es urgente, quién lo atiende y cuánto tarda en
resolverse, y deja a los servicios críticos sin un plan claro de recuperación.

**ITicket** centraliza todo el ciclo de un incidente en una sola plataforma:

1. **Detección**: los incidentes llegan desde un formulario o desde alertas de monitoreo.
2. **Clasificación**: un modelo de IA estima el impacto y la urgencia; la prioridad se calcula
   con la matriz de ITIL 4.
3. **Escalamiento**: el sistema vigila el SLA de cada ticket y escala automáticamente los que
   no se atienden a tiempo.
4. **Recuperación**: cada servicio crítico tiene su plan de recuperación (playbook), y los
   incidentes graves cierran con un post-mortem.

## Funcionalidades

| Módulo | Qué hace |
|---|---|
| **Tickets** | Registro, asignación, estados, comentarios y cierre con solución |
| **Clasificación con IA** | Categoría, impacto, urgencia y explicación, con respuesta validada por un esquema; si la confianza es baja, pasa a revisión manual |
| **SLA y escalamiento** | Tiempo máximo de atención por prioridad y escalamiento automático al supervisor |
| **Continuidad de negocio** | Catálogo de servicios críticos con RTO y RPO, playbooks de recuperación y post-mortems |
| **Notificaciones** | Telegram al técnico asignado y a los supervisores cuando el ticket escala |
| **Dashboard** | Tiempos de respuesta y resolución, cumplimiento de SLA y precisión de la IA |
| **Auditoría** | Registro automático de cada cambio en una bitácora |

**Roles:** usuario, técnico, supervisor y administrador.

### Prioridad (matriz ITIL 4)

| Impacto \ Urgencia | Alta | Media | Baja |
|---|---|---|---|
| **Alto** | P1 | P2 | P3 |
| **Medio** | P2 | P3 | P4 |
| **Bajo** | P3 | P4 | P4 |

Un servicio marcado como crítico nunca queda por debajo de P2.

## Arquitectura

```mermaid
flowchart LR
    subgraph SB[Supabase]
        AUTH[Auth]
        DB[(PostgreSQL + RLS)]
        RT[Realtime]
        EF[Edge Functions]
        CRON[pg_cron]
    end
    U[Usuarios] --> FE[Frontend: React + Vite]
    FE -->|supabase-js| SB
    M[Monitoreo] -->|alertas| EF
    CRON -->|SLA vencido| EF
    EF <-->|clasificación| IA[IA: Groq o Gemini]
    EF -->|avisos| N[Telegram y correo]
```

## Stack tecnológico

| Capa | Tecnologías |
|---|---|
| Frontend | React, Vite, TypeScript, Tailwind CSS, shadcn/ui |
| Backend | Supabase: PostgreSQL, Auth, Row Level Security, Realtime, Edge Functions, pg_cron |
| Inteligencia artificial | Groq o Google Gemini, con validación de respuesta mediante Zod |
| Notificaciones | Telegram Bot API, Resend |
| Calidad | Vitest, Playwright, oxlint |
| CI/CD | GitHub Actions, Supabase CLI |

## Puesta en marcha

**Requisitos:** Node.js 22 o superior y Git.

```bash
git clone https://github.com/yeisondev001/ITicket.git
cd ITicket
npm install
```

Copia `.env.example` como `.env.local` y completa los valores del proyecto de Supabase
(botón **Connect** del proyecto, o *Project Settings → API Keys*):

```bash
cp .env.example .env.local
```

Luego inicia el servidor de desarrollo:

```bash
npm run dev
```

### Webhook de alertas de monitoreo

`recibir-alerta` recibe exclusivamente alertas de caída. Configura el secreto
`ITICKET_ALERTA_TOKEN` en los secretos del proyecto Supabase y en el monitor usa
el encabezado `x-iticket-token` con ese valor. Sustituye el valor de ejemplo por
un secreto largo y aleatorio antes de configurarlo desde la CLI:

```bash
supabase secrets set ITICKET_ALERTA_TOKEN="reemplazar-por-un-secreto-aleatorio"
supabase functions deploy recibir-alerta
```

El endpoint no requiere JWT de Supabase, pero valida ese secreto antes de
procesar la solicitud.

El cuerpo JSON requiere `alerta_id` estable, `service_id` numérico del catálogo
de servicios y `categoria` con el nombre exacto de una categoría. `descripcion`
es opcional. Ejemplo:

```json
{
  "alerta_id": "monitor-evt-1001",
  "service_id": 7,
  "categoria": "red",
  "descripcion": "El endpoint de salud no responde."
}
```

La categoría permite que el trigger de asignación automática encuentre un
técnico. El ticket queda P1 con SLA de una hora; reenvíos con el mismo
`alerta_id` devuelven el ticket existente. Prueba simulada:

```bash
deno test supabase/functions/recibir-alerta/handler_test.ts
```

### Avisos de escalamiento

`enviar-notificacion` avisa por Telegram y por correo (Resend) cuando un ticket
escala. Cada canal se activa solo si tiene sus secretos en Supabase
(*Edge Functions → Secrets*):

| Secreto | Uso |
|---|---|
| `ITICKET_INTERNAL_TOKEN` | Token que envía la base de datos al llamar la función |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Aviso por Telegram |
| `RESEND_API_KEY`, `CORREO_SUPERVISOR` | Correo al supervisor; admite varios correos separados por coma |
| `CORREO_REMITENTE` | Opcional. Por defecto `onboarding@resend.dev`; para enviar a otros destinatarios, Resend pide un dominio verificado |

La base de datos necesita además los secretos de Vault descritos en
`supabase/migrations/20261205000100_escalamiento_sla.sql`.

### Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compilación de TypeScript y build de producción |
| `npm run lint` | Revisión de código con oxlint |
| `npm test` | Pruebas unitarias |
| `npm run test:watch` | Pruebas unitarias en modo observador |
| `npm run preview` | Vista previa del build |

## Estructura del repositorio

```
ITicket/
├── .github/workflows/   # Pipelines de CI y CD
├── docs/                # Documentación técnica
├── public/              # Archivos estáticos
├── src/
│   ├── app/             # Rutas
│   ├── components/      # Layout, componentes compartidos y de shadcn/ui
│   ├── features/        # Un módulo por funcionalidad (home, tickets…)
│   └── lib/             # Lógica de negocio (p. ej. cálculo de prioridad)
├── supabase/
│   ├── migrations/      # Cambios de la base de datos, en orden
│   └── config.toml      # Configuración del proyecto de Supabase
└── .env.example         # Plantilla de variables de entorno
```

## Flujo de trabajo

El equipo trabaja con **Scrum** en sprints de dos semanas. Las tareas viven en el
[tablero del proyecto](https://github.com/users/yeisondev001/projects/4).

| Rama | Uso |
|---|---|
| `main` | Versión estable; recibe `develop` al cierre de cada sprint |
| `develop` | Integración del trabajo diario |
| `tipo/número-descripción` | Una rama por tarea, por ejemplo `feature/12-login` |

**Tipos de rama:** `feature`, `fix`, `docs`, `test`, `refactor`, `chore` y `hotfix`.

**Ciclo de una tarea:**

1. Asignarse el issue y moverlo a *En progreso*.
2. Crear la rama desde `develop` actualizado.
3. Abrir un Pull Request hacia `develop` con `Closes #número`.
4. Con el CI en verde, hacer merge y borrar la rama.

## CI/CD

| Pipeline | Cuándo corre | Qué hace |
|---|---|---|
| **CI** | Cada Pull Request y cada push a `develop` o `main` | Lint, build y pruebas unitarias. `main` no acepta cambios con el CI en rojo |
| **CD Supabase** | Después de un CI exitoso en `develop` o `main` | Aplica migraciones y despliega Edge Functions: `develop` → pruebas, `main` → producción |

Detalle en [docs/CI-CD.md](docs/CI-CD.md).

## Documentación

| Documento | Contenido |
|---|---|
| [docs/CI-CD.md](docs/CI-CD.md) | Pipeline, ambientes y cómo configurarlos |
| [docs/NOTIFICACIONES-TELEGRAM.md](docs/NOTIFICACIONES-TELEGRAM.md) | Configuración del bot, destinatarios y flujo de envío |
| [docs/modelo-de-datos.md](docs/modelo-de-datos.md) | Diagrama entidad-relación de la base de datos |
| [docs/frontend.md](docs/frontend.md) | Estructura del frontend, flujo de datos y convenciones |
| [docs/PLAN-DE-PRUEBAS.md](docs/PLAN-DE-PRUEBAS.md) | Plan de pruebas del proyecto |

## Planificación

| Sprint | Fechas | Objetivo |
|---|---|---|
| 1 | 28 sep – 9 oct | Base del proyecto: CI/CD, Supabase, modelo de datos, mockups |
| 2 | 12 – 23 oct | Acceso y estructura: login, roles, gestión de usuarios |
| 3 | 26 oct – 6 nov | Tickets y clasificación con IA |
| 4 | 9 – 20 nov | Atención, SLA, escalamiento y continuidad |
| 5 | 23 nov – 4 dic | Notificaciones, dashboard y post-mortem |
| 6 | 7 – 18 dic | Pruebas de flujo, pruebas con usuarios y cierre |

## Equipo

Proyecto desarrollado por un equipo de 10 estudiantes del ITLA, organizado con el marco Scrum.

---

<div align="center">
<sub>Proyecto académico · Instituto Tecnológico de Las Américas (ITLA) · 2026</sub>
</div>
