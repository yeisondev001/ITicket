import { useMemo, useState } from 'react'
import { BotIcon, ClockIcon, ShieldCheckIcon, TicketIcon, TimerIcon } from 'lucide-react'
import { NativeSelect } from '@/components/common/NativeSelect'
import { EstadoCarga } from '@/components/feedback/EstadoCarga'
import { EstadoError } from '@/components/feedback/EstadoError'
import { EstadoVacio } from '@/components/feedback/EstadoVacio'
import { StatCard } from '@/components/StatCard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useConsulta } from '@/hooks/useConsulta'
import { useUsuarioActual } from '@/hooks/useUsuarioActual'
import {
  CATEGORIA_ETIQUETA,
  CATEGORIAS,
  ESTADO_ETIQUETA,
  ESTADOS,
  estaAbierto,
  PRIORIDAD_ETIQUETA,
  PRIORIDADES,
} from '@/features/tickets/lib/etiquetas'
import { listarClasificaciones, listarTickets } from '@/features/tickets/services/tickets.service'
import {
  contarPor,
  cumplimientoSla,
  formatoDuracion,
  formatoPorcentaje,
  precisionIA,
  ticketsDelPeriodo,
  tiempoMedioAsignacion,
  tiempoMedioResolucion,
  type Conteo,
  type Periodo,
} from '../lib/metricas'

const PERIODOS: { valor: Periodo; etiqueta: string }[] = [
  { valor: '7', etiqueta: 'Últimos 7 días' },
  { valor: '30', etiqueta: 'Últimos 30 días' },
  { valor: '90', etiqueta: 'Últimos 90 días' },
  { valor: 'todo', etiqueta: 'Todo el historial' },
]

const NIVELES = ['1', '2', '3'] as const

async function cargarDatos() {
  const [tickets, clasificaciones] = await Promise.all([listarTickets(), listarClasificaciones()])
  return { tickets, clasificaciones }
}

