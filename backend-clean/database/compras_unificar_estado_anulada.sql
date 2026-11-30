-- ============================================================================
-- Raíz Urbana — Unificación del estado "Cancelada" -> "Anulada" en Compras
--
-- Hallazgos verificados en modo solo lectura sobre Supabase:
--   1. public.tb_estado_comp contiene actualmente:
--        1: Registrada | 2: Pendiente | 3: Procesando | 4: Completada
--        5: Cancelada  | 6: Anulada
--   2. public.tb_estado_comp es un catálogo COMPARTIDO por dos llaves foráneas:
--        - tb_compras_id_estado_comp_fkey  (public.tb_compras)
--        - tb_ventas_id_estado_comp_fkey   (public.tb_ventas — con registros
--          y procedimientos activos del módulo Ventas que usan "Cancelada").
--      Por lo tanto, NO se elimina ni se renombra la fila "Cancelada" en
--      public.tb_estado_comp para no violar FK ni afectar el módulo Ventas.
--   3. public.tb_compras NO tiene triggers: migrar el id_estado_comp de las
--      compras históricas en "Cancelada" hacia "Anulada" cambia exclusivamente
--      su referencia de estado SIN revertir inventario ni duplicar movimientos.
--   4. Todos los procedimientos almacenados de Compras se actualizan para:
--        - Resolver IDs de estado dinámicamente desde public.tb_estado_comp
--          (sin asumir que "Anulada" tenga siempre ID 6).
--        - Admitir únicamente los 5 estados de Compras:
--          Registrada, Pendiente, Procesando, Completada y Anulada.
--        - Rechazar "Cancelada" en Compras y unificar sp_eliminar_compra
--          hacia sp_anular_compra.
--        - Mantener intactas las validaciones de fecha (America/Bogota),
--          la reversión atómica de stock solo para compras Completadas y el
--          cálculo de métricas excluyendo compras Anuladas.
--
-- Script completo, seguro, idempotente y envuelto en una única transacción.
-- Ejecutar manualmente en el SQL Editor de Supabase.
-- ============================================================================

BEGIN;

-- 1. Garantizar que exista el estado "Anulada" en tb_estado_comp (sin asumir ID 6)
--    y migrar todas las compras históricas en "Cancelada" hacia "Anulada"
--    modificando EXCLUSIVAMENTE tb_compras.id_estado_comp (sin tocar inventario).
DO $$
DECLARE
    v_id_anulada integer;
    v_id_cancelada integer;
    v_next_id integer;
    v_migradas integer := 0;
BEGIN
    SELECT id_estado_comp
    INTO v_id_anulada
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'anulada'
    LIMIT 1;

    IF v_id_anulada IS NULL THEN
        SELECT COALESCE(MAX(id_estado_comp), 0) + 1
        INTO v_next_id
        FROM public.tb_estado_comp;

        INSERT INTO public.tb_estado_comp (id_estado_comp, nombre)
        VALUES (v_next_id, 'Anulada')
        RETURNING id_estado_comp INTO v_id_anulada;
    END IF;

    SELECT id_estado_comp
    INTO v_id_cancelada
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'cancelada'
    LIMIT 1;

    IF v_id_cancelada IS NOT NULL AND v_id_cancelada <> v_id_anulada THEN
        UPDATE public.tb_compras
        SET id_estado_comp = v_id_anulada
        WHERE id_estado_comp = v_id_cancelada;

        GET DIAGNOSTICS v_migradas = ROW_COUNT;
        RAISE NOTICE 'Compras históricas migradas de Cancelada (ID %) a Anulada (ID %): %',
            v_id_cancelada, v_id_anulada, v_migradas;
    END IF;

    -- Nota de seguridad FK:
    -- No se elimina la fila "Cancelada" de public.tb_estado_comp porque
    -- public.tb_ventas referencia tb_estado_comp (tb_ventas_id_estado_comp_fkey)
    -- y los procedimientos almacenados de Ventas dependen de ese estado.
END $$;

