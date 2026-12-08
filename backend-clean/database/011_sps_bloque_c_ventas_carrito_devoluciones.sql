-- =============================================================================
-- Script 011: Procedimientos y funciones del Bloque C
--             (Ventas, Carrito, Checkout y Devoluciones)
-- Fecha: 2026-12-08
-- Prerrequisito: Scripts 007, 008, 009 y 010 ejecutados.
-- Rollback: 011_sps_bloque_c_ventas_carrito_devoluciones_rollback.sql
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. CLIENTE GENERAL Y FICHA ESPEJO DE CLIENTE PARA TIENDA ONLINE
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sp_obtener_cliente_general()
RETURNS integer
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT id_cliente
    FROM public.tb_cliente
    WHERE es_cliente_general = TRUE
    ORDER BY id_cliente
    LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.sp_asegurar_cliente_usuario(p_id_usuario integer)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_id_cliente     INTEGER;
    v_estado_cliente VARCHAR(20);
    v_correo         VARCHAR(150);
    v_estado_usuario VARCHAR(20);
    v_emp            RECORD;
    v_id_existente   INTEGER;
BEGIN
    IF p_id_usuario IS NULL OR p_id_usuario <= 0 THEN
        RAISE EXCEPTION 'El ID de usuario es obligatorio.'
            USING ERRCODE = '22023';
    END IF;

    -- 1. Si ya tiene ficha de cliente enlazada, reutilizarla
    SELECT c.id_cliente, c.estado
      INTO v_id_cliente, v_estado_cliente
      FROM public.tb_cliente c
     WHERE c.id_usuario = p_id_usuario
     LIMIT 1;

    IF v_id_cliente IS NOT NULL THEN
        IF LOWER(BTRIM(COALESCE(v_estado_cliente, ''))) <> 'activo' THEN
            RAISE EXCEPTION 'Tu ficha de cliente está inactiva. Comunícate con la tienda.'
                USING ERRCODE = '55000';
        END IF;
        RETURN v_id_cliente;
    END IF;

    -- 2. Validar cuenta de usuario activa
    SELECT u.correo, u.estado
      INTO v_correo, v_estado_usuario
      FROM public.tb_usuario u
     WHERE u.id_usuario = p_id_usuario;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe la cuenta de usuario indicada.'
            USING ERRCODE = '23503';
    END IF;

    IF LOWER(BTRIM(COALESCE(v_estado_usuario, ''))) <> 'activo' THEN
        RAISE EXCEPTION 'Tu cuenta de usuario no está activa para realizar compras.'
            USING ERRCODE = '55000';
    END IF;

    -- 3. Si es un empleado sin ficha de cliente, crear (o enlazar) ficha espejo con sus datos
    SELECT e.id_tipodoc, e.documento, e.nombres, e.apellidos, e.telefono, e.direccion
      INTO v_emp
      FROM public.tb_empleado e
     WHERE e.id_usuario = p_id_usuario
     LIMIT 1;

    IF FOUND THEN
        IF NULLIF(BTRIM(COALESCE(v_emp.documento, '')), '') IS NOT NULL THEN
            SELECT c.id_cliente
              INTO v_id_existente
              FROM public.tb_cliente c
             WHERE BTRIM(c.documento) = BTRIM(v_emp.documento)
               AND c.id_usuario IS NULL
             LIMIT 1;
        END IF;

        IF v_id_existente IS NOT NULL THEN
            UPDATE public.tb_cliente
               SET id_usuario = p_id_usuario,
                   correo_contacto = v_correo,
                   estado = 'Activo'
             WHERE id_cliente = v_id_existente
            RETURNING id_cliente INTO v_id_cliente;
        ELSE
            INSERT INTO public.tb_cliente (
                id_usuario, id_tipodoc, documento, nombres, apellidos,
                telefono, correo_contacto, direccion, genero,
                origen, estado, es_cliente_general
            ) VALUES (
                p_id_usuario,
                v_emp.id_tipodoc,
                NULLIF(BTRIM(COALESCE(v_emp.documento, '')), ''),
                BTRIM(v_emp.nombres),
                COALESCE(BTRIM(v_emp.apellidos), ''),
                NULLIF(BTRIM(COALESCE(v_emp.telefono, '')), ''),
                v_correo,
                NULLIF(BTRIM(COALESCE(v_emp.direccion, '')), ''),
                NULL,
                'Tienda online',
                'Activo',
                FALSE
            )
            RETURNING id_cliente INTO v_id_cliente;
        END IF;

        RETURN v_id_cliente;
    END IF;

    -- 4. Caso borde: cuenta activa sin empleado ni cliente previo
    INSERT INTO public.tb_cliente (
        id_usuario, nombres, apellidos, correo_contacto,
        origen, estado, es_cliente_general
    ) VALUES (
        p_id_usuario,
        COALESCE(NULLIF(BTRIM(split_part(v_correo, '@', 1)), ''), 'Cliente'),
        '',
        v_correo,
        'Tienda online',
        'Activo',
        FALSE
    )
    RETURNING id_cliente INTO v_id_cliente;

    RETURN v_id_cliente;
END;
$function$;

-- =============================================================================
-- 2. VENTAS: CLIENTES, REGISTRO, LISTADO, CONSULTA Y TRIGGER DE NOTIFICACIONES
-- =============================================================================

DROP FUNCTION IF EXISTS public.sp_listar_clientes_venta();

