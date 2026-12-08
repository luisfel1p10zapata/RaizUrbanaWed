-- =============================================================================
-- 010_sps_bloque_b_empleados_clientes.sql (FASE 5 - BLOQUE B + AJUSTE BLOQUE A)
-- 1. Ajuste de seguridad en sp_registrar_usuario (enlace online estricto).
-- 2. Permisos "Empleados" y "Clientes" en tb_permisos + privilegios, asignación
--    a Administrador y Empleado, e inactivación (sin borrar) de "Usuarios".
-- 3. Rutinas transaccionales para Empleados y Clientes:
--      - sp_crear_empleado
--      - sp_actualizar_empleado
--      - sp_cambiar_estado_empleado
--      - sp_crear_cliente
--      - sp_actualizar_cliente
--      - sp_cambiar_estado_cliente
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. AJUSTE DE SEGURIDAD EN sp_registrar_usuario (REGISTRO TIENDA ONLINE)
--    - Solo enlaza automáticamente si coincide el documento Y (el correo coincide
--      O el cliente existente no tiene correo de contacto registrado).
--    - Si coincide el documento pero el correo registrado es distinto: rechaza
--      con el mensaje exacto requerido.
-- =============================================================================
CREATE OR REPLACE FUNCTION public.sp_registrar_usuario(
    p_nombres character varying,
    p_apellidos character varying,
    p_id_tipodoc integer,
    p_numerodoc character varying,
    p_telefono character varying,
    p_direccion character varying,
    p_correo character varying,
    p_contrasena character varying,
    p_genero character varying,
    p_id_rol integer
)
RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_id_usuario      INTEGER;
    v_correo          VARCHAR(100) := LOWER(BTRIM(p_correo));
    v_doc             VARCHAR(20)  := BTRIM(p_numerodoc);
    v_rol_nombre      VARCHAR(50);
    v_cli_por_doc     RECORD;
    v_correo_cli_norm VARCHAR(100);
