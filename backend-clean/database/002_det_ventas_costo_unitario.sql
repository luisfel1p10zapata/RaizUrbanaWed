-- ============================================================================
-- Migración 002: Costo unitario congelado en tb_det_ventas
--   - Agrega columna nullable costo_unitario NUMERIC(12,2) a public.tb_det_ventas.
--   - Rellena las ventas existentes con el costo real vigente:
--       * Fabricados (con ficha técnica o categoría Accesorios): costo real de insumos
--         en tb_costo_orden_insumo / unidades producidas en tb_detalle_produccion.
--       * Reventa: promedio ponderado de tb_det_compras en compras estado 'Registrada'.
--       * Variantes sin costo registrado permanecen en NULL (nunca se inventan costos).
--   - Actualiza fn_cargar_detalles_venta para congelar costo_unitario en toda venta nueva.
-- ============================================================================

BEGIN;

-- 1. Agregar columna nullable costo_unitario
ALTER TABLE public.tb_det_ventas
ADD COLUMN IF NOT EXISTS costo_unitario NUMERIC(12,2) NULL;

-- 2. Rellenar ventas existentes con costo real (NULL donde no hay costo registrado)
WITH costos_compra AS (
    SELECT
        dc.id_producto_vari,
        ROUND((SUM(dc.cantidad * dc.precio_unitario) / NULLIF(SUM(dc.cantidad), 0))::numeric, 2) AS costo_u
    FROM public.tb_det_compras dc
    JOIN public.tb_compras c ON c.id_compra = dc.id_compra
    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
    WHERE dc.id_producto_vari IS NOT NULL
      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'registrada'
      AND dc.cantidad > 0
    GROUP BY dc.id_producto_vari
),
costo_por_orden AS (
    SELECT
        id_orden_produccion,
        SUM((COALESCE(cantidad_base, 0) + COALESCE(cantidad_reemplazo, 0)) * COALESCE(precio_unitario, 0))::numeric AS costo_orden
    FROM public.tb_costo_orden_insumo
    GROUP BY id_orden_produccion
),
uds_por_orden AS (
    SELECT
        id_orden_produccion,
        SUM(cantidad)::numeric AS uds_orden
    FROM public.tb_detalle_produccion
    GROUP BY id_orden_produccion
),
costos_produccion AS (
    SELECT
        dp.id_producto_vari,
        ROUND((SUM(dp.cantidad * (co.costo_orden / NULLIF(uo.uds_orden, 0))) / NULLIF(SUM(dp.cantidad), 0))::numeric, 2) AS costo_u
    FROM public.tb_detalle_produccion dp
    JOIN costo_por_orden co ON co.id_orden_produccion = dp.id_orden_produccion
    JOIN uds_por_orden uo ON uo.id_orden_produccion = dp.id_orden_produccion
    WHERE uo.uds_orden > 0
    GROUP BY dp.id_producto_vari
),
costo_por_variante AS (
    SELECT
        pv.id_producto_vari,
        CASE
            WHEN EXISTS (SELECT 1 FROM public.tb_detalle_ficha df WHERE df.id_producto_vari = pv.id_producto_vari)
                 OR LOWER(BTRIM(COALESCE(cat.nombre, ''))) LIKE '%accesorio%'
            THEN cp.costo_u
            ELSE cc.costo_u
        END AS costo_real
    FROM public.tb_producto_variante pv
    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
    LEFT JOIN public.tb_categorias cat ON cat.id_categoria = p.id_categoria
    LEFT JOIN costos_compra cc ON cc.id_producto_vari = pv.id_producto_vari
    LEFT JOIN costos_produccion cp ON cp.id_producto_vari = pv.id_producto_vari
)
UPDATE public.tb_det_ventas dv
SET costo_unitario = cv.costo_real
FROM costo_por_variante cv
WHERE dv.id_producto_vari = cv.id_producto_vari
  AND dv.costo_unitario IS NULL
  AND cv.costo_real IS NOT NULL;