CREATE OR REPLACE FUNCTION public.sp_listar_clientes_venta()
RETURNS TABLE(
    id integer,
    nombre text,
    email character varying,
    documento character varying,
    telefono character varying,
    origen character varying,
    tiene_cuenta boolean,
    es_cliente_general boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        c.id_cliente AS id,
        BTRIM(concat_ws(' ', c.nombres, c.apellidos)) AS nombre,
        COALESCE(u.correo, c.correo_contacto)::VARCHAR AS email,
        c.documento,
        c.telefono,
        c.origen,
        (c.id_usuario IS NOT NULL) AS tiene_cuenta,
        c.es_cliente_general
    FROM public.tb_cliente c
    LEFT JOIN public.tb_usuario u ON u.id_usuario = c.id_usuario
    WHERE LOWER(BTRIM(c.estado)) = 'activo'
       OR c.es_cliente_general = TRUE
    ORDER BY
        c.es_cliente_general DESC,
        c.nombres ASC,
        c.apellidos ASC;
$function$;

DROP FUNCTION IF EXISTS public.sp_insertarventa(integer, integer, character varying, date, integer, json);
DROP FUNCTION IF EXISTS public.sp_registrar_venta(integer, integer, character varying, date, integer, json);

CREATE OR REPLACE FUNCTION public.sp_registrar_venta(
    p_id_cliente integer,
    p_id_metodo_pago integer,
    p_foto_comprobante character varying,
    p_fecha_entrega date,
    p_id_estado_comp integer,
    p_detalles json,
    p_id_empleado integer DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_id_venta      INTEGER;
    v_cliente       INTEGER := p_id_cliente;
    v_estado        INTEGER;
    v_nombre_estado VARCHAR;
    v_total         NUMERIC(12,2);
BEGIN
    IF v_cliente IS NULL THEN
        SELECT id_cliente INTO v_cliente
        FROM public.tb_cliente
        WHERE es_cliente_general = TRUE
        ORDER BY id_cliente
        LIMIT 1;

        IF v_cliente IS NULL THEN
            RAISE EXCEPTION 'No existe el registro "Cliente General" para ventas de mostrador.'
                USING ERRCODE = '23503';
        END IF;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.tb_cliente
        WHERE id_cliente = v_cliente
          AND LOWER(BTRIM(estado)) = 'activo'
    ) THEN
        RAISE EXCEPTION 'El cliente indicado no existe o está inactivo.'
            USING ERRCODE = '23503';
    END IF;

    IF p_id_empleado IS NOT NULL AND NOT EXISTS (
        SELECT 1
        FROM public.tb_empleado
        WHERE id_empleado = p_id_empleado
          AND LOWER(BTRIM(estado)) = 'activo'
    ) THEN
        RAISE EXCEPTION 'El empleado indicado no existe o está inactivo.'
            USING ERRCODE = '23503';
    END IF;

    IF p_id_metodo_pago IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.tb_metodo_pago
        WHERE id_metodo_pago = p_id_metodo_pago
          AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'El método de pago indicado no existe o está inactivo.'
            USING ERRCODE = '23503';
    END IF;

    IF p_fecha_entrega IS NOT NULL AND p_fecha_entrega < CURRENT_DATE THEN
        RAISE EXCEPTION 'La fecha de entrega no puede ser anterior a hoy.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_estado_comp IS NULL THEN
        SELECT id_estado_Comp INTO v_estado
        FROM public.tb_estado_Comp
        WHERE LOWER(BTRIM(nombre)) = 'pendiente'
        ORDER BY id_estado_Comp
        LIMIT 1;

        IF v_estado IS NULL THEN
            RAISE EXCEPTION 'No existe el estado "Pendiente" en el catálogo.'
                USING ERRCODE = '23503';
        END IF;
    ELSE
        SELECT id_estado_Comp, nombre
          INTO v_estado, v_nombre_estado
          FROM public.tb_estado_Comp
         WHERE id_estado_Comp = p_id_estado_comp;

        IF v_estado IS NULL THEN
            RAISE EXCEPTION 'El estado indicado no existe.'
                USING ERRCODE = '23503';
        END IF;

        IF LOWER(BTRIM(v_nombre_estado)) = 'cancelada' THEN
            RAISE EXCEPTION 'No se puede registrar una venta ya cancelada.'
                USING ERRCODE = '22023';
        END IF;
    END IF;

    INSERT INTO public.tb_ventas (
        id_cliente,
        id_empleado,
        fecha,
        id_metodo_pago,
        foto_comprobante,
        costo_total,
        fecha_entrega,
        id_estado_Comp
    ) VALUES (
        v_cliente,
        p_id_empleado,
        CURRENT_DATE,
        p_id_metodo_pago,
        NULLIF(BTRIM(p_foto_comprobante), ''),
        0,
        p_fecha_entrega,
        v_estado
    )
    RETURNING id_venta INTO v_id_venta;

    v_total := public.fn_cargar_detalles_venta(v_id_venta, p_detalles::JSONB);

    UPDATE public.tb_ventas
       SET costo_total = v_total
     WHERE id_venta = v_id_venta;

    RETURN v_id_venta;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sp_insertarventa(
    p_id_cliente integer,
    p_id_metodo_pago integer,
    p_foto_comprobante character varying,
    p_fecha_entrega date,
    p_id_estado_comp integer,
    p_detalles json,
    p_id_empleado integer DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
    RETURN public.sp_registrar_venta(
        p_id_cliente,
        p_id_metodo_pago,
        p_foto_comprobante,
        p_fecha_entrega,
        p_id_estado_comp,
        p_detalles,
        p_id_empleado
    );
END;
$function$;

DROP FUNCTION IF EXISTS public.sp_listarventas(integer, integer, integer, date, date, text);
DROP FUNCTION IF EXISTS public.sp_listar_ventas(integer, integer, integer, date, date, text);

CREATE OR REPLACE FUNCTION public.sp_listar_ventas(
    p_id_cliente integer DEFAULT NULL,
    p_id_estado_comp integer DEFAULT NULL,
    p_id_metodo_pago integer DEFAULT NULL,
    p_fecha_desde date DEFAULT NULL,
    p_fecha_hasta date DEFAULT NULL,
    p_buscar text DEFAULT NULL
)
RETURNS TABLE(
    id_venta integer,
    id_cliente integer,
    cliente text,
    id_empleado integer,
    empleado text,
    fecha date,
    id_metodo_pago integer,
    metodo_pago character varying,
    id_estado_comp integer,
    estado character varying,
    costo_total numeric,
    fecha_entrega date,
    foto_comprobante character varying,
    total_items bigint
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        v.id_venta,
        v.id_cliente,
        BTRIM(concat_ws(' ', c.nombres, c.apellidos))::TEXT AS cliente,
        v.id_empleado,
        CASE
            WHEN emp.id_empleado IS NULL THEN NULL
            ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))::TEXT
        END AS empleado,
        v.fecha,
        v.id_metodo_pago,
        mp.nombre,
        e.id_estado_Comp,
        e.nombre,
        v.costo_total,
        v.fecha_entrega,
        v.foto_comprobante,
        COALESCE(SUM(dv.cantidad), 0)::BIGINT AS total_items
    FROM public.tb_ventas v
    JOIN public.tb_cliente c ON c.id_cliente = v.id_cliente
    LEFT JOIN public.tb_empleado emp ON emp.id_empleado = v.id_empleado
    JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
    JOIN public.tb_estado_Comp e ON e.id_estado_Comp = v.id_estado_Comp
    LEFT JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
    WHERE (p_id_cliente IS NULL OR v.id_cliente = p_id_cliente)
      AND (p_id_estado_comp IS NULL OR v.id_estado_Comp = p_id_estado_comp)
      AND (p_id_metodo_pago IS NULL OR v.id_metodo_pago = p_id_metodo_pago)
      AND (p_fecha_desde IS NULL OR v.fecha >= p_fecha_desde)
      AND (p_fecha_hasta IS NULL OR v.fecha <= p_fecha_hasta)
      AND (
          COALESCE(BTRIM(p_buscar), '') = ''
          OR v.id_venta::TEXT = BTRIM(p_buscar)
          OR ('VT-' || LPAD(v.id_venta::TEXT, 3, '0')) ILIKE '%' || BTRIM(p_buscar) || '%'
          OR ('VT-' || v.id_venta::TEXT) ILIKE '%' || BTRIM(p_buscar) || '%'
          OR concat_ws(' ', c.nombres, c.apellidos) ILIKE '%' || BTRIM(p_buscar) || '%'
          OR COALESCE(c.documento, '') ILIKE '%' || BTRIM(p_buscar) || '%'
          OR COALESCE(concat_ws(' ', emp.nombres, emp.apellidos), '') ILIKE '%' || BTRIM(p_buscar) || '%'
          OR mp.nombre ILIKE '%' || BTRIM(p_buscar) || '%'
          OR e.nombre ILIKE '%' || BTRIM(p_buscar) || '%'
          OR v.fecha::TEXT ILIKE '%' || BTRIM(p_buscar) || '%'
      )
    GROUP BY
        v.id_venta, v.id_cliente, c.nombres, c.apellidos,
        v.id_empleado, emp.id_empleado, emp.nombres, emp.apellidos,
        v.fecha, v.id_metodo_pago, mp.nombre,
        e.id_estado_Comp, e.nombre, v.costo_total,
        v.fecha_entrega, v.foto_comprobante
    ORDER BY v.id_venta DESC;
$function$;

CREATE OR REPLACE FUNCTION public.sp_listarventas(
    p_id_cliente integer DEFAULT NULL,
    p_id_estado_comp integer DEFAULT NULL,
    p_id_metodo_pago integer DEFAULT NULL,
    p_fecha_desde date DEFAULT NULL,
    p_fecha_hasta date DEFAULT NULL,
    p_buscar text DEFAULT NULL
)
RETURNS TABLE(
    id_venta integer,
    id_cliente integer,
    cliente text,
    id_empleado integer,
    empleado text,
    fecha date,
    id_metodo_pago integer,
    metodo_pago character varying,
    id_estado_comp integer,
    estado character varying,
    costo_total numeric,
    fecha_entrega date,
    foto_comprobante character varying,
    total_items bigint
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT *
    FROM public.sp_listar_ventas(
        p_id_cliente,
        p_id_estado_comp,
        p_id_metodo_pago,
        p_fecha_desde,
        p_fecha_hasta,
        p_buscar
    )
    ORDER BY fecha DESC, id_venta DESC;
$function$;

CREATE OR REPLACE FUNCTION public.sp_obtener_venta(p_id_venta integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'id_venta', v.id_venta,
        'id_cliente', v.id_cliente,
        'id_usuario_cliente', c.id_usuario,
        'cliente', BTRIM(concat_ws(' ', c.nombres, c.apellidos)),
        'correo', COALESCE(uc.correo, c.correo_contacto),
        'telefono', c.telefono,
        'direccion', c.direccion,
        'documento', c.documento,
        'origen_cliente', c.origen,
        'es_cliente_general', c.es_cliente_general,
        'id_empleado', v.id_empleado,
        'empleado', CASE
            WHEN emp.id_empleado IS NULL THEN NULL
            ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))
        END,
        'cargo_empleado', emp.cargo,
        'fecha', v.fecha,
        'id_metodo_pago', mp.id_metodo_pago,
        'metodo_pago', mp.nombre,
        'id_estado_comp', e.id_estado_Comp,
        'estado', e.nombre,
        'costo_total', v.costo_total,
        'fecha_entrega', v.fecha_entrega,
        'foto_comprobante', v.foto_comprobante,
        'detalles', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id_det_venta', dv.id_det_venta,
                    'id_producto_vari', pv.id_producto_Vari,
                    'id_producto', p.id_producto,
                    'producto', p.nombre,
                    'color', col.nombre,
                    'talla', t.nombre,
                    'foto_producto', pv.foto_producto,
                    'cantidad', dv.cantidad,
                    'precio_unitario', dv.precio_unitario,
                    'costo_unitario', dv.costo_unitario,
                    'subtotal', dv.cantidad * dv.precio_unitario
                )
                ORDER BY dv.id_det_venta
            )
            FROM public.tb_det_ventas dv
            JOIN public.tb_producto_variante pv ON pv.id_producto_Vari = dv.id_producto_Vari
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            JOIN public.tb_colores col ON col.id_color = pv.id_color
            JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
            WHERE dv.id_ventas = v.id_venta
        ), '[]'::jsonb)
    )
    FROM public.tb_ventas v
    JOIN public.tb_cliente c ON c.id_cliente = v.id_cliente
    LEFT JOIN public.tb_usuario uc ON uc.id_usuario = c.id_usuario
    LEFT JOIN public.tb_empleado emp ON emp.id_empleado = v.id_empleado
    JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
    JOIN public.tb_estado_Comp e ON e.id_estado_Comp = v.id_estado_Comp
    WHERE v.id_venta = p_id_venta;
