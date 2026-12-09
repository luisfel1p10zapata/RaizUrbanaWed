-- =============================================================================
-- Rollback del script 020: Editar compras Registradas ajustando el inventario
-- Fecha: 2026-12-08
--
-- Restaura sp_actualizar_compra tal como quedó en el script 012: una compra
-- Registrada vuelve a aceptar únicamente la anulación (no se edita).
-- NO deshace los ajustes de stock ni los movimientos de insumo que ya se
-- hayan generado por ediciones hechas mientras el script 020 estuvo activo.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.sp_actualizar_compra(
    p_id_compra integer,
    p_id_proveedor integer DEFAULT NULL::integer,
    p_id_metodo_pago integer DEFAULT NULL::integer,
    p_fecha date DEFAULT NULL::date,
    p_foto text DEFAULT NULL::text,
    p_detalles jsonb DEFAULT NULL::jsonb,
    p_nuevo_estado_comp integer DEFAULT NULL::integer,
    p_id_empleado integer DEFAULT NULL::integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_estado_actual        integer;
    v_estado_actual_nombre text;
    v_nuevo_estado_nombre  text;
BEGIN
    SELECT c.id_estado_comp, LOWER(BTRIM(ec.nombre))
      INTO v_estado_actual, v_estado_actual_nombre
      FROM public.tb_compras c
      JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
     WHERE c.id_compra = p_id_compra
     FOR UPDATE OF c;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
    END IF;

    IF v_estado_actual_nombre = 'anulada' THEN
        RAISE EXCEPTION 'Una compra anulada no puede modificarse' USING ERRCODE = '22023';
    END IF;

    IF p_nuevo_estado_comp IS NOT NULL THEN
        SELECT LOWER(BTRIM(nombre))
          INTO v_nuevo_estado_nombre
          FROM public.tb_estado_comp
         WHERE id_estado_comp = p_nuevo_estado_comp
         LIMIT 1;

        IF v_nuevo_estado_nombre IS NULL OR v_nuevo_estado_nombre NOT IN ('registrada', 'anulada') THEN
            RAISE EXCEPTION 'Estado de compra inválido. Estados permitidos: Registrada y Anulada'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    IF v_estado_actual_nombre = 'registrada' THEN
        IF v_nuevo_estado_nombre IS DISTINCT FROM 'anulada'
           OR p_id_proveedor IS NOT NULL OR p_id_metodo_pago IS NOT NULL
           OR p_fecha IS NOT NULL OR p_detalles IS NOT NULL THEN
            RAISE EXCEPTION 'Compra registrada: solo se permite anularla sin editar sus datos' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF p_nuevo_estado_comp IS NOT NULL AND p_nuevo_estado_comp <> v_estado_actual THEN
        PERFORM public.sp_actualizar_estado_compra(
            p_id_compra, p_nuevo_estado_comp, p_id_empleado
        );
    END IF;

    RETURN true;
END;
$function$;

COMMIT;
