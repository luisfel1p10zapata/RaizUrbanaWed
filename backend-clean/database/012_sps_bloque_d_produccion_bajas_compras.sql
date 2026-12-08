-- =============================================================================
-- Script 012: Procedimientos, funciones y triggers del Bloque D
--             (Compras, Órdenes de Producción, Bajas de Insumos e Insumos)
-- Fecha: 2026-12-08
-- Prerrequisito: Scripts 007, 008, 009, 010 y 011 ejecutados.
-- Rollback: 012_sps_bloque_d_produccion_bajas_compras_rollback.sql
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. COMPRAS (id_empleado en tb_compras y en tb_movimiento_insumo)
-- =============================================================================

DROP FUNCTION IF EXISTS public.sp_registrar_compra(integer, integer, jsonb, integer, date, text, integer);

CREATE OR REPLACE FUNCTION public.sp_registrar_compra(
    p_id_proveedor integer,
    p_id_metodo_pago integer,
    p_detalles jsonb,
    p_id_estado_comp integer DEFAULT 1,
    p_fecha date DEFAULT (timezone('America/Bogota'::text, now()))::date,
    p_foto text DEFAULT NULL::text,
    p_id_empleado integer DEFAULT NULL::integer
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_id            integer;
    v_d             jsonb;
    v_tipo          text;
    v_item          integer;
    v_cantidad      integer;
    v_precio        numeric(10,2);
    v_total         numeric := 0;
    v_stock         integer;
    v_max           integer;
    v_new           integer;
    v_hoy_colombia  date;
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

    IF p_id_empleado IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_empleado WHERE id_empleado = p_id_empleado AND LOWER(BTRIM(estado)) = 'activo'
    ) THEN
        RAISE EXCEPTION 'Empleado no existe o está inactivo' USING ERRCODE = '22023';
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

    INSERT INTO public.tb_compras(fecha, id_estado_comp, id_metodo_pago, id_proveedor, total, id_empleado)
    VALUES (p_fecha, v_id_registrada, p_id_metodo_pago, p_id_proveedor, v_total, p_id_empleado)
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

    -- Sumar stock de insumos y registrar movimiento 'Entrada' con id_empleado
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
            id_insumo, tipo, cantidad, stock_resultante, origen, id_origen, id_empleado, observaciones
        )
        VALUES (v_item, 'Entrada', v_cantidad, v_new, 'Compra', v_id, p_id_empleado, 'Entrada por compra registrada');
    END LOOP;

    -- Sumar stock de variantes de producto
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

DROP FUNCTION IF EXISTS public.sp_anular_compra(integer, integer);
DROP FUNCTION IF EXISTS public.sp_actualizar_compra(integer, integer, integer, date, text, jsonb, integer, integer);
DROP FUNCTION IF EXISTS public.sp_actualizar_estado_compra(integer, integer, integer);

CREATE OR REPLACE FUNCTION public.sp_actualizar_estado_compra(
    p_id_compra integer,
    p_nuevo_estado_comp integer,
    p_id_empleado integer DEFAULT NULL::integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_anterior        integer;
    v_anterior_nombre text;
    v_nuevo_nombre    text;
    v_emp_compra      integer;
    v_emp_mov         integer;
    v_item            integer;
    v_qty             integer;
    v_stock           integer;
    v_new             integer;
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

    IF p_id_empleado IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_empleado WHERE id_empleado = p_id_empleado AND LOWER(BTRIM(estado)) = 'activo'
    ) THEN
        RAISE EXCEPTION 'Empleado inválido' USING ERRCODE = '22023';
    END IF;

    SELECT c.id_estado_comp, LOWER(BTRIM(ec.nombre)), c.id_empleado
      INTO v_anterior, v_anterior_nombre, v_emp_compra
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

    v_emp_mov := COALESCE(p_id_empleado, v_emp_compra);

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
                id_insumo, tipo, cantidad, stock_resultante, origen, id_origen, id_empleado, observaciones
            )
            VALUES (
                v_item,
                'Salida',
                -v_qty,
                v_new,
                'Compra',
                p_id_compra,
                v_emp_mov,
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

CREATE OR REPLACE FUNCTION public.sp_anular_compra(
    p_id_compra integer,
    p_id_empleado integer DEFAULT NULL::integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
    v_id_anulada    integer;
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

    RETURN public.sp_actualizar_estado_compra(p_id_compra, v_id_anulada, p_id_empleado);
END;
$function$;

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

CREATE OR REPLACE FUNCTION public.sp_obtener_compra(p_id_compra integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN
    SELECT to_jsonb(c) || jsonb_build_object(
        'proveedor', p.nombre,
        'metodo_pago', m.nombre,
        'estado_compra', e.nombre,
        'id_empleado', c.id_empleado,
        'empleado', CASE
            WHEN emp.id_empleado IS NULL THEN NULL
            ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))
        END,
        'cargo_empleado', emp.cargo,
        'detalles', coalesce((
            SELECT jsonb_agg(
                to_jsonb(d) || jsonb_build_object(
                    'subtotal', d.cantidad * d.precio_unitario,
                    'nombre_item', CASE WHEN d.tipo_compra = 'Insumo' THEN i.nombre ELSE pr.nombre END,
                    'color', col.nombre,
                    'talla', tal.nombre,
                    'categoria', COALESCE(cat_p.nombre, cat_i.nombre),
                    'material', mat.nombre
                )
                ORDER BY d.id_det_compra
            )
            FROM public.tb_det_compras d
            LEFT JOIN public.tb_insumos i ON i.id_insumo = d.id_insumo
            LEFT JOIN public.tb_categorias cat_i ON cat_i.id_categoria = i.id_categoria
            LEFT JOIN public.tb_materiales mat ON mat.id_material = i.id_material
            LEFT JOIN public.tb_producto_variante v ON v.id_producto_vari = d.id_producto_vari
            LEFT JOIN public.tb_productos pr ON pr.id_producto = v.id_producto
            LEFT JOIN public.tb_categorias cat_p ON cat_p.id_categoria = pr.id_categoria
            LEFT JOIN public.tb_colores col ON col.id_color = v.id_color
            LEFT JOIN public.tb_tallas tal ON tal.id_talla = v.id_talla
            WHERE d.id_compra = c.id_compra
        ), '[]'::jsonb)
    )
    INTO v_result
    FROM public.tb_compras c
    JOIN public.tb_proveedores p ON p.id_proveedor = c.id_proveedor
    JOIN public.tb_metodo_pago m ON m.id_metodo_pago = c.id_metodo_pago
    JOIN public.tb_estado_comp e ON e.id_estado_comp = c.id_estado_comp
    LEFT JOIN public.tb_empleado emp ON emp.id_empleado = c.id_empleado
    WHERE c.id_compra = p_id_compra;

    IF v_result IS NULL THEN
        RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
    END IF;

    RETURN v_result;
END;
$function$;

DROP FUNCTION IF EXISTS public.sp_listar_compras(text, integer, integer, date, date, integer, integer);

CREATE OR REPLACE FUNCTION public.sp_listar_compras(
    p_buscar text DEFAULT NULL::text,
    p_id_proveedor integer DEFAULT NULL::integer,
    p_id_estado_comp integer DEFAULT NULL::integer,
    p_fecha_desde date DEFAULT NULL::date,
    p_fecha_hasta date DEFAULT NULL::date,
    p_limite integer DEFAULT 100,
    p_offset integer DEFAULT 0
)
RETURNS TABLE(
    id_compra integer,
    fecha date,
    id_proveedor integer,
    proveedor_nombre character varying,
    id_metodo_pago integer,
    metodo_pago character varying,
    id_estado_comp integer,
    estado character varying,
    id_empleado integer,
    empleado character varying,
    foto character varying,
    total numeric,
    total_articulos bigint,
    tipo_compra character varying
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        c.id_compra,
        c.fecha,
        c.id_proveedor,
        prov.nombre AS proveedor_nombre,
        c.id_metodo_pago,
        mp.nombre AS metodo_pago,
        c.id_estado_comp,
        ec.nombre::VARCHAR AS estado,
        c.id_empleado,
        CASE
            WHEN emp.id_empleado IS NULL THEN NULL
            ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))::VARCHAR
        END AS empleado,
        c.foto,
        c.total,
        COALESCE(SUM(dc.cantidad), 0)::BIGINT AS total_articulos,
        COALESCE(MAX(dc.tipo_compra), 'Productos') AS tipo_compra
    FROM public.tb_compras c
    JOIN public.tb_proveedores prov ON c.id_proveedor = prov.id_proveedor
    JOIN public.tb_metodo_pago mp ON c.id_metodo_pago = mp.id_metodo_pago
    JOIN public.tb_estado_comp ec ON c.id_estado_comp = ec.id_estado_comp
    LEFT JOIN public.tb_empleado emp ON c.id_empleado = emp.id_empleado
    LEFT JOIN public.tb_det_compras dc ON c.id_compra = dc.id_compra
    WHERE
        (p_id_proveedor IS NULL OR c.id_proveedor = p_id_proveedor)
        AND (p_id_estado_comp IS NULL OR c.id_estado_comp = p_id_estado_comp)
        AND (p_fecha_desde IS NULL OR c.fecha >= p_fecha_desde)
        AND (p_fecha_hasta IS NULL OR c.fecha <= p_fecha_hasta)
        AND (
            p_buscar IS NULL
            OR BTRIM(p_buscar) = ''
            OR c.id_compra::TEXT ILIKE '%' || BTRIM(p_buscar) || '%'
            OR prov.nombre ILIKE '%' || BTRIM(p_buscar) || '%'
            OR ec.nombre ILIKE '%' || BTRIM(p_buscar) || '%'
            OR COALESCE(concat_ws(' ', emp.nombres, emp.apellidos), '') ILIKE '%' || BTRIM(p_buscar) || '%'
        )
    GROUP BY
        c.id_compra, c.fecha, c.id_proveedor, prov.nombre,
        c.id_metodo_pago, mp.nombre, c.id_estado_comp, ec.nombre,
        c.id_empleado, emp.id_empleado, emp.nombres, emp.apellidos,
        c.foto, c.total
    ORDER BY c.id_compra DESC
    LIMIT p_limite OFFSET p_offset;