// Dashboard de tiempos y SLA (#28). El supervisor y el administrador ven todos
// los tickets; el técnico, solo los suyos (lo decide RLS en la base).
export function DashboardPage() {
  const usuario = useUsuarioActual()
  const { datos, cargando, error, recargar } = useConsulta('dashboard', cargarDatos)
  const [periodo, setPeriodo] = useState<Periodo>('30')
  const [ahora] = useState(() => new Date())

  const metricas = useMemo(() => {
    if (!datos) return null
    const tickets = ticketsDelPeriodo(datos.tickets, periodo, ahora)
    return {
      total: tickets.length,
      abiertos: tickets.filter((t) => estaAbierto(t.estado)).length,
      mtta: tiempoMedioAsignacion(tickets),
      mttr: tiempoMedioResolucion(tickets),
      sla: cumplimientoSla(tickets, ahora),
      ia: precisionIA(tickets, datos.clasificaciones),
      porEstado: contarPor(tickets, (t) => t.estado, ESTADOS),
      porPrioridad: contarPor(tickets, (t) => t.prioridad, PRIORIDADES),
      porCategoria: contarPor(tickets, (t) => t.categoria, CATEGORIAS),
      porNivel: contarPor(
        tickets,
        (t) => (t.nivelEscalamiento > 0 ? (String(Math.min(t.nivelEscalamiento, 3)) as (typeof NIVELES)[number]) : null),
        NIVELES,
      ),
    }
  }, [datos, periodo, ahora])

  if (cargando && !datos) return <EstadoCarga texto="Calculando indicadores…" />
  if (error) return <EstadoError mensaje={error} onReintentar={recargar} />
  if (!metricas) return null

  const { sla, ia } = metricas
  const escalados = metricas.porNivel.filas.reduce((suma, f) => suma + f.total, 0)

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {usuario.rol === 'tecnico'
              ? 'Indicadores de los tickets asignados a ti.'
              : 'Tiempos de atención, cumplimiento del SLA y precisión de la IA.'}
          </p>
        </div>
        <NativeSelect
          aria-label="Periodo"
          value={periodo}
          onChange={(e) => setPeriodo(e.target.value as Periodo)}
        >
          {PERIODOS.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.etiqueta}
            </option>
          ))}
        </NativeSelect>
      </header>

      {metricas.total === 0 ? (
        <Card>
          <EstadoVacio
            titulo="No hay tickets en este periodo"
            descripcion="Elige un periodo más largo para ver los indicadores."
          />
        </Card>
      ) : (
        <>
          <section aria-label="Indicadores" className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard titulo="Tickets" valor={metricas.total} icono={TicketIcon} descripcion={`${metricas.abiertos} abiertos`} />
            <StatCard
              titulo="MTTA"
              valor={formatoDuracion(metricas.mtta)}
              icono={ClockIcon}
              descripcion="Tiempo medio hasta asignarse"
            />
            <StatCard
              titulo="MTTR"
              valor={formatoDuracion(metricas.mttr)}
              icono={TimerIcon}
              descripcion="Tiempo medio hasta resolverse"
            />
            <StatCard
              titulo="Dentro del SLA"
              valor={formatoPorcentaje(sla.porcentaje)}
              icono={ShieldCheckIcon}
              tono={sla.porcentaje === null ? 'normal' : sla.porcentaje >= 90 ? 'exito' : 'aviso'}
              descripcion={
                sla.total === 0
                  ? 'Sin tickets con SLA decidido'
                  : `${sla.dentro} de ${sla.total}${
                      sla.vencidosAbiertos === 1
                        ? ' · 1 abierto vencido'
                        : sla.vencidosAbiertos > 1
                          ? ` · ${sla.vencidosAbiertos} abiertos vencidos`
                          : ''
                    }`
              }
            />
            <StatCard
              titulo="Precisión de la IA"
              valor={formatoPorcentaje(ia.porcentaje)}
              icono={BotIcon}
              descripcion={
                ia.evaluados === 0 ? 'Sin tickets resueltos con clasificación' : `${ia.aciertosAmbas} de ${ia.evaluados} resueltos`
              }
            />
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <Distribucion
              titulo="Por estado"
              filas={metricas.porEstado.filas}
              etiqueta={(k) => ESTADO_ETIQUETA[k]}
            />
            <Distribucion
              titulo="Por prioridad"
              filas={metricas.porPrioridad.filas}
              etiqueta={(k) => `${k} · ${PRIORIDAD_ETIQUETA[k]}`}
              sinValor={metricas.porPrioridad.sinValor}
              etiquetaSinValor="Sin prioridad"
            />
            <Distribucion
              titulo="Por categoría"
              filas={metricas.porCategoria.filas}
              etiqueta={(k) => CATEGORIA_ETIQUETA[k]}
              sinValor={metricas.porCategoria.sinValor}
              etiquetaSinValor="Sin categoría"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Distribucion
              titulo={`Escalamientos (${escalados})`}
              filas={metricas.porNivel.filas}
              etiqueta={(k) => `Nivel ${k}`}
            />
            <Card>
              <CardHeader>
                <CardTitle>IA frente al técnico</CardTitle>
              </CardHeader>
              <CardContent>
                {ia.evaluados === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aparece cuando haya tickets resueltos que la IA haya clasificado.
                  </p>
                ) : (
                  <dl className="grid grid-cols-3 gap-3 text-center">
                    <Dato etiqueta="Categoría" valor={formatoPorcentaje((ia.aciertosCategoria / ia.evaluados) * 100)} />
                    <Dato etiqueta="Prioridad" valor={formatoPorcentaje((ia.aciertosPrioridad / ia.evaluados) * 100)} />
                    <Dato etiqueta="Ambas" valor={formatoPorcentaje(ia.porcentaje)} />
                  </dl>
                )}
                <p className="mt-3 text-xs text-muted-foreground">
                  Se compara la última clasificación de la IA con la final del ticket, que el técnico confirma o corrige al
                  resolverlo.
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
      <dd className="text-xl font-semibold tabular-nums">{valor}</dd>
    </div>
  )
}

interface DistribucionProps<K extends string> {
  titulo: string
  filas: Conteo<K>[]
  etiqueta: (clave: K) => string
  sinValor?: number
  etiquetaSinValor?: string
}

// Barras horizontales con CSS: el número va en texto, la barra es decorativa.
function Distribucion<K extends string>({ titulo, filas, etiqueta, sinValor = 0, etiquetaSinValor }: DistribucionProps<K>) {
  const todas = [
    ...filas.map((f) => ({ id: f.clave as string, texto: etiqueta(f.clave), total: f.total })),
    ...(sinValor > 0 ? [{ id: 'sin-valor', texto: etiquetaSinValor ?? 'Sin dato', total: sinValor }] : []),
  ]
  const maximo = Math.max(1, ...todas.map((f) => f.total))

  return (
    <Card>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2.5">
          {todas.map((f) => (
            <li key={f.id} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span>{f.texto}</span>
                <span className="font-medium tabular-nums">{f.total}</span>
              </div>
              <div className="h-2 rounded-full bg-muted" aria-hidden="true">
                <div
                  className="h-2 rounded-full bg-primary transition-[width]"
                  style={{ width: `${(f.total / maximo) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
