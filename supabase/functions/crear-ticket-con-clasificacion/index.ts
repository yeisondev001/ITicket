import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
  CATEGORIA_RESPALDO,
  CATEGORIAS,
  type Clasificacion,
  conReintentos,
  ErrorGemini,
  esAceptada,
  extraerJson,
  IMPACTOS,
  prioridadFinal,
  URGENCIAS,
  validarClasificacion,
  venceSla,
} from './clasificacion.ts'

// gemini-2.0-flash fue retirado por Google (respondía HTTP 404 y todo caía al
// plan B). Se puede cambiar sin tocar código con el secreto GEMINI_MODELO.
const MODELO = Deno.env.get('GEMINI_MODELO')?.trim() || 'gemini-3.5-flash-lite'
// Tiempo máximo de cada intento. Con los reintentos, el peor caso ronda 30 s.
const TIEMPO_INTENTO_MS = 9000

type Entrada = {
  titulo: string
  descripcion: string
  servicio_id: number | null
  categoria_id: number | null
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

async function clasificarConGemini(entrada: Entrada, servicio: { nombre: string; es_critico: boolean } | null, categoriaManual: string | null): Promise<Clasificacion> {
  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) throw new Error('GEMINI_API_KEY no está configurada')

  const prompt = `Clasifica este incidente de soporte TI. Devuelve únicamente JSON válido, sin markdown, con exactamente estas propiedades: categoria, impacto, urgencia, confianza, explicacion.
Valores permitidos: categoria=${CATEGORIAS.join(', ')}; impacto=${IMPACTOS.join(', ')}; urgencia=${URGENCIAS.join(', ')}.
confianza debe ser un número entre 0 y 1. No inventes información. La explicación debe tener máximo 300 caracteres.
Título: ${entrada.titulo}
Descripción: ${entrada.descripcion}
Servicio: ${servicio?.nombre ?? 'No indicado'}
Servicio crítico: ${servicio?.es_critico ? 'sí' : 'no'}
Categoría indicada por el usuario: ${categoriaManual ?? 'ninguna'}`

  const respuesta = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(TIEMPO_INTENTO_MS),
  })
  if (!respuesta.ok) throw new ErrorGemini(respuesta.status)
  const cuerpo = await respuesta.json()
  const texto = cuerpo.candidates?.[0]?.content?.parts?.[0]?.text
  if (typeof texto !== 'string') throw new Error('Gemini no devolvió contenido')
  return validarClasificacion(extraerJson(texto))
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceRoleKey) return json({ error: 'Configuración de Supabase incompleta' }, 500)

  const token = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Autenticación requerida' }, 401)

  const admin = createClient(supabaseUrl, serviceRoleKey)
  const { data: usuario, error: errorUsuario } = await admin.auth.getUser(token)
  if (errorUsuario || !usuario.user) return json({ error: 'Sesión inválida' }, 401)

  let entrada: Entrada
  try {
    entrada = await request.json()
    if (typeof entrada.titulo !== 'string' || entrada.titulo.trim().length < 3 || typeof entrada.descripcion !== 'string' || entrada.descripcion.trim().length === 0) {
      return json({ error: 'Título y descripción son obligatorios' }, 400)
    }
  } catch {
    return json({ error: 'JSON inválido' }, 400)
  }

  const { data: servicio, error: errorServicio } = entrada.servicio_id
    ? await admin.from('servicios').select('id, nombre, es_critico').eq('id', entrada.servicio_id).maybeSingle()
    : { data: null, error: null }
  if (errorServicio) return json({ error: 'No se pudo consultar el servicio' }, 500)

  const { data: categoriaManual, error: errorCategoria } = entrada.categoria_id
    ? await admin.from('categorias').select('id, nombre').eq('id', entrada.categoria_id).maybeSingle()
    : { data: null, error: null }
  if (errorCategoria || (entrada.categoria_id && !categoriaManual)) return json({ error: 'La categoría no existe' }, 400)

  // Si Gemini está saturado (429/503) o tarda demasiado, se reintenta; si
  // aun así falla, el ticket se crea igual con el plan B.
  const inicioClasificacion = Date.now()
  const resultado = await conReintentos(() => clasificarConGemini(entrada, servicio, categoriaManual?.nombre ?? null))
  const clasificacion: Clasificacion | null = resultado.ok ? resultado.valor : null
  const errorClasificacion = resultado.ok
    ? null
    : resultado.error instanceof Error ? resultado.error.message : 'Error desconocido al clasificar'

  const categoriaNombre = categoriaManual?.nombre ?? clasificacion?.categoria ?? null
  const { data: categoriaSugerida } = categoriaNombre
    ? await admin.from('categorias').select('id').eq('nombre', categoriaNombre).maybeSingle()
    : { data: null }
  // Plan B: si la IA no respondió o no dio una categoría que exista, el ticket
  // va a "otro". Así el trigger de asignación automática siempre puede
  // buscarle un técnico. El ticket queda marcado para revisión.
  const { data: categoriaRespaldo } = !categoriaManual && !categoriaSugerida
    ? await admin.from('categorias').select('id').eq('nombre', CATEGORIA_RESPALDO).maybeSingle()
    : { data: null }
  const categoriaFinalId = categoriaManual?.id ?? categoriaSugerida?.id ?? categoriaRespaldo?.id ?? null
  const aceptada = esAceptada(clasificacion)
  const completa = Boolean(clasificacion?.impacto && clasificacion?.urgencia)
  // Plan B incluido: sin clasificación aceptada, P3 (o P2 si el servicio es
  // crítico) para que el ticket tenga SLA igual.
  const prioridad = prioridadFinal(clasificacion, Boolean(servicio?.es_critico))
  const slaVenceEn = venceSla(prioridad, new Date())

  const { data: ticket, error: errorTicket } = await admin.from('tickets').insert({
    titulo: entrada.titulo.trim(),
    descripcion: entrada.descripcion.trim(),
    servicio_id: entrada.servicio_id,
    categoria_id: categoriaFinalId,
    creado_por: usuario.user.id,
    origen: 'usuario',
    impacto: aceptada ? clasificacion?.impacto : null,
    urgencia: aceptada ? clasificacion?.urgencia : null,
    prioridad,
    sla_vence_en: slaVenceEn,
    requiere_revision: !aceptada || Boolean(errorClasificacion) || Boolean(categoriaRespaldo),
  }).select('*, categoria:categorias(id, nombre), servicio:servicios(id, nombre, es_critico), creador:perfiles!tickets_creado_por_fkey(id, nombre), asignado:perfiles!tickets_asignado_a_fkey(id, nombre)').single()

  if (errorTicket || !ticket) return json({ error: errorTicket?.message ?? 'No se pudo crear el ticket' }, 500)

  const { error: errorHistorial } = await admin.from('clasificaciones_ia').insert({
    ticket_id: ticket.id,
    modelo: MODELO,
    categoria_id: categoriaManual?.id ?? categoriaSugerida?.id ?? null,
    impacto: clasificacion?.impacto ?? null,
    urgencia: clasificacion?.urgencia ?? null,
    prioridad: completa && aceptada ? prioridad : null,
    confianza: clasificacion?.confianza ?? null,
    explicacion: clasificacion?.explicacion ?? 'No fue posible clasificar automáticamente.',
    valida: aceptada && completa,
    error: errorClasificacion,
    intento: resultado.intentos,
    latencia_ms: Date.now() - inicioClasificacion,
  })
  if (errorHistorial) console.error('No se pudo guardar el historial de IA:', errorHistorial)

  return json({
    ticket: {
      id: ticket.id,
      titulo: ticket.titulo,
      descripcion: ticket.descripcion,
      origen: ticket.origen,
      alertaId: ticket.alerta_id,
      estado: ticket.estado,
      categoria: ticket.categoria?.nombre ?? null,
      servicio: ticket.servicio ? { id: ticket.servicio.id, nombre: ticket.servicio.nombre, esCritico: ticket.servicio.es_critico } : null,
      creadoPor: ticket.creador ? { id: ticket.creador.id, nombre: ticket.creador.nombre } : null,
      asignadoA: ticket.asignado ? { id: ticket.asignado.id, nombre: ticket.asignado.nombre } : null,
      impacto: ticket.impacto,
      urgencia: ticket.urgencia,
      prioridad: ticket.prioridad,
      requiereRevision: ticket.requiere_revision,
      slaVenceEn: ticket.sla_vence_en,
      nivelEscalamiento: ticket.nivel_escalamiento,
      solucion: ticket.solucion,
      createdAt: ticket.created_at,
      asignadoEn: ticket.asignado_en,
      resueltoEn: ticket.resuelto_en,
      cerradoEn: ticket.cerrado_en,
      updatedAt: ticket.updated_at,
    },
  })
})