$function$;

-- =============================================================================
-- 2. ÓRDENES DE PRODUCCIÓN (id_empleado + notificación al responsable)
-- =============================================================================

DROP FUNCTION IF EXISTS public.sp_listarempleadosproduccion();

CREATE OR REPLACE FUNCTION public.sp_listarempleadosproduccion()
RETURNS TABLE(
    id_empleado integer,
    id_usuario integer,
    nombres character varying,
    apellidos character varying,
    cargo character varying,
    correo character varying
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        e.id_empleado,
        e.id_usuario,
        e.nombres,
        e.apellidos,
        e.cargo,
        u.correo
    FROM public.tb_empleado e
    JOIN public.tb_usuario u ON u.id_usuario = e.id_usuario
    JOIN public.tb_roles r ON r.id_rol = u.id_rol
    WHERE LOWER(BTRIM(e.estado)) = 'activo'
      AND LOWER(BTRIM(u.estado)) = 'activo'
      AND r.estado = TRUE
    ORDER BY
        CASE
            WHEN translate(LOWER(BTRIM(COALESCE(e.cargo, ''))), 'áéíóúüñ', 'aeiouun') = 'produccion' THEN 0
            WHEN translate(LOWER(BTRIM(COALESCE(e.cargo, ''))), 'áéíóúüñ', 'aeiouun') = 'administrador'
                 OR LOWER(BTRIM(r.nombre)) = 'administrador' THEN 1
            ELSE 2
        END ASC,
        e.nombres ASC,
        e.apellidos ASC;
$function$;

DROP PROCEDURE IF EXISTS public.sp_insertarordenproduccion(integer, date, character varying, jsonb, integer, integer, date);

CREATE OR REPLACE PROCEDURE public.sp_insertarordenproduccion(
    IN p_id_empleado integer,
    IN p_fecha_estimada date,
    IN p_observaciones character varying,
    IN p_detalles jsonb,
    INOUT p_id_orden_produccion integer DEFAULT NULL::integer,
    IN p_id_estado_orden integer DEFAULT NULL::integer,
    IN p_fecha_inicio date DEFAULT NULL::date
)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $procedure$
DECLARE
    v_estado      integer;
    v_item        jsonb;
    v_id_variante integer;
    v_cantidad    integer;
    v_vistas      integer[] := ARRAY[]::integer[];
BEGIN
    IF p_id_empleado IS NULL THEN
        RAISE EXCEPTION 'Debe seleccionar un empleado.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.tb_empleado e
        JOIN public.tb_usuario u ON u.id_usuario = e.id_usuario
        JOIN public.tb_roles r ON r.id_rol = u.id_rol
        WHERE e.id_empleado = p_id_empleado
          AND LOWER(BTRIM(e.estado)) = 'activo'
          AND LOWER(BTRIM(u.estado)) = 'activo'
          AND r.estado = TRUE
    ) THEN
        RAISE EXCEPTION 'El empleado indicado no existe o está inactivo.'
            USING ERRCODE = '23503';
    END IF;

    IF p_fecha_estimada IS NULL THEN
        RAISE EXCEPTION 'La fecha estimada es obligatoria.'
            USING ERRCODE = '22023';
    END IF;

    IF p_fecha_estimada < CURRENT_DATE THEN
        RAISE EXCEPTION 'La fecha estimada no puede ser anterior a hoy.'
            USING ERRCODE = '22023';
    END IF;

    IF p_fecha_inicio IS NULL THEN
        RAISE EXCEPTION 'La fecha de inicio es obligatoria.'
            USING ERRCODE = '22023';
    END IF;

    IF p_fecha_inicio < (now() AT TIME ZONE 'America/Bogota')::date THEN
        RAISE EXCEPTION 'La fecha de inicio no puede ser anterior a hoy.'
            USING ERRCODE = '22023';
    END IF;

    IF p_fecha_inicio > p_fecha_estimada THEN
        RAISE EXCEPTION 'La fecha de inicio no puede ser posterior a la fecha estimada.'
            USING ERRCODE = '22023';
    END IF;

    IF p_detalles IS NULL
       OR jsonb_typeof(p_detalles) <> 'array'
       OR jsonb_array_length(p_detalles) = 0 THEN
        RAISE EXCEPTION 'Debe incluir al menos una variante de producto.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id_estado_orden INTO v_estado
    FROM public.tb_estado_orden_produccion
    WHERE lower(trim(nombre)) = 'pendiente'
    ORDER BY id_estado_orden
    LIMIT 1;

    IF v_estado IS NULL THEN
        RAISE EXCEPTION 'No existe el estado "Pendiente" en el catálogo de estados de orden.'
            USING ERRCODE = '23503';
    END IF;

    IF p_id_estado_orden IS NOT NULL AND p_id_estado_orden <> v_estado THEN
        RAISE EXCEPTION 'Una orden nueva solo puede registrarse en estado Pendiente.'
            USING ERRCODE = '55000';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_detalles)
    LOOP
        IF NOT (v_item ? 'id_producto_vari')
           OR NOT (v_item ? 'cantidad') THEN
            RAISE EXCEPTION 'Cada detalle debe contener id_producto_vari y cantidad.'
                USING ERRCODE = '22023';
        END IF;

        BEGIN
            v_id_variante := (v_item->>'id_producto_vari')::integer;
            v_cantidad := (v_item->>'cantidad')::integer;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION 'El ID de variante y la cantidad deben ser enteros.'
                USING ERRCODE = '22023';
        END;

        IF v_cantidad IS NULL OR v_cantidad <= 0 THEN
            RAISE EXCEPTION 'La cantidad de cada variante debe ser mayor que cero.'
                USING ERRCODE = '22023';
        END IF;

        IF v_id_variante = ANY (v_vistas) THEN
            RAISE EXCEPTION 'La variante % está repetida en la orden. Use una sola línea por variante.', v_id_variante
                USING ERRCODE = '22023';
        END IF;
        v_vistas := v_vistas || v_id_variante;

        IF NOT EXISTS (
            SELECT 1
            FROM public.tb_producto_variante pv
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            WHERE pv.id_producto_vari = v_id_variante
              AND pv.estado = true
              AND p.estado = true
        ) THEN
            RAISE EXCEPTION 'La variante % no existe o está inactiva.', v_id_variante
                USING ERRCODE = '23503';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.tb_producto_variante pv
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            JOIN public.tb_categorias ca ON ca.id_categoria = p.id_categoria
            WHERE pv.id_producto_vari = v_id_variante
              AND lower(trim(ca.nombre)) = 'accesorios'
        ) THEN
            RAISE EXCEPTION 'La variante % no es un accesorio; solo se producen accesorios.', v_id_variante
                USING ERRCODE = '23514';
        END IF;
    END LOOP;

    INSERT INTO public.tb_orden_produccion
        (id_empleado, fecha, fecha_estimada, fecha_inicio, observaciones, id_estado_orden)
    VALUES
        (p_id_empleado, CURRENT_DATE, p_fecha_estimada, p_fecha_inicio,
         NULLIF(trim(p_observaciones), ''), v_estado)
    RETURNING id_orden_produccion INTO p_id_orden_produccion;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_detalles)
    LOOP
        v_id_variante := (v_item->>'id_producto_vari')::integer;
        v_cantidad := (v_item->>'cantidad')::integer;

        INSERT INTO public.tb_detalle_produccion
            (id_orden_produccion, id_producto_vari, cantidad)
        VALUES
            (p_id_orden_produccion, v_id_variante, v_cantidad);
    END LOOP;