BEGIN
    IF COALESCE(BTRIM(p_nombres), '') = '' OR COALESCE(BTRIM(p_apellidos), '') = ''
       OR COALESCE(v_doc, '') = '' OR COALESCE(BTRIM(p_telefono), '') = '' THEN
        RAISE EXCEPTION 'Nombres, apellidos, documento y teléfono son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    IF v_correo IS NULL OR v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'El correo no es válido.' USING ERRCODE = '22023';
    END IF;

    IF p_contrasena IS NOT NULL AND LENGTH(p_contrasena) < 8 THEN
        RAISE EXCEPTION 'La contraseña debe tener al menos 8 caracteres.' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.tb_tipodoc WHERE id_tipodoc = p_id_tipodoc) THEN
        RAISE EXCEPTION 'El tipo de documento no existe.' USING ERRCODE = '23503';
    END IF;

    SELECT r.nombre
    INTO v_rol_nombre
    FROM public.tb_roles r
    WHERE r.id_rol = p_id_rol
      AND r.estado = TRUE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El rol indicado no existe o está inactivo.' USING ERRCODE = '23503';
    END IF;

    IF EXISTS (SELECT 1 FROM public.tb_usuario WHERE LOWER(correo) = v_correo) THEN
        RAISE EXCEPTION 'Ya existe una cuenta registrada con ese correo.' USING ERRCODE = '23505';
    END IF;

    IF LOWER(BTRIM(v_rol_nombre)) = 'cliente' THEN
        SELECT id_cliente, id_usuario, correo_contacto
        INTO v_cli_por_doc
        FROM public.tb_cliente
        WHERE es_cliente_general = FALSE
          AND documento = v_doc
        LIMIT 1;

        IF v_cli_por_doc.id_cliente IS NOT NULL THEN
            IF v_cli_por_doc.id_usuario IS NOT NULL THEN
                RAISE EXCEPTION 'Ya existe una cuenta registrada con ese número de documento.'
                    USING ERRCODE = '23505';
            END IF;

            v_correo_cli_norm := NULLIF(LOWER(BTRIM(COALESCE(v_cli_por_doc.correo_contacto, ''))), '');

            IF v_correo_cli_norm IS NOT NULL AND v_correo_cli_norm <> v_correo THEN
                RAISE EXCEPTION 'Ya existe un cliente registrado con este documento. Comunícate con la tienda para vincular tu cuenta.'
                    USING ERRCODE = '23505';
            END IF;

            -- Coincide documento y (correo igual o cliente sin correo previo) -> crear usuario y enlazar
            INSERT INTO public.tb_usuario (correo, contrasena, id_rol, estado)
            VALUES (
                v_correo,
                CASE WHEN p_contrasena IS NOT NULL THEN crypt(p_contrasena, gen_salt('bf', 12)) ELSE NULL END,
                p_id_rol,
                CASE WHEN p_contrasena IS NULL THEN 'Pendiente' ELSE 'Activo' END
            )
            RETURNING id_usuario INTO v_id_usuario;

            UPDATE public.tb_cliente
            SET id_usuario = v_id_usuario,
                id_tipodoc = p_id_tipodoc,
                documento  = v_doc,
                nombres    = BTRIM(p_nombres),
                apellidos  = BTRIM(p_apellidos),
                telefono   = BTRIM(p_telefono),
                direccion  = NULLIF(BTRIM(COALESCE(p_direccion, '')), ''),
                genero     = NULLIF(BTRIM(COALESCE(p_genero, '')), ''),
                estado     = 'Activo'
            WHERE id_cliente = v_cli_por_doc.id_cliente;
        ELSE
            INSERT INTO public.tb_usuario (correo, contrasena, id_rol, estado)
            VALUES (
                v_correo,
                CASE WHEN p_contrasena IS NOT NULL THEN crypt(p_contrasena, gen_salt('bf', 12)) ELSE NULL END,
                p_id_rol,
                CASE WHEN p_contrasena IS NULL THEN 'Pendiente' ELSE 'Activo' END
            )
            RETURNING id_usuario INTO v_id_usuario;

            INSERT INTO public.tb_cliente (
                id_usuario,
                id_tipodoc,
                documento,
                nombres,
                apellidos,
                telefono,
                correo_contacto,
                direccion,
                genero,
                origen,
                es_cliente_general,
                estado
            ) VALUES (
                v_id_usuario,
                p_id_tipodoc,
                v_doc,
                BTRIM(p_nombres),
                BTRIM(p_apellidos),
                BTRIM(p_telefono),
                v_correo,
                NULLIF(BTRIM(COALESCE(p_direccion, '')), ''),
                NULLIF(BTRIM(COALESCE(p_genero, '')), ''),
                'Tienda online',
                FALSE,
                'Activo'
            );
        END IF;
    ELSE
        IF EXISTS (SELECT 1 FROM public.tb_empleado WHERE documento = v_doc) THEN
            RAISE EXCEPTION 'Ya existe un empleado con ese número de documento.'
                USING ERRCODE = '23505';
        END IF;

        INSERT INTO public.tb_usuario (correo, contrasena, id_rol, estado)
        VALUES (
            v_correo,
            CASE WHEN p_contrasena IS NOT NULL THEN crypt(p_contrasena, gen_salt('bf', 12)) ELSE NULL END,
            p_id_rol,
            CASE WHEN p_contrasena IS NULL THEN 'Pendiente' ELSE 'Activo' END
        )
        RETURNING id_usuario INTO v_id_usuario;

        INSERT INTO public.tb_empleado (
            id_usuario,
            id_tipodoc,
            documento,
            nombres,
            apellidos,
            telefono,
            direccion,
            cargo,
            estado
        ) VALUES (
            v_id_usuario,
            p_id_tipodoc,
            v_doc,
            BTRIM(p_nombres),
            BTRIM(p_apellidos),
            BTRIM(p_telefono),
            NULLIF(BTRIM(COALESCE(p_direccion, '')), ''),
            v_rol_nombre,
            'Activo'
        );
    END IF;

    RETURN v_id_usuario;
