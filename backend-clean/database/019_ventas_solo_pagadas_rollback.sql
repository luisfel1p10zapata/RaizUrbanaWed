-- =====================================================================
-- Rollback del script 019: Ventas solo pagadas
-- ---------------------------------------------------------------------
-- Restaura las funciones anteriores, quita las nuevas y devuelve los métodos
-- de pago originales a las ventas migradas (desde tb_respaldo_019_ventas).
-- NO deshace: las 3 ventas pendientes canceladas (su stock ya se devolvió),
-- las notificaciones "pago_pendiente" borradas ni las ventas creadas por
-- pedidos de pago (se conservan, solo se pierde su pedido asociado).
-- La extensión pg_cron se deja instalada; solo se quita la tarea.
-- =====================================================================

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'expirar_pedidos_pago';

-- Métodos originales de las ventas migradas
UPDATE public.tb_ventas v
   SET id_metodo_pago = r.id_metodo_pago_anterior
  FROM public.tb_respaldo_019_ventas r
 WHERE r.id_venta = v.id_venta
   AND r.motivo = 'metodo_migrado'
   AND r.id_metodo_pago_anterior IS NOT NULL;

DROP TRIGGER IF EXISTS trg_ventas_sin_pendiente ON public.tb_ventas;
DROP FUNCTION IF EXISTS public.fn_trg_ventas_sin_pendiente();
DROP FUNCTION IF EXISTS public.fn_metodos_pago_por_uso(text);
DROP FUNCTION IF EXISTS public.sp_confirmar_pedido_pago(integer, character varying, character varying);
DROP FUNCTION IF EXISTS public.sp_crear_pedido_pago(integer);
DROP FUNCTION IF EXISTS public.sp_registrar_preferencia_pedido(integer, character varying);
DROP FUNCTION IF EXISTS public.sp_expirar_pedidos_pago();
DROP FUNCTION IF EXISTS public.fn_faltantes_stock(jsonb);

DROP FUNCTION IF EXISTS public.sp_actualizar_estado_venta(integer, integer, text, integer);
DROP FUNCTION IF EXISTS public.sp_actualizar_venta(integer, date, text);

CREATE OR REPLACE FUNCTION public.sp_actualizar_estado_venta(p_id_venta integer, p_id_estado_comp integer, p_motivo_cancelacion text DEFAULT NULL::text)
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

CREATE OR REPLACE FUNCTION public.sp_actualizar_venta(p_id_venta integer, p_id_metodo_pago integer, p_fecha_entrega date, p_foto_comprobante character varying DEFAULT NULL::character varying, p_detalles json DEFAULT NULL::json)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$

DECLARE

    v_estado_nombre VARCHAR;

    v_fecha_entrega_actual DATE;

    v_total NUMERIC(12,2);

BEGIN

    SELECT e.nombre, v.fecha_entrega INTO v_estado_nombre, v_fecha_entrega_actual

    FROM tb_ventas v

    JOIN tb_estado_Comp e ON e.id_estado_Comp = v.id_estado_Comp

    WHERE v.id_venta = p_id_venta

    FOR UPDATE OF v;



    IF NOT FOUND THEN

        RETURN FALSE;

    END IF;



    IF LOWER(BTRIM(v_estado_nombre)) NOT IN ('pendiente', 'registrada') THEN

        RAISE EXCEPTION 'La venta no se puede editar porque su estado es "%".', v_estado_nombre

            USING ERRCODE = '55000';

    END IF;



    IF EXISTS (

        SELECT 1 FROM tb_devoluciones d

        JOIN tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta

        WHERE dv.id_ventas = p_id_venta

    ) THEN

        RAISE EXCEPTION 'La venta tiene devoluciones asociadas y no se puede editar.'

            USING ERRCODE = '55000';

    END IF;



    IF p_id_metodo_pago IS NULL OR NOT EXISTS (

        SELECT 1 FROM tb_metodo_pago WHERE id_metodo_pago = p_id_metodo_pago AND estado = 'Activo'

    ) THEN

        RAISE EXCEPTION 'El método de pago indicado no existe o está inactivo.' USING ERRCODE = '23503';

    END IF;



    IF p_fecha_entrega IS NOT NULL

       AND p_fecha_entrega IS DISTINCT FROM v_fecha_entrega_actual

       AND p_fecha_entrega < CURRENT_DATE THEN

        RAISE EXCEPTION 'La fecha de entrega no puede ser anterior a hoy.' USING ERRCODE = '22023';

    END IF;



    UPDATE tb_ventas

       SET id_metodo_pago = p_id_metodo_pago,

           fecha_entrega = p_fecha_entrega,

           foto_comprobante = COALESCE(NULLIF(BTRIM(p_foto_comprobante), ''), foto_comprobante)

     WHERE id_venta = p_id_venta;



    IF p_detalles IS NOT NULL THEN

        PERFORM fn_reintegrar_stock_venta(p_id_venta);

        DELETE FROM tb_det_ventas WHERE id_ventas = p_id_venta;

        v_total := fn_cargar_detalles_venta(p_id_venta, p_detalles::JSONB);

        UPDATE tb_ventas SET costo_total = v_total WHERE id_venta = p_id_venta;

    END IF;



    RETURN TRUE;