END;
$procedure$;

DROP PROCEDURE IF EXISTS public.sp_actualizarordenproduccion(integer, integer, date, character varying, jsonb, date);

CREATE OR REPLACE PROCEDURE public.sp_actualizarordenproduccion(
    IN p_id_orden_produccion integer,
    IN p_id_empleado integer,
    IN p_fecha_estimada date,
    IN p_observaciones character varying,
    IN p_detalles jsonb,
    IN p_fecha_inicio date DEFAULT NULL::date
)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $procedure$
DECLARE
    v_estado_nombre varchar;
    v_item          jsonb;
    v_id_variante   integer;
    v_cantidad      integer;
    v_vistas        integer[] := ARRAY[]::integer[];
BEGIN
    SELECT eo.nombre INTO v_estado_nombre
    FROM public.tb_orden_produccion op
    JOIN public.tb_estado_orden_produccion eo
      ON eo.id_estado_orden = op.id_estado_orden
    WHERE op.id_orden_produccion = p_id_orden_produccion
    FOR UPDATE OF op;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe la orden %.', p_id_orden_produccion
            USING ERRCODE = 'P0002';
    END IF;

    IF lower(trim(v_estado_nombre)) <> 'pendiente' THEN
        RAISE EXCEPTION 'La orden no se puede editar porque su estado es "%".', v_estado_nombre
            USING ERRCODE = '55000';
    END IF;

    IF p_id_empleado IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.tb_empleado e
        JOIN public.tb_usuario u ON u.id_usuario = e.id_usuario
        JOIN public.tb_roles r ON r.id_rol = u.id_rol
        WHERE e.id_empleado = p_id_empleado
          AND LOWER(BTRIM(e.estado)) = 'activo'
          AND LOWER(BTRIM(u.estado)) = 'activo'
          AND r.estado = TRUE
    ) THEN
        RAISE EXCEPTION 'El empleado indicado no existe o está inactivo.'
            USING ERRCODE = '23503';
    END IF;

    IF p_fecha_estimada IS NULL OR p_fecha_estimada < CURRENT_DATE THEN
        RAISE EXCEPTION 'La fecha estimada es obligatoria y no puede ser anterior a hoy.'
            USING ERRCODE = '22023';
    END IF;

    IF p_fecha_inicio IS NULL THEN
        RAISE EXCEPTION 'La fecha de inicio es obligatoria.'
            USING ERRCODE = '22023';
    END IF;

    IF p_fecha_inicio < (now() AT TIME ZONE 'America/Bogota')::date THEN
        RAISE EXCEPTION 'La fecha de inicio no puede ser anterior a hoy.'
            USING ERRCODE = '22023';
    END IF;

    IF p_fecha_inicio > p_fecha_estimada THEN
        RAISE EXCEPTION 'La fecha de inicio no puede ser posterior a la fecha estimada.'
            USING ERRCODE = '22023';
    END IF;

    IF p_detalles IS NULL
       OR jsonb_typeof(p_detalles) <> 'array'
       OR jsonb_array_length(p_detalles) = 0 THEN
        RAISE EXCEPTION 'Debe incluir al menos una variante de producto.'
            USING ERRCODE = '22023';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_detalles)
    LOOP
        IF NOT (v_item ? 'id_producto_vari')
           OR NOT (v_item ? 'cantidad') THEN
            RAISE EXCEPTION 'Cada detalle debe contener id_producto_vari y cantidad.'
                USING ERRCODE = '22023';
        END IF;

        BEGIN
            v_id_variante := (v_item->>'id_producto_vari')::integer;
            v_cantidad := (v_item->>'cantidad')::integer;
        EXCEPTION WHEN OTHERS THEN
            RAISE EXCEPTION 'Cada detalle debe incluir un ID de variante y una cantidad entera.'
                USING ERRCODE = '22023';
        END;

        IF v_cantidad IS NULL OR v_cantidad <= 0 THEN
            RAISE EXCEPTION 'Las cantidades deben ser mayores que cero.'
                USING ERRCODE = '22023';
        END IF;

        IF v_id_variante = ANY (v_vistas) THEN
            RAISE EXCEPTION 'La variante % está repetida en la orden. Use una sola línea por variante.', v_id_variante
                USING ERRCODE = '22023';
        END IF;
        v_vistas := v_vistas || v_id_variante;

        IF NOT EXISTS (
            SELECT 1
            FROM public.tb_producto_variante pv
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            WHERE pv.id_producto_vari = v_id_variante
              AND pv.estado = true
              AND p.estado = true
        ) THEN
            RAISE EXCEPTION 'La variante % no existe o está inactiva.', v_id_variante
                USING ERRCODE = '23503';
        END IF;

        IF NOT EXISTS (
            SELECT 1
            FROM public.tb_producto_variante pv
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            JOIN public.tb_categorias ca ON ca.id_categoria = p.id_categoria
            WHERE pv.id_producto_vari = v_id_variante
              AND lower(trim(ca.nombre)) = 'accesorios'
        ) THEN
            RAISE EXCEPTION 'La variante % no es un accesorio; solo se producen accesorios.', v_id_variante
                USING ERRCODE = '23514';
        END IF;
    END LOOP;

    UPDATE public.tb_orden_produccion
       SET id_empleado = p_id_empleado,
           fecha_estimada = p_fecha_estimada,
           fecha_inicio = p_fecha_inicio,
           observaciones = NULLIF(trim(p_observaciones), '')
     WHERE id_orden_produccion = p_id_orden_produccion;

    DELETE FROM public.tb_detalle_produccion
     WHERE id_orden_produccion = p_id_orden_produccion;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_detalles)
    LOOP
        INSERT INTO public.tb_detalle_produccion
            (id_orden_produccion, id_producto_vari, cantidad)
        VALUES
            (p_id_orden_produccion,
             (v_item->>'id_producto_vari')::integer,
             (v_item->>'cantidad')::integer);
    END LOOP;
