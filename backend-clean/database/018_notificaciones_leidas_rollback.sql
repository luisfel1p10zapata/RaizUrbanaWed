-- Rollback del script 018: vuelve a las funciones de notificaciones anteriores.
DROP FUNCTION IF EXISTS public.sp_limpiar_notificaciones_leidas(integer);
DROP FUNCTION IF EXISTS public.sp_listar_notificaciones_usuario(integer, integer, integer, text);

CREATE OR REPLACE FUNCTION public.sp_listar_notificaciones_usuario(p_id_usuario integer, p_limite integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(id_notificacion integer, id_usuario integer, tipo character varying, mensaje character varying, leida boolean, fecha timestamp with time zone, total_no_leidas bigint)
 LANGUAGE sql
 STABLE
AS $function$
    WITH autorizadas AS (
        SELECT n.id_notificacion, n.id_usuario, n.tipo, n.mensaje, n.leida, n.fecha
        FROM public.tb_notificacion n
        WHERE n.id_usuario = p_id_usuario
          AND public.fn_usuario_puede_ver_notificacion(n.id_usuario, n.tipo, n.mensaje)
    ),
    conteo AS (
        SELECT COUNT(*)::BIGINT AS no_leidas FROM autorizadas WHERE leida = FALSE
    )
    SELECT a.id_notificacion, a.id_usuario, a.tipo, a.mensaje, a.leida, a.fecha,
           c.no_leidas AS total_no_leidas
    FROM autorizadas a
    CROSS JOIN conteo c
    ORDER BY a.fecha DESC, a.id_notificacion DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limite, 20), 100))
    OFFSET GREATEST(0, COALESCE(p_offset, 0));
$function$;

CREATE OR REPLACE FUNCTION public.sp_marcar_notificacion_leida(p_id_notificacion integer, p_id_usuario integer)
 RETURNS TABLE(id_notificacion integer, id_usuario integer, tipo character varying, mensaje character varying, leida boolean, fecha timestamp with time zone)
 LANGUAGE plpgsql
AS $function$
BEGIN
    RETURN QUERY
    UPDATE public.tb_notificacion AS n
    SET leida = TRUE
    WHERE n.id_notificacion = p_id_notificacion
      AND n.id_usuario = p_id_usuario
      AND public.fn_usuario_puede_ver_notificacion(n.id_usuario, n.tipo, n.mensaje)
    RETURNING n.id_notificacion, n.id_usuario, n.tipo, n.mensaje, n.leida, n.fecha;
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
    SET leida = TRUE
    WHERE n.id_usuario = p_id_usuario
      AND n.leida = FALSE
      AND public.fn_usuario_puede_ver_notificacion(n.id_usuario, n.tipo, n.mensaje);

    GET DIAGNOSTICS v_actualizadas = ROW_COUNT;
    RETURN COALESCE(v_actualizadas, 0);
END;
$function$;

DROP INDEX IF EXISTS public.ix_notificacion_usuario_leida;
ALTER TABLE public.tb_notificacion DROP COLUMN IF EXISTS fecha_lectura;