$function$;

CREATE OR REPLACE FUNCTION public.fn_trg_notif_ventas()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_estado_nombre      TEXT;
    v_estado_norm        TEXT;
    v_id_usuario_cliente INTEGER;
BEGIN
    SELECT ec.nombre
      INTO v_estado_nombre
      FROM public.tb_estado_comp ec
     WHERE ec.id_estado_comp = NEW.id_estado_comp;

    v_estado_nombre := COALESCE(NULLIF(BTRIM(v_estado_nombre), ''), 'Pendiente');
    v_estado_norm := LOWER(v_estado_nombre);

    -- EVENTO 1: Nueva venta pendiente por confirmar pago
    IF TG_OP = 'INSERT' THEN
        IF v_estado_norm LIKE '%pendient%'
           OR v_estado_norm LIKE '%confirm%'
           OR NEW.id_estado_comp = 2 THEN
            PERFORM public.sp_notificar_por_permiso_modulo(
                'Ventas',
                'pago_pendiente',
                'Nueva venta #' || NEW.id_venta || ' pendiente por confirmar pago.'
            );
        END IF;

        RETURN NEW;
    END IF;

    -- EVENTO 3: Cambio de estado en pedido/compra del cliente (solo si el cliente tiene cuenta)
    IF TG_OP = 'UPDATE' AND NEW.id_estado_comp IS DISTINCT FROM OLD.id_estado_comp THEN
        SELECT c.id_usuario
          INTO v_id_usuario_cliente
          FROM public.tb_cliente c
         WHERE c.id_cliente = NEW.id_cliente;

        IF v_id_usuario_cliente IS NOT NULL THEN
            PERFORM public.sp_crear_notificacion_usuario(
                v_id_usuario_cliente,
                'estado_pedido',
                'Tu pedido #' || NEW.id_venta || ' ha cambiado de estado a: ' || v_estado_nombre || '.'
            );
        END IF;

        IF v_estado_norm LIKE '%pendient%' OR v_estado_norm LIKE '%confirm%' THEN
            PERFORM public.sp_notificar_por_permiso_modulo(
                'Ventas',
                'pago_pendiente',
                'Nueva venta #' || NEW.id_venta || ' pendiente por confirmar pago.'
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

-- =============================================================================
-- 3. DEVOLUCIONES: REGISTRO, COMPLETADO, LISTADO, BÚSQUEDA, FILTRO Y DETALLE
-- =============================================================================

DROP PROCEDURE IF EXISTS public.sp_insertardevolucion(integer, integer, integer, character varying, date, integer, boolean);

CREATE OR REPLACE PROCEDURE public.sp_insertardevolucion(
    INOUT p_id_devoluciones integer,
    IN p_id_det_venta integer,
    IN p_cantidad integer,
    IN p_observaciones character varying,
    IN p_fecha_devolucion date,
    IN p_id_motivo integer,
    IN p_reintegra_stock boolean DEFAULT true,
    IN p_id_empleado integer DEFAULT NULL
)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $procedure$
DECLARE
    v_cantidad_vendida  INTEGER;
    v_id_variante       INTEGER;
    v_cantidad_devuelta INTEGER;
    v_disponible        INTEGER;
    v_reintegra         BOOLEAN := COALESCE(p_reintegra_stock, TRUE);
BEGIN
    IF p_cantidad IS NULL OR p_cantidad <= 0 THEN
        RAISE EXCEPTION 'La cantidad devuelta debe ser mayor que cero.';
    END IF;

    IF p_fecha_devolucion IS NULL THEN
        RAISE EXCEPTION 'La fecha de devolución es obligatoria.';
    END IF;

    IF p_id_motivo IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.tb_motivo WHERE id_motivo = p_id_motivo
    ) THEN
        RAISE EXCEPTION 'El motivo indicado no existe.';
    END IF;

    IF p_id_empleado IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_empleado WHERE id_empleado = p_id_empleado
    ) THEN
        RAISE EXCEPTION 'El empleado indicado no existe.'
            USING ERRCODE = '23503';
    END IF;

    SELECT dv.cantidad, dv.id_producto_vari
      INTO v_cantidad_vendida, v_id_variante
      FROM public.tb_det_ventas dv
     WHERE dv.id_det_venta = p_id_det_venta
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el detalle de venta %.', p_id_det_venta;
    END IF;

    SELECT COALESCE(SUM(d.cantidad), 0)::INTEGER
      INTO v_cantidad_devuelta
      FROM public.tb_devoluciones d
     WHERE d.id_det_venta = p_id_det_venta
       AND d.estado <> 'Anulada';

    v_disponible := v_cantidad_vendida - v_cantidad_devuelta;

    IF p_cantidad > v_disponible THEN
        RAISE EXCEPTION 'Cantidad insuficiente. Disponible para devolver: %, solicitada: %.',
            v_disponible, p_cantidad;
    END IF;

    INSERT INTO public.tb_devoluciones (
        id_det_venta, cantidad, observaciones, fecha_devolucion,
        id_motivo, estado, reintegra_stock, id_empleado
    ) VALUES (
        p_id_det_venta,
        p_cantidad,
        NULLIF(BTRIM(p_observaciones), ''),
        p_fecha_devolucion,
        p_id_motivo,
        'Registrada',
        v_reintegra,
        p_id_empleado
    )
    RETURNING id_devoluciones INTO p_id_devoluciones;

    IF v_reintegra THEN
        UPDATE public.tb_producto_variante
           SET stock = stock + p_cantidad
         WHERE id_producto_vari = v_id_variante;
    END IF;
