-- ============================================================================
-- Migración 003: tipo_abastecimiento en tb_productos + categoría de Anillo (#23)
--   - Agrega columna tipo_abastecimiento ('reventa' | 'fabricado') a tb_productos.
--   - Rellena productos existentes según ficha técnica:
--       * Con ficha técnica -> 'fabricado' (8 productos: #3,#4,#5,#7,#8,#14,#21,#23)
--       * Sin ficha técnica -> 'reventa'   (7 productos: #1,#2,#6,#9,#10,#13,#15)
--   - Actualiza Anillo (#23): id_categoria de 1 (Ropa) a 2 (Accesorios).
--   - Actualiza sp_registrar_producto (acepta p_tipo_abastecimiento DEFAULT 'reventa')
--     y fn_obtener_costo_unitario_variante para usar tb_productos.tipo_abastecimiento.
-- ============================================================================

BEGIN;

-- 1. Agregar columna con restricción CHECK
ALTER TABLE public.tb_productos
ADD COLUMN IF NOT EXISTS tipo_abastecimiento VARCHAR(20) NOT NULL DEFAULT 'reventa';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_productos_tipo_abastecimiento'
          AND conrelid = 'public.tb_productos'::regclass
    ) THEN
        ALTER TABLE public.tb_productos
        ADD CONSTRAINT chk_productos_tipo_abastecimiento
        CHECK (tipo_abastecimiento IN ('reventa', 'fabricado'));
    END IF;
END $$;

-- 2. Rellenar productos existentes según ficha técnica
UPDATE public.tb_productos p
SET tipo_abastecimiento = CASE
    WHEN EXISTS (
        SELECT 1
        FROM public.tb_producto_variante pv
        JOIN public.tb_detalle_ficha df ON df.id_producto_vari = pv.id_producto_vari
        WHERE pv.id_producto = p.id_producto
    ) THEN 'fabricado'
    ELSE 'reventa'
END;

-- 3. Actualizar categoría de Anillo (#23) de Ropa (1) a Accesorios (2)
UPDATE public.tb_productos
SET id_categoria = 2
WHERE id_producto = 23
  AND id_categoria = 1;

-- 4. Actualizar fn_obtener_costo_unitario_variante para usar tipo_abastecimiento
CREATE OR REPLACE FUNCTION public.fn_obtener_costo_unitario_variante(p_id_producto_vari integer)
RETURNS numeric(12,2)
LANGUAGE plpgsql
STABLE
AS $function$
DECLARE
    v_tipo VARCHAR(20);
    v_costo NUMERIC(12,2);
BEGIN
    SELECT p.tipo_abastecimiento
    INTO v_tipo
    FROM public.tb_producto_variante pv
    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
    WHERE pv.id_producto_vari = p_id_producto_vari;

    IF v_tipo = 'fabricado' THEN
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

-- 5. Reemplazar sp_registrar_producto agregando p_tipo_abastecimiento DEFAULT 'reventa'
DROP FUNCTION IF EXISTS public.sp_registrar_producto(text, integer, text, integer, integer, text, boolean);

CREATE OR REPLACE FUNCTION public.sp_registrar_producto(
    p_nombre text,
    p_id_categoria integer,
    p_descripcion text DEFAULT NULL::text,
    p_id_subcategoria integer DEFAULT NULL::integer,
    p_id_pub_obj integer DEFAULT NULL::integer,
    p_id_foto_producto text DEFAULT NULL::text,
    p_estado boolean DEFAULT true,
    p_tipo_abastecimiento text DEFAULT 'reventa'::text
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_id integer;
  v_nombre text := btrim(p_nombre);
  v_tipo text := lower(btrim(coalesce(p_tipo_abastecimiento, 'reventa')));
BEGIN
  IF v_nombre IS NULL OR length(v_nombre) < 2 OR length(v_nombre) > 100 THEN
    RAISE EXCEPTION 'Nombre de producto inválido' USING ERRCODE = '22023';
  END IF;

  IF v_tipo NOT IN ('reventa', 'fabricado') THEN
    RAISE EXCEPTION 'Tipo de abastecimiento inválido (use reventa o fabricado)' USING ERRCODE = '22023';
  END IF;

  IF p_id_categoria IS NULL OR NOT EXISTS (SELECT 1 FROM public.tb_categorias WHERE id_categoria = p_id_categoria AND estado = 'Activo') THEN
    RAISE EXCEPTION 'Categoría no existe o está inactiva' USING ERRCODE = '22023';
  END IF;

  IF p_id_subcategoria IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tb_subcategoria WHERE id_subcategoria = p_id_subcategoria AND estado = true) THEN
    RAISE EXCEPTION 'Subcategoría no existe o está inactiva' USING ERRCODE = '22023';
  END IF;

  IF p_id_pub_obj IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tb_pub_obj WHERE id_pub_obj = p_id_pub_obj) THEN
    RAISE EXCEPTION 'Público objetivo no válido' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(81005);
  IF EXISTS (SELECT 1 FROM public.tb_productos WHERE lower(btrim(nombre)) = lower(v_nombre)) THEN
    RAISE EXCEPTION 'Ya existe un producto registrado con este nombre' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.tb_productos (
    nombre, id_categoria, descripción, id_subcategoría, id_pub_obj, id_foto_producto, estado, tipo_abastecimiento
  ) VALUES (
    v_nombre, p_id_categoria, nullif(btrim(p_descripcion), ''), p_id_subcategoria, p_id_pub_obj, nullif(btrim(p_id_foto_producto), ''), coalesce(p_estado, true), v_tipo
  ) RETURNING id_producto INTO v_id;

  RETURN v_id;
END $function$;

COMMIT;