END;
$procedure$;

DROP FUNCTION IF EXISTS public.sp_buscarordenproduccion(text);
DROP FUNCTION IF EXISTS public.sp_filtrarordenesproduccion(integer, date, date, integer);
DROP FUNCTION IF EXISTS public.sp_listarordenesproduccion();

CREATE OR REPLACE FUNCTION public.sp_listarordenesproduccion()
RETURNS TABLE(
    id_orden_produccion integer,
    id_empleado integer,
    empleado text,
    cargo character varying,
    fecha date,
    fecha_estimada date,
    observaciones character varying,
    id_estado_orden integer,
    estado character varying,
    total_variantes bigint,
    tiene_no_conformes boolean,
    no_conformes_pendientes bigint,
    productos text,
    codigo_orden character varying,
    fecha_inicio date,
    fecha_fin date,
    retrasada boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        op.id_orden_produccion,
        op.id_empleado,
        BTRIM(concat_ws(' ', e.nombres, e.apellidos))::text AS empleado,
        e.cargo,
        op.fecha,
        op.fecha_estimada,
        op.observaciones,
        eo.id_estado_orden,
        eo.nombre::varchar AS estado,
        count(dp.id_detalle_produccion) AS total_variantes,
        EXISTS (
            SELECT 1
            FROM public.tb_producto_no_conforme nc
            JOIN public.tb_detalle_produccion d
              ON d.id_detalle_produccion = nc.id_detalle_produccion
            WHERE d.id_orden_produccion = op.id_orden_produccion
              AND nc.estado <> 'Anulado'
        ) AS tiene_no_conformes,
        (
            SELECT count(*)
            FROM public.tb_producto_no_conforme nc
            JOIN public.tb_detalle_produccion d
              ON d.id_detalle_produccion = nc.id_detalle_produccion
            WHERE d.id_orden_produccion = op.id_orden_produccion
              AND nc.estado = 'Pendiente'
        ) AS no_conformes_pendientes,
        COALESCE((
            SELECT string_agg(
                       p.nombre || ' - ' || c.nombre || ' - ' || t.nombre
                           || ' (x' || d.cantidad || ')',
                       ' | '
                       ORDER BY d.id_detalle_produccion
                   )
            FROM public.tb_detalle_produccion d
            JOIN public.tb_producto_variante pv
              ON pv.id_producto_vari = d.id_producto_vari
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            JOIN public.tb_colores c ON c.id_color = pv.id_color
            JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
            WHERE d.id_orden_produccion = op.id_orden_produccion
        ), '')::text AS productos,
        op.codigo_orden::varchar AS codigo_orden,
        op.fecha_inicio,
        op.fecha_fin,
        (op.fecha_estimada < (now() AT TIME ZONE 'America/Bogota')::date
         AND lower(trim(eo.nombre)) IN ('pendiente', 'en proceso')) AS retrasada
    FROM public.tb_orden_produccion op
    JOIN public.tb_empleado e ON e.id_empleado = op.id_empleado
    JOIN public.tb_estado_orden_produccion eo
      ON eo.id_estado_orden = op.id_estado_orden
    LEFT JOIN public.tb_detalle_produccion dp
      ON dp.id_orden_produccion = op.id_orden_produccion
    GROUP BY
        op.id_orden_produccion, op.id_empleado, e.nombres, e.apellidos, e.cargo,
        op.fecha, op.fecha_estimada, op.observaciones,
        eo.id_estado_orden, eo.nombre,
        op.codigo_orden, op.fecha_inicio, op.fecha_fin
    ORDER BY op.id_orden_produccion DESC;
$function$;

CREATE OR REPLACE FUNCTION public.sp_buscarordenproduccion(p_filtro text)
RETURNS TABLE(
    id_orden_produccion integer,
    id_empleado integer,
    empleado text,
    cargo character varying,
    fecha date,
    fecha_estimada date,
    observaciones character varying,
    id_estado_orden integer,
    estado character varying,
    total_variantes bigint,
    tiene_no_conformes boolean,
    no_conformes_pendientes bigint,
    productos text,
    codigo_orden character varying,
    fecha_inicio date,
    fecha_fin date,
    retrasada boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT l.*
    FROM public.sp_listarordenesproduccion() l
    WHERE COALESCE(trim(p_filtro), '') = ''
       OR l.codigo_orden ILIKE '%' || trim(p_filtro) || '%'
       OR l.id_orden_produccion::text ILIKE '%' || trim(p_filtro) || '%'
       OR l.empleado ILIKE '%' || trim(p_filtro) || '%'
       OR COALESCE(l.cargo, '') ILIKE '%' || trim(p_filtro) || '%'
       OR l.productos ILIKE '%' || trim(p_filtro) || '%'
       OR to_char(l.fecha_estimada, 'YYYY-MM-DD') ILIKE '%' || trim(p_filtro) || '%'
       OR to_char(l.fecha_estimada, 'DD/MM/YYYY') ILIKE '%' || trim(p_filtro) || '%'
       OR l.estado ILIKE '%' || trim(p_filtro) || '%'
       OR COALESCE(l.observaciones, '') ILIKE '%' || trim(p_filtro) || '%'
    ORDER BY l.id_orden_produccion DESC;
$function$;

CREATE OR REPLACE FUNCTION public.sp_filtrarordenesproduccion(
    p_id_estado_orden integer DEFAULT NULL::integer,
    p_fecha_desde date DEFAULT NULL::date,
    p_fecha_hasta date DEFAULT NULL::date,
    p_id_empleado integer DEFAULT NULL::integer
)
RETURNS TABLE(
    id_orden_produccion integer,
    id_empleado integer,
    empleado text,
    cargo character varying,
    fecha date,
    fecha_estimada date,
    observaciones character varying,
    id_estado_orden integer,
    estado character varying,
    total_variantes bigint,
    tiene_no_conformes boolean,
    no_conformes_pendientes bigint,
    productos text,
    codigo_orden character varying,
    fecha_inicio date,
    fecha_fin date,
    retrasada boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT l.*
    FROM public.sp_listarordenesproduccion() l
    WHERE (p_id_estado_orden IS NULL OR l.id_estado_orden = p_id_estado_orden)
      AND (p_id_empleado IS NULL OR l.id_empleado = p_id_empleado)
      AND (p_fecha_desde IS NULL OR l.fecha >= p_fecha_desde)
      AND (p_fecha_hasta IS NULL OR l.fecha <= p_fecha_hasta)
    ORDER BY l.id_orden_produccion DESC;
$function$;

CREATE OR REPLACE FUNCTION public.sp_obtenerordenproduccionporid(p_id_orden_produccion integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $function$
DECLARE
    v_resultado jsonb;
BEGIN
    SELECT jsonb_build_object(
        'id_orden_produccion', op.id_orden_produccion,
        'id_empleado', op.id_empleado,
        'id_usuario', e.id_usuario,
        'empleado', BTRIM(concat_ws(' ', e.nombres, e.apellidos)),
        'cargo_empleado', e.cargo,
        'fecha', op.fecha,
        'fecha_estimada', op.fecha_estimada,
        'observaciones', op.observaciones,
        'id_estado_orden', eo.id_estado_orden,
        'estado', eo.nombre,
        'codigo_orden', op.codigo_orden,
        'fecha_inicio', op.fecha_inicio,
        'fecha_fin', op.fecha_fin,
        'fecha_cancelacion', op.fecha_cancelacion,
        'motivo_cancelacion', op.motivo_cancelacion,
        'retrasada', (op.fecha_estimada < (now() AT TIME ZONE 'America/Bogota')::date
                      AND lower(trim(eo.nombre)) IN ('pendiente', 'en proceso')),
        'tiene_no_conformes', EXISTS (
            SELECT 1
            FROM public.tb_producto_no_conforme nc
            JOIN public.tb_detalle_produccion d
              ON d.id_detalle_produccion = nc.id_detalle_produccion
            WHERE d.id_orden_produccion = op.id_orden_produccion
              AND nc.estado <> 'Anulado'
        ),
        'no_conformes_pendientes', (
            SELECT count(*)
            FROM public.tb_producto_no_conforme nc
            JOIN public.tb_detalle_produccion d
              ON d.id_detalle_produccion = nc.id_detalle_produccion
            WHERE d.id_orden_produccion = op.id_orden_produccion
              AND nc.estado = 'Pendiente'
        ),
        'detalles', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id_detalle_produccion', dp.id_detalle_produccion,
                    'id_producto_vari', pv.id_producto_vari,
                    'id_producto', p.id_producto,
                    'producto', p.nombre,
                    'id_color', c.id_color,
                    'color', c.nombre,
                    'id_talla', t.id_talla,
                    'talla', t.nombre,
                    'precio', pv.precio,
                    'cantidad', dp.cantidad,
                    'cantidad_no_conforme', COALESCE((
                        SELECT SUM(nc.cantidad)
                        FROM public.tb_producto_no_conforme nc
                        WHERE nc.id_detalle_produccion = dp.id_detalle_produccion
                          AND nc.estado <> 'Anulado'
                    ), 0),
                    'cantidad_no_conforme_pendiente', COALESCE((
                        SELECT SUM(nc.cantidad)
                        FROM public.tb_producto_no_conforme nc
                        WHERE nc.id_detalle_produccion = dp.id_detalle_produccion
                          AND nc.estado = 'Pendiente'
                    ), 0),
                    'cantidad_registrable_no_conforme', dp.cantidad - COALESCE((
                        SELECT SUM(nc.cantidad)
                        FROM public.tb_producto_no_conforme nc
                        WHERE nc.id_detalle_produccion = dp.id_detalle_produccion
                          AND nc.estado <> 'Anulado'
                    ), 0),
                    'no_conformes', COALESCE((
                        SELECT jsonb_agg(
                            jsonb_build_object(
                                'id_producto_no_conforme', nc.id_producto_no_conforme,
                                'cantidad', nc.cantidad,
                                'motivo', nc.motivo,
                                'id_accion', a.id_accion,
                                'accion', a.nombre,
                                'detalle_accion', nc.detalle_accion,
                                'estado', nc.estado,
                                'fecha_registro', nc.fecha_registro,
                                'fecha_cierre', nc.fecha_cierre,
                                'observacion_cierre', nc.observacion_cierre
                            )
                            ORDER BY nc.id_producto_no_conforme
                        )
                        FROM public.tb_producto_no_conforme nc
                        JOIN public.tb_accion_no_conforme a
                          ON a.id_accion = nc.id_accion
                        WHERE nc.id_detalle_produccion = dp.id_detalle_produccion
                    ), '[]'::jsonb),
                    'insumos', COALESCE((
                        SELECT jsonb_agg(
                            jsonb_build_object(
                                'id_det_insumo', i.id_insumo,
                                'id_insumo', i.id_insumo,
                                'insumo', i.nombre,
                                'cantidad_por_unidad', df.cantidad_insumos,
                                'cantidad_total_estimada',
                                    df.cantidad_insumos * dp.cantidad,
                                'cantidad_adicional_reemplazo',
                                    df.cantidad_insumos * COALESCE((
                                        SELECT SUM(nc.cantidad)
                                        FROM public.tb_producto_no_conforme nc
                                        JOIN public.tb_accion_no_conforme a
                                          ON a.id_accion = nc.id_accion
                                        WHERE nc.id_detalle_produccion = dp.id_detalle_produccion
                                          AND nc.estado = 'Resuelto'
                                          AND lower(a.nombre) = 'reemplazar'
                                    ), 0),
                                'id_tamano', i.id_tamano,
                                'tamano', tz.nombre,
                                'id_material', i.id_material,
                                'material', m.nombre,
                                'precio_unitario', i.precio_unitario,
                                'stock', i.stock
                            )
                            ORDER BY i.nombre
                        )
                        FROM public.tb_detalle_ficha df
                        JOIN public.tb_insumos i
                          ON i.id_insumo = df.id_insumo
                        LEFT JOIN public.tb_materiales m
                          ON m.id_material = i.id_material
                        LEFT JOIN public.tb_tamanos_ins tz
                          ON tz.id_tamano = i.id_tamano
                        WHERE df.id_producto_vari = pv.id_producto_vari
                    ), '[]'::jsonb)
                )
                ORDER BY dp.id_detalle_produccion
            )
            FROM public.tb_detalle_produccion dp
            JOIN public.tb_producto_variante pv
              ON pv.id_producto_vari = dp.id_producto_vari
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            JOIN public.tb_colores c ON c.id_color = pv.id_color
            JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
            WHERE dp.id_orden_produccion = op.id_orden_produccion
        ), '[]'::jsonb)
    )
    INTO v_resultado
    FROM public.tb_orden_produccion op
    JOIN public.tb_empleado e ON e.id_empleado = op.id_empleado
    JOIN public.tb_estado_orden_produccion eo
      ON eo.id_estado_orden = op.id_estado_orden
    WHERE op.id_orden_produccion = p_id_orden_produccion;

    RETURN v_resultado;
