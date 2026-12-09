-- =============================================================================
-- Script 020: Editar compras Registradas ajustando el inventario
-- Fecha: 2026-12-08
-- Prerrequisito: Script 012 ejecutado (sp_actualizar_compra, sp_actualizar_estado_compra).
-- Rollback: 020_compras_editar_registrada_rollback.sql
--
-- Reemplaza sp_actualizar_compra (misma firma) para que una compra Registrada
-- pueda editarse. Si cambian productos, insumos o cantidades:
--   * Calcula la diferencia por ítem (cantidad nueva - cantidad anterior).
--   * Ajusta el stock de insumos y variantes por esa diferencia.
--   * Registra un movimiento de insumo (Entrada/Salida) por cada ajuste.
--   * Rechaza el cambio si el stock quedaría negativo (unidades ya vendidas,
--     usadas o dadas de baja) o si supera el stock máximo de un insumo.
-- Todo ocurre en la misma transacción: si algo falla no se aplica nada.
-- Una compra Anulada sigue sin poder modificarse.
-- =============================================================================

BEGIN;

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
    v_emp_compra           integer;
    v_emp_mov              integer;
    v_d                    jsonb;
    v_tipo                 text;
    v_item                 integer;
    v_cantidad             integer;
    v_precio               numeric(10,2);
    v_total                numeric := 0;
    v_diff                 integer;
    v_stock                integer;
    v_max                  integer;
    v_new                  integer;
    v_nombre               text;
