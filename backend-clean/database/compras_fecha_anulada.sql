-- ============================================================================
-- Raíz Urbana — Actualización segura del módulo de Compras en Supabase
-- Alcance exclusivo:
--   1. Soporte de fechas anteriores/actuales en zona horaria America/Bogota
--      y bloqueo de fechas futuras en sp_registrar_compra y sp_actualizar_compra.
--   2. Incorporación del estado "Anulada" en tb_estado_comp (diferenciado de
--      "Cancelada"), soporte en sp_actualizar_estado_compra y sp_actualizar_compra,
--      nuevo procedimiento sp_anular_compra y exclusión de "Anulada" en
--      sp_metricas_compras.
--
-- Seguro e idempotente: no elimina tablas ni altera registros existentes.
-- Ejecutar manualmente en el SQL Editor de Supabase.
-- ============================================================================

-- 1. Incorporar el estado "Anulada" en tb_estado_comp si todavía no existe
DO $$
DECLARE
    v_next_id integer;
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.tb_estado_comp
        WHERE LOWER(BTRIM(nombre)) = 'anulada'
    ) THEN
        SELECT COALESCE(MAX(id_estado_comp), 0) + 1
        INTO v_next_id
        FROM public.tb_estado_comp;

        INSERT INTO public.tb_estado_comp (id_estado_comp, nombre)
        VALUES (v_next_id, 'Anulada');
    END IF;
END $$;

