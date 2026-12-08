-- ============================================================================
-- Migración 001: Estados de Compras -> solo "Registrada" (id 1) y "Anulada" (id 6)
-- Opción B aprobada:
--   - Las 7 compras Completada (#2, #4, #6, #7, #12, #13, #16) pasan a Registrada (1) sin tocar stock.
--   - Las 4 compras Pendiente/Procesando (#3, #19, #20, #21) pasan a Anulada (6) sin tocar stock.
--   - Las 8 compras Anulada permanecen igual.
--   - DEFAULT de tb_compras.id_estado_comp = 1 (Registrada).
--   - NO se modifica tb_estado_comp ni el módulo de Ventas.
--   - Toda compra nueva se guarda como Registrada y suma stock al registrarse; al anular resta stock.
-- ============================================================================

BEGIN;

-- 1. Cambiar DEFAULT de tb_compras.id_estado_comp a 1 (Registrada)
ALTER TABLE public.tb_compras
ALTER COLUMN id_estado_comp SET DEFAULT 1;

-- 2. Migrar compras existentes SIN tocar stock
-- 7 compras Completada -> Registrada (1)
UPDATE public.tb_compras
SET id_estado_comp = 1
WHERE id_compra IN (2, 4, 6, 7, 12, 13, 16)
  AND id_estado_comp = 4;

-- 4 compras Pendiente/Procesando -> Anulada (6) [Opción B]
UPDATE public.tb_compras
SET id_estado_comp = 6
WHERE id_compra IN (3, 19, 20, 21)
  AND id_estado_comp IN (2, 3);

-- 3. Actualizar sp_registrar_compra: DEFAULT 1 (Registrada), suma stock al registrar
CREATE OR REPLACE FUNCTION public.sp_registrar_compra(
    p_id_proveedor integer,
    p_id_metodo_pago integer,
    p_detalles jsonb,
    p_id_estado_comp integer DEFAULT 1,
    p_fecha date DEFAULT (timezone('America/Bogota'::text, now()))::date,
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
    v_id_registrada integer;
    v_estado_nombre text;
BEGIN
    IF p_fecha IS NULL OR p_detalles IS NULL OR jsonb_typeof(p_detalles) <> 'array' OR jsonb_array_length(p_detalles) = 0 THEN
        RAISE EXCEPTION 'Fecha y detalles obligatorios' USING ERRCODE = '22023';
    END IF;

    v_hoy_colombia := (timezone('America/Bogota', now()))::date;
    IF p_fecha > v_hoy_colombia THEN
        RAISE EXCEPTION 'No se permiten fechas futuras para registrar una compra' USING ERRCODE = '22023';
    END IF;

    SELECT id_estado_comp
    INTO v_id_registrada
    FROM public.tb_estado_comp
    WHERE LOWER(BTRIM(nombre)) = 'registrada'
    LIMIT 1;

    IF v_id_registrada IS NULL THEN
        RAISE EXCEPTION 'El estado Registrada no está configurado en tb_estado_comp' USING ERRCODE = '22023';
    END IF;

    IF p_id_estado_comp IS NOT NULL THEN
        SELECT LOWER(BTRIM(nombre))
        INTO v_estado_nombre
        FROM public.tb_estado_comp
        WHERE id_estado_comp = p_id_estado_comp
        LIMIT 1;

        IF v_estado_nombre IS NULL OR v_estado_nombre <> 'registrada' THEN
            RAISE EXCEPTION 'Toda compra nueva debe registrarse en estado Registrada' USING ERRCODE = '22023';
        END IF;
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
    VALUES (p_fecha, v_id_registrada, p_id_metodo_pago, p_id_proveedor, v_total)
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

    -- Sumar stock inmediatamente al registrar la compra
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
        VALUES (v_item, 'Entrada', v_cantidad, v_new, 'Compra', v_id, p_id_usuario, 'Entrada por compra registrada');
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

    RETURN v_id;
END;
$function$;

-- 4. Actualizar sp_actualizar_estado_compra: solo permite Registrada -> Anulada (restando stock)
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

    IF v_nuevo_nombre IS NULL OR v_nuevo_nombre NOT IN ('registrada', 'anulada') THEN
        RAISE EXCEPTION 'Estado de compra inválido. Estados permitidos: Registrada y Anulada'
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
        RAISE EXCEPTION 'Esta compra ya se encuentra anulada y no puede volver a Registrada' USING ERRCODE = '22023';
    END IF;

    IF v_anterior = p_nuevo_estado_comp THEN
        RETURN true;
    END IF;

    IF v_anterior_nombre = 'registrada' AND v_nuevo_nombre = 'anulada' THEN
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

-- 5. Actualizar sp_actualizar_compra: una compra Registrada solo puede anularse (no editar detalles)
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
            p_id_compra, p_nuevo_estado_comp, p_id_usuario
        );
    END IF;

    RETURN true;
END;
$function$;

COMMIT;
