BEGIN;

CREATE EXTENSION IF NOT EXISTS "basejump@supabase_test_helpers";
SELECT plan(11);

SELECT tests.create_supabase_user('clasif-tech1');
SELECT tests.create_supabase_user('clasif-tech2');
SELECT tests.create_supabase_user('clasif-user');

UPDATE public.perfiles
   SET rol = 'tecnico'
 WHERE id IN (
   tests.get_supabase_uid('clasif-tech1'),
   tests.get_supabase_uid('clasif-tech2')
 );

INSERT INTO public.categorias (nombre)
VALUES ('prueba-clasificacion-origen'), ('prueba-clasificacion-nueva');

CREATE TEMP TABLE clasif_categorias AS
SELECT id, nombre
FROM public.categorias
WHERE nombre IN ('prueba-clasificacion-origen', 'prueba-clasificacion-nueva');

GRANT SELECT ON clasif_categorias TO authenticated;

INSERT INTO public.servicios (
  nombre, descripcion, es_critico, rto_minutos, rpo_minutos
)
VALUES (
  'Servicio crítico prueba clasificación',
  'Servicio temporal para probar la prioridad crítica',
  true, 60, 30
);

INSERT INTO public.tickets (
  titulo, descripcion, creado_por, asignado_a, categoria_id, servicio_id,
  estado, impacto, urgencia, prioridad, requiere_revision, created_at, sla_vence_en
)
VALUES
  (
    'Corrección normal de prueba', 'Descripción de prueba',
    tests.get_supabase_uid('clasif-user'),
    tests.get_supabase_uid('clasif-tech1'),
    (SELECT id FROM clasif_categorias WHERE nombre = 'prueba-clasificacion-origen'),
    NULL, 'en_progreso', 'medio', 'media', 'P3', true,
    now() - interval '30 minutes', now() + interval '24 hours'
  ),
  (
    'Corrección cerrada de prueba', 'Descripción de prueba',
    tests.get_supabase_uid('clasif-user'),
    tests.get_supabase_uid('clasif-tech1'),
    (SELECT id FROM clasif_categorias WHERE nombre = 'prueba-clasificacion-origen'),
    NULL, 'cerrado', 'medio', 'media', 'P3', false,
    now() - interval '30 minutes', now() + interval '24 hours'
  ),
  (
    'Corrección crítica de prueba', 'Descripción de prueba',
    tests.get_supabase_uid('clasif-user'),
    tests.get_supabase_uid('clasif-tech1'),
    (SELECT id FROM clasif_categorias WHERE nombre = 'prueba-clasificacion-origen'),
    (SELECT id FROM public.servicios
      WHERE nombre = 'Servicio crítico prueba clasificación'),
    'en_progreso', 'medio', 'media', 'P3', true,
    now() - interval '30 minutes', now() + interval '24 hours'
  );

SELECT tests.authenticate_as('clasif-tech1');

SELECT lives_ok(
  format(
    $$ SELECT public.corregir_clasificacion(
      (SELECT id FROM public.tickets WHERE titulo = 'Corrección normal de prueba'),
      (SELECT id FROM clasif_categorias WHERE nombre = 'prueba-clasificacion-nueva'),
      'alto', 'media', 'La descripción indica afectación importante'
    ) $$),
  'El técnico asignado corrige la clasificación'
);

SELECT is(
  (SELECT c.nombre
     FROM public.tickets t
     JOIN public.categorias c ON c.id = t.categoria_id
    WHERE t.titulo = 'Corrección normal de prueba'),
  'prueba-clasificacion-nueva',
  'Se actualiza la categoría del ticket'
);

SELECT is(
  (SELECT impacto::text || '/' || urgencia::text
     FROM public.tickets
    WHERE titulo = 'Corrección normal de prueba'),
  'alto/media',
  'Se guardan impacto y urgencia corregidos'
);

SELECT is(
  (SELECT prioridad::text FROM public.tickets
    WHERE titulo = 'Corrección normal de prueba'),
  'P2',
  'Alto impacto y urgencia media producen prioridad P2'
);

SELECT is(
  (SELECT t.sla_vence_en FROM public.tickets t
    WHERE t.titulo = 'Corrección normal de prueba'),
  (SELECT t.created_at + interval '4 hours' FROM public.tickets t
    WHERE t.titulo = 'Corrección normal de prueba'),
  'El SLA se calcula desde la creación del ticket'
);

SELECT is(
  (SELECT count(*)::int
     FROM public.correcciones_clasificacion c
     JOIN public.tickets t ON t.id = c.ticket_id
    WHERE t.titulo = 'Corrección normal de prueba'
      AND c.tecnico_id = tests.get_supabase_uid('clasif-tech1')
      AND c.motivo = 'La descripción indica afectación importante'),
  1,
  'Se registra la corrección y su motivo'
);

SELECT throws_ok(
  $$ UPDATE public.tickets
       SET prioridad = 'P1'
     WHERE titulo = 'Corrección normal de prueba' $$,
  'P0001',
  'El tecnico solo puede cambiar estado, solucion o corregir la clasificacion autorizada',
  'El técnico no puede cambiar la clasificación directamente'
);

SELECT tests.authenticate_as('clasif-tech2');

SELECT throws_ok(
  format(
    $$ SELECT public.corregir_clasificacion(
      (SELECT id FROM public.tickets WHERE titulo = 'Corrección normal de prueba'),
      (SELECT id FROM clasif_categorias WHERE nombre = 'prueba-clasificacion-origen'),
      'bajo', 'baja', 'Prueba de técnico no asignado'
    ) $$),
  '42501',
  'El ticket no existe o no está asignado a este técnico',
  'Un técnico no asignado no puede corregir el ticket'
);

SELECT tests.authenticate_as('clasif-tech1');

SELECT throws_ok(
  format(
    $$ SELECT public.corregir_clasificacion(
      (SELECT id FROM public.tickets WHERE titulo = 'Corrección cerrada de prueba'),
      (SELECT id FROM clasif_categorias WHERE nombre = 'prueba-clasificacion-nueva'),
      'alto', 'alta', 'Prueba de ticket cerrado'
    ) $$),
  'P0001',
  'No se puede corregir la clasificación de un ticket resuelto o cerrado',
  'No se puede corregir un ticket cerrado'
);

SELECT lives_ok(
  format(
    $$ SELECT public.corregir_clasificacion(
      (SELECT id FROM public.tickets WHERE titulo = 'Corrección crítica de prueba'),
      (SELECT id FROM clasif_categorias WHERE nombre = 'prueba-clasificacion-nueva'),
      'bajo', 'baja', 'El servicio es crítico'
    ) $$),
  'El técnico puede corregir un ticket de servicio crítico'
);

SELECT is(
  (SELECT prioridad::text FROM public.tickets
    WHERE titulo = 'Corrección crítica de prueba'),
  'P2',
  'Un servicio crítico no queda por debajo de P2'
);

SELECT * FROM finish();
ROLLBACK;