END;
$function$;

-- =============================================================================
-- 2. PERMISOS "Empleados" y "Clientes" EN ROLES + INACTIVAR "Usuarios"
-- =============================================================================
ALTER TABLE public.tb_permisos
    ADD COLUMN IF NOT EXISTS estado boolean NOT NULL DEFAULT true;

-- Dejar inactivo el permiso antiguo "Usuarios" sin borrarlo
UPDATE public.tb_permisos
SET estado = FALSE
WHERE LOWER(BTRIM(nombre)) = 'usuarios';

-- Crear permisos "Empleados" y "Clientes" y sus privilegios, asignando a Administrador y Empleado
DO $$
DECLARE
    v_perm_emp INTEGER;
    v_perm_cli INTEGER;
    v_rol_admin INTEGER;
    v_rol_emp   INTEGER;
    v_priv_nombre TEXT;
BEGIN
    SELECT id_permiso INTO v_perm_emp
    FROM public.tb_permisos
    WHERE LOWER(BTRIM(nombre)) = 'empleados';

    IF v_perm_emp IS NULL THEN
        INSERT INTO public.tb_permisos (nombre, estado)
        VALUES ('Empleados', TRUE)
        RETURNING id_permiso INTO v_perm_emp;
    ELSE
        UPDATE public.tb_permisos SET estado = TRUE WHERE id_permiso = v_perm_emp;
    END IF;

    SELECT id_permiso INTO v_perm_cli
    FROM public.tb_permisos
    WHERE LOWER(BTRIM(nombre)) = 'clientes';

    IF v_perm_cli IS NULL THEN
        INSERT INTO public.tb_permisos (nombre, estado)
        VALUES ('Clientes', TRUE)
        RETURNING id_permiso INTO v_perm_cli;
    ELSE
        UPDATE public.tb_permisos SET estado = TRUE WHERE id_permiso = v_perm_cli;
    END IF;

    -- Privilegios para Empleados y Clientes (sin eliminar)
    FOREACH v_priv_nombre IN ARRAY ARRAY['Crear', 'Consultar', 'Actualizar', 'Desactivar'] LOOP
        IF NOT EXISTS (
            SELECT 1 FROM public.tb_privilegio
            WHERE id_permiso = v_perm_emp AND LOWER(BTRIM(nombre)) = LOWER(v_priv_nombre)
        ) THEN
            INSERT INTO public.tb_privilegio (id_permiso, nombre)
            VALUES (v_perm_emp, v_priv_nombre);
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM public.tb_privilegio
            WHERE id_permiso = v_perm_cli AND LOWER(BTRIM(nombre)) = LOWER(v_priv_nombre)
        ) THEN
            INSERT INTO public.tb_privilegio (id_permiso, nombre)
            VALUES (v_perm_cli, v_priv_nombre);
        END IF;
    END LOOP;

    SELECT id_rol INTO v_rol_admin FROM public.tb_roles WHERE LOWER(BTRIM(nombre)) = 'administrador' LIMIT 1;
    SELECT id_rol INTO v_rol_emp   FROM public.tb_roles WHERE LOWER(BTRIM(nombre)) = 'empleado' LIMIT 1;

    -- Administrador: Empleados + Clientes (permisos y privilegios)
    IF v_rol_admin IS NOT NULL THEN
        INSERT INTO public.tb_roles_permiso (id_rol, id_permiso)
        VALUES (v_rol_admin, v_perm_emp), (v_rol_admin, v_perm_cli)
        ON CONFLICT DO NOTHING;

        INSERT INTO public.tb_roles_privilegio (id_rol, id_privilegio)
        SELECT v_rol_admin, pr.id_privilegio
        FROM public.tb_privilegio pr
        WHERE pr.id_permiso IN (v_perm_emp, v_perm_cli)
        ON CONFLICT DO NOTHING;
    END IF;

    -- Empleado: solo Clientes (no Empleados)
    IF v_rol_emp IS NOT NULL THEN
        INSERT INTO public.tb_roles_permiso (id_rol, id_permiso)
        VALUES (v_rol_emp, v_perm_cli)
        ON CONFLICT DO NOTHING;

        INSERT INTO public.tb_roles_privilegio (id_rol, id_privilegio)
        SELECT v_rol_emp, pr.id_privilegio
        FROM public.tb_privilegio pr
        WHERE pr.id_permiso = v_perm_cli
        ON CONFLICT DO NOTHING;

        -- Asegurar que Empleado no conserve permiso Empleados ni el antiguo Usuarios
        DELETE FROM public.tb_roles_permiso
        WHERE id_rol = v_rol_emp
          AND id_permiso IN (
              SELECT id_permiso FROM public.tb_permisos
              WHERE LOWER(BTRIM(nombre)) IN ('empleados', 'usuarios')
          );
    END IF;