END;

$function$;

CREATE OR REPLACE FUNCTION public.fn_reintegrar_stock_venta(p_id_venta integer)
 RETURNS void
 LANGUAGE plpgsql
AS $function$

DECLARE

    v_item RECORD;

BEGIN

    -- Recorrido ordenado para bloquear siempre en el mismo orden.

    FOR v_item IN

        SELECT dv.id_producto_vari AS id_vari, SUM(dv.cantidad)::INTEGER AS cant

        FROM public.tb_det_ventas dv

        WHERE dv.id_ventas = p_id_venta

        GROUP BY dv.id_producto_vari

        ORDER BY dv.id_producto_vari

    LOOP

        UPDATE public.tb_producto_variante

           SET stock = stock + v_item.cant

         WHERE id_producto_vari = v_item.id_vari;

    END LOOP;

END;

$function$;

CREATE OR REPLACE FUNCTION public.sp_registrar_venta(p_id_cliente integer, p_id_metodo_pago integer, p_foto_comprobante character varying, p_fecha_entrega date, p_id_estado_comp integer, p_detalles json, p_id_empleado integer DEFAULT NULL::integer)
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

CREATE OR REPLACE FUNCTION public.fn_usuario_puede_ver_notificacion(p_id_usuario integer, p_tipo character varying, p_mensaje character varying DEFAULT ''::character varying)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
    v_id_rol     INT;
    v_rol_norm   TEXT;
    v_tipo_norm  TEXT := translate(LOWER(BTRIM(COALESCE(p_tipo, ''))), 'áéíóúüñ', 'aeiouun');
    v_msg_norm   TEXT := translate(LOWER(BTRIM(COALESCE(p_mensaje, ''))), 'áéíóúüñ', 'aeiouun');
    v_req        TEXT[];