END;
$function$;

CREATE OR REPLACE PROCEDURE public.sp_cambiarestadoordenproduccion(
    IN p_id_orden_produccion integer,
    IN p_id_estado_orden integer
)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $procedure$
DECLARE
    v_estado_actual varchar;
    v_estado_nuevo  varchar;
    v_act           text;
    v_nue           text;
    v_req           record;
    v_stock         integer;
    v_insumo        varchar;
    v_precio        numeric;
    v_pendientes    bigint;
    v_codigo        varchar;
    v_responsable   integer;
    v_var           record;
    v_hoy           date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
    SELECT eo.nombre, op.codigo_orden, op.id_empleado
      INTO v_estado_actual, v_codigo, v_responsable
      FROM public.tb_orden_produccion op
      JOIN public.tb_estado_orden_produccion eo
        ON eo.id_estado_orden = op.id_estado_orden
     WHERE op.id_orden_produccion = p_id_orden_produccion
     FOR UPDATE OF op;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe la orden %.', p_id_orden_produccion
            USING ERRCODE = 'P0002';
    END IF;

    SELECT nombre INTO v_estado_nuevo
      FROM public.tb_estado_orden_produccion
     WHERE id_estado_orden = p_id_estado_orden;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el estado %.', p_id_estado_orden
            USING ERRCODE = '23503';
    END IF;

    v_act := lower(trim(v_estado_actual));
    v_nue := lower(trim(v_estado_nuevo));

    IF v_act = v_nue THEN
        RETURN;
    END IF;

    IF v_act = 'terminado' THEN
        RAISE EXCEPTION 'Una orden Terminada no puede cambiar de estado.'
            USING ERRCODE = '55000';
    END IF;

    IF v_act = 'cancelada' THEN
        RAISE EXCEPTION 'Una orden Cancelada no puede cambiar de estado.'
            USING ERRCODE = '55000';
    END IF;

    IF v_nue = 'cancelada' THEN
        RAISE EXCEPTION 'Para cancelar una orden use la acción Cancelar (requiere un motivo).'
            USING ERRCODE = '55000';
    END IF;

    IF NOT (
           (v_act = 'pendiente'  AND v_nue = 'en proceso')
        OR (v_act = 'en proceso' AND v_nue = 'terminado')
    ) THEN
        RAISE EXCEPTION 'Transición no permitida: de "%" a "%".', v_estado_actual, v_estado_nuevo
            USING ERRCODE = '55000';
    END IF;

    IF v_nue = 'terminado' THEN
        SELECT count(*) INTO v_pendientes
          FROM public.tb_producto_no_conforme nc
          JOIN public.tb_detalle_produccion dp
            ON dp.id_detalle_produccion = nc.id_detalle_produccion
         WHERE dp.id_orden_produccion = p_id_orden_produccion
           AND nc.estado = 'Pendiente';

        IF v_pendientes > 0 THEN
            RAISE EXCEPTION
                'No se puede terminar la orden: tiene % producto(s) no conforme(s) pendiente(s) por resolver.',
                v_pendientes
                USING ERRCODE = '55000';
        END IF;

        FOR v_req IN
            SELECT df.id_insumo,
                   SUM(df.cantidad_insumos * dp.cantidad)::integer AS cant_base,
                   SUM(
                       df.cantidad_insumos * COALESCE((
                           SELECT SUM(nc.cantidad)
                           FROM public.tb_producto_no_conforme nc
                           JOIN public.tb_accion_no_conforme a
                             ON a.id_accion = nc.id_accion
                           WHERE nc.id_detalle_produccion = dp.id_detalle_produccion
                             AND nc.estado = 'Resuelto'
                             AND lower(a.nombre) = 'reemplazar'
                       ), 0)
                   )::integer AS cant_reemplazo
            FROM public.tb_detalle_produccion dp
            JOIN public.tb_detalle_ficha df
              ON df.id_producto_vari = dp.id_producto_vari
            WHERE dp.id_orden_produccion = p_id_orden_produccion
            GROUP BY df.id_insumo
            ORDER BY df.id_insumo
        LOOP
            SELECT i.stock, i.nombre, COALESCE(i.precio_unitario, 0)
              INTO v_stock, v_insumo, v_precio
              FROM public.tb_insumos i
             WHERE i.id_insumo = v_req.id_insumo
             FOR UPDATE;

            IF v_stock < v_req.cant_base + v_req.cant_reemplazo THEN
                RAISE EXCEPTION
                    'Stock insuficiente del insumo "%": requerido %, disponible %.',
                    v_insumo, v_req.cant_base + v_req.cant_reemplazo, v_stock
                    USING ERRCODE = '23514';
            END IF;

            UPDATE public.tb_insumos
               SET stock = stock - (v_req.cant_base + v_req.cant_reemplazo)
             WHERE id_insumo = v_req.id_insumo;

            INSERT INTO public.tb_movimiento_insumo
                (id_insumo, tipo, cantidad, stock_resultante, origen,
                 id_origen, id_empleado, observaciones)
            VALUES
                (v_req.id_insumo, 'Salida',
                 -(v_req.cant_base + v_req.cant_reemplazo),
                 v_stock - (v_req.cant_base + v_req.cant_reemplazo),
                 'Produccion', p_id_orden_produccion, v_responsable,
                 'Consumo de la orden ' || COALESCE(v_codigo, p_id_orden_produccion::TEXT));

            INSERT INTO public.tb_costo_orden_insumo
                (id_orden_produccion, id_insumo, cantidad_base,
                 cantidad_reemplazo, precio_unitario)
            VALUES
                (p_id_orden_produccion, v_req.id_insumo, v_req.cant_base,
                 v_req.cant_reemplazo, v_precio)
            ON CONFLICT (id_orden_produccion, id_insumo) DO UPDATE
                SET cantidad_base = EXCLUDED.cantidad_base,
                    cantidad_reemplazo = EXCLUDED.cantidad_reemplazo,
                    precio_unitario = EXCLUDED.precio_unitario;
        END LOOP;

        FOR v_var IN
            SELECT dp.id_producto_vari,
                   SUM(
                       dp.cantidad - COALESCE((
                           SELECT SUM(nc.cantidad)
                           FROM public.tb_producto_no_conforme nc
                           JOIN public.tb_accion_no_conforme a
                             ON a.id_accion = nc.id_accion
                           WHERE nc.id_detalle_produccion = dp.id_detalle_produccion
                             AND nc.estado = 'Resuelto'
                             AND lower(a.nombre) = 'desechar'
                       ), 0)
                   )::integer AS buenas
            FROM public.tb_detalle_produccion dp
            WHERE dp.id_orden_produccion = p_id_orden_produccion
            GROUP BY dp.id_producto_vari
            ORDER BY dp.id_producto_vari
        LOOP
            IF v_var.buenas > 0 THEN
                UPDATE public.tb_producto_variante
                   SET stock = stock + v_var.buenas
                 WHERE id_producto_vari = v_var.id_producto_vari;
            END IF;
        END LOOP;
    END IF;

    UPDATE public.tb_orden_produccion
       SET id_estado_orden = p_id_estado_orden,
           fecha_inicio = CASE WHEN v_nue = 'en proceso' THEN v_hoy ELSE fecha_inicio END,
           fecha_fin    = CASE WHEN v_nue = 'terminado'  THEN v_hoy ELSE fecha_fin END
     WHERE id_orden_produccion = p_id_orden_produccion;