END $$;

-- Actualizar sp_listarpermisosprivilegios para ocultar permisos inactivos (como el antiguo "Usuarios")
CREATE OR REPLACE FUNCTION public.sp_listarpermisosprivilegios()
RETURNS TABLE(id_permiso integer, permiso character varying, privilegios jsonb)
LANGUAGE sql
STABLE
AS $function$
    SELECT
        p.id_permiso,
        p.nombre::VARCHAR,
        COALESCE(
            jsonb_agg(
                jsonb_build_object('id_privilegio', pr.id_privilegio, 'nombre', pr.nombre)
                ORDER BY pr.id_privilegio
            ) FILTER (WHERE pr.id_privilegio IS NOT NULL),
            '[]'::jsonb
        )
    FROM public.tb_permisos p
    LEFT JOIN public.tb_privilegio pr ON pr.id_permiso = p.id_permiso
    WHERE p.estado = TRUE
    GROUP BY p.id_permiso, p.nombre
    ORDER BY p.id_permiso;
$function$;

-- =============================================================================
-- 3. PROCEDIMIENTOS / FUNCIONES PARA EMPLEADOS
-- =============================================================================

-- 3.1 sp_crear_empleado: en una sola transacción crea tb_usuario (Pendiente) +
--     tb_empleado (Activo) + token de activación en tb_token_usuario.
CREATE OR REPLACE FUNCTION public.sp_crear_empleado(
    p_nombres character varying,
    p_apellidos character varying,
    p_id_tipodoc integer,
    p_documento character varying,
    p_telefono character varying,
    p_direccion character varying,
    p_cargo character varying,
    p_correo character varying,
    p_id_rol integer,
    p_token_hash character varying,
    p_minutos_token integer DEFAULT 2880
)
RETURNS TABLE(id_empleado integer, id_usuario integer)
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_correo      VARCHAR(100) := LOWER(BTRIM(p_correo));
    v_doc         VARCHAR(20)  := BTRIM(p_documento);
    v_cargo       VARCHAR(60)  := BTRIM(p_cargo);
    v_rol_nombre  VARCHAR(50);
    v_id_usuario  INTEGER;
    v_id_empleado INTEGER;
