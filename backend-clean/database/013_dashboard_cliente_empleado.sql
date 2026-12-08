-- =============================================================================
-- Script 013: Funciones del Dashboard (Bloque E)
--             Adaptadas a tb_cliente (comprador) y tb_empleado (responsable).
-- Fecha: 2026-12-08
-- Prerrequisito: Scripts 008 a 012 ejecutados.
-- Rollback: 013_dashboard_cliente_empleado_rollback.sql
--
-- Cambios respecto a la versión anterior (misma firma, mismo JSON de salida):
--   - fn_dashboard_periodo_stats / fn_dashboard_ventas: nombre del cliente desde
--     tb_cliente (v.id_cliente) en lugar de tb_usuario (v.id_usuario).
--   - fn_dashboard_resumen: responsable de órdenes desde tb_empleado
--     (op.id_empleado) y cliente de pagos pendientes desde tb_cliente.
--   - fn_dashboard_clientes: los clientes se leen de tb_cliente; el "id" del
--     JSON pasa a ser id_cliente; Cliente General se excluye con
--     es_cliente_general en vez de comparar el nombre.
-- fn_dashboard_catalogo_variantes, _ropa, _accesorios y _compras no usan las
-- columnas eliminadas y no se modifican.
-- =============================================================================

BEGIN;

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

