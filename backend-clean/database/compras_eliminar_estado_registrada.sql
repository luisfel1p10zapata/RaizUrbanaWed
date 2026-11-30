-- ============================================================================
-- Raíz Urbana — Eliminación del estado "Registrada" en el módulo Compras
--
-- Hallazgos verificados en modo solo lectura sobre Supabase:
--   1. public.tb_estado_comp contiene los IDs compartidos entre Compras y Ventas:
--        1: Registrada | 2: Pendiente | 3: Procesando | 4: Completada
--        5: Cancelada  | 6: Anulada
--      NO se elimina, renombra ni altera ningún registro ni ID de
--      public.tb_estado_comp para preservar la integridad referencial y no
--      afectar el módulo Ventas ni otros módulos.
--   2. public.tb_compras.id_estado_comp no tiene DEFAULT a nivel de columna
--      (column_default = NULL); el valor inicial se controla desde
--      sp_registrar_compra (que tenía DEFAULT 1 y se actualiza a Pendiente).
--   3. Actualmente existen 0 compras en estado Registrada (Pendiente: 1,
--      Procesando: 2, Completada: 5, Anulada: 4). Aun así, se incluye una
--      migración preventiva e idempotente de Registrada -> Pendiente sin tocar
--      inventario ni generar movimientos.
--   4. De los 8 procedimientos de Compras inspeccionados, únicamente 3
--      referenciaban "Registrada" o usaban DEFAULT 1 y requieren ajuste:
--        - public.sp_registrar_compra
--        - public.sp_actualizar_estado_compra
--        - public.sp_actualizar_compra
--      Los otros 5 (sp_anular_compra, sp_eliminar_compra, sp_metricas_compras,
--      sp_listar_compras y sp_obtener_compra) ya funcionan correctamente con
--      los 4 estados definitivos sin necesidad de modificación.
--
-- Script completo, transaccional, seguro e idempotente.
-- Ejecutar manualmente en el SQL Editor de Supabase.
-- ============================================================================

BEGIN;

-- 1. Migración preventiva (idempotente): si existiera alguna compra en estado
--    "Registrada", actualizar únicamente tb_compras.id_estado_comp a "Pendiente"
--    sin modificar inventario ni generar movimientos.
DO $$
DECLARE
    v_id_registrada integer;
    v_id_pendiente integer;
    v_migradas integer := 0;
BEGIN
    SELECT id_estado_comp
    INTO v_id_registrada
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'registrada'
    LIMIT 1;

    SELECT id_estado_comp
    INTO v_id_pendiente
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'pendiente'
    LIMIT 1;

    IF v_id_pendiente IS NULL THEN
        RAISE EXCEPTION 'El estado Pendiente no existe en public.tb_estado_comp' USING ERRCODE = '22023';
    END IF;

    IF v_id_registrada IS NOT NULL AND v_id_registrada <> v_id_pendiente THEN
        UPDATE public.tb_compras
        SET id_estado_comp = v_id_pendiente
        WHERE id_estado_comp = v_id_registrada;

        GET DIAGNOSTICS v_migradas = ROW_COUNT;
        RAISE NOTICE 'Compras migradas de Registrada (ID %) a Pendiente (ID %): %',
            v_id_registrada, v_id_pendiente, v_migradas;
    END IF;
END $$;