BEGIN
    IF COALESCE(BTRIM(p_nombres), '') = '' OR COALESCE(BTRIM(p_apellidos), '') = ''
       OR COALESCE(v_doc, '') = '' OR COALESCE(BTRIM(p_telefono), '') = '' THEN
        RAISE EXCEPTION 'Nombres, apellidos, documento y teléfono son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    IF v_cargo NOT IN ('Administrador', 'Vendedor', 'Producción', 'Bodega') THEN
        RAISE EXCEPTION 'El cargo debe ser Administrador, Vendedor, Producción o Bodega.'
            USING ERRCODE = '22023';
    END IF;

    IF v_correo IS NULL OR v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'El correo electrónico no es válido.' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.tb_tipodoc WHERE id_tipodoc = p_id_tipodoc) THEN
        RAISE EXCEPTION 'El tipo de documento no existe.' USING ERRCODE = '23503';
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

    IF EXISTS (SELECT 1 FROM public.tb_usuario WHERE LOWER(correo) = v_correo) THEN
        RAISE EXCEPTION 'Ya existe una cuenta registrada con ese correo electrónico.'
            USING ERRCODE = '23505';
    END IF;

    IF EXISTS (SELECT 1 FROM public.tb_empleado WHERE documento = v_doc) THEN
        RAISE EXCEPTION 'Ya existe un empleado registrado con ese número de documento.'
            USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.tb_usuario (correo, contrasena, id_rol, estado)
    VALUES (v_correo, NULL, p_id_rol, 'Pendiente')
    RETURNING tb_usuario.id_usuario INTO v_id_usuario;

    INSERT INTO public.tb_empleado (
        id_usuario, id_tipodoc, documento, nombres, apellidos,
        telefono, direccion, cargo, estado
    ) VALUES (
        v_id_usuario, p_id_tipodoc, v_doc, BTRIM(p_nombres), BTRIM(p_apellidos),
        BTRIM(p_telefono), NULLIF(BTRIM(COALESCE(p_direccion, '')), ''), v_cargo, 'Activo'
    )
    RETURNING tb_empleado.id_empleado INTO v_id_empleado;

    IF COALESCE(BTRIM(p_token_hash), '') <> '' THEN
        INSERT INTO public.tb_token_usuario (id_usuario, tipo, token_hash, fecha_expira)
        VALUES (
            v_id_usuario,
            'Activacion',
            p_token_hash,
            now() + make_interval(mins => GREATEST(COALESCE(p_minutos_token, 2880), 1))
        );
    END IF;

    RETURN QUERY SELECT v_id_empleado, v_id_usuario;
END;
$function$;

-- 3.2 sp_actualizar_empleado: actualiza datos personales, correo y rol (protege al último admin)
CREATE OR REPLACE FUNCTION public.sp_actualizar_empleado(
    p_id_empleado integer,
    p_nombres character varying,
    p_apellidos character varying,
    p_id_tipodoc integer,
    p_documento character varying,
    p_telefono character varying,
    p_direccion character varying,
    p_cargo character varying,
    p_correo character varying,
    p_id_rol integer
)
RETURNS boolean
LANGUAGE plpgsql
AS $function$
DECLARE
    v_id_usuario     INTEGER;
    v_rol_nuevo_nom  VARCHAR(50);
    v_correo         VARCHAR(100) := LOWER(BTRIM(p_correo));
    v_doc            VARCHAR(20)  := BTRIM(p_documento);
    v_cargo          VARCHAR(60)  := BTRIM(p_cargo);
