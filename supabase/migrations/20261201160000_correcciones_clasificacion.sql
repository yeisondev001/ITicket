CREATE TABLE public.correcciones_clasificacion (
	id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
	ticket_id bigint NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
	tecnico_id uuid NOT NULL REFERENCES public.perfiles(id),
	categoria_anterior_id smallint REFERENCES public.categorias(id),
	categoria_nueva_id smallint NOT NULL REFERENCES public.categorias(id),
	impacto_anterior public.nivel_impacto,
	impacto_nuevo public.nivel_impacto NOT NULL,
	urgencia_anterior public.nivel_urgencia,
	urgencia_nueva public.nivel_urgencia NOT NULL,
	prioridad_anterior public.prioridad,
	prioridad_nueva public.prioridad NOT NULL,
	sla_anterior timestamptz,
	sla_nuevo timestamptz NOT NULL,
	motivo text NOT NULL CHECK (char_length(trim(motivo)) BETWEEN 3 AND 1000),
	created_at timestamptz NOT NULL DEFAULT now(),
	transaccion_id bigint NOT NULL
);

ALTER TABLE public.correcciones_clasificacion ENABLE ROW LEVEL SECURITY;

CREATE POLICY correcciones_clasificacion_select
  ON public.correcciones_clasificacion
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.tickets t
      WHERE t.id = correcciones_clasificacion.ticket_id
    )
 );

REVOKE ALL ON public.correcciones_clasificacion FROM anon, authenticated;
GRANT SELECT ON public.correcciones_clasificacion TO authenticated;