END;
$procedure$;

DROP PROCEDURE IF EXISTS public.sp_completardevolucion(integer, integer);

CREATE OR REPLACE PROCEDURE public.sp_completardevolucion(
    IN p_id_devolucion integer,
    IN p_id_empleado integer DEFAULT NULL
)
LANGUAGE plpgsql
SET search_path TO 'public'
AS $procedure$
DECLARE
    v_estado         VARCHAR;
    v_cantidad       INTEGER;
    v_precio_orig    NUMERIC;
    v_id_vari_orig   INTEGER;
    v_categoria      VARCHAR;
    v_id_vari_cambio INTEGER;
    v_stock          INTEGER;
    v_precio_cambio  NUMERIC;
    v_dif            NUMERIC := NULL;
    v_hoy            DATE := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
    IF p_id_empleado IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_empleado WHERE id_empleado = p_id_empleado
    ) THEN
        RAISE EXCEPTION 'El empleado indicado no existe.'
            USING ERRCODE = '23503';
    END IF;

    SELECT d.estado, d.cantidad, dv.precio_unitario, dv.id_producto_vari,
           t.categoria, d.id_producto_vari_cambio
      INTO v_estado, v_cantidad, v_precio_orig, v_id_vari_orig,
           v_categoria, v_id_vari_cambio
      FROM public.tb_devoluciones d
      JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
      LEFT JOIN public.tb_tipo_resolucion t ON t.id_tipo_resolucion = d.id_tipo_resolucion
     WHERE d.id_devoluciones = p_id_devolucion
     FOR UPDATE OF d;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe la devolución %.', p_id_devolucion
            USING ERRCODE = 'P0002';
    END IF;

    IF v_estado = 'Registrada' THEN
        RAISE EXCEPTION 'Defina la resolución de la devolución antes de marcarla como realizada.'
            USING ERRCODE = '55000';
    END IF;

    IF v_estado <> 'En gestión' THEN
        RAISE EXCEPTION 'La devolución está % y no se puede marcar como realizada.', lower(v_estado)
            USING ERRCODE = '55000';
    END IF;

    IF v_categoria = 'Cambio' THEN
        SELECT pv.stock, pv.precio
          INTO v_stock, v_precio_cambio
          FROM public.tb_producto_variante pv
         WHERE pv.id_producto_vari = v_id_vari_cambio
         FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'No existe el producto de reemplazo.'
                USING ERRCODE = '23503';
        END IF;

        IF v_stock < v_cantidad THEN
            RAISE EXCEPTION 'Stock insuficiente del producto de reemplazo: disponible %, requerido %.',
                v_stock, v_cantidad
                USING ERRCODE = '23514';
        END IF;

        UPDATE public.tb_producto_variante
           SET stock = stock - v_cantidad
         WHERE id_producto_vari = v_id_vari_cambio;

        IF v_id_vari_cambio = v_id_vari_orig THEN
            v_dif := 0;
        ELSE
            v_dif := round((v_precio_cambio - v_precio_orig) * v_cantidad, 2);
        END IF;
    END IF;

    UPDATE public.tb_devoluciones
       SET estado = 'Completada',
           fecha_realizacion = v_hoy,
           diferencia_cambio = v_dif,
           id_empleado = COALESCE(p_id_empleado, id_empleado)
     WHERE id_devoluciones = p_id_devolucion;
