-- =====================================================================
-- Script 018: Historial de notificaciones leídas con limpieza mensual
-- ---------------------------------------------------------------------
-- 1. Agrega tb_notificacion.fecha_lectura (cuándo se marcó como leída).
-- 2. sp_marcar_notificacion_leida / sp_marcar_todas_notificaciones_leidas
--    guardan la fecha de lectura.
-- 3. sp_listar_notificaciones_usuario recibe un filtro p_estado
--    ('todas', 'no_leidas', 'leidas') y devuelve también total_leidas.
-- 4. sp_limpiar_notificaciones_leidas borra las notificaciones leídas en
--    meses anteriores al mes actual (hora de Colombia). El backend la
--    llama antes de listar, así que cada mes se vacía el historial de
--    leídas sin depender de un cron.
-- Rollback: 018_notificaciones_leidas_rollback.sql
-- =====================================================================

-- 1. Columna fecha_lectura
ALTER TABLE public.tb_notificacion
    ADD COLUMN IF NOT EXISTS fecha_lectura TIMESTAMPTZ NULL;

-- Las leídas que ya existían quedan con la fecha de hoy para que no se
-- borren de inmediato: se limpiarán al iniciar el próximo mes.
UPDATE public.tb_notificacion
   SET fecha_lectura = now()
 WHERE leida = TRUE
   AND fecha_lectura IS NULL;

CREATE INDEX IF NOT EXISTS ix_notificacion_usuario_leida
    ON public.tb_notificacion (id_usuario, leida, fecha DESC);

-- 2. Marcar como leída guardando la fecha de lectura
CREATE OR REPLACE FUNCTION public.sp_marcar_notificacion_leida(p_id_notificacion integer, p_id_usuario integer)
 RETURNS TABLE(id_notificacion integer, id_usuario integer, tipo character varying, mensaje character varying, leida boolean, fecha timestamp with time zone)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    UPDATE public.tb_notificacion AS n
    SET leida = TRUE,
        fecha_lectura = COALESCE(n.fecha_lectura, now())
    WHERE n.id_notificacion = p_id_notificacion
      AND n.id_usuario = p_id_usuario
      AND public.fn_usuario_puede_ver_notificacion(n.id_usuario, n.tipo, n.mensaje)
    RETURNING
        n.id_notificacion,
        n.id_usuario,
        n.tipo,
        n.mensaje,
        n.leida,
        n.fecha;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sp_marcar_todas_notificaciones_leidas(p_id_usuario integer)
 RETURNS integer
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_actualizadas INT := 0;
BEGIN
    UPDATE public.tb_notificacion AS n
    SET leida = TRUE,
        fecha_lectura = now()
    WHERE n.id_usuario = p_id_usuario
      AND n.leida = FALSE
      AND public.fn_usuario_puede_ver_notificacion(n.id_usuario, n.tipo, n.mensaje);

    GET DIAGNOSTICS v_actualizadas = ROW_COUNT;
    RETURN COALESCE(v_actualizadas, 0);
END;
$function$;

-- 3. Listado con filtro por estado de lectura
DROP FUNCTION IF EXISTS public.sp_listar_notificaciones_usuario(integer, integer, integer);

CREATE OR REPLACE FUNCTION public.sp_listar_notificaciones_usuario(
    p_id_usuario integer,
    p_limite integer DEFAULT 20,
    p_offset integer DEFAULT 0,
    p_estado text DEFAULT 'todas'
)
 RETURNS TABLE(
    id_notificacion integer,
    id_usuario integer,
    tipo character varying,
    mensaje character varying,
    leida boolean,
    fecha timestamp with time zone,
    fecha_lectura timestamp with time zone,
    total_no_leidas bigint,
    total_leidas bigint
 )
 LANGUAGE sql
 STABLE
AS $function$
    WITH autorizadas AS (
        SELECT
            n.id_notificacion,
            n.id_usuario,
            n.tipo,
            n.mensaje,
            n.leida,
            n.fecha,
            n.fecha_lectura
        FROM public.tb_notificacion n
        WHERE n.id_usuario = p_id_usuario
          AND public.fn_usuario_puede_ver_notificacion(n.id_usuario, n.tipo, n.mensaje)
    ),
    conteo AS (
        SELECT
            COUNT(*) FILTER (WHERE leida = FALSE)::BIGINT AS no_leidas,
            COUNT(*) FILTER (WHERE leida = TRUE)::BIGINT  AS leidas
        FROM autorizadas
    )
    SELECT
        a.id_notificacion,
        a.id_usuario,
        a.tipo,
        a.mensaje,
        a.leida,
        a.fecha,
        a.fecha_lectura,
        c.no_leidas AS total_no_leidas,
        c.leidas    AS total_leidas
    FROM autorizadas a
    CROSS JOIN conteo c
    WHERE CASE LOWER(BTRIM(COALESCE(p_estado, 'todas')))
              WHEN 'no_leidas' THEN a.leida = FALSE
              WHEN 'leidas'    THEN a.leida = TRUE
              ELSE TRUE
          END
    ORDER BY
        CASE WHEN LOWER(BTRIM(COALESCE(p_estado, 'todas'))) = 'leidas'
             THEN COALESCE(a.fecha_lectura, a.fecha) END DESC NULLS LAST,
        a.fecha DESC,
        a.id_notificacion DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limite, 20), 100))
    OFFSET GREATEST(0, COALESCE(p_offset, 0));
$function$;

-- 4. Limpieza mensual de notificaciones leídas
--    Borra las leídas antes del primer día del mes actual (hora Colombia).
--    p_id_usuario NULL = todos los usuarios.
CREATE OR REPLACE FUNCTION public.sp_limpiar_notificaciones_leidas(p_id_usuario integer DEFAULT NULL)
 RETURNS integer
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_inicio_mes  TIMESTAMPTZ := date_trunc('month', timezone('America/Bogota', now())) AT TIME ZONE 'America/Bogota';
    v_eliminadas  INT := 0;
BEGIN
    DELETE FROM public.tb_notificacion n
     WHERE n.leida = TRUE
       AND COALESCE(n.fecha_lectura, n.fecha) < v_inicio_mes
       AND (p_id_usuario IS NULL OR n.id_usuario = p_id_usuario);

    GET DIAGNOSTICS v_eliminadas = ROW_COUNT;
    RETURN COALESCE(v_eliminadas, 0);
END;
$function$;