CREATE OR REPLACE FUNCTION public.fn_dashboard_ventas(p_fecha_desde date DEFAULT NULL::date, p_fecha_hasta date DEFAULT NULL::date, p_linea text DEFAULT 'todo'::text, p_categoria_id integer DEFAULT NULL::integer, p_canal text DEFAULT 'todos'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
    v_hoy date := (timezone('America/Bogota', now()))::date;
    v_desde date;
    v_hasta date;
    v_linea text := CASE WHEN LOWER(COALESCE(p_linea, 'todo')) IN ('todo', 'ropa', 'accesorios') THEN LOWER(p_linea) ELSE 'todo' END;
    v_canal text := CASE WHEN LOWER(COALESCE(p_canal, 'todos')) IN ('todos', 'web', 'fisico') THEN LOWER(p_canal) ELSE 'todos' END;
    v_res jsonb;
BEGIN
    v_hasta := COALESCE(p_fecha_hasta, v_hoy);
    v_desde := COALESCE(p_fecha_desde, make_date(EXTRACT(YEAR FROM v_hoy)::int, 1, 1));
    IF v_desde > v_hasta THEN v_desde := v_hasta; END IF;

    WITH cat AS (SELECT * FROM public.fn_dashboard_catalogo_variantes()),
    vf AS (
        SELECT
            v.id_venta,
            v.fecha,
            LOWER(BTRIM(COALESCE(ec.nombre, ''))) AS estado_norm,
            COALESCE(ec.nombre, 'Sin estado') AS estado_nombre,
            CASE WHEN LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)' THEN 'web' ELSE 'fisico' END AS canal_norm,
            COALESCE(mp.nombre, 'Sin método') AS metodo_pago,
            v.mp_status,
            v.mp_payment_id,
            v.mp_preference_id,
            COALESCE(NULLIF(BTRIM(v.motivo_cancelacion), ''), 'Sin motivo registrado') AS motivo_cancelacion,
            TRIM(concat_ws(' ', u.nombres, u.apellidos)) AS cliente_nombre,
            dv.id_producto_vari,
            COALESCE(dv.cantidad, 0)::int AS cantidad,
            (COALESCE(dv.cantidad, 0) * COALESCE(dv.precio_unitario, 0))::numeric AS subtotal,
            dv.costo_unitario,
            c.id_producto,
            c.producto_nombre,
            c.linea,
            c.categoria_nombre
        FROM public.tb_ventas v
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        LEFT JOIN public.tb_cliente u ON u.id_cliente = v.id_cliente
        LEFT JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
        JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
        JOIN cat c ON c.id_producto_vari = dv.id_producto_vari
        WHERE v.fecha >= v_desde AND v.fecha <= v_hasta
          AND (v_linea = 'todo' OR c.linea = v_linea)
          AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
          AND (
              v_canal = 'todos'
              OR (v_canal = 'web' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)')
              OR (v_canal = 'fisico' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) !~ '(web|carrito|checkout)')
          )
    ),
    dev AS (
        SELECT
            d.id_devoluciones,
            COALESCE(d.codigo_devolucion, 'DEV-' || d.id_devoluciones) AS codigo,
            d.fecha_devolucion,
            COALESCE(d.monto_reembolso, 0)::numeric AS monto_reembolso,
            COALESCE(d.estado, 'Pendiente') AS estado_dev,
            COALESCE(m.nombre, 'Sin motivo') AS motivo,
            COALESCE(tr.nombre, 'Sin resolución') AS resolucion,
            dv.id_producto_vari,
            (dv.costo_unitario IS NOT NULL) AS tiene_costo,
            v.id_venta,
            v.fecha AS fecha_venta,
            CASE WHEN LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)' THEN 'web' ELSE 'fisico' END AS canal_norm,
            COALESCE(mp.nombre, 'Sin método') AS metodo_pago,
            c.id_producto,
            c.producto_nombre
        FROM public.tb_devoluciones d
        JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
        JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        LEFT JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
        LEFT JOIN public.tb_motivo m ON m.id_motivo = d.id_motivo
        LEFT JOIN public.tb_tipo_resolucion tr ON tr.id_tipo_resolucion = d.id_tipo_resolucion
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
    ),
    totales AS (
        SELECT
            GREATEST(0, COALESCE((SELECT SUM(subtotal) FROM vf WHERE estado_norm = 'completada'), 0) - COALESCE((SELECT SUM(monto_reembolso) FROM dev), 0)) AS ingreso_real_total,
            GREATEST(0, COALESCE((SELECT SUM(subtotal) FROM vf WHERE estado_norm = 'completada' AND costo_unitario IS NOT NULL), 0) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE tiene_costo), 0)) AS ingreso_con_costo,
            (SELECT COUNT(DISTINCT id_venta)::int FROM vf WHERE estado_norm = 'completada') AS pedidos_completados,
            (SELECT COUNT(DISTINCT id_venta)::int FROM vf) AS pedidos_totales
    ),
    prod_orden AS (
        SELECT dp.id_producto_vari, SUM(dp.cantidad)::int AS uds_producidas
        FROM public.tb_detalle_produccion dp
        JOIN public.tb_orden_produccion op ON op.id_orden_produccion = dp.id_orden_produccion
        LEFT JOIN public.tb_estado_orden_produccion eo ON eo.id_estado_orden = op.id_estado_orden
        WHERE op.fecha >= v_desde AND op.fecha <= v_hasta
          AND LOWER(BTRIM(COALESCE(eo.nombre, ''))) NOT IN ('cancelada', 'anulada')
          AND dp.id_producto_vari IS NOT NULL
        GROUP BY dp.id_producto_vari
    ),
    ult_venta AS (
        SELECT dv.id_producto_vari, MAX(v.fecha) AS ultima_venta
        FROM public.tb_det_ventas dv
        JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
          AND dv.id_producto_vari IS NOT NULL
        GROUP BY dv.id_producto_vari
    ),
    variantes_rend AS (
        SELECT
            c.id_producto_vari AS id,
            c.producto_nombre AS producto,
            COALESCE(NULLIF(CONCAT_WS(' · ', NULLIF(c.talla, 'No aplica'), NULLIF(c.color, 'No aplica')), ''), 'Única') AS variante,
            CASE WHEN c.linea = 'accesorios' THEN 'Accesorios (fabricados)' ELSE 'Ropa (reventa)' END AS linea,
            c.linea AS clave_linea,
            c.categoria_nombre AS categoria,
            COALESCE((SELECT SUM(vf.cantidad)::int FROM vf WHERE vf.estado_norm = 'completada' AND vf.id_producto_vari = c.id_producto_vari), 0) AS unidades_vendidas,
            CASE WHEN c.linea = 'accesorios' THEN COALESCE(po.uds_producidas, 0) ELSE 0 END AS unidades_producidas,
            ROUND(GREATEST(0, COALESCE((SELECT SUM(vf.subtotal) FROM vf WHERE vf.estado_norm = 'completada' AND vf.id_producto_vari = c.id_producto_vari), 0) - COALESCE((SELECT SUM(dev.monto_reembolso) FROM dev WHERE dev.id_producto_vari = c.id_producto_vari), 0))::numeric, 2) AS ingreso_real,
            c.stock,
            CASE WHEN uv.ultima_venta IS NULL THEN 999 ELSE GREATEST(0, (v_hoy - uv.ultima_venta)::int) END AS dias_sin_venta,
            CASE
                WHEN uv.ultima_venta IS NULL THEN 'Nunca vendido'
                WHEN (v_hoy - uv.ultima_venta) <= 0 THEN 'Hoy'
                ELSE (v_hoy - uv.ultima_venta)::int || ' d'
            END AS dias_sin_venta_label
        FROM cat c
        LEFT JOIN prod_orden po ON po.id_producto_vari = c.id_producto_vari
        LEFT JOIN ult_venta uv ON uv.id_producto_vari = c.id_producto_vari
        WHERE c.activa
          AND (v_linea = 'todo' OR c.linea = v_linea)
          AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
    ),
    canales_json AS (
        SELECT jsonb_agg(
            jsonb_build_object(
                'clave', ck.clave,
                'canal', CASE WHEN ck.clave = 'web' THEN 'Web (tienda online)' ELSE 'Físico / Panel' END,
                'pedidos', COALESCE((SELECT COUNT(DISTINCT id_venta)::int FROM vf WHERE estado_norm = 'completada' AND canal_norm = ck.clave), 0),
                'unidades', COALESCE((SELECT SUM(cantidad)::int FROM vf WHERE estado_norm = 'completada' AND canal_norm = ck.clave), 0),
                'ingreso_real', ROUND(GREATEST(0, COALESCE((SELECT SUM(subtotal) FROM vf WHERE estado_norm = 'completada' AND canal_norm = ck.clave), 0) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE canal_norm = ck.clave), 0))::numeric, 2),
                'ticket_promedio', CASE
                    WHEN COALESCE((SELECT COUNT(DISTINCT id_venta) FROM vf WHERE estado_norm = 'completada' AND canal_norm = ck.clave), 0) > 0
                    THEN ROUND((GREATEST(0, COALESCE((SELECT SUM(subtotal) FROM vf WHERE estado_norm = 'completada' AND canal_norm = ck.clave), 0) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE canal_norm = ck.clave), 0)) / (SELECT COUNT(DISTINCT id_venta) FROM vf WHERE estado_norm = 'completada' AND canal_norm = ck.clave))::numeric, 2)
                    ELSE 0
                END,
                'participacion_pct', CASE
                    WHEN (SELECT ingreso_real_total FROM totales) > 0
                    THEN ROUND((GREATEST(0, COALESCE((SELECT SUM(subtotal) FROM vf WHERE estado_norm = 'completada' AND canal_norm = ck.clave), 0) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE canal_norm = ck.clave), 0)) / (SELECT ingreso_real_total FROM totales) * 100.0)::numeric, 1)
                    ELSE 0.0
                END
            ) ORDER BY CASE WHEN ck.clave = 'web' THEN 0 ELSE 1 END
        ) AS arr
        FROM (VALUES ('web'), ('fisico')) AS ck(clave)
    ),
    vf_mes AS (
        SELECT
            TO_CHAR(fecha, 'YYYY-MM') AS ym,
            COUNT(DISTINCT id_venta)::int AS ped,
            SUM(cantidad)::int AS uds,
            SUM(subtotal)::numeric AS sub_bruto
        FROM vf WHERE estado_norm = 'completada'
        GROUP BY TO_CHAR(fecha, 'YYYY-MM')
    ),
    dev_mes AS (
        SELECT TO_CHAR(fecha_venta, 'YYYY-MM') AS ym, SUM(monto_reembolso)::numeric AS reemb
        FROM dev
        GROUP BY TO_CHAR(fecha_venta, 'YYYY-MM')
    ),
    meses_json AS (
        SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
                'ym', m.ym,
                'mes', (ARRAY['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'])[SPLIT_PART(m.ym, '-', 2)::int] || ' ' || RIGHT(SPLIT_PART(m.ym, '-', 1), 2),
                'mes_largo', (ARRAY['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'])[SPLIT_PART(m.ym, '-', 2)::int] || ' ' || SPLIT_PART(m.ym, '-', 1),
                'ingreso_real', ROUND(GREATEST(0, m.sub_bruto - COALESCE(dm.reemb, 0))::numeric, 2),
                'pedidos', m.ped,
                'unidades', m.uds,
                'ticket_promedio', CASE WHEN m.ped > 0 THEN ROUND((GREATEST(0, m.sub_bruto - COALESCE(dm.reemb, 0)) / m.ped)::numeric, 2) ELSE 0 END
            ) ORDER BY m.ym
        ), '[]'::jsonb) AS arr
        FROM vf_mes m
        LEFT JOIN dev_mes dm ON dm.ym = m.ym
    ),
    dias_json AS (
        SELECT jsonb_agg(
            jsonb_build_object(
                'dia_num', d.n,
                'dia', (ARRAY['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'])[d.n],
                'pedidos', COALESCE((SELECT COUNT(DISTINCT id_venta)::int FROM vf WHERE estado_norm = 'completada' AND EXTRACT(ISODOW FROM fecha) = d.n), 0),
                'ingreso_real', ROUND(GREATEST(0, COALESCE((SELECT SUM(subtotal) FROM vf WHERE estado_norm = 'completada' AND EXTRACT(ISODOW FROM fecha) = d.n), 0) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE EXTRACT(ISODOW FROM fecha_venta) = d.n), 0))::numeric, 2)
            ) ORDER BY d.n
        ) AS arr
        FROM generate_series(1, 7) AS d(n)
    ),
    metodos_json AS (
        SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
                'metodo', metodo_pago,
                'pedidos', ped,
                'ingreso_real', ROUND(ing_r::numeric, 2)
            ) ORDER BY ing_r DESC
        ), '[]'::jsonb) AS arr
        FROM (
            SELECT
                metodo_pago,
                COUNT(DISTINCT id_venta)::int AS ped,
                GREATEST(0, SUM(subtotal) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE dev.metodo_pago = vf.metodo_pago), 0)) AS ing_r
            FROM vf WHERE estado_norm = 'completada'
            GROUP BY metodo_pago
        ) sub
    ),
    estados_json AS (
        SELECT COALESCE(jsonb_agg(
            jsonb_build_object('estado', estado_nombre, 'pedidos', ped, 'monto', ROUND(monto::numeric, 2))
            ORDER BY monto DESC
        ), '[]'::jsonb) AS arr
        FROM (
            SELECT estado_nombre, COUNT(DISTINCT id_venta)::int AS ped, SUM(subtotal)::numeric AS monto
            FROM vf GROUP BY estado_nombre
        ) sub
    ),
    canc_ventas AS (
        SELECT
            LPAD(id_venta::text, 3, '0') AS codigo,
            TO_CHAR(fecha, 'DD/MM/YYYY') AS fecha,
            COALESCE(NULLIF(cliente_nombre, ''), 'Cliente') AS cliente,
            CASE WHEN canal_norm = 'web' THEN 'Web' ELSE 'Físico / Panel' END AS canal,
            motivo_cancelacion AS motivo,
            ROUND(SUM(subtotal)::numeric, 2) AS monto
        FROM vf WHERE estado_norm = 'cancelada'
        GROUP BY id_venta, fecha, cliente_nombre, canal_norm, motivo_cancelacion
    ),
    mp_ventas AS (
        SELECT
            id_venta,
            CASE
                WHEN LOWER(BTRIM(COALESCE(mp_status, ''))) IN ('approved', 'aprobado', 'accredited') THEN 'Aprobados'
                WHEN LOWER(BTRIM(COALESCE(mp_status, ''))) IN ('rejected', 'cancelled', 'canceled', 'rechazado', 'charged_back', 'refunded') THEN 'Rechazados'
                ELSE 'Pendientes'
            END AS estado_mp,
            SUM(subtotal)::numeric AS monto
        FROM vf
        WHERE mp_status IS NOT NULL OR mp_payment_id IS NOT NULL OR mp_preference_id IS NOT NULL
        GROUP BY id_venta, mp_status
    ),
    prods_agg AS (
        SELECT
            id_producto AS id,
            producto_nombre AS producto,
            CASE WHEN linea = 'accesorios' THEN 'Accesorios (fabricados)' ELSE 'Ropa (reventa)' END AS linea,
            linea AS clave_linea,
            categoria_nombre AS categoria,
            COUNT(DISTINCT id_venta)::int AS pedidos,
            SUM(cantidad)::int AS unidades,
            GREATEST(0, SUM(subtotal) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE dev.id_producto = vf.id_producto), 0)) AS ing,
            GREATEST(0, COALESCE(SUM(subtotal) FILTER (WHERE costo_unitario IS NOT NULL), 0) - COALESCE((SELECT SUM(monto_reembolso) FROM dev WHERE dev.id_producto = vf.id_producto AND dev.tiene_costo), 0)) AS ing_cc,
            COALESCE(SUM(cantidad * costo_unitario) FILTER (WHERE costo_unitario IS NOT NULL), 0) AS costo_v,
            BOOL_OR(costo_unitario IS NULL) AS tiene_sin_costo
        FROM vf WHERE estado_norm = 'completada'
        GROUP BY id_producto, producto_nombre, linea, categoria_nombre
    )
    SELECT jsonb_build_object(
        'periodo_label', TO_CHAR(v_desde, 'DD/MM/YYYY') || ' – ' || TO_CHAR(v_hasta, 'DD/MM/YYYY'),
        'linea_filtro', v_linea,
        'cobertura_costo_pct', CASE WHEN (SELECT ingreso_real_total FROM totales) > 0 THEN ROUND(((SELECT ingreso_con_costo FROM totales) / (SELECT ingreso_real_total FROM totales) * 100.0)::numeric, 1) ELSE 0.0 END,
        'ingreso_con_costo', ROUND((SELECT ingreso_con_costo FROM totales)::numeric, 2),
        'ingreso_real_total', ROUND((SELECT ingreso_real_total FROM totales)::numeric, 2),
        'pedidos_completados', (SELECT pedidos_completados FROM totales),
        'resumen_canales', (SELECT arr FROM canales_json),
        'ventas_por_mes', (SELECT arr FROM meses_json),
        'ventas_por_dia_semana', (SELECT arr FROM dias_json),
        'metodos_pago', (SELECT arr FROM metodos_json),
        'estados_venta', (SELECT arr FROM estados_json),
        'mercado_pago', jsonb_build_object(
            'total_pagos', (SELECT COUNT(*)::int FROM mp_ventas),
            'aprobados', (SELECT COUNT(*)::int FROM mp_ventas WHERE estado_mp = 'Aprobados'),
            'pendientes', (SELECT COUNT(*)::int FROM mp_ventas WHERE estado_mp = 'Pendientes'),
            'rechazados', (SELECT COUNT(*)::int FROM mp_ventas WHERE estado_mp = 'Rechazados'),
            'monto_total', ROUND(COALESCE((SELECT SUM(monto) FROM mp_ventas), 0)::numeric, 2),
            'por_estado', (
                SELECT jsonb_agg(jsonb_build_object(
                    'estado', es.e,
                    'pedidos', COALESCE((SELECT COUNT(*)::int FROM mp_ventas WHERE estado_mp = es.e), 0),
                    'monto', ROUND(COALESCE((SELECT SUM(monto) FROM mp_ventas WHERE estado_mp = es.e), 0)::numeric, 2)
                ))
                FROM (VALUES ('Aprobados'), ('Pendientes'), ('Rechazados')) AS es(e)
            )
        ),
        'cancelaciones', jsonb_build_object(
            'total_canceladas', (SELECT COUNT(*)::int FROM canc_ventas),
            'monto_cancelado', ROUND(COALESCE((SELECT SUM(monto) FROM canc_ventas), 0)::numeric, 2),
            'tasa_cancelacion_pct', CASE WHEN (SELECT pedidos_totales FROM totales) > 0 THEN ROUND(((SELECT COUNT(*) FROM canc_ventas)::numeric / (SELECT pedidos_totales FROM totales) * 100.0), 1) ELSE 0.0 END,
            'por_motivo', COALESCE((SELECT jsonb_agg(jsonb_build_object('motivo', motivo, 'cantidad', n, 'monto', m) ORDER BY n DESC) FROM (SELECT motivo, COUNT(*)::int AS n, ROUND(SUM(monto)::numeric, 2) AS m FROM canc_ventas GROUP BY motivo) cm), '[]'::jsonb),
            'detalle', COALESCE((SELECT jsonb_agg(to_jsonb(cv) ORDER BY cv.monto DESC) FROM canc_ventas cv), '[]'::jsonb)
        ),
        'embudo_carritos', (
            SELECT jsonb_build_object(
                'carritos_activos', (SELECT COUNT(DISTINCT id_carrito)::int FROM public.tb_carrito),
                'carritos_con_productos', COALESCE(COUNT(DISTINCT dc.id_carrito)::int, 0),
                'articulos_en_carrito', COALESCE(SUM(dc.cantidad)::int, 0),
                'valor_en_carrito', ROUND(COALESCE(SUM(dc.cantidad * c.precio), 0)::numeric, 2),
                'pedidos_web_periodo', COALESCE((SELECT COUNT(DISTINCT id_venta)::int FROM vf WHERE estado_norm = 'completada' AND canal_norm = 'web'), 0),
                'nota_limitacion', 'La base de datos actual (tb_carrito) solo guarda los carritos activos en este momento. No permite medir la tasa histórica de abandono de carrito por fecha hasta incorporar tb_carrito_historial.'
            )
            FROM public.tb_det_carrito dc
            JOIN cat c ON c.id_producto_vari = dc.id_producto_vari
            WHERE dc.cantidad > 0
              AND (v_linea = 'todo' OR c.linea = v_linea)
              AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
        ),
        'devoluciones', jsonb_build_object(
            'total_devoluciones', (SELECT COUNT(*)::int FROM dev),
            'monto_reembolsado', ROUND(COALESCE((SELECT SUM(monto_reembolso) FROM dev), 0)::numeric, 2),
            'tasa_devolucion_pct', CASE WHEN (SELECT pedidos_completados FROM totales) > 0 THEN ROUND(((SELECT COUNT(*) FROM dev)::numeric / (SELECT pedidos_completados FROM totales) * 100.0), 1) ELSE 0.0 END,
            'por_motivo', COALESCE((SELECT jsonb_agg(jsonb_build_object('motivo', motivo, 'cantidad', n, 'monto_reembolso', m) ORDER BY n DESC) FROM (SELECT motivo, COUNT(*)::int AS n, ROUND(SUM(monto_reembolso)::numeric, 2) AS m FROM dev GROUP BY motivo) dm), '[]'::jsonb),
            'por_resolucion', COALESCE((SELECT jsonb_agg(jsonb_build_object('resolucion', resolucion, 'cantidad', n, 'monto_reembolso', m) ORDER BY n DESC) FROM (SELECT resolucion, COUNT(*)::int AS n, ROUND(SUM(monto_reembolso)::numeric, 2) AS m FROM dev GROUP BY resolucion) dr), '[]'::jsonb),
            'detalle', COALESCE((SELECT jsonb_agg(jsonb_build_object('codigo', codigo, 'venta', LPAD(id_venta::text, 3, '0'), 'fecha', TO_CHAR(fecha_devolucion, 'DD/MM/YYYY'), 'producto', producto_nombre, 'motivo', motivo, 'resolucion', resolucion, 'estado', estado_dev, 'monto_reembolso', ROUND(monto_reembolso::numeric, 2))) FROM dev), '[]'::jsonb)
        ),
        'todos_productos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', pa.id,
                'producto', pa.producto,
                'linea', pa.linea,
                'clave_linea', pa.clave_linea,
                'categoria', pa.categoria,
                'pedidos', pa.pedidos,
                'unidades', pa.unidades,
                'ingreso_real', ROUND(pa.ing::numeric, 2),
                'ingreso_con_costo', ROUND(pa.ing_cc::numeric, 2),
                'costo_vendido', CASE WHEN pa.ing_cc > 0 THEN ROUND(pa.costo_v::numeric, 2) ELSE NULL END,
                'ganancia_bruta', CASE WHEN pa.ing_cc > 0 THEN ROUND((pa.ing_cc - pa.costo_v)::numeric, 2) ELSE NULL END,
                'margen_bruto_pct', CASE WHEN pa.ing_cc > 0 THEN ROUND(((pa.ing_cc - pa.costo_v) / NULLIF(pa.ing_cc, 0) * 100.0)::numeric, 1) ELSE NULL END,
                'cobertura_costo_pct', CASE WHEN pa.ing > 0 THEN ROUND((pa.ing_cc / pa.ing * 100.0)::numeric, 1) ELSE 0.0 END,
                'tiene_costo', (pa.ing_cc > 0),
                'estado_costo', CASE WHEN pa.ing_cc > 0 AND NOT pa.tiene_sin_costo THEN 'Completo' WHEN pa.ing_cc > 0 THEN 'Parcial' ELSE 'Sin costo registrado' END
            ) ORDER BY pa.ing DESC)
            FROM prods_agg pa
        ), '[]'::jsonb),
        'ropa_rendimiento_variantes', COALESCE((
            SELECT jsonb_agg(to_jsonb(vr) || jsonb_build_object('produccion_mayor_venta', FALSE))
            FROM variantes_rend vr WHERE vr.clave_linea = 'ropa'
        ), '[]'::jsonb),
        'accesorios_rendimiento_variantes', COALESCE((
            SELECT jsonb_agg(to_jsonb(vr) || jsonb_build_object(
                'produccion_mayor_venta', (vr.unidades_producidas > 0 AND (vr.unidades_vendidas = 0 OR vr.unidades_producidas >= vr.unidades_vendidas * 2))
            ))
            FROM variantes_rend vr WHERE vr.clave_linea = 'accesorios'
        ), '[]'::jsonb)
    ) INTO v_res;

    RETURN v_res;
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