END;
$procedure$;

-- Trigger de notificación al asignar orden de producción a un empleado
CREATE OR REPLACE FUNCTION public.fn_trg_notif_asignacion_produccion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_id_usuario_dest INT;
    v_etiqueta_orden  TEXT;
BEGIN
    IF NEW.id_empleado IS NOT NULL AND (
        TG_OP = 'INSERT' OR NEW.id_empleado IS DISTINCT FROM OLD.id_empleado
    ) THEN
        SELECT e.id_usuario
          INTO v_id_usuario_dest
          FROM public.tb_empleado e
         WHERE e.id_empleado = NEW.id_empleado;

        IF v_id_usuario_dest IS NOT NULL THEN
            v_etiqueta_orden := COALESCE(NULLIF(BTRIM(NEW.codigo_orden), ''), '#' || NEW.id_orden_produccion::TEXT);
            PERFORM public.sp_crear_notificacion_usuario(
                v_id_usuario_dest,
                'asignacion_produccion',
                'Has sido asignado a la orden de producción ' || v_etiqueta_orden || '.'
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_notif_asignacion_produccion ON public.tb_orden_produccion;
CREATE TRIGGER trg_notif_asignacion_produccion
    AFTER INSERT OR UPDATE OF id_empleado ON public.tb_orden_produccion
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_notif_asignacion_produccion();

-- =============================================================================
-- 3. BAJAS DE INSUMOS (id_empleado en tb_bajas_insumo y tb_movimiento_insumo)
-- =============================================================================

DROP FUNCTION IF EXISTS public.sp_bajas_insumos_registrar(integer, integer, integer, character varying);

CREATE OR REPLACE FUNCTION public.sp_bajas_insumos_registrar(
    p_id_insumo integer,
    p_id_empleado integer,
    p_cantidad integer,
    p_motivo character varying
)
RETURNS TABLE(id_baja integer, stock_resultante integer)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_stock_actual     integer;
    v_stock_resultante integer;
    v_estado_insumo    varchar;
    v_id_baja          integer;
    v_motivo           varchar(255);
BEGIN
    IF p_id_insumo IS NULL OR p_id_insumo <= 0 THEN
        RAISE EXCEPTION 'Selecciona un insumo válido.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_empleado IS NULL OR p_id_empleado <= 0 THEN
        RAISE EXCEPTION 'El empleado no es válido.'
            USING ERRCODE = '22023';
    END IF;

    IF p_cantidad IS NULL OR p_cantidad <= 0 THEN
        RAISE EXCEPTION 'La cantidad debe ser mayor que cero.'
            USING ERRCODE = '22023';
    END IF;

    IF p_motivo IS NULL
       OR length(btrim(p_motivo)) = 0
       OR length(btrim(p_motivo)) > 255 THEN
        RAISE EXCEPTION
            'El motivo es obligatorio y debe tener máximo 255 caracteres.'
            USING ERRCODE = '22023';
    END IF;

    v_motivo := btrim(p_motivo);

    IF NOT EXISTS (
        SELECT 1
        FROM public.tb_empleado AS e
        WHERE e.id_empleado = p_id_empleado
          AND LOWER(BTRIM(e.estado)) = 'activo'
    ) THEN
        RAISE EXCEPTION 'El empleado no existe o no está activo.'
            USING ERRCODE = '22023';
    END IF;

    SELECT i.stock, i.estado
      INTO v_stock_actual, v_estado_insumo
      FROM public.tb_insumos AS i
     WHERE i.id_insumo = p_id_insumo
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El insumo seleccionado no existe.'
            USING ERRCODE = '22023';
    END IF;

    IF v_estado_insumo <> 'Activo' THEN
        RAISE EXCEPTION 'El insumo seleccionado está inactivo.'
            USING ERRCODE = '22023';
    END IF;

    IF p_cantidad > v_stock_actual THEN
        RAISE EXCEPTION
            'La cantidad supera el stock disponible. Stock actual: %.',
            v_stock_actual
            USING ERRCODE = '22023';
    END IF;

    v_stock_resultante := v_stock_actual - p_cantidad;

    INSERT INTO public.tb_bajas_insumo (
        id_insumo,
        id_empleado,
        cantidad,
        motivo,
        fecha_baja
    )
    VALUES (
        p_id_insumo,
        p_id_empleado,
        p_cantidad,
        v_motivo,
        CURRENT_DATE
    )
    RETURNING id_bajas_insumos INTO v_id_baja;

    UPDATE public.tb_insumos AS i
       SET stock = v_stock_resultante
     WHERE i.id_insumo = p_id_insumo;

    INSERT INTO public.tb_movimiento_insumo (
        id_insumo,
        tipo,
        cantidad,
        stock_resultante,
        origen,
        id_origen,
        id_empleado,
        observaciones
    )
    VALUES (
        p_id_insumo,
        'Salida',
        -p_cantidad,
        v_stock_resultante,
        'Baja',
        v_id_baja,
        p_id_empleado,
        v_motivo
    );

    RETURN QUERY
    SELECT v_id_baja, v_stock_resultante;
END;
$function$;

-- =============================================================================
-- 4. INSUMOS (sp_insumos_registrar con id_empleado en tb_movimiento_insumo)
-- =============================================================================

DROP FUNCTION IF EXISTS public.sp_insumos_registrar(text, integer, integer, integer, numeric, integer, integer, integer, text, integer);

CREATE OR REPLACE FUNCTION public.sp_insumos_registrar(
    p_nombre text,
    p_id_categoria integer,
    p_id_tamano integer,
    p_id_material integer,
    p_precio_unitario numeric,
    p_stock integer,
    p_stock_minimo integer,
    p_stock_maximo integer,
    p_foto_insumo text,
    p_id_empleado integer DEFAULT NULL::integer
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_id_insumo integer;
    v_nombre    text;
    v_foto      text;
BEGIN
    v_nombre := btrim(p_nombre);
    v_foto := NULLIF(btrim(p_foto_insumo), '');

    IF v_nombre IS NULL OR v_nombre = '' THEN
        RAISE EXCEPTION 'El nombre del insumo es obligatorio.'
            USING ERRCODE = '22023';
    END IF;

    IF char_length(v_nombre) > 60 THEN
        RAISE EXCEPTION 'El nombre no puede superar los 60 caracteres.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_categoria IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.tb_categorias WHERE id_categoria = p_id_categoria
    ) THEN
        RAISE EXCEPTION 'La categoría seleccionada no existe.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_tamano IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.tb_tamanos_ins WHERE id_tamano = p_id_tamano AND estado = true
    ) THEN
        RAISE EXCEPTION 'El tamaño seleccionado no existe o está inactivo.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_material IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.tb_materiales WHERE id_material = p_id_material AND estado = true
    ) THEN
        RAISE EXCEPTION 'El material seleccionado no existe o está inactivo.'
            USING ERRCODE = '22023';
    END IF;

    IF p_precio_unitario IS NULL
       OR p_precio_unitario < 0
       OR p_precio_unitario::text IN ('NaN', 'Infinity', '-Infinity') THEN
        RAISE EXCEPTION 'El precio debe ser un número válido mayor o igual a cero.'
            USING ERRCODE = '22023';
    END IF;

    IF p_stock IS NULL OR p_stock < 0 THEN
        RAISE EXCEPTION 'El stock inicial debe ser mayor o igual a cero.'
            USING ERRCODE = '22023';
    END IF;

    IF p_stock_minimo IS NULL OR p_stock_minimo < 0 THEN
        RAISE EXCEPTION 'El stock mínimo debe ser mayor o igual a cero.'
            USING ERRCODE = '22023';
    END IF;

    IF p_stock_maximo IS NOT NULL AND (
        p_stock_maximo < p_stock_minimo
        OR p_stock_maximo < p_stock
    ) THEN
        RAISE EXCEPTION
            'El stock máximo no puede ser menor que el mínimo ni que el stock inicial.'
            USING ERRCODE = '22023';
    END IF;

    IF v_foto IS NOT NULL AND char_length(v_foto) > 255 THEN
        RAISE EXCEPTION 'La ruta de la foto no puede superar los 255 caracteres.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_empleado IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_empleado WHERE id_empleado = p_id_empleado
    ) THEN
        RAISE EXCEPTION 'El empleado indicado no existe.'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.tb_insumos
        WHERE nombre = v_nombre
          AND id_tamano = p_id_tamano
          AND id_material = p_id_material
    ) THEN
        RAISE EXCEPTION
            'Ya existe un insumo con ese nombre, tamaño y material.'
            USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.tb_insumos (
        nombre, estado, id_categoria, id_tamano, id_material,
        precio_unitario, stock, stock_minimo, stock_maximo, foto_insumo
    ) VALUES (
        v_nombre, 'Activo', p_id_categoria, p_id_tamano, p_id_material,
        p_precio_unitario, p_stock, p_stock_minimo, p_stock_maximo, v_foto
    )
    RETURNING id_insumo INTO v_id_insumo;

    IF p_stock > 0 THEN
        INSERT INTO public.tb_movimiento_insumo (
            id_insumo, tipo, cantidad, stock_resultante, origen,
            id_origen, id_empleado, observaciones
        ) VALUES (
            v_id_insumo, 'Entrada', p_stock, p_stock, 'Ajuste Manual',
            NULL, p_id_empleado, 'Stock inicial al registrar el insumo'
        );
    END IF;

    RETURN v_id_insumo;
END;
$function$;

COMMIT;
