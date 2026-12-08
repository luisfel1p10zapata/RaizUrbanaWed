-- =============================================================================
-- Rollback 014: Restaura las funciones del módulo "usuarios" a su versión
-- anterior (respaldo_antes_separacion) y recrea sp_actualizarusuario.
-- Ojo: esas versiones leen columnas que el script 008 eliminó, así que solo
-- funcionan si también se revierte el 008.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.sp_actualizar_usuario(p_id_usuario integer, p_nombres character varying, p_apellidos character varying, p_telefono character varying, p_direccion character varying, p_genero character varying, p_id_rol integer)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_rol_actual INTEGER;
BEGIN
    IF COALESCE(BTRIM(p_nombres), '') = '' OR COALESCE(BTRIM(p_apellidos), '') = ''
       OR COALESCE(BTRIM(p_telefono), '') = '' OR COALESCE(BTRIM(p_direccion), '') = ''
       OR COALESCE(BTRIM(p_genero), '') = '' THEN
        RAISE EXCEPTION 'Nombres, apellidos, teléfono, dirección y género son obligatorios.'
            USING ERRCODE = '22023';
    END IF;
    SELECT id_Rol INTO v_rol_actual
    FROM tb_Usuario WHERE id_Usuario = p_id_usuario FOR UPDATE;
    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;
    IF fn_es_cuenta_sistema(p_id_usuario) THEN
        RAISE EXCEPTION 'La cuenta Cliente General es del sistema y no se puede modificar.'
            USING ERRCODE = '55000';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM tb_Roles WHERE id_Rol = p_id_rol AND Estado = TRUE) THEN
        RAISE EXCEPTION 'El rol indicado no existe o está inactivo.' USING ERRCODE = '23503';
    END IF;
    IF p_id_rol <> v_rol_actual AND fn_es_ultimo_administrador(p_id_usuario) THEN
        RAISE EXCEPTION 'No se puede cambiar el rol del último administrador activo.'
            USING ERRCODE = '23514';
    END IF;
    UPDATE tb_Usuario
       SET Nombres = BTRIM(p_nombres), Apellidos = BTRIM(p_apellidos),
           Telefono = BTRIM(p_telefono), Direccion = BTRIM(p_direccion),
           Genero = BTRIM(p_genero), id_Rol = p_id_rol
     WHERE id_Usuario = p_id_usuario;
    RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sp_actualizarusuario(p_id_usuario integer, p_nombres character varying, p_apellidos character varying, p_telefono character varying, p_direccion character varying, p_genero character varying, p_id_rol integer, p_correo character varying DEFAULT NULL::character varying)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_rol_actual INTEGER;
    v_correo VARCHAR(100);
BEGIN
    IF COALESCE(BTRIM(p_nombres), '') = '' OR COALESCE(BTRIM(p_apellidos), '') = ''
       OR COALESCE(BTRIM(p_telefono), '') = '' OR COALESCE(BTRIM(p_direccion), '') = ''
       OR COALESCE(BTRIM(p_genero), '') = '' THEN
        RAISE EXCEPTION 'Nombres, apellidos, teléfono, dirección y género son obligatorios.'
            USING ERRCODE = '22023';
    END IF;
    SELECT id_Rol INTO v_rol_actual
    FROM tb_Usuario WHERE id_Usuario = p_id_usuario FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'El usuario indicado no existe.' USING ERRCODE = 'P0002';
    END IF;
    IF fn_es_cuenta_sistema(p_id_usuario) THEN
        RAISE EXCEPTION 'La cuenta Cliente General es del sistema y no se puede modificar.'
            USING ERRCODE = '55000';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM tb_Roles WHERE id_Rol = p_id_rol AND Estado = TRUE) THEN
        RAISE EXCEPTION 'El rol indicado no existe o está inactivo.' USING ERRCODE = '23503';
    END IF;
    IF p_id_rol <> v_rol_actual AND fn_es_ultimo_administrador(p_id_usuario) THEN
        RAISE EXCEPTION 'No se puede cambiar el rol del último administrador activo.'
            USING ERRCODE = '23514';
    END IF;
    IF p_correo IS NOT NULL AND BTRIM(p_correo) <> '' THEN
        v_correo := LOWER(BTRIM(p_correo));
        IF v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
            RAISE EXCEPTION 'El correo no es válido.' USING ERRCODE = '22023';
        END IF;
        IF EXISTS (SELECT 1 FROM tb_Usuario WHERE LOWER(Correo) = v_correo AND id_Usuario <> p_id_usuario) THEN
            RAISE EXCEPTION 'Ya existe otro usuario con ese correo.' USING ERRCODE = '23505';
        END IF;
        UPDATE tb_Usuario
           SET Nombres = BTRIM(p_nombres),
               Apellidos = BTRIM(p_apellidos),
               Telefono = BTRIM(p_telefono),
               Direccion = BTRIM(p_direccion),
               Genero = BTRIM(p_genero),
               id_Rol = p_id_rol,
               Correo = v_correo
         WHERE id_Usuario = p_id_usuario;
    ELSE
        UPDATE tb_Usuario
           SET Nombres = BTRIM(p_nombres),
               Apellidos = BTRIM(p_apellidos),
               Telefono = BTRIM(p_telefono),
               Direccion = BTRIM(p_direccion),
               Genero = BTRIM(p_genero),
               id_Rol = p_id_rol
         WHERE id_Usuario = p_id_usuario;
    END IF;
    RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sp_eliminar_usuario(p_id_usuario integer)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
