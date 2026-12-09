-- =============================================================================
-- Migración 021: Registrar empleado vinculando un cliente existente con cuenta
-- =============================================================================
-- Permite crear una ficha en tb_empleado reutilizando la cuenta (tb_usuario)
-- de un cliente ya registrado que SÍ tenga cuenta (tb_cliente.id_usuario IS NOT NULL)
-- y que aún no tenga ficha de empleado. Actualiza su rol a Administrador o Empleado
-- y conserva intacta su ficha de cliente (ficha espejo / doble perfil).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sp_crear_empleado_desde_cliente(
    p_id_cliente integer,
    p_nombres character varying,
    p_apellidos character varying,
    p_id_tipodoc integer,
    p_documento character varying,
    p_telefono character varying,
    p_direccion character varying,
    p_cargo character varying,
    p_id_rol integer
)
RETURNS TABLE(id_empleado integer, id_usuario integer, estado_cuenta character varying)
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_id_usuario    INTEGER;
    v_es_general    BOOLEAN;
    v_estado_cli    VARCHAR(20);
    v_estado_cuenta VARCHAR(20);
    v_rol_nombre    VARCHAR(50);
    v_doc           VARCHAR(20) := BTRIM(p_documento);
    v_cargo         VARCHAR(60) := BTRIM(p_cargo);
    v_id_empleado   INTEGER;
BEGIN
    IF p_id_cliente IS NULL OR p_id_cliente <= 0 THEN
        RAISE EXCEPTION 'Debe indicar un cliente válido.'
            USING ERRCODE = '22023';
    END IF;

    IF COALESCE(BTRIM(p_nombres), '') = ''
       OR COALESCE(BTRIM(p_apellidos), '') = ''
       OR COALESCE(v_doc, '') = ''
       OR COALESCE(BTRIM(p_telefono), '') = '' THEN
        RAISE EXCEPTION 'Nombres, apellidos, documento y teléfono son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    IF v_cargo NOT IN ('Administrador', 'Vendedor', 'Producción', 'Bodega') THEN
        RAISE EXCEPTION 'El cargo debe ser Administrador, Vendedor, Producción o Bodega.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.tb_tipodoc WHERE id_tipodoc = p_id_tipodoc) THEN
        RAISE EXCEPTION 'El tipo de documento no existe.'
            USING ERRCODE = '23503';
    END IF;

    SELECT r.nombre
    INTO v_rol_nombre
    FROM public.tb_roles r
    WHERE r.id_rol = p_id_rol
      AND r.estado = TRUE;

    IF NOT FOUND OR LOWER(BTRIM(v_rol_nombre)) NOT IN ('administrador', 'empleado') THEN
        RAISE EXCEPTION 'El rol del empleado debe ser Administrador o Empleado y estar activo.'
            USING ERRCODE = '22023';
    END IF;

    SELECT c.id_usuario, c.es_cliente_general, c.estado
    INTO v_id_usuario, v_es_general, v_estado_cli
    FROM public.tb_cliente c
    WHERE c.id_cliente = p_id_cliente
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró el cliente seleccionado.'
            USING ERRCODE = 'P0002';
    END IF;

    IF COALESCE(v_es_general, FALSE) = TRUE THEN
        RAISE EXCEPTION 'No se puede registrar un empleado a partir de Cliente General.'
            USING ERRCODE = '22023';
    END IF;

    IF v_id_usuario IS NULL THEN
        RAISE EXCEPTION 'El cliente seleccionado no tiene una cuenta de usuario registrada. Solo se pueden vincular clientes con cuenta.'
            USING ERRCODE = '22023';
    END IF;

    IF LOWER(BTRIM(COALESCE(v_estado_cli, ''))) <> 'activo' THEN
        RAISE EXCEPTION 'El cliente seleccionado se encuentra inactivo.'
            USING ERRCODE = '22023';
    END IF;

    SELECT u.estado
    INTO v_estado_cuenta
    FROM public.tb_usuario u
    WHERE u.id_usuario = v_id_usuario
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró la cuenta de usuario asociada al cliente.'
            USING ERRCODE = 'P0002';
    END IF;

    IF LOWER(BTRIM(COALESCE(v_estado_cuenta, ''))) NOT IN ('activo', 'pendiente') THEN
        RAISE EXCEPTION 'La cuenta de usuario del cliente está inactiva y no se puede vincular como empleado.'
            USING ERRCODE = '22023';
    END IF;

    IF EXISTS (SELECT 1 FROM public.tb_empleado e WHERE e.id_usuario = v_id_usuario) THEN
        RAISE EXCEPTION 'Este cliente ya tiene una ficha de empleado registrada.'
            USING ERRCODE = '23505';
    END IF;

    IF EXISTS (SELECT 1 FROM public.tb_empleado e WHERE e.documento = v_doc) THEN
        RAISE EXCEPTION 'Ya existe un empleado registrado con ese número de documento.'
            USING ERRCODE = '23505';
    END IF;

    -- Actualizar el rol de acceso de la cuenta existente al rol del empleado
    UPDATE public.tb_usuario
    SET id_rol = p_id_rol
    WHERE tb_usuario.id_usuario = v_id_usuario;

    -- Crear la ficha de empleado vinculada a la misma cuenta (conserva tb_cliente)
    INSERT INTO public.tb_empleado (
        id_usuario, id_tipodoc, documento, nombres, apellidos,
        telefono, direccion, cargo, estado
    ) VALUES (
        v_id_usuario,
        p_id_tipodoc,
        v_doc,
        BTRIM(p_nombres),
        BTRIM(p_apellidos),
        BTRIM(p_telefono),
        NULLIF(BTRIM(COALESCE(p_direccion, '')), ''),
        v_cargo,
        'Activo'
    )
    RETURNING tb_empleado.id_empleado INTO v_id_empleado;

    RETURN QUERY SELECT v_id_empleado, v_id_usuario, v_estado_cuenta;
END;
$function$;