-- 2. Actualizar sp_registrar_compra:
--    - Usa la fecha actual de Colombia (America/Bogota) como valor por defecto.
--    - Permite fechas pasadas y la fecha actual.
--    - Bloquea fechas futuras.
--    - Conserva intacta toda la lógica existente de detalles e inventario.
CREATE OR REPLACE FUNCTION public.sp_registrar_compra(
    p_id_proveedor integer,
    p_id_metodo_pago integer,
    p_detalles jsonb,
    p_id_estado_comp integer DEFAULT 1,
    p_fecha date DEFAULT (timezone('America/Bogota', now()))::date,
    p_foto text DEFAULT NULL::text,
    p_id_usuario integer DEFAULT NULL::integer
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_id integer;
    v_d jsonb;
    v_tipo text;
    v_item integer;
    v_cantidad integer;
    v_precio numeric(10,2);
    v_total numeric := 0;
    v_stock integer;
    v_max integer;
    v_new integer;
    v_hoy_colombia date;
BEGIN
    IF p_fecha IS NULL OR p_detalles IS NULL OR jsonb_typeof(p_detalles) <> 'array' OR jsonb_array_length(p_detalles) = 0 THEN
        RAISE EXCEPTION 'Fecha y detalles obligatorios' USING ERRCODE = '22023';
    END IF;

    v_hoy_colombia := (timezone('America/Bogota', now()))::date;
    IF p_fecha > v_hoy_colombia THEN
        RAISE EXCEPTION 'No se permiten fechas futuras para registrar una compra' USING ERRCODE = '22023';
    END IF;

    IF p_id_estado_comp NOT IN (1, 2, 3, 4) OR p_id_estado_comp IS NULL THEN
        RAISE EXCEPTION 'Estado inicial inválido' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.tb_proveedores WHERE id_proveedor = p_id_proveedor AND estado = 'Activo') THEN
        RAISE EXCEPTION 'Proveedor no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.tb_metodo_pago WHERE id_metodo_pago = p_id_metodo_pago AND estado = 'Activo') THEN
        RAISE EXCEPTION 'Método de pago no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    IF p_id_usuario IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tb_usuario WHERE id_usuario = p_id_usuario AND estado = 'Activo') THEN
        RAISE EXCEPTION 'Usuario no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    -- Validar TODOS los detalles antes de escribir; no se admite mezcla inconsistente de claves.
    FOR v_d IN SELECT value FROM jsonb_array_elements(p_detalles) LOOP
        IF jsonb_typeof(v_d) <> 'object' THEN
            RAISE EXCEPTION 'Detalle debe ser objeto JSON' USING ERRCODE = '22023';
        END IF;

        v_tipo := initcap(lower(btrim(v_d->>'tipo_compra')));
        IF v_tipo NOT IN ('Insumo', 'Producto') OR v_tipo IS NULL THEN
            RAISE EXCEPTION 'tipo_compra debe ser Insumo o Producto' USING ERRCODE = '22023';
        END IF;

        BEGIN
            v_item := CASE WHEN v_tipo = 'Insumo' THEN (v_d->>'id_insumo')::integer ELSE (v_d->>'id_producto_vari')::integer END;
            v_cantidad := (v_d->>'cantidad')::integer;
            v_precio := (v_d->>'precio_unitario')::numeric(10,2);
        EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
            RAISE EXCEPTION 'ID, cantidad o precio inválido' USING ERRCODE = '22023';
        END;

        IF v_item IS NULL OR v_item <= 0 OR v_cantidad IS NULL OR v_cantidad <= 0 OR v_precio IS NULL OR v_precio <= 0 THEN
            RAISE EXCEPTION 'ID, cantidad y precio deben ser mayores que cero' USING ERRCODE = '22023';
        END IF;

        IF (v_tipo = 'Insumo' AND (v_d ? 'id_producto_vari') AND nullif(v_d->>'id_producto_vari', '') IS NOT NULL)
           OR (v_tipo = 'Producto' AND (v_d ? 'id_insumo') AND nullif(v_d->>'id_insumo', '') IS NOT NULL) THEN
            RAISE EXCEPTION 'Detalle contiene claves de ambos tipos' USING ERRCODE = '22023';
        END IF;

        IF v_tipo = 'Insumo' THEN
            IF NOT EXISTS (SELECT 1 FROM public.tb_insumos WHERE id_insumo = v_item AND estado = 'Activo') THEN
                RAISE EXCEPTION 'Insumo % no existe o está inactivo', v_item USING ERRCODE = 'P0002';
            END IF;
        ELSE
            IF NOT EXISTS (
                SELECT 1
                FROM public.tb_producto_variante v
                JOIN public.tb_productos p ON p.id_producto = v.id_producto
                WHERE v.id_producto_vari = v_item AND v.estado AND p.estado
            ) THEN
                RAISE EXCEPTION 'Variante % no existe o está inactiva', v_item USING ERRCODE = 'P0002';
            END IF;
        END IF;

        v_total := v_total + v_cantidad * v_precio;
        IF v_total > 99999999.99 THEN
            RAISE EXCEPTION 'Total excede DECIMAL(10,2)' USING ERRCODE = '22003';
        END IF;
    END LOOP;

    INSERT INTO public.tb_compras(fecha, id_estado_comp, id_metodo_pago, id_proveedor, total)
    VALUES (p_fecha, p_id_estado_comp, p_id_metodo_pago, p_id_proveedor, v_total)
    RETURNING id_compra INTO v_id;

    FOR v_d IN SELECT value FROM jsonb_array_elements(p_detalles) LOOP
        v_tipo := initcap(lower(btrim(v_d->>'tipo_compra')));
        v_cantidad := (v_d->>'cantidad')::integer;
        v_precio := (v_d->>'precio_unitario')::numeric(10,2);
        v_item := CASE WHEN v_tipo = 'Insumo' THEN (v_d->>'id_insumo')::integer ELSE (v_d->>'id_producto_vari')::integer END;

        INSERT INTO public.tb_det_compras(id_compra, tipo_compra, id_insumo, id_producto_vari, cantidad, precio_unitario)
        VALUES (
            v_id,
            v_tipo,
            CASE WHEN v_tipo = 'Insumo' THEN v_item END,
            CASE WHEN v_tipo = 'Producto' THEN v_item END,
            v_cantidad,
            v_precio
        );
    END LOOP;

    -- Se bloquean filas por ID ordenado para reducir interbloqueos entre compras concurrentes.
    IF p_id_estado_comp = 4 THEN
        FOR v_item, v_cantidad IN
            SELECT id_insumo, sum(cantidad)::integer
            FROM public.tb_det_compras
            WHERE id_compra = v_id AND tipo_compra = 'Insumo'
            GROUP BY id_insumo
            ORDER BY id_insumo
        LOOP
            SELECT stock, stock_maximo INTO v_stock, v_max
            FROM public.tb_insumos
            WHERE id_insumo = v_item
            FOR UPDATE;

            v_new := v_stock + v_cantidad;
            IF v_new < 0 OR (v_max IS NOT NULL AND v_new > v_max) THEN
                RAISE EXCEPTION 'Stock máximo excedido para insumo %', v_item USING ERRCODE = '22023';
            END IF;

            UPDATE public.tb_insumos SET stock = v_new WHERE id_insumo = v_item;
            INSERT INTO public.tb_movimiento_insumo(
                id_insumo, tipo, cantidad, stock_resultante, origen, id_origen, id_usuario, observaciones
            )
            VALUES (v_item, 'Entrada', v_cantidad, v_new, 'Compra', v_id, p_id_usuario, 'Entrada por compra completada');
        END LOOP;

        FOR v_item, v_cantidad IN
            SELECT id_producto_vari, sum(cantidad)::integer
            FROM public.tb_det_compras
            WHERE id_compra = v_id AND tipo_compra = 'Producto'
            GROUP BY id_producto_vari
            ORDER BY id_producto_vari
        LOOP
            UPDATE public.tb_producto_variante
            SET stock = stock + v_cantidad
            WHERE id_producto_vari = v_item;
        END LOOP;
    END IF;

    RETURN v_id;