BEGIN
    SELECT c.id_estado_comp, LOWER(BTRIM(ec.nombre)), c.id_empleado
      INTO v_estado_actual, v_estado_actual_nombre, v_emp_compra
      FROM public.tb_compras c
      JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
     WHERE c.id_compra = p_id_compra
     FOR UPDATE OF c;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Compra no encontrada' USING ERRCODE = 'P0002';
    END IF;

    IF v_estado_actual_nombre = 'anulada' THEN
        RAISE EXCEPTION 'Compra anulada, no se puede modificar' USING ERRCODE = '22023';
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

        -- Anular revierte el inventario completo; no se mezcla con una edición.
        IF v_nuevo_estado_nombre = 'anulada' THEN
            PERFORM public.sp_actualizar_estado_compra(p_id_compra, p_nuevo_estado_comp, p_id_empleado);
            RETURN true;
        END IF;
    END IF;

    IF p_fecha IS NOT NULL AND p_fecha > (timezone('America/Bogota', now()))::date THEN
        RAISE EXCEPTION 'No se permiten fechas futuras para la compra' USING ERRCODE = '22023';
    END IF;

    IF p_id_proveedor IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_proveedores WHERE id_proveedor = p_id_proveedor AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'Proveedor no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    IF p_id_metodo_pago IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_metodo_pago WHERE id_metodo_pago = p_id_metodo_pago AND estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'Método de pago no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    IF p_id_empleado IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_empleado WHERE id_empleado = p_id_empleado AND LOWER(BTRIM(estado)) = 'activo'
    ) THEN
        RAISE EXCEPTION 'Empleado no existe o está inactivo' USING ERRCODE = '22023';
    END IF;

    v_emp_mov := COALESCE(p_id_empleado, v_emp_compra);

    IF p_detalles IS NOT NULL THEN
        IF jsonb_typeof(p_detalles) <> 'array' OR jsonb_array_length(p_detalles) = 0 THEN
            RAISE EXCEPTION 'La compra debe incluir al menos un producto o insumo' USING ERRCODE = '22023';
        END IF;

        -- 1. Validar cada detalle nuevo (mismas reglas que al registrar)
        FOR v_d IN SELECT value FROM jsonb_array_elements(p_detalles) LOOP
            IF jsonb_typeof(v_d) <> 'object' THEN
                RAISE EXCEPTION 'Detalle debe ser objeto JSON' USING ERRCODE = '22023';
            END IF;

            v_tipo := initcap(lower(btrim(v_d->>'tipo_compra')));
            IF v_tipo IS NULL OR v_tipo NOT IN ('Insumo', 'Producto') THEN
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

            -- Un ítem que ya estaba en la compra se acepta aunque hoy esté inactivo;
            -- un ítem nuevo debe estar activo.
            IF v_tipo = 'Insumo' THEN
                IF NOT EXISTS (
                    SELECT 1 FROM public.tb_insumos i
                     WHERE i.id_insumo = v_item
                       AND (i.estado = 'Activo' OR EXISTS (
                            SELECT 1 FROM public.tb_det_compras d
                             WHERE d.id_compra = p_id_compra AND d.id_insumo = v_item))
                ) THEN
                    RAISE EXCEPTION 'Insumo % no existe o está inactivo', v_item USING ERRCODE = 'P0002';
                END IF;
            ELSE
                IF NOT EXISTS (
                    SELECT 1
                      FROM public.tb_producto_variante v
                      JOIN public.tb_productos p ON p.id_producto = v.id_producto
                     WHERE v.id_producto_vari = v_item
                       AND ((v.estado AND p.estado) OR EXISTS (
                            SELECT 1 FROM public.tb_det_compras d
                             WHERE d.id_compra = p_id_compra AND d.id_producto_vari = v_item))
                ) THEN
                    RAISE EXCEPTION 'Variante % no existe o está inactiva', v_item USING ERRCODE = 'P0002';
                END IF;
            END IF;

            v_total := v_total + v_cantidad * v_precio;
            IF v_total > 99999999.99 THEN
                RAISE EXCEPTION 'Total excede DECIMAL(10,2)' USING ERRCODE = '22003';
            END IF;
        END LOOP;

        -- 2. Ajustar inventario por la diferencia entre lo nuevo y lo anterior
        FOR v_tipo, v_item, v_diff IN
            WITH nuevos AS (
                SELECT initcap(lower(btrim(e->>'tipo_compra'))) AS tipo,
                       CASE WHEN initcap(lower(btrim(e->>'tipo_compra'))) = 'Insumo'
                            THEN (e->>'id_insumo')::integer
                            ELSE (e->>'id_producto_vari')::integer END AS item,
                       (e->>'cantidad')::integer AS cant
                  FROM jsonb_array_elements(p_detalles) e
            ),
            n AS (
                SELECT tipo, item, SUM(cant)::integer AS cant FROM nuevos GROUP BY tipo, item
            ),
            o AS (
                SELECT tipo_compra AS tipo,
                       COALESCE(id_insumo, id_producto_vari) AS item,
                       SUM(cantidad)::integer AS cant
                  FROM public.tb_det_compras
                 WHERE id_compra = p_id_compra
                 GROUP BY tipo_compra, COALESCE(id_insumo, id_producto_vari)
            )
            SELECT COALESCE(n.tipo, o.tipo),
                   COALESCE(n.item, o.item),
                   (COALESCE(n.cant, 0) - COALESCE(o.cant, 0))::integer
              FROM n
              FULL JOIN o ON o.tipo = n.tipo AND o.item = n.item
             WHERE COALESCE(n.cant, 0) <> COALESCE(o.cant, 0)
             ORDER BY 1, 2
        LOOP
            IF v_tipo = 'Insumo' THEN
                SELECT stock, stock_maximo, nombre
                  INTO v_stock, v_max, v_nombre
                  FROM public.tb_insumos
                 WHERE id_insumo = v_item
                 FOR UPDATE;

                v_new := COALESCE(v_stock, 0) + v_diff;
                IF v_new < 0 THEN
                    RAISE EXCEPTION 'No se puede guardar el cambio: stock insuficiente del insumo "%" (stock actual %, se deben retirar %). Esas unidades ya se usaron o se dieron de baja.',
                        v_nombre, COALESCE(v_stock, 0), -v_diff
                        USING ERRCODE = '22023';
                END IF;
                IF v_diff > 0 AND v_max IS NOT NULL AND v_new > v_max THEN
                    RAISE EXCEPTION 'Stock máximo excedido para insumo %', v_nombre USING ERRCODE = '22023';
                END IF;

                UPDATE public.tb_insumos SET stock = v_new WHERE id_insumo = v_item;
                INSERT INTO public.tb_movimiento_insumo(
                    id_insumo, tipo, cantidad, stock_resultante, origen, id_origen, id_empleado, observaciones
                )
                VALUES (
                    v_item,
                    CASE WHEN v_diff > 0 THEN 'Entrada' ELSE 'Salida' END,
                    v_diff,
                    v_new,
                    'Compra',
                    p_id_compra,
                    v_emp_mov,
                    'Ajuste por edición de compra'
                );
            ELSE
                SELECT v.stock, p.nombre
                  INTO v_stock, v_nombre
                  FROM public.tb_producto_variante v
                  JOIN public.tb_productos p ON p.id_producto = v.id_producto
                 WHERE v.id_producto_vari = v_item
                 FOR UPDATE OF v;

                v_new := COALESCE(v_stock, 0) + v_diff;
                IF v_new < 0 THEN
                    RAISE EXCEPTION 'No se puede guardar el cambio: stock insuficiente del producto "%" (variante %, stock actual %, se deben retirar %). Esas unidades ya se vendieron.',
                        v_nombre, v_item, COALESCE(v_stock, 0), -v_diff
                        USING ERRCODE = '22023';
                END IF;

                UPDATE public.tb_producto_variante SET stock = v_new WHERE id_producto_vari = v_item;
            END IF;
        END LOOP;

        -- 3. Reemplazar los detalles y recalcular el total
        DELETE FROM public.tb_det_compras WHERE id_compra = p_id_compra;

        FOR v_d IN SELECT value FROM jsonb_array_elements(p_detalles) LOOP
            v_tipo := initcap(lower(btrim(v_d->>'tipo_compra')));
            v_item := CASE WHEN v_tipo = 'Insumo' THEN (v_d->>'id_insumo')::integer ELSE (v_d->>'id_producto_vari')::integer END;

            INSERT INTO public.tb_det_compras(id_compra, tipo_compra, id_insumo, id_producto_vari, cantidad, precio_unitario)
            VALUES (
                p_id_compra,
                v_tipo,
                CASE WHEN v_tipo = 'Insumo' THEN v_item END,
                CASE WHEN v_tipo = 'Producto' THEN v_item END,
                (v_d->>'cantidad')::integer,
                (v_d->>'precio_unitario')::numeric(10,2)
            );
        END LOOP;

        UPDATE public.tb_compras SET total = v_total WHERE id_compra = p_id_compra;
    END IF;

    -- 4. Datos de la cabecera (solo los que se envían)
    UPDATE public.tb_compras
       SET id_proveedor   = COALESCE(p_id_proveedor, id_proveedor),
           id_metodo_pago = COALESCE(p_id_metodo_pago, id_metodo_pago),
           fecha          = COALESCE(p_fecha, fecha)
     WHERE id_compra = p_id_compra;

    RETURN true;
END;
$function$;

COMMIT;
