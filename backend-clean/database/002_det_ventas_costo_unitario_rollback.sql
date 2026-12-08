-- ============================================================================
-- Rollback 002: Restaura fn_cargar_detalles_venta original y elimina costo_unitario
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_cargar_detalles_venta(p_id_venta integer, p_detalles jsonb)
RETURNS numeric
LANGUAGE plpgsql
AS $function$
DECLARE
    v_elem JSONB;
    v_item RECORD;
    v_precio NUMERIC(10,2);
    v_stock INTEGER;
    v_activa BOOLEAN;
    v_nombre VARCHAR;
    v_total NUMERIC(12,2) := 0;
BEGIN
    IF p_detalles IS NULL
       OR jsonb_typeof(p_detalles) <> 'array'
       OR jsonb_array_length(p_detalles) = 0 THEN
        RAISE EXCEPTION 'Debe incluir al menos un producto en la venta.'
            USING ERRCODE = '22023';
    END IF;

    FOR v_elem IN SELECT value FROM jsonb_array_elements(p_detalles)
    LOOP
        IF jsonb_typeof(v_elem) <> 'object'
           OR NOT (v_elem ? 'id_producto_vari')
           OR NOT (v_elem ? 'cantidad') THEN
            RAISE EXCEPTION 'Cada detalle debe contener id_producto_vari y cantidad.'
                USING ERRCODE = '22023';
        END IF;

        BEGIN
            PERFORM (v_elem->>'id_producto_vari')::INTEGER, (v_elem->>'cantidad')::INTEGER;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION 'El ID de variante y la cantidad deben ser enteros.'
                USING ERRCODE = '22023';
        END;

        IF (v_elem->>'cantidad')::INTEGER <= 0 THEN
            RAISE EXCEPTION 'La cantidad de cada producto debe ser mayor que cero.'
                USING ERRCODE = '22023';
        END IF;
    END LOOP;

    FOR v_item IN
        SELECT (e.val->>'id_producto_vari')::INTEGER AS id_vari,
               SUM((e.val->>'cantidad')::INTEGER)::INTEGER AS cant
        FROM jsonb_array_elements(p_detalles) AS e(val)
        GROUP BY 1
        ORDER BY 1
    LOOP
        SELECT pv.precio, pv.stock, (pv.estado AND p.estado), p.nombre
          INTO v_precio, v_stock, v_activa, v_nombre
          FROM public.tb_producto_variante pv
          JOIN public.tb_productos p ON p.id_producto = pv.id_producto
         WHERE pv.id_producto_vari = v_item.id_vari
         FOR UPDATE OF pv;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'La variante % no existe.', v_item.id_vari USING ERRCODE = '23503';
        END IF;
        IF NOT v_activa THEN
            RAISE EXCEPTION 'El producto "%" (variante %) no está disponible.', v_nombre, v_item.id_vari USING ERRCODE = '55000';
        END IF;
        IF v_stock < v_item.cant THEN
            RAISE EXCEPTION 'Stock insuficiente para "%" (variante %). Disponible: %, solicitado: %.',
                v_nombre, v_item.id_vari, v_stock, v_item.cant USING ERRCODE = '23514';
        END IF;

        INSERT INTO public.tb_det_ventas (id_ventas, id_producto_vari, cantidad, precio_unitario)
        VALUES (p_id_venta, v_item.id_vari, v_item.cant, v_precio);

        UPDATE public.tb_producto_variante
           SET stock = stock - v_item.cant
         WHERE id_producto_vari = v_item.id_vari;

        v_total := v_total + (v_precio * v_item.cant);
    END LOOP;

    RETURN v_total;
END;
$function$;

DROP FUNCTION IF EXISTS public.fn_obtener_costo_unitario_variante(integer);

ALTER TABLE public.tb_det_ventas
DROP COLUMN IF EXISTS costo_unitario;

COMMIT;
