-- =============================================================================
-- PRUEBA de la migración 022 SIN aplicar cambios.
--
-- Este script crea las funciones y columnas de la 022, ejecuta pruebas y al
-- final lanza una excepción a propósito. Como todo corre en una sola
-- transacción implícita, PostgreSQL REVIERTE TODO (funciones, columnas,
-- categorías, insumos y bajas de prueba). Solo avanzan los contadores de
-- identidad (los próximos IDs pueden saltar algunos números).
--
-- Cómo usarlo: pégalo COMPLETO en el SQL Editor de Supabase y ejecútalo.
-- El resultado esperado es un ERROR cuyo mensaje empieza por
-- «RESULTADOS_ROLLBACK:» seguido de las comprobaciones. Si alguna dice algo
-- en MAYÚSCULAS (por ejemplo «DUP NO BLOQUEADO»), esa regla falló.
-- No lo ejecutes junto a un BEGIN/COMMIT propio.
-- =============================================================================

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



-- =============================================================================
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
DO $prueba$
DECLARE
  r text := '';
  v_cat int; v_cat2 int; v_ins int; v_emp int; v_mat int; v_tam int;
  v_row public.tb_insumos%ROWTYPE; v_stock int; v_res record; v_antiguo int;
BEGIN
  SELECT id_empleado INTO v_emp FROM tb_empleado WHERE estado='Activo' LIMIT 1;
  SELECT id_material INTO v_mat FROM tb_materiales WHERE estado LIMIT 1;
  SELECT id_tamano INTO v_tam FROM tb_tamanos_ins WHERE estado LIMIT 1;
  INSERT INTO tb_categoria_insumos(nombre) VALUES ('Prueba Rollback Cat') RETURNING id_categoria_insumo INTO v_cat;
  r := r || ' | cat ok';
  BEGIN INSERT INTO tb_categoria_insumos(nombre) VALUES (' prueba ROLLBACK cat '); r := r || ' | DUP NO BLOQUEADO';
  EXCEPTION WHEN unique_violation THEN r := r || ' | dup bloqueado'; END;
  BEGIN INSERT INTO tb_categoria_insumos(nombre) VALUES ('123'); r := r || ' | NUM NO BLOQUEADO';
  EXCEPTION WHEN check_violation THEN r := r || ' | solo-num bloqueado'; END;
  BEGIN PERFORM sp_insumos_registrar_con_categoria('12345', v_cat, v_tam, v_mat, 10, 5, 1, 20, NULL, v_emp); r := r || ' | INS NUM NO BLOQUEADO';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | ins solo-num bloqueado'; END;
  BEGIN PERFORM sp_insumos_registrar_con_categoria('#$%&', v_cat, v_tam, v_mat, 10, 5, 1, 20, NULL, v_emp); r := r || ' | INS SIMB NO BLOQUEADO';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | ins simbolos bloqueado'; END;
  v_ins := sp_insumos_registrar_con_categoria('Balín prueba 10 mm', v_cat, v_tam, v_mat, 1500.50, 5, 1, 20, NULL, v_emp);
  SELECT * INTO v_row FROM tb_insumos WHERE id_insumo=v_ins;
  r := r || format(' | registrado cat_ant=%s cat_ins=%s', v_row.id_categoria, v_row.id_categoria_insumo = v_cat);
  v_row := sp_insumos_actualizar_restringido(v_ins, 3, 'http://x/y.png');
  r := r || format(' | editado min=%s foto=%s nombre=%s precio=%s stock=%s max=%s', v_row.stock_minimo, v_row.foto_insumo, v_row.nombre, v_row.precio_unitario, v_row.stock, v_row.stock_maximo);
  BEGIN PERFORM sp_insumos_actualizar_restringido(v_ins, 21, NULL); r := r || ' | MIN>MAX NO BLOQUEADO';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | min>max bloqueado'; END;
  BEGIN PERFORM sp_insumos_asignar_categoria_insumo(v_ins, v_cat); r := r || ' | REASIGNAR NO BLOQUEADO';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | reasignar bloqueado'; END;
  SELECT id_insumo INTO v_antiguo FROM tb_insumos WHERE id_categoria_insumo IS NULL LIMIT 1;
  v_row := sp_insumos_asignar_categoria_insumo(v_antiguo, v_cat);
  r := r || format(' | antiguo asignado=%s', v_row.id_categoria_insumo = v_cat);
  BEGIN DELETE FROM tb_categoria_insumos WHERE id_categoria_insumo=v_cat; r := r || ' | BORRADO CON RELACION';
  EXCEPTION WHEN foreign_key_violation THEN r := r || ' | borrar con relacion bloqueado'; END;
  INSERT INTO tb_categoria_insumos(nombre) VALUES ('Prueba Cat Inactiva') RETURNING id_categoria_insumo INTO v_cat2;
  UPDATE tb_categoria_insumos SET estado='Inactivo' WHERE id_categoria_insumo=v_cat2;
  BEGIN PERFORM sp_insumos_registrar_con_categoria('Otro prueba', v_cat2, v_tam, v_mat, 1, 1, 0, NULL, NULL, v_emp); r := r || ' | CAT INACTIVA ACEPTADA';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | cat inactiva rechazada'; END;
  DELETE FROM tb_categoria_insumos WHERE id_categoria_insumo=v_cat2; r := r || ' | borrar sin relacion ok';
  SELECT stock INTO v_stock FROM tb_insumos WHERE id_insumo=v_ins;
  SELECT * INTO v_res FROM sp_bajas_insumos_registrar_normalizado(v_ins, v_emp, 2, 'Dañado', '  ');
  r := r || format(' | baja stock %s->%s (real %s) movs=%s', v_stock, v_res.stock_resultante, (SELECT stock FROM tb_insumos WHERE id_insumo=v_ins), (SELECT count(*) FROM tb_movimiento_insumo WHERE origen='Baja' AND id_origen=v_res.id_baja));
  r := r || format(' | fila baja: motivo=%s tipo=%s desc=%s', (SELECT motivo FROM tb_bajas_insumo WHERE id_bajas_insumos=v_res.id_baja),(SELECT tipo_motivo FROM tb_bajas_insumo WHERE id_bajas_insumos=v_res.id_baja),(SELECT coalesce(descripcion,'NULL') FROM tb_bajas_insumo WHERE id_bajas_insumos=v_res.id_baja));
  SELECT * INTO v_res FROM sp_bajas_insumos_registrar_normalizado(v_ins, v_emp, 1, 'Otro', 'Se cayó al piso');
  r := r || format(' | otro ok motivo=%s', (SELECT motivo FROM tb_bajas_insumo WHERE id_bajas_insumos=v_res.id_baja));
  BEGIN PERFORM sp_bajas_insumos_registrar_normalizado(v_ins, v_emp, 1, 'Otro', ''); r := r || ' | OTRO SIN DESC ACEPTADO';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | otro sin desc rechazado'; END;
  BEGIN PERFORM sp_bajas_insumos_registrar_normalizado(v_ins, v_emp, 1, 'Robado', NULL); r := r || ' | TIPO INVALIDO ACEPTADO';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | tipo invalido rechazado'; END;
  BEGIN PERFORM sp_bajas_insumos_registrar_normalizado(v_ins, v_emp, 999, 'Vencido', NULL); r := r || ' | EXCESO ACEPTADO';
  EXCEPTION WHEN SQLSTATE '22023' THEN r := r || ' | exceso de stock rechazado'; END;
  r := r || format(' | historial sin tipo=%s', (SELECT count(*) FROM tb_bajas_insumo WHERE tipo_motivo IS NULL));
  RAISE EXCEPTION 'RESULTADOS_ROLLBACK:%', r;
END
$prueba$;
