-- ============================================================================
-- Migración 005: Motivo obligatorio al cancelar una venta en sp_actualizar_estado_venta
--   - Reemplaza sp_actualizar_estado_venta agregando p_motivo_cancelacion TEXT DEFAULT NULL.
--   - Al pasar una venta a estado 'Cancelada', exige un motivo obligatorio de al menos
--     5 caracteres (y máximo 300) y lo guarda en tb_ventas.motivo_cancelacion.
--   - Mantiene compatibilidad con llamadas de 2 parámetros para estados no cancelados.
--   - NO modifica ventas canceladas existentes (ej. venta #14).
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.sp_actualizar_estado_venta(integer, integer);

CREATE OR REPLACE FUNCTION public.sp_actualizar_estado_venta(
    p_id_venta integer,
    p_id_estado_comp integer,
    p_motivo_cancelacion text DEFAULT NULL::text
)
RETURNS boolean
LANGUAGE plpgsql
AS $function$
DECLARE
    v_id_estado_actual INTEGER;
    v_estado_actual VARCHAR;
    v_estado_nuevo VARCHAR;
    v_motivo_limpio TEXT;
BEGIN
    SELECT v.id_estado_Comp, e.nombre INTO v_id_estado_actual, v_estado_actual
    FROM public.tb_ventas v
    JOIN public.tb_estado_Comp e ON e.id_estado_Comp = v.id_estado_Comp
    WHERE v.id_venta = p_id_venta
    FOR UPDATE OF v;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    SELECT nombre INTO v_estado_nuevo
    FROM public.tb_estado_Comp
    WHERE id_estado_Comp = p_id_estado_comp;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el estado %.', p_id_estado_comp USING ERRCODE = '23503';
    END IF;

    IF v_id_estado_actual = p_id_estado_comp THEN
        RETURN TRUE;
    END IF;

    IF LOWER(BTRIM(v_estado_actual)) IN ('completada', 'cancelada') THEN
        RAISE EXCEPTION 'No se puede cambiar el estado de una venta %.', v_estado_actual
            USING ERRCODE = '55000';
    END IF;

    IF LOWER(BTRIM(v_estado_nuevo)) = 'cancelada' THEN
        v_motivo_limpio := regexp_replace(BTRIM(COALESCE(p_motivo_cancelacion, '')), '\s+', ' ', 'g');
        IF LENGTH(v_motivo_limpio) < 5 THEN
            RAISE EXCEPTION 'Debes indicar un motivo de cancelación obligatorio (mínimo 5 caracteres).'
                USING ERRCODE = '22023';
        END IF;
        IF LENGTH(v_motivo_limpio) > 300 THEN
            RAISE EXCEPTION 'El motivo de cancelación no puede superar los 300 caracteres.'
                USING ERRCODE = '22023';
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.tb_devoluciones d
            JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
            WHERE dv.id_ventas = p_id_venta
        ) THEN
            RAISE EXCEPTION 'La venta tiene devoluciones asociadas y no se puede cancelar.'
                USING ERRCODE = '55000';
        END IF;

        PERFORM public.fn_reintegrar_stock_venta(p_id_venta);

        UPDATE public.tb_ventas
        SET id_estado_Comp = p_id_estado_comp,
            motivo_cancelacion = v_motivo_limpio
        WHERE id_venta = p_id_venta;

        RETURN TRUE;
    END IF;

    UPDATE public.tb_ventas
    SET id_estado_Comp = p_id_estado_comp
    WHERE id_venta = p_id_venta;

    RETURN TRUE;
END;
$function$;

COMMIT;