CREATE OR REPLACE FUNCTION public.fn_dashboard_clientes(p_fecha_desde date DEFAULT NULL::date, p_fecha_hasta date DEFAULT NULL::date, p_linea text DEFAULT 'todo'::text, p_categoria_id integer DEFAULT NULL::integer, p_canal text DEFAULT 'todos'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
AS $function$
DECLARE
    v_hoy date := (timezone('America/Bogota', now()))::date;
    v_desde date;
    v_hasta date;
    v_linea text := CASE WHEN LOWER(COALESCE(p_linea, 'todo')) IN ('todo', 'ropa', 'accesorios') THEN LOWER(p_linea) ELSE 'todo' END;
    v_canal text := CASE WHEN LOWER(COALESCE(p_canal, 'todos')) IN ('todos', 'web', 'fisico') THEN LOWER(p_canal) ELSE 'todos' END;
    v_res jsonb;
BEGIN
    v_hasta := COALESCE(p_fecha_hasta, v_hoy);
    v_desde := COALESCE(p_fecha_desde, make_date(EXTRACT(YEAR FROM v_hoy)::int, 1, 1));
    IF v_desde > v_hasta THEN v_desde := v_hasta; END IF;

    WITH cat AS (SELECT * FROM public.fn_dashboard_catalogo_variantes()),
    usrs AS (
        -- Perfil comercial (tb_cliente). rol_norm conserva el rol de la cuenta
        -- vinculada para distinguir compras de personal interno (perfil espejo).
        SELECT
            cl.id_cliente,
            TRIM(concat_ws(' ', cl.nombres, cl.apellidos)) AS nombre,
            COALESCE(NULLIF(BTRIM(u.correo), ''), cl.correo_contacto, '') AS correo,
            COALESCE(cl.telefono, '') AS telefono,
            cl.fecha_registro,
            CASE
                WHEN cl.id_usuario IS NULL THEN 'cliente'
                ELSE LOWER(BTRIM(COALESCE(r.nombre, 'cliente')))
            END AS rol_norm,
            LOWER(BTRIM(COALESCE(cl.estado, 'activo'))) AS estado_norm,
            cl.es_cliente_general AS es_general
        FROM public.tb_cliente cl
        LEFT JOIN public.tb_usuario u ON u.id_usuario = cl.id_usuario
        LEFT JOIN public.tb_roles r ON r.id_rol = u.id_rol
    ),
    hist AS (
        SELECT
            v.id_cliente,
            MIN(v.fecha) AS primera_compra,
            MAX(v.fecha) AS ultima_compra,
            COUNT(DISTINCT v.id_venta)::int AS pedidos_historicos,
            COALESCE(SUM(v.costo_total), 0)::numeric AS total_historico
        FROM public.tb_ventas v
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
        GROUP BY v.id_cliente
    ),
    vf_all AS (
        SELECT
            v.id_venta,
            v.id_cliente,
            v.fecha,
            COALESCE(dv.cantidad, 0)::int AS cantidad,
            (COALESCE(dv.cantidad, 0) * COALESCE(dv.precio_unitario, 0))::numeric AS subtotal,
            u.nombre,
            u.correo,
            u.rol_norm,
            COALESCE(u.es_general, false) AS es_general
        FROM public.tb_ventas v
        JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
        JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
        JOIN cat c ON c.id_producto_vari = dv.id_producto_vari
        LEFT JOIN usrs u ON u.id_cliente = v.id_cliente
        WHERE v.fecha >= v_desde AND v.fecha <= v_hasta
          AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
          AND (v_linea = 'todo' OR c.linea = v_linea)
          AND (p_categoria_id IS NULL OR c.id_categoria = p_categoria_id)
          AND (
              v_canal = 'todos'
              OR (v_canal = 'web' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) ~ '(web|carrito|checkout)')
              OR (v_canal = 'fisico' AND LOWER(COALESCE(v.origen_creacion, 'panel_admin')) !~ '(web|carrito|checkout)')
          )
    ),
    dev_usr AS (
        SELECT v.id_cliente, SUM(COALESCE(d.monto_reembolso, 0))::numeric AS reemb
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
        GROUP BY v.id_cliente
    ),
    cli_per AS (
        SELECT
            va.id_cliente AS id,
            COALESCE(NULLIF(va.nombre, ''), 'Cliente #' || va.id_cliente) AS cliente,
            COALESCE(va.correo, '') AS correo,
            COUNT(DISTINCT va.id_venta)::int AS pedidos,
            SUM(va.cantidad)::int AS unidades,
            ROUND(GREATEST(0, SUM(va.subtotal) - COALESCE(du.reemb, 0))::numeric, 2) AS ingreso_real,
            ROUND((GREATEST(0, SUM(va.subtotal) - COALESCE(du.reemb, 0)) / NULLIF(COUNT(DISTINCT va.id_venta), 0))::numeric, 2) AS ticket_promedio,
            TO_CHAR(MAX(va.fecha), 'DD/MM/YYYY') AS ultima_compra,
            CASE WHEN COALESCE(h.pedidos_historicos, 0) >= 2 THEN 'Recurrente' ELSE 'Nuevo' END AS tipo
        FROM vf_all va
        LEFT JOIN dev_usr du ON du.id_cliente = va.id_cliente
        LEFT JOIN hist h ON h.id_cliente = va.id_cliente
        WHERE va.rol_norm = 'cliente'
          AND NOT va.es_general
        GROUP BY va.id_cliente, va.nombre, va.correo, du.reemb, h.pedidos_historicos
    )
    SELECT jsonb_build_object(
        'periodo_label', TO_CHAR(v_desde, 'DD/MM/YYYY') || ' – ' || TO_CHAR(v_hasta, 'DD/MM/YYYY'),
        'ventas_usuarios_internos', COALESCE((SELECT COUNT(DISTINCT id_venta)::int FROM vf_all WHERE COALESCE(rol_norm, '') <> 'cliente'), 0),
        'total_clientes_registrados', (SELECT COUNT(*)::int FROM usrs WHERE rol_norm = 'cliente' AND estado_norm IN ('activo', 'true', 't', '1') AND NOT es_general),
        'clientes_nuevos', (SELECT COUNT(*)::int FROM cli_per WHERE tipo = 'Nuevo'),
        'clientes_recurrentes', (SELECT COUNT(*)::int FROM cli_per WHERE tipo = 'Recurrente'),
        'tasa_recompra_pct', CASE WHEN (SELECT COUNT(*) FROM cli_per) > 0 THEN ROUND(((SELECT COUNT(*) FROM cli_per WHERE tipo = 'Recurrente')::numeric / (SELECT COUNT(*) FROM cli_per) * 100.0), 1) ELSE 0.0 END,
        'todos_clientes', COALESCE((SELECT jsonb_agg(to_jsonb(cp) ORDER BY cp.ingreso_real DESC) FROM cli_per cp), '[]'::jsonb),
        'todos_inactivos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'id', u.id_cliente, 'cliente', u.nombre, 'correo', u.correo, 'telefono', u.telefono,
                'pedidos_historicos', h.pedidos_historicos, 'total_historico', ROUND(h.total_historico::numeric, 2),
                'ultima_compra', TO_CHAR(h.ultima_compra, 'DD/MM/YYYY'),
                'dias_sin_comprar', (v_hoy - h.ultima_compra)::int
            ) ORDER BY h.total_historico DESC)
            FROM hist h
            JOIN usrs u ON u.id_cliente = h.id_cliente
            WHERE u.rol_norm = 'cliente'
              AND NOT u.es_general
              AND h.ultima_compra < (v_hoy - 60)
        ), '[]'::jsonb),
        'todos_sin_compras', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', u.id_cliente, 'cliente', u.nombre, 'correo', u.correo, 'telefono', u.telefono) ORDER BY u.nombre)
            FROM usrs u
            WHERE u.rol_norm = 'cliente'
              AND u.estado_norm IN ('activo', 'true', 't', '1')
              AND NOT u.es_general
              AND NOT EXISTS (SELECT 1 FROM hist h WHERE h.id_cliente = u.id_cliente)
        ), '[]'::jsonb)
    ) INTO v_res;

    RETURN v_res;
END;
$function$;

COMMIT;
