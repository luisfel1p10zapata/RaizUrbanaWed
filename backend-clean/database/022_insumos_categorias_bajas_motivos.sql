-- =============================================================================
-- 022: Categorías propias de insumos, edición restringida de insumos
--      y motivos normalizados de bajas.
--
-- QUÉ HACE (no modifica ni borra datos existentes):
--   1. Agrega a tb_insumos una restricción para que el nombre tenga al menos
--      una letra (los 10 insumos actuales la cumplen; se valida al crearla).
--   2. Crea sp_insumos_registrar_con_categoria: registra un insumo nuevo con
--      su categoría de insumo (tb_categoria_insumos). El campo antiguo
--      id_categoria sigue siendo NOT NULL y se llena con la categoría de
--      productos «Accesorios», igual que hoy lo hace el backend.
--   3. Crea sp_insumos_actualizar_restringido: solo cambia stock_minimo y
--      foto_insumo. Los demás campos no se tocan.
--   4. Crea sp_insumos_asignar_categoria_insumo: operación de transición para
--      asignar la categoría de insumo a un registro antiguo. Solo funciona si
--      el insumo todavía no tiene categoría de insumo (id_categoria_insumo
--      IS NULL), así que no sirve para cambiar categorías ya asignadas.
--   5. Agrega a tb_bajas_insumo las columnas tipo_motivo y descripcion
--      (ambas NULL para el historial) y crea
--      sp_bajas_insumos_registrar_normalizado.
--
-- QUÉ NO HACE:
--   - No cambia ni elimina sp_insumos_registrar, sp_insumos_actualizar ni
--     sp_bajas_insumos_registrar: siguen disponibles para cualquier otro
--     consumidor (compatibilidad).
--   - No asigna categorías a los insumos existentes.
--   - No reclasifica los motivos antiguos de bajas: quedan con
--     tipo_motivo = NULL y su texto original en la columna motivo.
--
-- COMPATIBILIDAD DE BAJAS:
--   La columna motivo (NOT NULL) se sigue llenando en los registros nuevos
--   con un texto legible: «Dañado» o «Dañado: descripción». Así el dashboard,
--   el historial de movimientos y cualquier consulta antigua siguen viendo un
--   motivo con sentido.
--
-- Ejecutar en el SQL Editor de Supabase. Todo va en una transacción.
-- Rollback: 022_insumos_categorias_bajas_motivos_rollback.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Nombre de insumo con al menos una letra
-- -----------------------------------------------------------------------------
ALTER TABLE public.tb_insumos
    DROP CONSTRAINT IF EXISTS tb_insumos_nombre_con_letras;

ALTER TABLE public.tb_insumos
    ADD CONSTRAINT tb_insumos_nombre_con_letras
    CHECK (nombre ~ '[[:alpha:]]');