BEGIN
    IF p_id_usuario IS NULL OR p_id_usuario <= 0 OR v_tipo_norm = '' THEN
        RETURN FALSE;
    END IF;

    SELECT
        r.id_rol,
        translate(LOWER(BTRIM(COALESCE(r.nombre, ''))), 'áéíóúüñ', 'aeiouun')
    INTO v_id_rol, v_rol_norm
    FROM public.tb_usuario u
    JOIN public.tb_roles r
      ON r.id_rol = u.id_rol
    WHERE u.id_usuario = p_id_usuario
      AND LOWER(BTRIM(COALESCE(u.estado::TEXT, ''))) IN ('activo', 'true', 't', '1')
      AND LOWER(BTRIM(COALESCE(r.estado::TEXT, ''))) IN ('activo', 'true', 't', '1');

    IF v_id_rol IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Las notificaciones de estado de pedido pertenecen al titular del pedido
    IF v_tipo_norm = 'estado_pedido' THEN
        RETURN TRUE;
    END IF;

    -- El rol Cliente no tiene acceso a alertas internas/operativas
    IF v_rol_norm = 'cliente' THEN
        RETURN FALSE;
    END IF;

    IF v_tipo_norm = 'pago_pendiente' THEN
        v_req := ARRAY['ventas', 'acceso total'];
    ELSIF v_tipo_norm = 'asignacion_produccion' THEN
        v_req := ARRAY['orden de produccion', 'produccion', 'acceso total'];
    ELSIF v_tipo_norm IN ('stock_bajo', 'stockminimo') THEN
        IF v_tipo_norm = 'stockminimo' OR v_msg_norm LIKE '%insumo%' THEN
            v_req := ARRAY['insumos', 'control de existencias', 'inventario', 'acceso total'];
        ELSIF v_msg_norm LIKE '%producto%' THEN
            v_req := ARRAY['productos', 'producto variante', 'control de existencias', 'inventario', 'acceso total'];
        ELSE
            v_req := ARRAY['productos', 'insumos', 'control de existencias', 'inventario', 'acceso total'];
        END IF;
    ELSE
        v_req := ARRAY['notificaciones', 'acceso total'];
    END IF;

    RETURN EXISTS (
        SELECT 1
        FROM public.tb_roles_permiso rp
        JOIN public.tb_permisos p
          ON p.id_permiso = rp.id_permiso
        WHERE rp.id_rol = v_id_rol
          AND translate(LOWER(BTRIM(COALESCE(p.nombre, ''))), 'áéíóúüñ', 'aeiouun') = ANY (v_req)
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_dashboard_resumen(p_fecha_desde date DEFAULT NULL::date, p_fecha_hasta date DEFAULT NULL::date, p_linea text DEFAULT 'todo'::text, p_categoria_id integer DEFAULT NULL::integer, p_canal text DEFAULT 'todos'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
    v_hoy date := (timezone('America/Bogota', now()))::date;
    v_desde date;
    v_hasta date;
    v_duracion int;
    v_prev_hasta date;
    v_prev_desde date;
    v_linea text := CASE WHEN LOWER(COALESCE(p_linea, 'todo')) IN ('todo', 'ropa', 'accesorios') THEN LOWER(p_linea) ELSE 'todo' END;
    v_canal text := CASE WHEN LOWER(COALESCE(p_canal, 'todos')) IN ('todos', 'web', 'fisico') THEN LOWER(p_canal) ELSE 'todos' END;
    v_actual jsonb;
    v_anterior jsonb;
    v_categorias jsonb;
    v_flujo jsonb;
    v_alertas_raw jsonb;
BEGIN
    v_hasta := COALESCE(p_fecha_hasta, v_hoy);
    v_desde := COALESCE(p_fecha_desde, make_date(EXTRACT(YEAR FROM v_hoy)::int, 1, 1));
    IF v_desde > v_hasta THEN
        v_desde := v_hasta;
    END IF;
    v_duracion := GREATEST(1, (v_hasta - v_desde) + 1);
    v_prev_hasta := v_desde - 1;
    v_prev_desde := v_prev_hasta - (v_duracion - 1);

    v_actual := public.fn_dashboard_periodo_stats(v_desde, v_hasta, v_linea, p_categoria_id, v_canal);
    v_anterior := public.fn_dashboard_periodo_stats(v_prev_desde, v_prev_hasta, v_linea, p_categoria_id, v_canal);

    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id_categoria, 'nombre', nombre) ORDER BY nombre), '[]'::jsonb)
    INTO v_categorias
    FROM (
        SELECT DISTINCT c.id_categoria, c.nombre
        FROM public.tb_categorias c
        JOIN public.tb_productos p ON p.id_categoria = c.id_categoria
        WHERE LOWER(BTRIM(COALESCE(c.estado::text, 'true'))) IN ('activo', 'true', 't', '1')
    ) cats;

    -- Flujo de caja mensual (solo compras en estado 'registrada')
    WITH cat AS (SELECT * FROM public.fn_dashboard_catalogo_variantes()),
    ing_mes AS (
        SELECT
            TO_CHAR(v.fecha, 'YYYY-MM') AS ym,
            SUM(COALESCE(dv.cantidad, 0) * COALESCE(dv.precio_unitario, 0))::numeric AS br
        FROM public.tb_ventas v
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
        JOIN cat c ON c.id_producto_vari = dv.id_producto_vari
        WHERE v.fecha >= v_desde AND v.fecha <= v_hasta
          AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
          AND (v_linea = 'todo' OR c.linea = v_linea)
          AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
          AND (
              v_canal = 'todos'
              OR (v_canal = 'web' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)')
              OR (v_canal = 'fisico' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) !~ '(web|carrito|checkout)')
          )
        GROUP BY 1
    ),
    dev_mes AS (
        SELECT
            TO_CHAR(v.fecha, 'YYYY-MM') AS ym,
            SUM(COALESCE(d.monto_reembolso, 0))::numeric AS reemb
        FROM public.tb_devoluciones d
        JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
        JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        JOIN cat c ON c.id_producto_vari = dv.id_producto_vari
        WHERE v.fecha >= v_desde AND v.fecha <= v_hasta
          AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
          AND LOWER(BTRIM(COALESCE(d.estado, ''))) NOT IN ('cancelada', 'anulada', 'rechazada')
          AND (v_linea = 'todo' OR c.linea = v_linea)
          AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
          AND (
              v_canal = 'todos'
              OR (v_canal = 'web' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)')
              OR (v_canal = 'fisico' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) !~ '(web|carrito|checkout)')
          )
        GROUP BY 1
    ),
    egr_mes AS (
        SELECT
            TO_CHAR(co.fecha, 'YYYY-MM') AS ym,
            SUM(COALESCE(dc.cantidad, 0) * COALESCE(dc.precio_unitario, 0))::numeric AS egr
        FROM public.tb_compras co
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = co.id_estado_comp
        JOIN public.tb_det_compras dc ON dc.id_compra = co.id_compra
        LEFT JOIN cat c ON c.id_producto_vari = dc.id_producto_vari
        WHERE co.fecha >= v_desde AND co.fecha <= v_hasta
          AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'registrada'
          AND (
              v_linea = 'todo'
              OR (v_linea = 'ropa' AND dc.id_insumo IS NULL AND c.linea = 'ropa')
              OR (v_linea = 'accesorios' AND (dc.id_insumo IS NOT NULL OR c.linea = 'accesorios'))
          )
          AND (p_categoria_id IS NULL OR (dc.id_insumo IS NULL AND c.id_categoria = p_categoria_id))
        GROUP BY 1
    ),
    meses AS (
        SELECT ym FROM ing_mes UNION SELECT ym FROM dev_mes UNION SELECT ym FROM egr_mes
    )
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'ym', m.ym,
            'mes', (ARRAY['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'])[SPLIT_PART(m.ym, '-', 2)::int],
            'mes_largo', (ARRAY['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'])[SPLIT_PART(m.ym, '-', 2)::int] || ' ' || SPLIT_PART(m.ym, '-', 1),
            'ingresos_reales', ROUND(GREATEST(0, COALESCE(i.br, 0) - COALESCE(d.reemb, 0))::numeric, 2),
            'egresos', ROUND(COALESCE(e.egr, 0)::numeric, 2),
            'saldo', ROUND((GREATEST(0, COALESCE(i.br, 0) - COALESCE(d.reemb, 0)) - COALESCE(e.egr, 0))::numeric, 2)
        ) ORDER BY m.ym
    ), '[]'::jsonb)
    INTO v_flujo
    FROM meses m
    LEFT JOIN ing_mes i ON i.ym = m.ym
    LEFT JOIN dev_mes d ON d.ym = m.ym
    LEFT JOIN egr_mes e ON e.ym = m.ym;

    -- Alertas accionables (datos base desde Supabase; backend filtra por rol/permisos)
    WITH cat AS (SELECT * FROM public.fn_dashboard_catalogo_variantes()),
    al_insumos AS (
        SELECT
            i.id_insumo,
            i.nombre AS insumo,
            COALESCE(i.stock, 0)::int AS stock,
            COALESCE(i.stock_minimo, 0)::int AS minimo,
            COALESCE((
                SELECT 'Hasta ' || FLOOR(COALESCE(i.stock, 0)::numeric / NULLIF(MAX(df.cantidad_insumos), 0))::int || ' uds (' || MIN(p.nombre) || ')'
                FROM public.tb_detalle_ficha df
                JOIN public.tb_producto_variante pv ON pv.id_producto_vari = df.id_producto_vari
                JOIN public.tb_productos p ON p.id_producto = pv.id_producto
                WHERE df.id_insumo = i.id_insumo AND df.cantidad_insumos > 0
            ), 'Sin ficha asignada') AS capacidad,
            ROUND((GREATEST(0, COALESCE(i.stock_minimo, 0) - COALESCE(i.stock, 0)) * COALESCE(i.precio_unitario, 0))::numeric, 2) AS costo_reposicion
        FROM public.tb_insumos i
        WHERE LOWER(BTRIM(COALESCE(i.estado::text, 'activo'))) IN ('activo', 'true', 't', '1')
          AND COALESCE(i.stock, 0) <= COALESCE(i.stock_minimo, 0)
        ORDER BY (COALESCE(i.stock, 0) - COALESCE(i.stock_minimo, 0)) ASC, i.nombre ASC
    ),
    al_alta_venta AS (
        SELECT
            c.producto_nombre AS producto,
            c.color || ' / ' || c.talla AS variante,
            CASE WHEN c.linea = 'accesorios' THEN 'Accesorios' ELSE 'Ropa' END AS linea,
            SUM(dv.cantidad)::int AS vendidas_60d,
            c.stock
        FROM public.tb_det_ventas dv
        JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        JOIN cat c ON c.id_producto_vari = dv.id_producto_vari
        WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
          AND v.fecha >= (v_hoy - 60)
          AND c.activa
          AND c.stock <= 5
        GROUP BY c.id_producto_vari, c.producto_nombre, c.color, c.talla, c.linea, c.stock
        ORDER BY vendidas_60d DESC
    ),
    al_ropa_60d AS (
        SELECT
            c.producto_nombre AS producto,
            c.color || ' / ' || c.talla AS variante,
            c.stock,
            ROUND((c.stock * COALESCE(c.costo_vigente, c.precio))::numeric, 2) AS valor_inmovilizado,
            CASE WHEN c.costo_vigente IS NOT NULL THEN 'A costo' ELSE 'A precio de venta, sin costo registrado' END AS base_valor
        FROM cat c
        WHERE c.linea = 'ropa'
          AND c.activa
          AND c.stock > 0
          AND NOT EXISTS (
              SELECT 1
              FROM public.tb_det_ventas dv
              JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
              JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
              WHERE dv.id_producto_vari = c.id_producto_vari
                AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
                AND v.fecha >= (v_hoy - 60)
          )
        ORDER BY valor_inmovilizado DESC
    ),
    al_margen_bajo AS (
        SELECT
            c.producto_nombre AS producto,
            c.color || ' / ' || c.talla AS variante,
            ROUND(c.costo_vigente::numeric, 2) AS costo_real,
            ROUND(c.precio::numeric, 2) AS precio_venta,
            ROUND(((c.precio - c.costo_vigente) / NULLIF(c.precio, 0) * 100.0)::numeric, 1) AS margen_pct
        FROM cat c
        WHERE c.linea = 'accesorios'
          AND c.activa
          AND c.costo_vigente IS NOT NULL
          AND c.precio > 0
          AND ((c.precio - c.costo_vigente) / c.precio * 100.0) < 25.0
        ORDER BY margen_pct ASC
    ),
    al_ordenes AS (
        SELECT
            COALESCE(op.codigo_orden, '#' || op.id_orden_produccion::text) AS codigo,
            COALESCE(NULLIF(TRIM(concat_ws(' ', u.nombres, u.apellidos)), ''), 'Sin asignar') AS responsable,
            COALESCE(eo.nombre, 'Pendiente') AS estado,
            TO_CHAR(op.fecha_estimada, 'DD/MM/YYYY') AS fecha_estimada,
            (v_hoy - op.fecha_estimada)::int AS dias_retraso
        FROM public.tb_orden_produccion op
        LEFT JOIN public.tb_estado_orden_produccion eo ON eo.id_estado_orden = op.id_estado_orden
        LEFT JOIN public.tb_empleado u ON u.id_empleado = op.id_empleado
        WHERE op.fecha_estimada IS NOT NULL
          AND op.fecha_estimada < v_hoy
          AND op.fecha_fin IS NULL
          AND LOWER(BTRIM(COALESCE(eo.nombre, ''))) NOT IN ('terminado', 'completado', 'finalizado', 'cancelado', 'cancelada', 'finalizada', 'completada', 'terminada', 'anulada')
          AND op.id_estado_orden <> 3
        ORDER BY op.fecha_estimada ASC
    ),
    al_pagos AS (
        SELECT
            LPAD(v.id_venta::text, 3, '0') AS codigo,
            COALESCE(NULLIF(TRIM(concat_ws(' ', u.nombres, u.apellidos)), ''), 'Cliente') AS cliente,
            COALESCE(mp.nombre, '—') AS metodo,
            TO_CHAR(v.fecha, 'DD/MM/YYYY') AS fecha,
            (v_hoy - v.fecha)::int AS dias,
            ROUND(COALESCE(v.costo_total, 0)::numeric, 2) AS total
        FROM public.tb_ventas v
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        JOIN public.tb_cliente u ON u.id_cliente = v.id_cliente
        LEFT JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
        WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'pendiente'
          AND v.fecha <= (v_hoy - 3)
        ORDER BY v.fecha ASC
    ),
    al_sin_foto AS (
        SELECT
            p.id_producto,
            p.nombre,
            COALESCE(c.nombre, 'Sin categoría') AS categoria
        FROM public.tb_productos p
        LEFT JOIN public.tb_categorias c ON c.id_categoria = p.id_categoria
        WHERE COALESCE(p.estado, TRUE) = TRUE
          AND p.id_foto_producto IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.tb_producto_fotos f WHERE f.id_producto = p.id_producto)
        ORDER BY p.nombre ASC
    )
    SELECT jsonb_build_object(
        'insumos_bajo_minimo', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM al_insumos x), '[]'::jsonb),
        'alta_venta_poco_stock', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM al_alta_venta x), '[]'::jsonb),
        'ropa_sin_ventas_60d', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM al_ropa_60d x), '[]'::jsonb),
        'accesorios_margen_bajo', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM al_margen_bajo x), '[]'::jsonb),
        'ordenes_retrasadas', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM al_ordenes x), '[]'::jsonb),
        'pagos_pendientes', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM al_pagos x), '[]'::jsonb),
        'productos_sin_foto', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM al_sin_foto x), '[]'::jsonb)
    )
    INTO v_alertas_raw;

    RETURN jsonb_build_object(
        'fecha_desde', v_desde,
        'fecha_hasta', v_hasta,
        'periodo_anterior_desde', v_prev_desde,
        'periodo_anterior_hasta', v_prev_hasta,
        'categorias', v_categorias,
        'actual', v_actual,
        'anterior', v_anterior,
        'flujo_caja', v_flujo,
        'alertas_raw', v_alertas_raw
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_dashboard_periodo_stats(p_fecha_desde date, p_fecha_hasta date, p_linea text DEFAULT 'todo'::text, p_categoria_id integer DEFAULT NULL::integer, p_canal text DEFAULT 'todos'::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
AS $function$
WITH cat AS (
    SELECT * FROM public.fn_dashboard_catalogo_variantes()
),
ventas_filtradas AS (
    SELECT
        v.id_venta,
        v.fecha,
        LOWER(BTRIM(COALESCE(ec.nombre, ''))) AS estado_norm,
        CASE WHEN LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)' THEN 'web' ELSE 'fisico' END AS canal_norm,
        TRIM(concat_ws(' ', u.nombres, u.apellidos)) AS cliente_nombre,
        dv.id_det_venta,
        dv.id_producto_vari,
        COALESCE(dv.cantidad, 0)::int AS cantidad,
        (COALESCE(dv.cantidad, 0) * COALESCE(dv.precio_unitario, 0))::numeric AS subtotal,
        dv.costo_unitario,
        c.linea,
        c.producto_nombre,
        c.categoria_nombre,
        c.talla,
        c.color
    FROM public.tb_ventas v
    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
    JOIN public.tb_cliente u ON u.id_cliente = v.id_cliente
    JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
    JOIN cat c ON c.id_producto_vari = dv.id_producto_vari
    WHERE v.fecha >= p_fecha_desde
      AND v.fecha <= p_fecha_hasta
      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
      AND (p_linea = 'todo' OR c.linea = p_linea)
      AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
      AND (
          p_canal = 'todos'
          OR (p_canal = 'web' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)')
          OR (p_canal = 'fisico' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) !~ '(web|carrito|checkout)')
      )
),
devoluciones_filtradas AS (
    SELECT
        d.id_devoluciones,
        dv.id_producto_vari,
        COALESCE(d.monto_reembolso, 0)::numeric AS monto_reembolso,
        (dv.costo_unitario IS NOT NULL) AS tiene_costo,
        c.linea
    FROM public.tb_devoluciones d
    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
    JOIN cat c ON c.id_producto_vari = dv.id_producto_vari
    WHERE v.fecha >= p_fecha_desde
      AND v.fecha <= p_fecha_hasta
      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
      AND LOWER(BTRIM(COALESCE(d.estado, ''))) NOT IN ('cancelada', 'anulada', 'rechazada')
      AND (p_linea = 'todo' OR c.linea = p_linea)
      AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
      AND (
          p_canal = 'todos'
          OR (p_canal = 'web' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)')
          OR (p_canal = 'fisico' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) !~ '(web|carrito|checkout)')
      )
),
totales_venta AS (
    SELECT
        COALESCE(SUM(subtotal) FILTER (WHERE estado_norm = 'completada'), 0)::numeric AS ingreso_bruto,
        COALESCE(SUM(subtotal) FILTER (WHERE estado_norm = 'completada' AND costo_unitario IS NOT NULL), 0)::numeric AS ingreso_cc,
        COALESCE(SUM(cantidad * costo_unitario) FILTER (WHERE estado_norm = 'completada' AND costo_unitario IS NOT NULL), 0)::numeric AS costo_vendido,
        COUNT(DISTINCT id_venta) FILTER (WHERE estado_norm = 'completada')::int AS num_pedidos,
        COALESCE(SUM(subtotal) FILTER (WHERE estado_norm = 'pendiente'), 0)::numeric AS por_cobrar,
        COUNT(DISTINCT id_venta) FILTER (WHERE estado_norm = 'pendiente')::int AS pedidos_pendientes
    FROM ventas_filtradas
),
totales_dev AS (
    SELECT
        COALESCE(SUM(monto_reembolso), 0)::numeric AS total_reembolsos,
        COALESCE(SUM(monto_reembolso) FILTER (WHERE tiene_costo), 0)::numeric AS reembolso_cc
    FROM devoluciones_filtradas
),
resumen_base AS (
    SELECT
        GREATEST(0, tv.ingreso_bruto - td.total_reembolsos) AS ingreso_real,
        GREATEST(0, tv.ingreso_cc - td.reembolso_cc) AS ingreso_con_costo,
        tv.costo_vendido,
        td.total_reembolsos,
        tv.num_pedidos,
        tv.por_cobrar,
        tv.pedidos_pendientes
    FROM totales_venta tv, totales_dev td
),
por_linea_raw AS (
    SELECT
        lk.clave_linea,
        CASE WHEN lk.clave_linea = 'ropa' THEN 'Ropa (reventa)' ELSE 'Accesorios (fabricados)' END AS linea_lbl,
        COALESCE(SUM(vf.cantidad) FILTER (WHERE vf.estado_norm = 'completada'), 0)::int AS unidades,
        COUNT(DISTINCT vf.id_venta) FILTER (WHERE vf.estado_norm = 'completada')::int AS pedidos,
        COALESCE(SUM(vf.subtotal) FILTER (WHERE vf.estado_norm = 'completada'), 0)::numeric AS ingreso_bruto,
        COALESCE(SUM(vf.subtotal) FILTER (WHERE vf.estado_norm = 'completada' AND vf.costo_unitario IS NOT NULL), 0)::numeric AS ingreso_cc,
        COALESCE(SUM(vf.cantidad * vf.costo_unitario) FILTER (WHERE vf.estado_norm = 'completada' AND vf.costo_unitario IS NOT NULL), 0)::numeric AS costo_v,
        BOOL_OR(vf.estado_norm = 'completada' AND vf.costo_unitario IS NULL) AS tiene_sin_costo,
        COALESCE((SELECT SUM(df.monto_reembolso) FROM devoluciones_filtradas df WHERE df.linea = lk.clave_linea), 0)::numeric AS reemb_l,
        COALESCE((SELECT SUM(df.monto_reembolso) FROM devoluciones_filtradas df WHERE df.linea = lk.clave_linea AND df.tiene_costo), 0)::numeric AS reemb_cc_l
    FROM (VALUES ('ropa'), ('accesorios')) AS lk(clave_linea)
    LEFT JOIN ventas_filtradas vf ON vf.linea = lk.clave_linea
    WHERE p_linea = 'todo' OR lk.clave_linea = p_linea
    GROUP BY lk.clave_linea
),
lineas_json AS (
    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'clave_linea', pl.clave_linea,
            'linea', pl.linea_lbl,
            'unidades', pl.unidades,
            'pedidos', pl.pedidos,
            'ingreso_real', ROUND(GREATEST(0, pl.ingreso_bruto - pl.reemb_l)::numeric, 2),
            'ingreso_con_costo', ROUND(GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l)::numeric, 2),
            'costo_vendido', CASE
                WHEN GREATEST(0, pl.ingreso_bruto - pl.reemb_l) > 0 AND GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l) = 0 THEN NULL
                WHEN GREATEST(0, pl.ingreso_bruto - pl.reemb_l) = 0 THEN 0
                ELSE ROUND(pl.costo_v::numeric, 2)
            END,
            'ganancia_bruta', CASE
                WHEN GREATEST(0, pl.ingreso_bruto - pl.reemb_l) > 0 AND GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l) = 0 THEN NULL
                WHEN GREATEST(0, pl.ingreso_bruto - pl.reemb_l) = 0 THEN 0
                ELSE ROUND((GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l) - pl.costo_v)::numeric, 2)
            END,
            'margen_bruto_pct', CASE
                WHEN GREATEST(0, pl.ingreso_bruto - pl.reemb_l) > 0 AND GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l) = 0 THEN NULL
                WHEN GREATEST(0, pl.ingreso_bruto - pl.reemb_l) = 0 THEN 0
                ELSE ROUND(((GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l) - pl.costo_v) / NULLIF(GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l), 0) * 100.0)::numeric, 1)
            END,
            'cobertura_costo_pct', CASE
                WHEN GREATEST(0, pl.ingreso_bruto - pl.reemb_l) > 0
                THEN ROUND((GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l) / GREATEST(0, pl.ingreso_bruto - pl.reemb_l) * 100.0)::numeric, 1)
                ELSE 0.0
            END,
            'tiene_costo_completo', (NOT COALESCE(pl.tiene_sin_costo, FALSE) AND (GREATEST(0, pl.ingreso_bruto - pl.reemb_l) = 0 OR GREATEST(0, pl.ingreso_cc - pl.reemb_cc_l) > 0))
        ) ORDER BY CASE WHEN pl.clave_linea = 'ropa' THEN 0 ELSE 1 END
    ), '[]'::jsonb) AS arr
    FROM por_linea_raw pl
),
sin_costo_agg AS (
    SELECT
        vf.id_producto_vari AS id,
        vf.producto_nombre AS producto,
        COALESCE(NULLIF(CONCAT_WS(' · ', NULLIF(vf.talla, 'No aplica'), NULLIF(vf.color, 'No aplica')), ''), 'Única') AS variante,
        CASE WHEN vf.linea = 'accesorios' THEN 'Accesorios (fabricados)' ELSE 'Ropa (reventa)' END AS linea,
        vf.categoria_nombre AS categoria,
        SUM(vf.cantidad)::int AS unidades,
        ROUND(GREATEST(0, SUM(vf.subtotal) - COALESCE((SELECT SUM(df.monto_reembolso) FROM devoluciones_filtradas df WHERE df.id_producto_vari = vf.id_producto_vari AND NOT df.tiene_costo), 0))::numeric, 2) AS ventas_sin_costo,
        CASE WHEN vf.linea = 'accesorios' THEN 'Registrar costos en orden de producción' ELSE 'Registrar compra de reventa' END AS como_completar
    FROM ventas_filtradas vf
    WHERE vf.estado_norm = 'completada'
      AND vf.costo_unitario IS NULL
    GROUP BY vf.id_producto_vari, vf.producto_nombre, vf.talla, vf.color, vf.linea, vf.categoria_nombre
),
detalle_pedidos AS (
    SELECT COALESCE(jsonb_agg(row_obj ORDER BY total DESC), '[]'::jsonb) AS arr
    FROM (
        SELECT
            SUM(subtotal)::numeric AS total,
            jsonb_build_object(
                'codigo', LPAD(id_venta::text, 3, '0'),
                'fecha', TO_CHAR(fecha, 'DD/MM/YYYY'),
                'cliente', COALESCE(NULLIF(cliente_nombre, ''), 'Cliente'),
                'canal', CASE WHEN canal_norm = 'web' THEN 'Web' ELSE 'Físico / Panel' END,
                'unidades', SUM(cantidad)::int,
                'total', ROUND(SUM(subtotal)::numeric, 2)
            ) AS row_obj
        FROM ventas_filtradas
        WHERE estado_norm = 'completada'
        GROUP BY id_venta, fecha, cliente_nombre, canal_norm
    ) sub
),
detalle_pendientes AS (
    SELECT COALESCE(jsonb_agg(row_obj ORDER BY monto DESC), '[]'::jsonb) AS arr
    FROM (
        SELECT
            SUM(subtotal)::numeric AS monto,
            jsonb_build_object(
                'codigo', LPAD(id_venta::text, 3, '0'),
                'fecha', TO_CHAR(fecha, 'DD/MM/YYYY'),
                'cliente', COALESCE(NULLIF(cliente_nombre, ''), 'Cliente'),
                'canal', CASE WHEN canal_norm = 'web' THEN 'Web' ELSE 'Físico / Panel' END,
                'monto', ROUND(SUM(subtotal)::numeric, 2)
            ) AS row_obj
        FROM ventas_filtradas
        WHERE estado_norm = 'pendiente'
        GROUP BY id_venta, fecha, cliente_nombre, canal_norm
    ) sub
)
SELECT jsonb_build_object(
    'ingreso_real', ROUND(rb.ingreso_real::numeric, 2),
    'ingreso_con_costo', ROUND(rb.ingreso_con_costo::numeric, 2),
    'ingreso_sin_costo', ROUND(GREATEST(0, rb.ingreso_real - rb.ingreso_con_costo)::numeric, 2),
    'total_reembolsos', ROUND(rb.total_reembolsos::numeric, 2),
    'costo_vendido', CASE WHEN rb.ingreso_real > 0 AND rb.ingreso_con_costo = 0 THEN NULL ELSE ROUND(rb.costo_vendido::numeric, 2) END,
    'ganancia_bruta', CASE
        WHEN rb.ingreso_real > 0 AND rb.ingreso_con_costo = 0 THEN NULL
        WHEN rb.ingreso_real = 0 THEN 0
        ELSE ROUND((rb.ingreso_con_costo - rb.costo_vendido)::numeric, 2)
    END,
    'margen_bruto_pct', CASE
        WHEN rb.ingreso_real > 0 AND rb.ingreso_con_costo = 0 THEN NULL
        WHEN rb.ingreso_real = 0 THEN 0
        ELSE ROUND(((rb.ingreso_con_costo - rb.costo_vendido) / NULLIF(rb.ingreso_con_costo, 0) * 100.0)::numeric, 1)
    END,
    'ticket_promedio', CASE WHEN rb.num_pedidos > 0 THEN ROUND((rb.ingreso_real / rb.num_pedidos)::numeric, 2) ELSE 0 END,
    'num_pedidos', rb.num_pedidos,
    'por_cobrar', ROUND(rb.por_cobrar::numeric, 2),
    'pedidos_pendientes', rb.pedidos_pendientes,
    'cobertura_costo_pct', CASE WHEN rb.ingreso_real > 0 THEN ROUND((rb.ingreso_con_costo / rb.ingreso_real * 100.0)::numeric, 1) ELSE 0.0 END,
    'variantes_sin_costo', (SELECT COUNT(*)::int FROM sin_costo_agg WHERE ventas_sin_costo > 0),
    'detalle_sin_costo', COALESCE((SELECT jsonb_agg(to_jsonb(sc) ORDER BY sc.ventas_sin_costo DESC) FROM sin_costo_agg sc WHERE sc.ventas_sin_costo > 0), '[]'::jsonb),
    'lineas', (SELECT arr FROM lineas_json),
    'detalle_pedidos', (SELECT arr FROM detalle_pedidos),
    'detalle_pendientes', (SELECT arr FROM detalle_pendientes)
)
FROM resumen_base rb;
$function$;

CREATE OR REPLACE FUNCTION public.sp_registrar_compra(p_id_proveedor integer, p_id_metodo_pago integer, p_detalles jsonb, p_id_estado_comp integer DEFAULT 1, p_fecha date DEFAULT (timezone('America/Bogota'::text, now()))::date, p_foto text DEFAULT NULL::text, p_id_empleado integer DEFAULT NULL::integer)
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

DROP TABLE IF EXISTS public.tb_pedido_pago;
DROP TABLE IF EXISTS public.tb_respaldo_019_ventas;

ALTER TABLE public.tb_metodo_pago
    DROP COLUMN IF EXISTS aplica_ventas,
    DROP COLUMN IF EXISTS aplica_compras;