END;
$function$;

-- 3. Actualizar sp_actualizar_estado_compra:
--    - Acepta el estado "Anulada" (resuelto dinámicamente desde tb_estado_comp).
--    - Impide modificar o re-anular una compra ya anulada.
--    - Mantiene "Cancelada" y "Anulada" estrictamente diferenciados.
--    - Si la compra estaba Completada (4) y pasa a Cancelada (5) o Anulada,
--      revierte el inventario de manera atómica y transaccional.
--    - Si la compra no había generado movimientos de inventario (1, 2 o 3),
--      NO modifica el inventario.
CREATE OR REPLACE FUNCTION public.sp_actualizar_estado_compra(
    p_id_compra integer,
    p_nuevo_estado_comp integer,
    p_id_usuario integer DEFAULT NULL::integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_anterior integer;
    v_id_anulada integer;
    v_es_anulacion boolean;
    v_item integer;
    v_qty integer;
    v_stock integer;
    v_max integer;
    v_new integer;
BEGIN
    SELECT id_estado_comp
    INTO v_id_anulada
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'anulada'
    LIMIT 1;

    IF p_nuevo_estado_comp IS NULL OR (
        p_nuevo_estado_comp NOT IN (1, 2, 3, 4, 5)
        AND (v_id_anulada IS NULL OR p_nuevo_estado_comp <> v_id_anulada)
    ) THEN
        RAISE EXCEPTION 'Estado inválido' USING ERRCODE = '22023';
    END IF;

    IF p_id_usuario IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_usuario WHERE id_usuario = p_id_usuario AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'Usuario inválido' USING ERRCODE = '22023';
    END IF;

    SELECT id_estado_comp
    INTO v_anterior
    FROM public.tb_compras
    WHERE id_compra = p_id_compra
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
    END IF;

    IF v_id_anulada IS NOT NULL AND v_anterior = v_id_anulada THEN
        RAISE EXCEPTION 'Esta compra ya se encuentra anulada y no puede modificarse' USING ERRCODE = '22023';
    END IF;

    IF v_anterior = 5 THEN
        RAISE EXCEPTION 'Una compra cancelada no puede reabrirse' USING ERRCODE = '22023';
    END IF;

    IF v_anterior = p_nuevo_estado_comp THEN
        RETURN true;
    END IF;

    v_es_anulacion := (v_id_anulada IS NOT NULL AND p_nuevo_estado_comp = v_id_anulada);

    IF v_anterior = 4 AND p_nuevo_estado_comp <> 5 AND NOT v_es_anulacion THEN
        RAISE EXCEPTION 'Compra completada solo puede cancelarse o anularse' USING ERRCODE = '22023';
    END IF;

    IF v_anterior <> 4 AND p_nuevo_estado_comp = 4 THEN
        FOR v_item, v_qty IN
            SELECT id_insumo, sum(cantidad)::integer
            FROM public.tb_det_compras
            WHERE id_compra = p_id_compra AND tipo_compra = 'Insumo'
            GROUP BY id_insumo
            ORDER BY id_insumo
        LOOP
            SELECT stock, stock_maximo INTO v_stock, v_max
            FROM public.tb_insumos
            WHERE id_insumo = v_item
            FOR UPDATE;

            v_new := v_stock + v_qty;
            IF v_max IS NOT NULL AND v_new > v_max THEN
                RAISE EXCEPTION 'Stock máximo excedido para insumo %', v_item USING ERRCODE = '22023';
            END IF;

            UPDATE public.tb_insumos SET stock = v_new WHERE id_insumo = v_item;
            INSERT INTO public.tb_movimiento_insumo(
                id_insumo, tipo, cantidad, stock_resultante, origen, id_origen, id_usuario, observaciones
            )
            VALUES (v_item, 'Entrada', v_qty, v_new, 'Compra', p_id_compra, p_id_usuario, 'Entrada al completar compra');
        END LOOP;

        FOR v_item, v_qty IN
            SELECT id_producto_vari, sum(cantidad)::integer
            FROM public.tb_det_compras
            WHERE id_compra = p_id_compra AND tipo_compra = 'Producto'
            GROUP BY id_producto_vari
            ORDER BY id_producto_vari
        LOOP
            UPDATE public.tb_producto_variante
            SET stock = stock + v_qty
            WHERE id_producto_vari = v_item;
        END LOOP;
    ELSIF v_anterior = 4 AND (p_nuevo_estado_comp = 5 OR v_es_anulacion) THEN
        FOR v_item, v_qty IN
            SELECT id_insumo, sum(cantidad)::integer
            FROM public.tb_det_compras
            WHERE id_compra = p_id_compra AND tipo_compra = 'Insumo'
            GROUP BY id_insumo
            ORDER BY id_insumo
        LOOP
            SELECT stock INTO v_stock
            FROM public.tb_insumos
            WHERE id_insumo = v_item
            FOR UPDATE;

            IF v_stock < v_qty THEN
                IF v_es_anulacion THEN
                    RAISE EXCEPTION 'No se puede anular: stock insuficiente de insumo %', v_item USING ERRCODE = '22023';
                END IF;
                RAISE EXCEPTION 'No se puede cancelar: stock insuficiente de insumo %', v_item USING ERRCODE = '22023';
            END IF;

            v_new := v_stock - v_qty;
            UPDATE public.tb_insumos SET stock = v_new WHERE id_insumo = v_item;
            INSERT INTO public.tb_movimiento_insumo(
                id_insumo, tipo, cantidad, stock_resultante, origen, id_origen, id_usuario, observaciones
            )
            VALUES (
                v_item,
                'Salida',
                -v_qty,
                v_new,
                'Compra',
                p_id_compra,
                p_id_usuario,
                CASE WHEN v_es_anulacion THEN 'Reversión por anulación de compra' ELSE 'Reversión por cancelación de compra' END
            );
        END LOOP;

        FOR v_item, v_qty IN
            SELECT id_producto_vari, sum(cantidad)::integer
            FROM public.tb_det_compras
            WHERE id_compra = p_id_compra AND tipo_compra = 'Producto'
            GROUP BY id_producto_vari
            ORDER BY id_producto_vari
        LOOP
            UPDATE public.tb_producto_variante
            SET stock = stock - v_qty
            WHERE id_producto_vari = v_item AND stock >= v_qty;

            IF NOT FOUND THEN
                IF v_es_anulacion THEN
                    RAISE EXCEPTION 'No se puede anular: stock insuficiente de variante %', v_item USING ERRCODE = '22023';
                END IF;
                RAISE EXCEPTION 'No se puede cancelar: stock insuficiente de variante %', v_item USING ERRCODE = '22023';
            END IF;
        END LOOP;
    END IF;

    UPDATE public.tb_compras
    SET id_estado_comp = p_nuevo_estado_comp
    WHERE id_compra = p_id_compra;

    RETURN true;
END;
$function$;

-- 4. Crear procedimiento dedicado sp_anular_compra (reutiliza sp_actualizar_estado_compra)
CREATE OR REPLACE FUNCTION public.sp_anular_compra(
    p_id_compra integer,
    p_id_usuario integer DEFAULT NULL::integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_id_anulada integer;
    v_estado_actual integer;
BEGIN
    SELECT id_estado_comp
    INTO v_id_anulada
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'anulada'
    LIMIT 1;

    IF v_id_anulada IS NULL THEN
        RAISE EXCEPTION 'El estado Anulada no está configurado en tb_estado_comp' USING ERRCODE = '22023';
    END IF;

    SELECT id_estado_comp
    INTO v_estado_actual
    FROM public.tb_compras
    WHERE id_compra = p_id_compra
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
    END IF;

    IF v_estado_actual = v_id_anulada THEN
        RAISE EXCEPTION 'Esta compra ya se encuentra anulada' USING ERRCODE = '22023';
    END IF;

    IF v_estado_actual = 5 THEN
        RAISE EXCEPTION 'No se puede anular una compra que ya está cancelada' USING ERRCODE = '22023';
    END IF;

    RETURN public.sp_actualizar_estado_compra(p_id_compra, v_id_anulada, p_id_usuario);
END;
$function$;

-- 5. Actualizar sp_actualizar_compra:
--    - Bloquea edición de compras anuladas.
--    - Bloquea fechas futuras según America/Bogota.
--    - Acepta transición a Anulada en compras completadas sin editar datos.
CREATE OR REPLACE FUNCTION public.sp_actualizar_compra(
    p_id_compra integer,
    p_id_proveedor integer DEFAULT NULL::integer,
    p_id_metodo_pago integer DEFAULT NULL::integer,
    p_fecha date DEFAULT NULL::date,
    p_foto text DEFAULT NULL::text,
    p_detalles jsonb DEFAULT NULL::jsonb,
    p_nuevo_estado_comp integer DEFAULT NULL::integer,
    p_id_usuario integer DEFAULT NULL::integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_estado_actual integer;
    v_id_anulada integer;
    v_hoy_colombia date;
    v_d jsonb;
    v_tipo text;
    v_item integer;
    v_cantidad integer;
    v_precio numeric(10,2);
    v_total numeric := 0;
BEGIN
    SELECT id_estado_comp
    INTO v_id_anulada
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'anulada'
    LIMIT 1;

    -- Bloqueo de esta compra: serializa ediciones y cambios de estado de su fila.
    SELECT id_estado_comp INTO v_estado_actual
    FROM public.tb_compras
    WHERE id_compra = p_id_compra
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
    END IF;

    IF v_estado_actual = 5 THEN
        RAISE EXCEPTION 'Una compra cancelada no puede modificarse' USING ERRCODE = '22023';
    END IF;

    IF v_id_anulada IS NOT NULL AND v_estado_actual = v_id_anulada THEN
        RAISE EXCEPTION 'Una compra anulada no puede modificarse' USING ERRCODE = '22023';
    END IF;

    IF p_fecha IS NOT NULL THEN
        v_hoy_colombia := (timezone('America/Bogota', now()))::date;
        IF p_fecha > v_hoy_colombia THEN
            RAISE EXCEPTION 'No se permiten fechas futuras para la compra' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF p_nuevo_estado_comp IS NOT NULL AND (
        p_nuevo_estado_comp NOT IN (1, 2, 3, 4, 5)
        AND (v_id_anulada IS NULL OR p_nuevo_estado_comp <> v_id_anulada)
    ) THEN
        RAISE EXCEPTION 'Estado de compra inválido' USING ERRCODE = '22023';
    END IF;

    -- El inventario de una compra completada ya se acreditó.
    -- Sólo se permite cancelarla o anularla sin editar sus datos.
    IF v_estado_actual = 4 THEN
        IF (p_nuevo_estado_comp IS DISTINCT FROM 5 AND (v_id_anulada IS NULL OR p_nuevo_estado_comp IS DISTINCT FROM v_id_anulada))
           OR p_id_proveedor IS NOT NULL OR p_id_metodo_pago IS NOT NULL
           OR p_fecha IS NOT NULL OR p_detalles IS NOT NULL THEN
            RAISE EXCEPTION 'Compra completada: sólo se permite cancelarla o anularla sin editar sus datos' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF p_id_proveedor IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_proveedores
        WHERE id_proveedor = p_id_proveedor AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'Proveedor no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    IF p_id_metodo_pago IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_metodo_pago
        WHERE id_metodo_pago = p_id_metodo_pago AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'Método de pago no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    IF p_id_usuario IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_usuario
        WHERE id_usuario = p_id_usuario AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'Usuario no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    IF p_detalles IS NOT NULL THEN
        IF jsonb_typeof(p_detalles) <> 'array' OR jsonb_array_length(p_detalles) = 0 THEN
            RAISE EXCEPTION 'La compra debe contener un arreglo de detalles no vacío' USING ERRCODE = '22023';
        END IF;

        -- Validación previa: ninguna escritura de detalle ocurre hasta terminarla.
        FOR v_d IN SELECT value FROM jsonb_array_elements(p_detalles) LOOP
            IF jsonb_typeof(v_d) <> 'object' THEN
                RAISE EXCEPTION 'Cada detalle debe ser un objeto JSON' USING ERRCODE = '22023';
            END IF;

            v_tipo := initcap(lower(btrim(v_d->>'tipo_compra')));
            IF v_tipo IS NULL OR v_tipo NOT IN ('Insumo', 'Producto') THEN
                RAISE EXCEPTION 'tipo_compra debe ser Insumo o Producto' USING ERRCODE = '22023';
            END IF;

            IF (v_tipo = 'Insumo' AND nullif(v_d->>'id_producto_vari', '') IS NOT NULL)
               OR (v_tipo = 'Producto' AND nullif(v_d->>'id_insumo', '') IS NOT NULL) THEN
                RAISE EXCEPTION 'Detalle contiene claves de ambos tipos' USING ERRCODE = '22023';
            END IF;

            BEGIN
                v_item := CASE WHEN v_tipo = 'Insumo'
                    THEN (v_d->>'id_insumo')::integer
                    ELSE (v_d->>'id_producto_vari')::integer END;
                v_cantidad := (v_d->>'cantidad')::integer;
                v_precio := (v_d->>'precio_unitario')::numeric(10,2);
            EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
                RAISE EXCEPTION 'ID, cantidad o precio inválido' USING ERRCODE = '22023';
            END;

            IF v_item IS NULL OR v_item <= 0 OR v_cantidad IS NULL OR v_cantidad <= 0
               OR v_precio IS NULL OR v_precio <= 0 THEN
                RAISE EXCEPTION 'ID, cantidad y precio deben ser mayores que cero' USING ERRCODE = '22023';
            END IF;

            IF v_tipo = 'Insumo' THEN
                IF NOT EXISTS (
                    SELECT 1 FROM public.tb_insumos
                    WHERE id_insumo = v_item AND estado = 'Activo'
                ) THEN
                    RAISE EXCEPTION 'Insumo % no existe o está inactivo', v_item USING ERRCODE = 'P0002';
                END IF;
            ELSE
                IF NOT EXISTS (
                    SELECT 1 FROM public.tb_producto_variante v
                    JOIN public.tb_productos p ON p.id_producto = v.id_producto
                    WHERE v.id_producto_vari = v_item AND v.estado AND p.estado
                ) THEN
                    RAISE EXCEPTION 'Variante % no existe o está inactiva', v_item USING ERRCODE = 'P0002';
                END IF;
            END IF;

            v_total := v_total + v_cantidad * v_precio;
            IF v_total > 99999999.99 THEN
                RAISE EXCEPTION 'Total excede DECIMAL(10,2)' USING ERRCODE = '22003';
            END IF;
        END LOOP;

        DELETE FROM public.tb_det_compras WHERE id_compra = p_id_compra;
        FOR v_d IN SELECT value FROM jsonb_array_elements(p_detalles) LOOP
            v_tipo := initcap(lower(btrim(v_d->>'tipo_compra')));
            v_item := CASE WHEN v_tipo = 'Insumo'
                THEN (v_d->>'id_insumo')::integer
                ELSE (v_d->>'id_producto_vari')::integer END;
            v_cantidad := (v_d->>'cantidad')::integer;
            v_precio := (v_d->>'precio_unitario')::numeric(10,2);

            INSERT INTO public.tb_det_compras(
                id_compra, tipo_compra, id_insumo, id_producto_vari, cantidad, precio_unitario
            ) VALUES (
                p_id_compra,
                v_tipo,
                CASE WHEN v_tipo = 'Insumo' THEN v_item END,
                CASE WHEN v_tipo = 'Producto' THEN v_item END,
                v_cantidad,
                v_precio
            );
        END LOOP;
    END IF;

    UPDATE public.tb_compras SET
        id_proveedor = coalesce(p_id_proveedor, id_proveedor),
        id_metodo_pago = coalesce(p_id_metodo_pago, id_metodo_pago),
        fecha = coalesce(p_fecha, fecha),
        total = CASE WHEN p_detalles IS NOT NULL THEN v_total ELSE total END
    WHERE id_compra = p_id_compra;

    IF p_nuevo_estado_comp IS NOT NULL
       AND p_nuevo_estado_comp <> v_estado_actual THEN
        PERFORM public.sp_actualizar_estado_compra(
            p_id_compra, p_nuevo_estado_comp, p_id_usuario
        );
    END IF;

    RETURN true;
END;
$function$;

-- 6. Actualizar sp_metricas_compras:
--    - Excluye tanto "Cancelada" como "Anulada" de monto_total y promedio.
--    - Calcula compras_mes usando la fecha actual en zona horaria America/Bogota.
CREATE OR REPLACE FUNCTION public.sp_metricas_compras()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
    SELECT jsonb_build_object(
        'total_compras', count(*),
        'monto_total', coalesce(
            sum(c.total) FILTER (WHERE LOWER(BTRIM(ec.nombre)) NOT IN ('cancelada', 'anulada')),
            0
        ),
        'promedio', coalesce(
            avg(c.total) FILTER (WHERE LOWER(BTRIM(ec.nombre)) NOT IN ('cancelada', 'anulada')),
            0
        ),
        'compras_mes', count(*) FILTER (
            WHERE date_trunc('month', c.fecha::timestamp) = date_trunc('month', (timezone('America/Bogota', now()))::date::timestamp)
        ),
        'por_estado', coalesce(
            (
                SELECT jsonb_object_agg(e.nombre, x.n)
                FROM (
                    SELECT id_estado_comp, count(*) AS n
                    FROM public.tb_compras
                    GROUP BY id_estado_comp
                ) x
                JOIN public.tb_estado_comp e ON e.id_estado_comp = x.id_estado_comp
            ),
            '{}'::jsonb
        )
    )
    FROM public.tb_compras c
    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp;
$function$;