BEGIN
    SELECT e.id_usuario INTO v_id_usuario
    FROM public.tb_empleado e
    WHERE e.id_empleado = p_id_empleado
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró el empleado.' USING ERRCODE = 'P0002';
    END IF;

    IF COALESCE(BTRIM(p_nombres), '') = '' OR COALESCE(BTRIM(p_apellidos), '') = ''
       OR COALESCE(v_doc, '') = '' OR COALESCE(BTRIM(p_telefono), '') = '' THEN
        RAISE EXCEPTION 'Nombres, apellidos, documento y teléfono son obligatorios.'
            USING ERRCODE = '22023';
    END IF;

    IF v_cargo NOT IN ('Administrador', 'Vendedor', 'Producción', 'Bodega') THEN
        RAISE EXCEPTION 'El cargo debe ser Administrador, Vendedor, Producción o Bodega.'
            USING ERRCODE = '22023';
    END IF;

    IF v_correo IS NULL OR v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'El correo electrónico no es válido.' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.tb_tipodoc WHERE id_tipodoc = p_id_tipodoc) THEN
        RAISE EXCEPTION 'El tipo de documento no existe.' USING ERRCODE = '23503';
    END IF;

    SELECT r.nombre INTO v_rol_nuevo_nom
    FROM public.tb_roles r
    WHERE r.id_rol = p_id_rol
      AND r.estado = TRUE;

    IF NOT FOUND OR LOWER(BTRIM(v_rol_nuevo_nom)) NOT IN ('administrador', 'empleado') THEN
        RAISE EXCEPTION 'El rol del empleado debe ser Administrador o Empleado y estar activo.'
            USING ERRCODE = '22023';
    END IF;

    -- Proteger al último administrador activo
    IF LOWER(BTRIM(v_rol_nuevo_nom)) <> 'administrador'
       AND public.fn_es_ultimo_administrador(v_id_usuario) THEN
        RAISE EXCEPTION 'No se puede quitar el rol Administrador al último administrador activo.'
            USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.tb_usuario
        WHERE LOWER(correo) = v_correo AND id_usuario <> v_id_usuario
    ) THEN
        RAISE EXCEPTION 'Ya existe otra cuenta registrada con ese correo electrónico.'
            USING ERRCODE = '23505';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.tb_empleado
        WHERE documento = v_doc AND id_empleado <> p_id_empleado
    ) THEN
        RAISE EXCEPTION 'Ya existe otro empleado registrado con ese número de documento.'
            USING ERRCODE = '23505';
    END IF;

    UPDATE public.tb_empleado
    SET nombres    = BTRIM(p_nombres),
        apellidos  = BTRIM(p_apellidos),
        id_tipodoc = p_id_tipodoc,
        documento  = v_doc,
        telefono   = BTRIM(p_telefono),
        direccion  = NULLIF(BTRIM(COALESCE(p_direccion, '')), ''),
        cargo      = v_cargo
    WHERE id_empleado = p_id_empleado;

    UPDATE public.tb_usuario
    SET correo = v_correo,
        id_rol = p_id_rol
    WHERE id_usuario = v_id_usuario;

    RETURN TRUE;
END;
$function$;

-- 3.3 sp_cambiar_estado_empleado: desactiva/reactiva empleado + cuenta + cierra sesiones
CREATE OR REPLACE FUNCTION public.sp_cambiar_estado_empleado(
    p_id_empleado integer,
    p_estado character varying
)
RETURNS boolean
LANGUAGE plpgsql
AS $function$
DECLARE
    v_id_usuario INTEGER;
    v_estado     VARCHAR(15) := BTRIM(p_estado);
BEGIN
    IF v_estado NOT IN ('Activo', 'Inactivo') THEN
        RAISE EXCEPTION 'El estado debe ser Activo o Inactivo.' USING ERRCODE = '22023';
    END IF;

    SELECT e.id_usuario INTO v_id_usuario
    FROM public.tb_empleado e
    WHERE e.id_empleado = p_id_empleado
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró el empleado.' USING ERRCODE = 'P0002';
    END IF;

    IF v_estado = 'Inactivo' THEN
        IF public.fn_es_ultimo_administrador(v_id_usuario) THEN
            RAISE EXCEPTION 'No se puede desactivar al último administrador activo del sistema.'
                USING ERRCODE = '23514';
        END IF;

        UPDATE public.tb_empleado
        SET estado = 'Inactivo'
        WHERE id_empleado = p_id_empleado;

        UPDATE public.tb_usuario
        SET estado = 'Inactivo'
        WHERE id_usuario = v_id_usuario;

        UPDATE public.tb_sesiones_acceso
        SET fecha_cierre = now()
        WHERE id_usuario = v_id_usuario
          AND fecha_cierre IS NULL;
    ELSE
        UPDATE public.tb_empleado
        SET estado = 'Activo'
        WHERE id_empleado = p_id_empleado;

        UPDATE public.tb_usuario
        SET estado = CASE WHEN contrasena IS NULL THEN 'Pendiente' ELSE 'Activo' END
        WHERE id_usuario = v_id_usuario;
    END IF;

    RETURN TRUE;
END;
$function$;

-- =============================================================================
-- 4. PROCEDIMIENTOS / FUNCIONES PARA CLIENTES
-- =============================================================================