END;
$procedure$;

DROP FUNCTION IF EXISTS public.sp_listardevoluciones();

CREATE OR REPLACE FUNCTION public.sp_listardevoluciones()
RETURNS TABLE(
    id_devoluciones integer,
    id_det_venta integer,
    id_venta integer,
    fecha_venta date,
    id_cliente integer,
    cliente character varying,
    id_empleado integer,
    empleado character varying,
    producto character varying,
    color character varying,
    talla character varying,
    cantidad_disponible_detalle integer,
    cantidad_devuelta integer,
    fecha_devolucion date,
    observaciones character varying,
    id_motivo integer,
    motivo character varying,
    estado character varying,
    reintegra_stock boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        d.id_devoluciones,
        dv.id_det_venta,
        v.id_venta,
        v.fecha,
        cl.id_cliente,
        BTRIM(concat_ws(' ', cl.nombres, cl.apellidos))::VARCHAR,
        d.id_empleado,
        CASE
            WHEN emp.id_empleado IS NULL THEN NULL
            ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))::VARCHAR
        END,
        p.nombre::VARCHAR,
        c.nombre::VARCHAR,
        t.nombre::VARCHAR,
        (dv.cantidad - COALESCE((
            SELECT SUM(x.cantidad)
            FROM public.tb_devoluciones x
            WHERE x.id_det_venta = dv.id_det_venta
              AND x.estado <> 'Anulada'
        ), 0))::INTEGER,
        d.cantidad,
        d.fecha_devolucion,
        d.observaciones,
        m.id_motivo,
        m.nombre::VARCHAR,
        d.estado::VARCHAR,
        d.reintegra_stock
    FROM public.tb_devoluciones d
    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
    JOIN public.tb_cliente cl ON cl.id_cliente = v.id_cliente
    LEFT JOIN public.tb_empleado emp ON emp.id_empleado = d.id_empleado
    JOIN public.tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
    JOIN public.tb_colores c ON c.id_color = pv.id_color
    JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
    JOIN public.tb_motivo m ON m.id_motivo = d.id_motivo
    ORDER BY d.fecha_devolucion DESC, d.id_devoluciones DESC;