-- 2. Actualizar sp_registrar_compra:
--    - Resuelve dinámicamente los estados iniciales permitidos:
--      Registrada, Pendiente, Procesando y Completada.
--    - Conserva fecha por defecto America/Bogota y bloqueo de fechas futuras.
--    - Conserva la lógica transaccional de detalles e inventario.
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
        RAISE EXCEPTION 'Estado inicial inválido' USING ERRCODE = '22023';
    END IF;

    SELECT LOWER(BTRIM(nombre))
    INTO v_estado_nombre
    FROM public.tb_estado_comp
    WHERE id_estado_comp = p_id_estado_comp
    LIMIT 1;

    IF v_estado_nombre IS NULL OR v_estado_nombre NOT IN ('registrada', 'pendiente', 'procesando', 'completada') THEN
        RAISE EXCEPTION 'Estado inicial inválido. Los estados permitidos al registrar una compra son: Registrada, Pendiente, Procesando o Completada'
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
--    - Admite únicamente los 5 estados de compras:
--      Registrada, Pendiente, Procesando, Completada y Anulada.
--    - Rechaza "Cancelada" para compras.
--    - Resuelve todos los IDs dinámicamente desde tb_estado_comp.
--    - Impide modificar, reactivar o re-anular una compra Anulada.
--    - Revierte inventario transaccionalmente SOLO cuando pasa de Completada a Anulada.
--    - No toca inventario si la compra no había generado movimientos (Registrada/Pendiente/Procesando).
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

    IF v_nuevo_nombre IS NULL OR v_nuevo_nombre NOT IN ('registrada', 'pendiente', 'procesando', 'completada', 'anulada') THEN
        RAISE EXCEPTION 'Estado de compra inválido. Estados permitidos: Registrada, Pendiente, Procesando, Completada y Anulada'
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

-- 4. Actualizar sp_anular_compra:
--    - Resuelve dinámicamente el ID de "Anulada" desde tb_estado_comp.
--    - Impide anular dos veces y reutiliza sp_actualizar_estado_compra.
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

    RETURN public.sp_actualizar_estado_compra(p_id_compra, v_id_anulada, p_id_usuario);
END;
$function$;

-- 5. Actualizar sp_actualizar_compra:
--    - Admite únicamente los 5 estados de Compras (sin "Cancelada").
--    - Impide modificar una compra Anulada.
--    - Si está Completada, solo permite anularla sin editar sus datos.
--    - Mantiene validación de fechas futuras en zona horaria America/Bogota.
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

        IF v_nuevo_estado_nombre IS NULL OR v_nuevo_estado_nombre NOT IN ('registrada', 'pendiente', 'procesando', 'completada', 'anulada') THEN
            RAISE EXCEPTION 'Estado de compra inválido. Estados permitidos: Registrada, Pendiente, Procesando, Completada y Anulada'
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

-- 6. Actualizar sp_eliminar_compra:
--    - Antes invocaba sp_actualizar_estado_compra con ID 5 (Cancelada).
--    - Ahora unifica hacia sp_anular_compra sin eliminar físicamente registros.
CREATE OR REPLACE FUNCTION public.sp_eliminar_compra(
    p_id_compra integer,
    p_id_usuario integer DEFAULT NULL::integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
    RETURN public.sp_anular_compra(p_id_compra, p_id_usuario);
END;
$function$;

-- 7. Actualizar sp_metricas_compras:
--    - Excluye las compras Anuladas del monto_total y del promedio.
--    - Conserva total_compras, compras_mes (America/Bogota) y por_estado.
CREATE OR REPLACE FUNCTION public.sp_metricas_compras()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
    SELECT jsonb_build_object(
        'total_compras', count(*),
        'monto_total', coalesce(
            sum(c.total) FILTER (WHERE LOWER(BTRIM(ec.nombre)) <> 'anulada'),
            0
        ),
        'promedio', coalesce(
            avg(c.total) FILTER (WHERE LOWER(BTRIM(ec.nombre)) <> 'anulada'),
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

COMMIT;