-- -----------------------------------------------------------------------------
-- 2. Registrar insumo con categoría de insumo
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sp_insumos_registrar_con_categoria(
    p_nombre               text,
    p_id_categoria_insumo  integer,
    p_id_tamano            integer,
    p_id_material          integer,
    p_precio_unitario      numeric,
    p_stock                integer,
    p_stock_minimo         integer,
    p_stock_maximo         integer,
    p_foto_insumo          text,
    p_id_empleado          integer DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_id_insumo     integer;
    v_id_categoria  integer;
    v_nombre        text;
    v_foto          text;
BEGIN
    v_nombre := btrim(p_nombre);
    v_foto := NULLIF(btrim(p_foto_insumo), '');

    IF v_nombre IS NULL OR v_nombre = '' THEN
        RAISE EXCEPTION 'El nombre del insumo es obligatorio.'
            USING ERRCODE = '22023';
    END IF;

    IF char_length(v_nombre) < 2 OR char_length(v_nombre) > 60 THEN
        RAISE EXCEPTION 'El nombre debe tener entre 2 y 60 caracteres.'
            USING ERRCODE = '22023';
    END IF;

    IF v_nombre !~ '[[:alpha:]]' THEN
        RAISE EXCEPTION 'El nombre del insumo debe contener al menos una letra.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_categoria_insumo IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.tb_categoria_insumos AS c
        WHERE c.id_categoria_insumo = p_id_categoria_insumo
          AND c.estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'La categoría de insumo no existe o está inactiva.'
            USING ERRCODE = '22023';
    END IF;

    -- Campo antiguo (NOT NULL): los insumos pertenecen a «Accesorios».
    SELECT c.id_categoria
      INTO v_id_categoria
      FROM public.tb_categorias AS c
     WHERE LOWER(BTRIM(c.nombre)) = 'accesorios'
     ORDER BY c.id_categoria
     LIMIT 1;

    IF v_id_categoria IS NULL THEN
        RAISE EXCEPTION
            'No existe la categoría de productos «Accesorios» requerida por los insumos.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_tamano IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.tb_tamanos_ins
        WHERE id_tamano = p_id_tamano AND estado = true
    ) THEN
        RAISE EXCEPTION 'El tamaño seleccionado no existe o está inactivo.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_material IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.tb_materiales
        WHERE id_material = p_id_material AND estado = true
    ) THEN
        RAISE EXCEPTION 'El material seleccionado no existe o está inactivo.'
            USING ERRCODE = '22023';
    END IF;

    IF p_precio_unitario IS NULL
       OR p_precio_unitario < 0
       OR p_precio_unitario::text IN ('NaN', 'Infinity', '-Infinity') THEN
        RAISE EXCEPTION 'El costo debe ser un número válido mayor o igual a cero.'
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
        nombre, estado, id_categoria, id_categoria_insumo, id_tamano,
        id_material, precio_unitario, stock, stock_minimo, stock_maximo,
        foto_insumo
    ) VALUES (
        v_nombre, 'Activo', v_id_categoria, p_id_categoria_insumo, p_id_tamano,
        p_id_material, p_precio_unitario, p_stock, p_stock_minimo,
        p_stock_maximo, v_foto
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


-- -----------------------------------------------------------------------------
-- 3. Edición restringida: solo stock mínimo e imagen
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sp_insumos_actualizar_restringido(
    p_id_insumo     integer,
    p_stock_minimo  integer,
    p_foto_insumo   text
)
RETURNS public.tb_insumos
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_insumo public.tb_insumos%ROWTYPE;
    v_foto   text;
BEGIN
    v_foto := NULLIF(btrim(p_foto_insumo), '');

    SELECT *
      INTO v_insumo
      FROM public.tb_insumos
     WHERE id_insumo = p_id_insumo
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El insumo no existe.'
            USING ERRCODE = 'P0002';
    END IF;

    IF p_stock_minimo IS NULL OR p_stock_minimo < 0 THEN
        RAISE EXCEPTION 'El stock mínimo debe ser mayor o igual a cero.'
            USING ERRCODE = '22023';
    END IF;

    -- Se respeta el stock máximo actual, que no es editable aquí.
    IF v_insumo.stock_maximo IS NOT NULL
       AND p_stock_minimo > v_insumo.stock_maximo THEN
        RAISE EXCEPTION
            'El stock mínimo no puede superar el stock máximo (%).',
            v_insumo.stock_maximo
            USING ERRCODE = '22023';
    END IF;

    IF v_foto IS NOT NULL AND char_length(v_foto) > 255 THEN
        RAISE EXCEPTION 'La ruta de la foto no puede superar los 255 caracteres.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.tb_insumos
       SET stock_minimo = p_stock_minimo,
           foto_insumo  = v_foto
     WHERE id_insumo = p_id_insumo
    RETURNING * INTO v_insumo;

    RETURN v_insumo;
END;
$function$;


-- -----------------------------------------------------------------------------
-- 4. Transición: asignar categoría de insumo a registros antiguos
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sp_insumos_asignar_categoria_insumo(
    p_id_insumo            integer,
    p_id_categoria_insumo  integer
)
RETURNS public.tb_insumos
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_insumo public.tb_insumos%ROWTYPE;
BEGIN
    SELECT *
      INTO v_insumo
      FROM public.tb_insumos
     WHERE id_insumo = p_id_insumo
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El insumo no existe.'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_insumo.id_categoria_insumo IS NOT NULL THEN
        RAISE EXCEPTION
            'Este insumo ya tiene una categoría de insumo asignada y no se puede cambiar desde esta opción.'
            USING ERRCODE = '22023';
    END IF;

    IF p_id_categoria_insumo IS NULL OR NOT EXISTS (
        SELECT 1
        FROM public.tb_categoria_insumos AS c
        WHERE c.id_categoria_insumo = p_id_categoria_insumo
          AND c.estado = 'Activo'
    ) THEN
        RAISE EXCEPTION 'La categoría de insumo no existe o está inactiva.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.tb_insumos
       SET id_categoria_insumo = p_id_categoria_insumo
     WHERE id_insumo = p_id_insumo
    RETURNING * INTO v_insumo;

    RETURN v_insumo;
END;
$function$;


-- -----------------------------------------------------------------------------
-- 5. Motivos normalizados de bajas
-- -----------------------------------------------------------------------------
ALTER TABLE public.tb_bajas_insumo
    ADD COLUMN IF NOT EXISTS tipo_motivo varchar(20) NULL,
    ADD COLUMN IF NOT EXISTS descripcion varchar(200) NULL;

COMMENT ON COLUMN public.tb_bajas_insumo.tipo_motivo IS
    'Motivo normalizado. NULL en bajas registradas antes de la migración 022.';
COMMENT ON COLUMN public.tb_bajas_insumo.descripcion IS
    'Descripción adicional. Obligatoria cuando tipo_motivo = Otro.';

ALTER TABLE public.tb_bajas_insumo
    DROP CONSTRAINT IF EXISTS tb_bajas_insumo_tipo_motivo_check;

ALTER TABLE public.tb_bajas_insumo
    ADD CONSTRAINT tb_bajas_insumo_tipo_motivo_check
    CHECK (
        tipo_motivo IS NULL
        OR tipo_motivo IN ('Dañado', 'Defectuoso', 'Vencido', 'Pérdida', 'Otro')
    );

ALTER TABLE public.tb_bajas_insumo
    DROP CONSTRAINT IF EXISTS tb_bajas_insumo_otro_requiere_descripcion;

ALTER TABLE public.tb_bajas_insumo
    ADD CONSTRAINT tb_bajas_insumo_otro_requiere_descripcion
    CHECK (
        tipo_motivo IS DISTINCT FROM 'Otro'
        OR btrim(coalesce(descripcion, '')) <> ''
    );

CREATE OR REPLACE FUNCTION public.sp_bajas_insumos_registrar_normalizado(
    p_id_insumo    integer,
    p_id_empleado  integer,
    p_cantidad     integer,
    p_tipo_motivo  varchar,
    p_descripcion  varchar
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
    v_tipo             varchar(20);
    v_descripcion      varchar(200);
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

    v_tipo := btrim(p_tipo_motivo);

    IF v_tipo IS NULL
       OR v_tipo NOT IN ('Dañado', 'Defectuoso', 'Vencido', 'Pérdida', 'Otro') THEN
        RAISE EXCEPTION
            'Selecciona un motivo válido: Dañado, Defectuoso, Vencido, Pérdida u Otro.'
            USING ERRCODE = '22023';
    END IF;

    IF p_descripcion IS NOT NULL AND char_length(btrim(p_descripcion)) > 200 THEN
        RAISE EXCEPTION 'La descripción no puede superar los 200 caracteres.'
            USING ERRCODE = '22023';
    END IF;

    v_descripcion := NULLIF(btrim(p_descripcion), '');

    IF v_tipo = 'Otro' AND v_descripcion IS NULL THEN
        RAISE EXCEPTION 'La descripción es obligatoria cuando el motivo es «Otro».'
            USING ERRCODE = '22023';
    END IF;

    -- Texto legible para la columna histórica motivo (NOT NULL).
    v_motivo := CASE
        WHEN v_descripcion IS NULL THEN v_tipo
        ELSE v_tipo || ': ' || v_descripcion
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM public.tb_empleado AS e
        WHERE e.id_empleado = p_id_empleado
          AND LOWER(BTRIM(e.estado)) = 'activo'
    ) THEN
        RAISE EXCEPTION 'El empleado no existe o no está activo.'
            USING ERRCODE = '22023';
    END IF;

    -- Bloquea la fila: dos bajas simultáneas no pueden descontar el mismo stock.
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
        id_insumo, id_empleado, cantidad, motivo,
        tipo_motivo, descripcion, fecha_baja
    )
    VALUES (
        p_id_insumo, p_id_empleado, p_cantidad, v_motivo,
        v_tipo, v_descripcion, CURRENT_DATE
    )
    RETURNING id_bajas_insumos INTO v_id_baja;

    UPDATE public.tb_insumos AS i
       SET stock = v_stock_resultante
     WHERE i.id_insumo = p_id_insumo;

    INSERT INTO public.tb_movimiento_insumo (
        id_insumo, tipo, cantidad, stock_resultante, origen,
        id_origen, id_empleado, observaciones
    )
    VALUES (
        p_id_insumo, 'Salida', -p_cantidad, v_stock_resultante, 'Baja',
        v_id_baja, p_id_empleado, v_motivo
    );

    RETURN QUERY
    SELECT v_id_baja, v_stock_resultante;
END;
$function$;

COMMIT;


-- =============================================================================
-- VERIFICACIÓN (solo lectura, ejecutar después del COMMIT)
-- =============================================================================
-- SELECT proname FROM pg_proc
--  WHERE proname IN (
--    'sp_insumos_registrar_con_categoria',
--    'sp_insumos_actualizar_restringido',
--    'sp_insumos_asignar_categoria_insumo',
--    'sp_bajas_insumos_registrar_normalizado'
--  );
--
-- SELECT column_name FROM information_schema.columns
--  WHERE table_name = 'tb_bajas_insumo'
--    AND column_name IN ('tipo_motivo', 'descripcion');