$function$;

DROP FUNCTION IF EXISTS public.sp_buscardevolucion_v2(text);
DROP FUNCTION IF EXISTS public.sp_filtrardevoluciones_v2(date, date, integer, character varying, integer);
DROP FUNCTION IF EXISTS public.sp_listardevoluciones_v2();

CREATE OR REPLACE FUNCTION public.sp_listardevoluciones_v2()
RETURNS TABLE(
    id_devoluciones integer,
    codigo_devolucion character varying,
    id_venta integer,
    codigo_venta text,
    id_cliente integer,
    cliente text,
    id_empleado integer,
    empleado text,
    fecha_devolucion date,
    producto text,
    cantidad integer,
    estado character varying,
    id_motivo integer,
    motivo character varying,
    id_tipo_resolucion integer,
    tipo_resolucion character varying,
    puede_editar boolean,
    puede_recibo boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        d.id_devoluciones,
        d.codigo_devolucion::varchar,
        v.id_venta,
        ('V' || lpad(v.id_venta::text, 4, '0'))::text,
        cl.id_cliente,
        BTRIM(concat_ws(' ', cl.nombres, cl.apellidos))::text,
        d.id_empleado,
        CASE
            WHEN emp.id_empleado IS NULL THEN NULL
            ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))::text
        END,
        d.fecha_devolucion,
        (p.nombre || ' - ' || c.nombre || ' - ' || t.nombre)::text,
        d.cantidad,
        d.estado::varchar,
        m.id_motivo,
        m.nombre::varchar,
        tr.id_tipo_resolucion,
        tr.nombre::varchar,
        d.estado IN ('Registrada', 'En gestión'),
        d.estado = 'Completada'
    FROM public.tb_devoluciones d
    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
    JOIN public.tb_cliente cl ON cl.id_cliente = v.id_cliente
    LEFT JOIN public.tb_empleado emp ON emp.id_empleado = d.id_empleado
    JOIN public.tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
    JOIN public.tb_colores c ON c.id_color = pv.id_color
    JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
    JOIN public.tb_motivo m ON m.id_motivo = d.id_motivo
    LEFT JOIN public.tb_tipo_resolucion tr ON tr.id_tipo_resolucion = d.id_tipo_resolucion
    ORDER BY d.fecha_devolucion DESC, d.id_devoluciones DESC;
$function$;