CREATE OR REPLACE FUNCTION public.corregir_clasificacion(
	p_ticket_id bigint,
	p_categoria_id smallint,
	p_impacto public.nivel_impacto,
	p_urgencia public.nivel_urgencia,
	p_motivo text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
	v_usuario_id uuid := (SELECT auth.uid());
	v_ticket public.tickets%ROWTYPE;
	v_prioridad public.prioridad;
	v_sla_nuevo timestamptz;
	v_servicio_critico boolean := false;
BEGIN
	IF (SELECT auth.uid()) IS NULL
		OR (SELECT public.rol_actual()) IS DISTINCT FROM 'tecnico'::public.rol_usuario THEN
		RAISE EXCEPTION 'Solo un técnico autenticado puede corregir la clasificación'
		USING ERRCODE = '42501';
	END IF;

	IF p_motivo IS NULL
		OR char_length(trim(p_motivo)) NOT BETWEEN 3 AND 1000 THEN
		RAISE EXCEPTION 'El motivo de la corrección debe tener entre 3 y 1000 caracteres';
	END IF;

	IF p_categoria_id IS NULL OR p_impacto IS NULL OR p_urgencia IS NULL THEN
    RAISE EXCEPTION 'Categoría, impacto y urgencia son obligatorios';
	END IF;

	SELECT *
	INTO v_ticket
	FROM public.tickets
	WHERE id = p_ticket_id
	FOR UPDATE;

	IF NOT FOUND
		OR v_ticket.asignado_a IS DISTINCT FROM (SELECT auth.uid()) THEN
		RAISE EXCEPTION 'El ticket no existe o no está asignado a este técnico'
		USING ERRCODE = '42501';
	END IF;

	IF v_ticket.estado IN (
		'resuelto'::public.estado_ticket,
		'cerrado'::public.estado_ticket
	) THEN
		RAISE EXCEPTION 'No se puede corregir la clasificación de un ticket resuelto o cerrado';
	END IF;

	SELECT EXISTS (
	SELECT 1
	FROM public.servicios s
	WHERE s.id = v_ticket.servicio_id
	AND s.es_critico
	)
	INTO v_servicio_critico;

  v_prioridad := CASE
    WHEN p_impacto = 'alto' AND p_urgencia = 'alta' THEN 'P1'::public.prioridad
    WHEN p_impacto = 'alto' AND p_urgencia = 'media' THEN 'P2'::public.prioridad
    WHEN p_impacto = 'alto' AND p_urgencia = 'baja' THEN 'P3'::public.prioridad
    WHEN p_impacto = 'medio' AND p_urgencia = 'alta' THEN 'P2'::public.prioridad
    WHEN p_impacto = 'medio' AND p_urgencia = 'media' THEN 'P3'::public.prioridad
    WHEN p_impacto = 'medio' AND p_urgencia = 'baja' THEN 'P4'::public.prioridad
    WHEN p_impacto = 'bajo' AND p_urgencia = 'alta' THEN 'P3'::public.prioridad
    ELSE 'P4'::public.prioridad
  END;

  IF v_servicio_critico AND v_prioridad IN ('P3', 'P4') THEN
    v_prioridad := 'P2'::public.prioridad;
  END IF;

  v_sla_nuevo := v_ticket.created_at + CASE v_prioridad
    WHEN 'P1' THEN interval '1 hour'
    WHEN 'P2' THEN interval '4 hours'
    WHEN 'P3' THEN interval '24 hours'
    WHEN 'P4' THEN interval '72 hours'
  END;

INSERT INTO public.correcciones_clasificacion (
		ticket_id, tecnico_id, transaccion_id,
		categoria_anterior_id, categoria_nueva_id,
		impacto_anterior, impacto_nuevo,
		urgencia_anterior, urgencia_nueva,
		prioridad_anterior, prioridad_nueva,
		sla_anterior, sla_nuevo, motivo
	) VALUES (
		p_ticket_id, v_usuario_id, txid_current(),
		v_ticket.categoria_id, p_categoria_id,
		v_ticket.impacto, p_impacto,
		v_ticket.urgencia, p_urgencia,
		v_ticket.prioridad, v_prioridad,
		v_ticket.sla_vence_en, v_sla_nuevo, trim(p_motivo)
	);

	UPDATE public.tickets
		SET categoria_id = p_categoria_id,
		   impacto = p_impacto,
		   urgencia = p_urgencia,
		   prioridad = v_prioridad,
		   sla_vence_en = v_sla_nuevo,
		   requiere_revision = false
	WHERE id = p_ticket_id;
	INSERT INTO public.comentarios (ticket_id, autor_id, contenido)
	VALUES (
	  p_ticket_id,
	  v_usuario_id,
	  format(
		'Clasificación corregida. Categoría: %s → %s; impacto: %s → %s; urgencia: %s → %s; prioridad: %s → %s. Motivo: %s',
		coalesce(
		  (SELECT c.nombre FROM public.categorias c WHERE c.id = v_ticket.categoria_id),
		  'Sin categoría'
		),
		(SELECT c.nombre FROM public.categorias c WHERE c.id = p_categoria_id),
		coalesce(v_ticket.impacto::text, 'Sin dato'),
		p_impacto::text,
		coalesce(v_ticket.urgencia::text, 'Sin dato'),
		p_urgencia::text,
		coalesce(v_ticket.prioridad::text, 'Sin dato'),
		v_prioridad::text,
		trim(p_motivo)
	  )
	);

END;
$function$;

REVOKE ALL ON FUNCTION public.corregir_clasificacion(
  bigint, smallint, public.nivel_impacto, public.nivel_urgencia, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.corregir_clasificacion(
  bigint, smallint, public.nivel_impacto, public.nivel_urgencia, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.proteger_columnas_ticket()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_rol public.rol_usuario := public.rol_actual();
  v_permitidas text[] := ARRAY[
    'estado', 'solucion', 'resuelto_en', 'cerrado_en', 'updated_at'
  ];
  v_clasificacion_autorizada boolean := false;
BEGIN
  IF v_rol = 'usuario'
     AND (to_jsonb(NEW) - ARRAY['titulo', 'descripcion', 'updated_at'])
         IS DISTINCT FROM
         (to_jsonb(OLD) - ARRAY['titulo', 'descripcion', 'updated_at']) THEN
    RAISE EXCEPTION 'El usuario solo puede editar titulo y descripcion';
  END IF;

  IF v_rol = 'tecnico' THEN
    IF OLD.asignado_a IS NULL AND NEW.asignado_a = (SELECT auth.uid()) THEN
      v_permitidas := v_permitidas || ARRAY['asignado_a', 'asignado_en'];
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.correcciones_clasificacion c
      WHERE c.transaccion_id = txid_current()
        AND c.ticket_id = OLD.id
        AND c.tecnico_id = (SELECT auth.uid())
        AND c.categoria_anterior_id IS NOT DISTINCT FROM OLD.categoria_id
        AND c.categoria_nueva_id IS NOT DISTINCT FROM NEW.categoria_id
        AND c.impacto_anterior IS NOT DISTINCT FROM OLD.impacto
        AND c.impacto_nuevo IS NOT DISTINCT FROM NEW.impacto
        AND c.urgencia_anterior IS NOT DISTINCT FROM OLD.urgencia
        AND c.urgencia_nueva IS NOT DISTINCT FROM NEW.urgencia
        AND c.prioridad_anterior IS NOT DISTINCT FROM OLD.prioridad
        AND c.prioridad_nueva IS NOT DISTINCT FROM NEW.prioridad
        AND c.sla_anterior IS NOT DISTINCT FROM OLD.sla_vence_en
        AND c.sla_nuevo IS NOT DISTINCT FROM NEW.sla_vence_en
    )
    INTO v_clasificacion_autorizada;

    IF v_clasificacion_autorizada THEN
      v_permitidas := v_permitidas || ARRAY[
        'categoria_id', 'impacto', 'urgencia',
        'prioridad', 'sla_vence_en', 'requiere_revision'
      ];
    END IF;

    IF (to_jsonb(NEW) - v_permitidas)
       IS DISTINCT FROM
       (to_jsonb(OLD) - v_permitidas) THEN
      RAISE EXCEPTION 'El tecnico solo puede cambiar estado, solucion o corregir la clasificacion autorizada';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.proteger_columnas_ticket()
FROM anon, authenticated, service_role;