-- 4.1 sp_crear_cliente: cliente presencial sin cuenta (Tienda física)
CREATE OR REPLACE FUNCTION public.sp_crear_cliente(
    p_nombres character varying,
    p_apellidos character varying,
    p_id_tipodoc integer,
    p_documento character varying,
    p_telefono character varying,
    p_correo_contacto character varying,
    p_direccion character varying,
    p_genero character varying
)
RETURNS integer
LANGUAGE plpgsql
AS $function$
DECLARE
    v_doc        VARCHAR(20)  := NULLIF(BTRIM(COALESCE(p_documento, '')), '');
    v_correo     VARCHAR(100) := NULLIF(LOWER(BTRIM(COALESCE(p_correo_contacto, ''))), '');
    v_id_cliente INTEGER;
BEGIN
    IF COALESCE(BTRIM(p_nombres), '') = '' THEN
        RAISE EXCEPTION 'Los nombres del cliente son obligatorios.' USING ERRCODE = '22023';
    END IF;

    IF p_id_tipodoc IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_tipodoc WHERE id_tipodoc = p_id_tipodoc
    ) THEN
        RAISE EXCEPTION 'El tipo de documento no existe.' USING ERRCODE = '23503';
    END IF;

    IF v_correo IS NOT NULL AND v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'El correo de contacto no es válido.' USING ERRCODE = '22023';
    END IF;

    IF v_doc IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.tb_cliente WHERE documento = v_doc
    ) THEN
        RAISE EXCEPTION 'Ya existe un cliente registrado con ese número de documento.'
            USING ERRCODE = '23505';
    END IF;

    INSERT INTO public.tb_cliente (
        id_usuario, id_tipodoc, documento, nombres, apellidos,
        telefono, correo_contacto, direccion, genero,
        origen, es_cliente_general, estado
    ) VALUES (
        NULL,
        p_id_tipodoc,
        v_doc,
        BTRIM(p_nombres),
        BTRIM(COALESCE(p_apellidos, '')),
        NULLIF(BTRIM(COALESCE(p_telefono, '')), ''),
        v_correo,
        NULLIF(BTRIM(COALESCE(p_direccion, '')), ''),
        NULLIF(BTRIM(COALESCE(p_genero, '')), ''),
        'Tienda física',
        FALSE,
        'Activo'
    )
    RETURNING id_cliente INTO v_id_cliente;

    RETURN v_id_cliente;
END;
$function$;

-- 4.2 sp_actualizar_cliente: bloquea edición de Cliente General
CREATE OR REPLACE FUNCTION public.sp_actualizar_cliente(
    p_id_cliente integer,
    p_nombres character varying,
    p_apellidos character varying,
    p_id_tipodoc integer,
    p_documento character varying,
    p_telefono character varying,
    p_correo_contacto character varying,
    p_direccion character varying,
    p_genero character varying
)
RETURNS boolean
LANGUAGE plpgsql
AS $function$
DECLARE
    v_es_general BOOLEAN;
    v_id_usuario INTEGER;
    v_doc        VARCHAR(20)  := NULLIF(BTRIM(COALESCE(p_documento, '')), '');
    v_correo     VARCHAR(100) := NULLIF(LOWER(BTRIM(COALESCE(p_correo_contacto, ''))), '');