-- 3. Función auxiliar de solo lectura para obtener el costo unitario vigente de una variante
CREATE OR REPLACE FUNCTION public.fn_obtener_costo_unitario_variante(p_id_producto_vari integer)
RETURNS numeric(12,2)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
    v_es_fabricado BOOLEAN := FALSE;
    v_costo NUMERIC(12,2);
BEGIN
    SELECT (
        EXISTS (SELECT 1 FROM public.tb_detalle_ficha df WHERE df.id_producto_vari = pv.id_producto_vari)
        OR LOWER(BTRIM(COALESCE(cat.nombre, ''))) LIKE '%accesorio%'
    )
    INTO v_es_fabricado
    FROM public.tb_producto_variante pv
    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
    LEFT JOIN public.tb_categorias cat ON cat.id_categoria = p.id_categoria
    WHERE pv.id_producto_vari = p_id_producto_vari;

    IF v_es_fabricado THEN
        WITH costo_por_orden AS (
            SELECT
                id_orden_produccion,
                SUM((COALESCE(cantidad_base, 0) + COALESCE(cantidad_reemplazo, 0)) * COALESCE(precio_unitario, 0))::numeric AS costo_orden
            FROM public.tb_costo_orden_insumo
            GROUP BY id_orden_produccion
        ),
        uds_por_orden AS (
            SELECT
                id_orden_produccion,
                SUM(cantidad)::numeric AS uds_orden
            FROM public.tb_detalle_produccion
            GROUP BY id_orden_produccion
        )
        SELECT ROUND((SUM(dp.cantidad * (co.costo_orden / NULLIF(uo.uds_orden, 0))) / NULLIF(SUM(dp.cantidad), 0))::numeric, 2)
        INTO v_costo
        FROM public.tb_detalle_produccion dp
        JOIN costo_por_orden co ON co.id_orden_produccion = dp.id_orden_produccion
        JOIN uds_por_orden uo ON uo.id_orden_produccion = dp.id_orden_produccion
        WHERE dp.id_producto_vari = p_id_producto_vari
          AND uo.uds_orden > 0;
    ELSE
        SELECT ROUND((SUM(dc.cantidad * dc.precio_unitario) / NULLIF(SUM(dc.cantidad), 0))::numeric, 2)
        INTO v_costo
        FROM public.tb_det_compras dc
        JOIN public.tb_compras c ON c.id_compra = dc.id_compra
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
        WHERE dc.id_producto_vari = p_id_producto_vari
          AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'registrada'
          AND dc.cantidad > 0;
    END IF;

    RETURN v_costo;
END;
$function$;

-- 4. Actualizar fn_cargar_detalles_venta para congelar costo_unitario al registrar toda venta nueva
CREATE OR REPLACE FUNCTION public.fn_cargar_detalles_venta(p_id_venta integer, p_detalles jsonb)
RETURNS numeric
LANGUAGE plpgsql
AS $function$
DECLARE
    v_elem JSONB;
    v_item RECORD;
    v_precio NUMERIC(10,2);
    v_costo NUMERIC(12,2);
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
            RAISE EXCEPTION 'La variante % no existe.', v_item.id_vari
                USING ERRCODE = '23503';
        END IF;

        IF NOT v_activa THEN
            RAISE EXCEPTION 'El producto "%" (variante %) no está disponible.', v_nombre, v_item.id_vari
                USING ERRCODE = '55000';
        END IF;

        IF v_stock < v_item.cant THEN
            RAISE EXCEPTION 'Stock insuficiente para "%" (variante %). Disponible: %, solicitado: %.',
                v_nombre, v_item.id_vari, v_stock, v_item.cant
                USING ERRCODE = '23514';
        END IF;

        v_costo := public.fn_obtener_costo_unitario_variante(v_item.id_vari);

        INSERT INTO public.tb_det_ventas (id_ventas, id_producto_vari, cantidad, precio_unitario, costo_unitario)
        VALUES (p_id_venta, v_item.id_vari, v_item.cant, v_precio, v_costo);

        UPDATE public.tb_producto_variante
           SET stock = stock - v_item.cant
         WHERE id_producto_vari = v_item.id_vari;

        v_total := v_total + (v_precio * v_item.cant);
    END LOOP;

    RETURN v_total;
END;
$function$;

COMMIT;