CREATE OR REPLACE FUNCTION public.sp_buscardevolucion_v2(p_filtro text)
RETURNS TABLE(
    id_devoluciones integer,
    codigo_devolucion character varying,
    id_venta integer,
    codigo_venta text,
    id_cliente integer,
    cliente text,
    id_empleado integer,
    empleado text,
    fecha_devolucion date,
    producto text,
    cantidad integer,
    estado character varying,
    id_motivo integer,
    motivo character varying,
    id_tipo_resolucion integer,
    tipo_resolucion character varying,
    puede_editar boolean,
    puede_recibo boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT l.*
    FROM public.sp_listardevoluciones_v2() l
    WHERE COALESCE(trim(p_filtro), '') = ''
       OR l.codigo_venta ILIKE '%' || trim(p_filtro) || '%'
       OR l.id_venta::text ILIKE '%' || trim(p_filtro) || '%'
       OR l.codigo_devolucion ILIKE '%' || trim(p_filtro) || '%'
       OR l.cliente ILIKE '%' || trim(p_filtro) || '%'
       OR COALESCE(l.empleado, '') ILIKE '%' || trim(p_filtro) || '%'
       OR l.producto ILIKE '%' || trim(p_filtro) || '%'
       OR l.estado ILIKE '%' || trim(p_filtro) || '%'
       OR l.motivo ILIKE '%' || trim(p_filtro) || '%'
       OR COALESCE(l.tipo_resolucion, '') ILIKE '%' || trim(p_filtro) || '%'
       OR to_char(l.fecha_devolucion, 'YYYY-MM-DD') ILIKE '%' || trim(p_filtro) || '%'
       OR to_char(l.fecha_devolucion, 'DD/MM/YYYY') ILIKE '%' || trim(p_filtro) || '%'
    ORDER BY l.fecha_devolucion DESC, l.id_devoluciones DESC;
$function$;

CREATE OR REPLACE FUNCTION public.sp_filtrardevoluciones_v2(
    p_fecha_desde date DEFAULT NULL,
    p_fecha_hasta date DEFAULT NULL,
    p_id_motivo integer DEFAULT NULL,
    p_estado character varying DEFAULT NULL,
    p_id_tipo_resolucion integer DEFAULT NULL
)
RETURNS TABLE(
    id_devoluciones integer,
    codigo_devolucion character varying,
    id_venta integer,
    codigo_venta text,
    id_cliente integer,
    cliente text,
    id_empleado integer,
    empleado text,
    fecha_devolucion date,
    producto text,
    cantidad integer,
    estado character varying,
    id_motivo integer,
    motivo character varying,
    id_tipo_resolucion integer,
    tipo_resolucion character varying,
    puede_editar boolean,
    puede_recibo boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT l.*
    FROM public.sp_listardevoluciones_v2() l
    WHERE (p_fecha_desde IS NULL OR l.fecha_devolucion >= p_fecha_desde)
      AND (p_fecha_hasta IS NULL OR l.fecha_devolucion <= p_fecha_hasta)
      AND (p_id_motivo IS NULL OR l.id_motivo = p_id_motivo)
      AND (p_estado IS NULL OR l.estado = p_estado)
      AND (p_id_tipo_resolucion IS NULL OR l.id_tipo_resolucion = p_id_tipo_resolucion)
    ORDER BY l.fecha_devolucion DESC, l.id_devoluciones DESC;
$function$;

DROP FUNCTION IF EXISTS public.sp_obtenerdevolucionporid(integer);

CREATE OR REPLACE FUNCTION public.sp_obtenerdevolucionporid(p_id_devoluciones integer)
RETURNS TABLE(
    id_devoluciones integer,
    id_det_venta integer,
    id_venta integer,
    fecha_venta date,
    id_cliente integer,
    cliente character varying,
    id_empleado integer,
    empleado character varying,
    id_producto_vari integer,
    producto character varying,
    color character varying,
    talla character varying,
    cantidad_vendida integer,
    cantidad_disponible_detalle integer,
    cantidad_maxima integer,
    cantidad_devuelta integer,
    fecha_devolucion date,
    observaciones character varying,
    id_motivo integer,
    motivo character varying,
    estado character varying,
    reintegra_stock boolean
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT
        d.id_devoluciones,
        dv.id_det_venta,
        v.id_venta,
        v.fecha,
        cl.id_cliente,
        BTRIM(concat_ws(' ', cl.nombres, cl.apellidos))::VARCHAR,
        d.id_empleado,
        CASE
            WHEN emp.id_empleado IS NULL THEN NULL
            ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))::VARCHAR
        END,
        pv.id_producto_vari,
        p.nombre::VARCHAR,
        c.nombre::VARCHAR,
        t.nombre::VARCHAR,
        dv.cantidad,
        (dv.cantidad - COALESCE((
            SELECT SUM(x.cantidad)
            FROM public.tb_devoluciones x
            WHERE x.id_det_venta = dv.id_det_venta
              AND x.estado <> 'Anulada'
        ), 0))::INTEGER,
        (dv.cantidad - COALESCE((
            SELECT SUM(x.cantidad)
            FROM public.tb_devoluciones x
            WHERE x.id_det_venta = dv.id_det_venta
              AND x.id_devoluciones <> d.id_devoluciones
              AND x.estado <> 'Anulada'
        ), 0))::INTEGER,
        d.cantidad,
        d.fecha_devolucion,
        d.observaciones,
        m.id_motivo,
        m.nombre::VARCHAR,
        d.estado::VARCHAR,
        d.reintegra_stock
    FROM public.tb_devoluciones d
    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
    JOIN public.tb_cliente cl ON cl.id_cliente = v.id_cliente
    LEFT JOIN public.tb_empleado emp ON emp.id_empleado = d.id_empleado
    JOIN public.tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
    JOIN public.tb_colores c ON c.id_color = pv.id_color
    JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
    JOIN public.tb_motivo m ON m.id_motivo = d.id_motivo
    WHERE d.id_devoluciones = p_id_devoluciones;
$function$;

CREATE OR REPLACE FUNCTION public.sp_obtenerdetalledevolucion(p_id_devolucion integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'id_devoluciones', d.id_devoluciones,
        'codigo_devolucion', d.codigo_devolucion,
        'estado', d.estado,
        'puede_editar', d.estado IN ('Registrada', 'En gestión'),
        'puede_gestionar', d.estado IN ('Registrada', 'En gestión'),
        'puede_recibo', d.estado = 'Completada',
        'fecha_devolucion', d.fecha_devolucion,
        'cantidad', d.cantidad,
        'observaciones', d.observaciones,
        'reintegra_stock', d.reintegra_stock,
        'motivo', jsonb_build_object('id_motivo', m.id_motivo, 'nombre', m.nombre),
        'venta', jsonb_build_object(
            'id_venta', v.id_venta,
            'codigo_venta', 'V' || lpad(v.id_venta::text, 4, '0'),
            'fecha', v.fecha,
            'costo_total', v.costo_total,
            'metodo_pago', mp.nombre
        ),
        'cliente', jsonb_build_object(
            'id_cliente', cl.id_cliente,
            'id_usuario', cl.id_usuario,
            'nombre', BTRIM(concat_ws(' ', cl.nombres, cl.apellidos)),
            'tipo_documento', td.sigla,
            'numero_documento', cl.documento,
            'correo', COALESCE(uc.correo, cl.correo_contacto),
            'telefono', cl.telefono,
            'es_cliente_general', cl.es_cliente_general
        ),
        'empleado', CASE WHEN emp.id_empleado IS NULL THEN NULL ELSE
            jsonb_build_object(
                'id_empleado', emp.id_empleado,
                'nombre', BTRIM(concat_ws(' ', emp.nombres, emp.apellidos)),
                'cargo', emp.cargo
            )
        END,
        'producto', jsonb_build_object(
            'id_det_venta', dv.id_det_venta,
            'id_producto_vari', pv.id_producto_vari,
            'id_producto', p.id_producto,
            'nombre', p.nombre,
            'descripcion', p.descripcion,
            'categoria', ca.nombre,
            'subcategoria', sc.nombre,
            'color', c.nombre,
            'codigo_hex', c.codigo_hex,
            'talla', t.nombre,
            'foto', pv.foto_producto,
            'precio_unitario', dv.precio_unitario,
            'cantidad_comprada', dv.cantidad,
            'cantidad_otras_devoluciones', o.otras,
            'cantidad_maxima', dv.cantidad - o.otras,
            'subtotal_devuelto', d.cantidad * dv.precio_unitario
        ),
        'resolucion', CASE WHEN d.id_tipo_resolucion IS NULL THEN NULL ELSE
            jsonb_build_object(
                'id_tipo_resolucion', tr.id_tipo_resolucion,
                'tipo', tr.nombre,
                'categoria', tr.categoria,
                'requiere_producto', tr.requiere_producto,
                'monto_reembolso', d.monto_reembolso,
                'diferencia_cambio', d.diferencia_cambio,
                'detalle', d.detalle_resolucion,
                'fecha_resolucion', d.fecha_resolucion,
                'fecha_realizacion', d.fecha_realizacion,
                'producto_cambio', CASE WHEN d.id_producto_vari_cambio IS NULL THEN NULL ELSE
                    jsonb_build_object(
                        'id_producto_vari', pv2.id_producto_vari,
                        'nombre', p2.nombre,
                        'color', c2.nombre,
                        'codigo_hex', c2.codigo_hex,
                        'talla', t2.nombre,
                        'foto', pv2.foto_producto,
                        'precio_actual', pv2.precio,
                        'stock', pv2.stock
                    )
                END
            )
        END,
        'atendido_por', CASE WHEN emp.id_empleado IS NULL THEN NULL
                             ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos)) END
    )
    FROM public.tb_devoluciones d
    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
    JOIN public.tb_cliente cl ON cl.id_cliente = v.id_cliente
    LEFT JOIN public.tb_usuario uc ON uc.id_usuario = cl.id_usuario
    LEFT JOIN public.tb_tipodoc td ON td.id_tipodoc = cl.id_tipodoc
    LEFT JOIN public.tb_empleado emp ON emp.id_empleado = d.id_empleado
    LEFT JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
    JOIN public.tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
    LEFT JOIN public.tb_categorias ca ON ca.id_categoria = p.id_categoria
    LEFT JOIN public.tb_subcategoria sc ON sc.id_subcategoria = p.id_subcategoria
    JOIN public.tb_colores c ON c.id_color = pv.id_color
    JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
    JOIN public.tb_motivo m ON m.id_motivo = d.id_motivo
    LEFT JOIN public.tb_tipo_resolucion tr ON tr.id_tipo_resolucion = d.id_tipo_resolucion
    LEFT JOIN public.tb_producto_variante pv2 ON pv2.id_producto_vari = d.id_producto_vari_cambio
    LEFT JOIN public.tb_productos p2 ON p2.id_producto = pv2.id_producto
    LEFT JOIN public.tb_colores c2 ON c2.id_color = pv2.id_color
    LEFT JOIN public.tb_tallas t2 ON t2.id_talla = pv2.id_talla
    CROSS JOIN LATERAL (
        SELECT COALESCE(SUM(x.cantidad), 0)::integer AS otras
        FROM public.tb_devoluciones x
        WHERE x.id_det_venta = d.id_det_venta
          AND x.id_devoluciones <> d.id_devoluciones
          AND x.estado <> 'Anulada'
    ) o
    WHERE d.id_devoluciones = p_id_devolucion;
$function$;

COMMIT;
