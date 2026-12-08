-- =============================================================================
-- Script 014: Funciones del módulo antiguo "usuarios" adaptadas a la separación
--             tb_usuario (cuenta) / tb_empleado / tb_cliente (fichas).
-- Fecha: 2026-12-08
-- Prerrequisito: Scripts 008 a 013 ejecutados.
-- Rollback: 014_sps_usuarios_legacy_rollback.sql
--
-- Cambios:
--   - sp_listar_usuarios: misma firma y columnas; los datos personales se leen
--     de la ficha de empleado o, si no existe, de la ficha de cliente.
--     (sp_obtener_usuario depende de esta función y queda corregida también).
--   - sp_actualizar_usuario: actualiza la ficha correspondiente y el rol de la
--     cuenta. Impide cambiar entre rol de cliente y rol interno (eso se hace
--     desde los módulos Empleados y Clientes).
--   - sp_eliminar_usuario: valida operaciones con las columnas nuevas
--     (id_cliente / id_empleado) y elimina las fichas antes de la cuenta.
--   - sp_actualizarusuario: duplicado legacy sin uso; se elimina (plan Fase 3).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. sp_listar_usuarios
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sp_listar_usuarios(
    p_id_rol integer DEFAULT NULL::integer,
    p_estado character varying DEFAULT NULL::character varying,
    p_buscar text DEFAULT NULL::text,
    p_incluir_sistema boolean DEFAULT false
)
RETURNS TABLE(
    id_usuario integer,
    nombres character varying,
    apellidos character varying,
    id_tipodoc integer,
    tipodoc character varying,
    numerodoc character varying,
    telefono character varying,
    direccion character varying,
    correo character varying,
    genero character varying,
    id_rol integer,
    rol character varying,
    estado character varying
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
    WITH base AS (
        SELECT
            u.id_usuario,
            COALESCE(e.nombres, c.nombres, '')::character varying        AS nombres,
            COALESCE(e.apellidos, c.apellidos, '')::character varying    AS apellidos,
            COALESCE(e.id_tipodoc, c.id_tipodoc)                          AS id_tipodoc,
            COALESCE(e.documento, c.documento, '')::character varying    AS numerodoc,
            COALESCE(e.telefono, c.telefono)::character varying          AS telefono,
            COALESCE(e.direccion, c.direccion)::character varying        AS direccion,
            u.correo,
            c.genero::character varying                                   AS genero,
            u.id_rol,
            r.nombre                                                      AS rol,
            u.estado
        FROM public.tb_usuario u
        JOIN public.tb_roles r ON r.id_rol = u.id_rol
        LEFT JOIN public.tb_empleado e ON e.id_usuario = u.id_usuario
        LEFT JOIN public.tb_cliente c ON c.id_usuario = u.id_usuario
    )
    SELECT
        b.id_usuario, b.nombres, b.apellidos, b.id_tipodoc, td.sigla,
        b.numerodoc, b.telefono, b.direccion, b.correo, b.genero,
        b.id_rol, b.rol, b.estado
    FROM base b
    LEFT JOIN public.tb_tipodoc td ON td.id_tipodoc = b.id_tipodoc
    WHERE (p_id_rol IS NULL OR b.id_rol = p_id_rol)
      AND (p_estado IS NULL OR b.estado = p_estado)
      -- p_incluir_sistema se conserva por compatibilidad: Cliente General ya
      -- no tiene cuenta en tb_usuario, así que no hay cuentas de sistema.
      AND (COALESCE(BTRIM(p_buscar), '') = ''
           OR concat_ws(' ', b.nombres, b.apellidos) ILIKE '%' || BTRIM(p_buscar) || '%'
           OR b.numerodoc ILIKE '%' || BTRIM(p_buscar) || '%'
           OR b.correo ILIKE '%' || BTRIM(p_buscar) || '%'
           OR b.telefono ILIKE '%' || BTRIM(p_buscar) || '%'
           OR b.rol ILIKE '%' || BTRIM(p_buscar) || '%'
           OR b.estado ILIKE '%' || BTRIM(p_buscar) || '%'
           OR td.sigla ILIKE '%' || BTRIM(p_buscar) || '%'
           OR td.nombre ILIKE '%' || BTRIM(p_buscar) || '%')
    ORDER BY b.id_usuario;
$function$;

-- -----------------------------------------------------------------------------
-- 2. sp_actualizar_usuario
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sp_actualizar_usuario(
    p_id_usuario integer,
    p_nombres character varying,
    p_apellidos character varying,
    p_telefono character varying,
    p_direccion character varying,
    p_genero character varying,
    p_id_rol integer
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_rol_actual     integer;
    v_rol_nuevo_norm text;
    v_id_empleado    integer;
    v_id_cliente     integer;
BEGIN
    IF COALESCE(BTRIM(p_nombres), '') = '' OR COALESCE(BTRIM(p_apellidos), '') = ''
       OR COALESCE(BTRIM(p_telefono), '') = '' OR COALESCE(BTRIM(p_direccion), '') = ''
       OR COALESCE(BTRIM(p_genero), '') = '' THEN
        RAISE EXCEPTION 'Nombres, apellidos, teléfono, dirección y género son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    SELECT id_rol INTO v_rol_actual
      FROM public.tb_usuario
     WHERE id_usuario = p_id_usuario
       FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    SELECT LOWER(BTRIM(nombre)) INTO v_rol_nuevo_norm
      FROM public.tb_roles
     WHERE id_rol = p_id_rol AND estado = TRUE;

    IF v_rol_nuevo_norm IS NULL THEN
        RAISE EXCEPTION 'El rol indicado no existe o está inactivo.' USING ERRCODE = '23503';
    END IF;

    IF p_id_rol <> v_rol_actual AND public.fn_es_ultimo_administrador(p_id_usuario) THEN
        RAISE EXCEPTION 'No se puede cambiar el rol del último administrador activo.'
            USING ERRCODE = '23514';
    END IF;

    SELECT id_empleado INTO v_id_empleado FROM public.tb_empleado WHERE id_usuario = p_id_usuario;
    SELECT id_cliente  INTO v_id_cliente  FROM public.tb_cliente  WHERE id_usuario = p_id_usuario;

    -- La ficha debe corresponder al tipo de rol (cliente vs. personal interno)
    IF v_rol_nuevo_norm = 'cliente' AND v_id_cliente IS NULL THEN
        RAISE EXCEPTION 'No se puede asignar el rol Cliente a una cuenta sin ficha de cliente. Gestiónelo desde el módulo Clientes.'
            USING ERRCODE = '22023';
    END IF;

    IF v_rol_nuevo_norm <> 'cliente' AND v_id_empleado IS NULL THEN
        RAISE EXCEPTION 'No se puede asignar un rol interno a una cuenta sin ficha de empleado. Gestiónelo desde el módulo Empleados.'
            USING ERRCODE = '22023';
    END IF;

    IF v_rol_nuevo_norm = 'cliente' THEN
        UPDATE public.tb_cliente
           SET nombres   = BTRIM(p_nombres),
               apellidos = BTRIM(p_apellidos),
               telefono  = BTRIM(p_telefono),
               direccion = BTRIM(p_direccion),
               genero    = BTRIM(p_genero)
         WHERE id_cliente = v_id_cliente;
    ELSE
        -- tb_empleado no maneja género
        UPDATE public.tb_empleado
           SET nombres   = BTRIM(p_nombres),
               apellidos = BTRIM(p_apellidos),
               telefono  = BTRIM(p_telefono),
               direccion = BTRIM(p_direccion)
         WHERE id_empleado = v_id_empleado;
    END IF;

    UPDATE public.tb_usuario
       SET id_rol = p_id_rol
     WHERE id_usuario = p_id_usuario;

    RETURN TRUE;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 3. sp_eliminar_usuario
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sp_eliminar_usuario(p_id_usuario integer)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
    v_id_empleado integer;
    v_id_cliente  integer;
BEGIN
    PERFORM 1 FROM public.tb_usuario WHERE id_usuario = p_id_usuario FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el usuario con ID %.', p_id_usuario USING ERRCODE = 'P0002';
    END IF;

    IF public.fn_es_ultimo_administrador(p_id_usuario) THEN
        RAISE EXCEPTION 'No se puede eliminar al último administrador activo.' USING ERRCODE = '23514';
    END IF;

    SELECT id_empleado INTO v_id_empleado FROM public.tb_empleado WHERE id_usuario = p_id_usuario;
    SELECT id_cliente  INTO v_id_cliente  FROM public.tb_cliente  WHERE id_usuario = p_id_usuario;

    IF (v_id_cliente IS NOT NULL AND EXISTS (SELECT 1 FROM public.tb_ventas WHERE id_cliente = v_id_cliente))
       OR (v_id_empleado IS NOT NULL AND (
              EXISTS (SELECT 1 FROM public.tb_ventas            WHERE id_empleado = v_id_empleado)
           OR EXISTS (SELECT 1 FROM public.tb_orden_produccion  WHERE id_empleado = v_id_empleado)
           OR EXISTS (SELECT 1 FROM public.tb_bajas_insumo      WHERE id_empleado = v_id_empleado)
           OR EXISTS (SELECT 1 FROM public.tb_devoluciones      WHERE id_empleado = v_id_empleado)
           OR EXISTS (SELECT 1 FROM public.tb_movimiento_insumo WHERE id_empleado = v_id_empleado)
           OR EXISTS (SELECT 1 FROM public.tb_compras           WHERE id_empleado = v_id_empleado)
       )) THEN
        RAISE EXCEPTION 'No se puede eliminar: el usuario tiene ventas, compras, órdenes de producción, bajas o devoluciones registradas. Desactívelo en su lugar.'
            USING ERRCODE = '23503';
    END IF;

    IF v_id_cliente IS NOT NULL THEN
        DELETE FROM public.tb_cliente WHERE id_cliente = v_id_cliente;
    END IF;

    IF v_id_empleado IS NOT NULL THEN
        DELETE FROM public.tb_empleado WHERE id_empleado = v_id_empleado;
    END IF;

    DELETE FROM public.tb_usuario WHERE id_usuario = p_id_usuario;
    RETURN TRUE;
END;
$function$;

-- -----------------------------------------------------------------------------
-- 4. sp_actualizarusuario: duplicado legacy sin uso en el backend
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.sp_actualizarusuario(
    integer, character varying, character varying, character varying,
    character varying, character varying, integer, character varying
);

COMMIT;