BEGIN
    PERFORM 1 FROM tb_Usuario WHERE id_Usuario = p_id_usuario FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'No existe el usuario con ID %.', p_id_usuario USING ERRCODE = 'P0002';
    END IF;
    IF fn_es_cuenta_sistema(p_id_usuario) THEN
        RAISE EXCEPTION 'La cuenta Cliente General es del sistema y no se puede eliminar.'
            USING ERRCODE = '55000';
    END IF;
    IF fn_es_ultimo_administrador(p_id_usuario) THEN
        RAISE EXCEPTION 'No se puede eliminar al último administrador activo.' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM tb_ventas WHERE id_Usuario = p_id_usuario)
       OR EXISTS (SELECT 1 FROM tb_orden_produccion WHERE id_Usuario = p_id_usuario)
       OR EXISTS (SELECT 1 FROM tb_bajas_insumo WHERE id_Usuario = p_id_usuario) THEN
        RAISE EXCEPTION 'No se puede eliminar: el usuario tiene ventas, órdenes de producción o bajas registradas. Desactívelo en su lugar.'
            USING ERRCODE = '23503';
    END IF;
    DELETE FROM tb_Usuario WHERE id_Usuario = p_id_usuario;
    RETURN TRUE;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sp_listar_usuarios(p_id_rol integer DEFAULT NULL::integer, p_estado character varying DEFAULT NULL::character varying, p_buscar text DEFAULT NULL::text, p_incluir_sistema boolean DEFAULT false)
 RETURNS TABLE(id_usuario integer, nombres character varying, apellidos character varying, id_tipodoc integer, tipodoc character varying, numerodoc character varying, telefono character varying, direccion character varying, correo character varying, genero character varying, id_rol integer, rol character varying, estado character varying)
 LANGUAGE sql
 STABLE
AS $function$
            SELECT u.id_Usuario, u.Nombres, u.Apellidos, u.id_TipoDoc, td.sigla,
                   u.NumeroDoc, u.Telefono, u.Direccion, u.Correo, u.Genero,
                   u.id_Rol, r.Nombre, u.Estado
            FROM tb_Usuario u
            JOIN tb_TipoDoc td ON td.id_TipoDoc = u.id_TipoDoc
            JOIN tb_Roles r ON r.id_Rol = u.id_Rol
            WHERE (p_id_rol IS NULL OR u.id_Rol = p_id_rol)
              AND (p_estado IS NULL OR u.Estado = p_estado)
              AND (p_incluir_sistema OR u.Correo <> 'cliente.general@raizurbana.local')
              AND (COALESCE(BTRIM(p_buscar), '') = ''
                   OR concat_ws(' ', u.Nombres, u.Apellidos) ILIKE '%' || BTRIM(p_buscar) || '%'
                   OR u.NumeroDoc ILIKE '%' || BTRIM(p_buscar) || '%'
                   OR u.Correo ILIKE '%' || BTRIM(p_buscar) || '%'
                   OR u.Telefono ILIKE '%' || BTRIM(p_buscar) || '%'
                   OR r.Nombre ILIKE '%' || BTRIM(p_buscar) || '%'
                   OR u.Estado ILIKE '%' || BTRIM(p_buscar) || '%'
                   OR td.sigla ILIKE '%' || BTRIM(p_buscar) || '%'
                   OR td.nombre ILIKE '%' || BTRIM(p_buscar) || '%')
            ORDER BY u.id_Usuario;
        $function$;

COMMIT;