-- 2. Actualizar sp_registrar_compra:
--    - Establece Pendiente (ID 2) como estado inicial por defecto (y si llega
--      NULL lo resuelve dinámicamente desde public.tb_estado_comp).
--    - Admite únicamente Pendiente, Procesando o Completada al registrar.
--    - Rechaza Registrada, Cancelada y Anulada al registrar una compra.
--    - Conserva intacta la validación de fecha (America/Bogota), detalles e inventario.
CREATE OR REPLACE FUNCTION public.sp_registrar_compra(
    p_id_proveedor integer,
    p_id_metodo_pago integer,
    p_detalles jsonb,
    p_id_estado_comp integer DEFAULT 2,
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
    v_id_estado integer;
    v_estado_nombre text;
BEGIN
    IF p_fecha IS NULL OR p_detalles IS NULL OR jsonb_typeof(p_detalles) <> 'array' OR jsonb_array_length(p_detalles) = 0 THEN
        RAISE EXCEPTION 'Fecha y detalles obligatorios' USING ERRCODE = '22023';
    END IF;

    v_hoy_colombia := (timezone('America/Bogota', now()))::date;
    IF p_fecha > v_hoy_colombia THEN
        RAISE EXCEPTION 'No se permiten fechas futuras para registrar una compra' USING ERRCODE = '22023';
    END IF;

    IF p_id_estado_comp IS NULL THEN
        SELECT id_estado_comp
        INTO v_id_estado
        FROM public.tb_estado_comp
        WHERE LOWER(BTRIM(nombre)) = 'pendiente'
        LIMIT 1;
    ELSE
        v_id_estado := p_id_estado_comp;
    END IF;

    IF v_id_estado IS NULL THEN
        RAISE EXCEPTION 'Estado inicial inválido' USING ERRCODE = '22023';
    END IF;

    SELECT LOWER(BTRIM(nombre))
    INTO v_estado_nombre
    FROM public.tb_estado_comp
    WHERE id_estado_comp = v_id_estado
    LIMIT 1;

    IF v_estado_nombre IS NULL OR v_estado_nombre NOT IN ('pendiente', 'procesando', 'completada') THEN
        RAISE EXCEPTION 'Estado inicial inválido. Los estados permitidos al registrar una compra son: Pendiente, Procesando o Completada'
            USING ERRCODE = '22023';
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
    VALUES (p_fecha, v_id_estado, p_id_metodo_pago, p_id_proveedor, v_total)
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
    IF v_estado_nombre = 'completada' THEN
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
--    - Admite únicamente los 4 estados definitivos de Compras:
--      Pendiente, Procesando, Completada y Anulada.
--    - Rechaza Registrada y Cancelada.
--    - Conserva intacta la lógica transaccional de incremento al completar y
--      reversión única al anular una compra Completada.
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
    v_anterior_nombre text;
    v_nuevo_nombre text;
    v_item integer;
    v_qty integer;
    v_stock integer;
    v_max integer;
    v_new integer;
BEGIN
    IF p_nuevo_estado_comp IS NULL THEN
        RAISE EXCEPTION 'Estado de compra inválido' USING ERRCODE = '22023';
    END IF;

    SELECT LOWER(BTRIM(nombre))
    INTO v_nuevo_nombre
    FROM public.tb_estado_comp
    WHERE id_estado_comp = p_nuevo_estado_comp
    LIMIT 1;

    IF v_nuevo_nombre IS NULL OR v_nuevo_nombre NOT IN ('pendiente', 'procesando', 'completada', 'anulada') THEN
        RAISE EXCEPTION 'Estado de compra inválido. Estados permitidos: Pendiente, Procesando, Completada y Anulada'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_usuario IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_usuario WHERE id_usuario = p_id_usuario AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'Usuario inválido' USING ERRCODE = '22023';
    END IF;

    SELECT c.id_estado_comp, LOWER(BTRIM(ec.nombre))
    INTO v_anterior, v_anterior_nombre
    FROM public.tb_compras c
    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
    WHERE c.id_compra = p_id_compra
    FOR UPDATE OF c;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
    END IF;

    IF v_anterior_nombre = 'anulada' THEN
        RAISE EXCEPTION 'Esta compra ya se encuentra anulada y no puede modificarse' USING ERRCODE = '22023';
    END IF;

    IF v_anterior = p_nuevo_estado_comp THEN
        RETURN true;
    END IF;

    IF v_anterior_nombre = 'completada' AND v_nuevo_nombre <> 'anulada' THEN
        RAISE EXCEPTION 'Una compra completada únicamente puede ser anulada' USING ERRCODE = '22023';
    END IF;

    -- Aplicar entrada de inventario al completar la compra
    IF v_anterior_nombre <> 'completada' AND v_nuevo_nombre = 'completada' THEN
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

    -- Revertir inventario únicamente si la compra estaba Completada y pasa a Anulada
    ELSIF v_anterior_nombre = 'completada' AND v_nuevo_nombre = 'anulada' THEN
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
                RAISE EXCEPTION 'No se puede anular: stock insuficiente de insumo %', v_item USING ERRCODE = '22023';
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
                'Reversión por anulación de compra'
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
                RAISE EXCEPTION 'No se puede anular: stock insuficiente de variante %', v_item USING ERRCODE = '22023';
            END IF;
        END LOOP;
    END IF;

    UPDATE public.tb_compras
    SET id_estado_comp = p_nuevo_estado_comp
    WHERE id_compra = p_id_compra;

    RETURN true;
END;
$function$;

-- 4. Actualizar sp_actualizar_compra:
--    - Admite únicamente los 4 estados definitivos de Compras:
--      Pendiente, Procesando, Completada y Anulada.
--    - Rechaza Registrada y Cancelada.
--    - Conserva bloqueo de compras Anuladas, validación de fechas futuras
--      (America/Bogota) y reglas de edición/anulación.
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
    v_estado_actual_nombre text;
    v_nuevo_estado_nombre text;
    v_hoy_colombia date;
    v_d jsonb;
    v_tipo text;
    v_item integer;
    v_cantidad integer;
    v_precio numeric(10,2);
    v_total numeric := 0;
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

    IF p_fecha IS NOT NULL THEN
        v_hoy_colombia := (timezone('America/Bogota', now()))::date;
        IF p_fecha > v_hoy_colombia THEN
            RAISE EXCEPTION 'No se permiten fechas futuras para la compra' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF p_nuevo_estado_comp IS NOT NULL THEN
        SELECT LOWER(BTRIM(nombre))
        INTO v_nuevo_estado_nombre
        FROM public.tb_estado_comp
        WHERE id_estado_comp = p_nuevo_estado_comp
        LIMIT 1;

        IF v_nuevo_estado_nombre IS NULL OR v_nuevo_estado_nombre NOT IN ('pendiente', 'procesando', 'completada', 'anulada') THEN
            RAISE EXCEPTION 'Estado de compra inválido. Estados permitidos: Pendiente, Procesando, Completada y Anulada'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    -- El inventario de una compra completada ya se acreditó.
    -- Sólo se permite anularla sin editar sus datos.
    IF v_estado_actual_nombre = 'completada' THEN
        IF v_nuevo_estado_nombre IS DISTINCT FROM 'anulada'
           OR p_id_proveedor IS NOT NULL OR p_id_metodo_pago IS NOT NULL
           OR p_fecha IS NOT NULL OR p_detalles IS NOT NULL THEN
            RAISE EXCEPTION 'Compra completada: sólo se permite anularla sin editar sus datos' USING ERRCODE = '22023';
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

COMMIT;