BEGIN
    SELECT es_cliente_general, id_usuario
    INTO v_es_general, v_id_usuario
    FROM public.tb_cliente
    WHERE id_cliente = p_id_cliente
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró el cliente.' USING ERRCODE = 'P0002';
    END IF;

    IF v_es_general THEN
        RAISE EXCEPTION 'No se puede editar el registro Cliente General.' USING ERRCODE = '23514';
    END IF;

    IF COALESCE(BTRIM(p_nombres), '') = '' THEN
        RAISE EXCEPTION 'Los nombres del cliente son obligatorios.' USING ERRCODE = '22023';
    END IF;

    IF p_id_tipodoc IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.tb_tipodoc WHERE id_tipodoc = p_id_tipodoc
    ) THEN
        RAISE EXCEPTION 'El tipo de documento no existe.' USING ERRCODE = '23503';
    END IF;

    IF v_correo IS NOT NULL AND v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
        RAISE EXCEPTION 'El correo de contacto no es válido.' USING ERRCODE = '22023';
    END IF;

    IF v_doc IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.tb_cliente
        WHERE documento = v_doc AND id_cliente <> p_id_cliente
    ) THEN
        RAISE EXCEPTION 'Ya existe otro cliente registrado con ese número de documento.'
            USING ERRCODE = '23505';
    END IF;

    UPDATE public.tb_cliente
    SET nombres         = BTRIM(p_nombres),
        apellidos       = BTRIM(COALESCE(p_apellidos, '')),
        id_tipodoc      = p_id_tipodoc,
        documento       = v_doc,
        telefono        = NULLIF(BTRIM(COALESCE(p_telefono, '')), ''),
        correo_contacto = CASE WHEN v_id_usuario IS NULL THEN v_correo ELSE correo_contacto END,
        direccion       = NULLIF(BTRIM(COALESCE(p_direccion, '')), ''),
        genero          = NULLIF(BTRIM(COALESCE(p_genero, '')), '')
    WHERE id_cliente = p_id_cliente;

    RETURN TRUE;
END;
$function$;

-- 4.3 sp_cambiar_estado_cliente: bloquea desactivación de Cliente General;
--     si el cliente tiene cuenta de rol Cliente, sincroniza cuenta y cierra sesiones.
CREATE OR REPLACE FUNCTION public.sp_cambiar_estado_cliente(
    p_id_cliente integer,
    p_estado character varying
)
RETURNS boolean
LANGUAGE plpgsql
AS $function$
DECLARE
    v_es_general BOOLEAN;
    v_id_usuario INTEGER;
    v_rol_nombre VARCHAR(50);
    v_estado     VARCHAR(15) := BTRIM(p_estado);
BEGIN
    IF v_estado NOT IN ('Activo', 'Inactivo') THEN
        RAISE EXCEPTION 'El estado debe ser Activo o Inactivo.' USING ERRCODE = '22023';
    END IF;

    SELECT c.es_cliente_general, c.id_usuario, r.nombre
    INTO v_es_general, v_id_usuario, v_rol_nombre
    FROM public.tb_cliente c
    LEFT JOIN public.tb_usuario u ON u.id_usuario = c.id_usuario
    LEFT JOIN public.tb_roles r ON r.id_rol = u.id_rol
    WHERE c.id_cliente = p_id_cliente
    FOR UPDATE OF c;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'No se encontró el cliente.' USING ERRCODE = 'P0002';
    END IF;

    IF v_es_general THEN
        RAISE EXCEPTION 'No se puede desactivar el registro Cliente General.' USING ERRCODE = '23514';
    END IF;

    UPDATE public.tb_cliente
    SET estado = v_estado
    WHERE id_cliente = p_id_cliente;

    -- Solo sincronizar tb_usuario si la cuenta es de rol Cliente (no tocar cuentas de empleados)
    IF v_id_usuario IS NOT NULL AND LOWER(BTRIM(COALESCE(v_rol_nombre, ''))) = 'cliente' THEN
        IF v_estado = 'Inactivo' THEN
            UPDATE public.tb_usuario
            SET estado = 'Inactivo'
            WHERE id_usuario = v_id_usuario;

            UPDATE public.tb_sesiones_acceso
            SET fecha_cierre = now()
            WHERE id_usuario = v_id_usuario
              AND fecha_cierre IS NULL;
        ELSE
            UPDATE public.tb_usuario
            SET estado = CASE WHEN contrasena IS NULL THEN 'Pendiente' ELSE 'Activo' END
            WHERE id_usuario = v_id_usuario;
        END IF;
    END IF;

    RETURN TRUE;
END;
$function$;

COMMIT;
