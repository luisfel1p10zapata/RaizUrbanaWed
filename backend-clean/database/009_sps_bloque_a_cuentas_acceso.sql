-- =============================================================================
-- 009_sps_bloque_a_cuentas_acceso.sql (FASE 5 - BLOQUE A)
-- Actualiza las funciones y procedimientos de cuentas y acceso para la nueva
-- estructura separada (tb_usuario, tb_empleado, tb_cliente):
--   - fn_es_cuenta_sistema
--   - fn_es_ultimo_administrador
--   - sp_login_usuario (retorna datos personales + id_empleado / id_cliente)
--   - sp_registrar_usuario (crea cuenta + ficha cliente/empleado; en Cliente
--     enlaza ficha existente por documento o correo sin duplicar)
--   - sp_crear_token_usuario (resuelve nombres desde tb_empleado / tb_cliente)
--   - sp_validar_token_usuario (resuelve nombres y apellidos desde empleado/cliente)
--   - sp_activar_cuenta
--   - sp_restablecer_contrasena
--   - sp_cambiar_contrasena
--   - sp_validarcorreoregistrado
-- =============================================================================

BEGIN;

-- 1. fn_es_cuenta_sistema: ya no existen cuentas centinela en tb_usuario
CREATE OR REPLACE FUNCTION public.fn_es_cuenta_sistema(p_id_usuario integer)
RETURNS boolean
LANGUAGE sql
STABLE
AS $function$
    SELECT FALSE;
$function$;

-- 2. fn_es_ultimo_administrador: sigue operando sobre tb_usuario + tb_roles
CREATE OR REPLACE FUNCTION public.fn_es_ultimo_administrador(p_id_usuario integer)
RETURNS boolean
LANGUAGE sql
STABLE
AS $function$
    SELECT
        EXISTS (
            SELECT 1
            FROM public.tb_usuario u
            JOIN public.tb_roles r ON r.id_rol = u.id_rol
            WHERE u.id_usuario = p_id_usuario
              AND LOWER(BTRIM(r.nombre)) = 'administrador'
              AND u.estado = 'Activo'
        )
        AND NOT EXISTS (
            SELECT 1
            FROM public.tb_usuario u
            JOIN public.tb_roles r ON r.id_rol = u.id_rol
            WHERE u.id_usuario <> p_id_usuario
              AND LOWER(BTRIM(r.nombre)) = 'administrador'
              AND u.estado = 'Activo'
        );
$function$;

-- 3. sp_login_usuario: carga datos personales desde tb_empleado o tb_cliente según el rol
DROP FUNCTION IF EXISTS public.sp_login_usuario(character varying, character varying);

CREATE OR REPLACE FUNCTION public.sp_login_usuario(
    p_correo character varying,
    p_contrasena character varying
)
RETURNS TABLE(
    id_usuario integer,
    nombres character varying,
    apellidos character varying,
    correo character varying,
    rol character varying,
    estado character varying,
    id_empleado integer,
    id_cliente integer
)
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
#variable_conflict use_column
BEGIN
    RETURN QUERY
    SELECT
        u.id_usuario,
        (CASE
            WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                THEN COALESCE(c.nombres, e.nombres, '')
            ELSE COALESCE(e.nombres, c.nombres, '')
        END)::character varying AS nombres,
        (CASE
            WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                THEN COALESCE(c.apellidos, e.apellidos, '')
            ELSE COALESCE(e.apellidos, c.apellidos, '')
        END)::character varying AS apellidos,
        u.correo,
        r.nombre AS rol,
        u.estado,
        e.id_empleado,
        c.id_cliente
    FROM public.tb_usuario u
    JOIN public.tb_roles r ON r.id_rol = u.id_rol
    LEFT JOIN public.tb_empleado e ON e.id_usuario = u.id_usuario
    LEFT JOIN public.tb_cliente c ON c.id_usuario = u.id_usuario
    WHERE LOWER(u.correo) = LOWER(BTRIM(p_correo))
      AND u.estado = 'Activo'
      AND r.estado = TRUE
      AND (
          (LOWER(BTRIM(r.nombre)) = 'cliente' AND (c.id_cliente IS NULL OR c.estado = 'Activo'))
          OR (LOWER(BTRIM(r.nombre)) <> 'cliente' AND (e.id_empleado IS NULL OR e.estado = 'Activo'))
      )
      AND u.contrasena IS NOT NULL
      AND u.contrasena = crypt(p_contrasena, u.contrasena);
END;
$function$;

-- 4. sp_registrar_usuario: crea cuenta en tb_usuario + ficha en tb_cliente o tb_empleado.
--    Para rol Cliente: si ya existe un cliente sin cuenta con el mismo documento o correo,
--    lo enlaza a la nueva cuenta en lugar de duplicarlo.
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
    v_cli_por_correo  RECORD;
    v_id_cli_enlazar  INTEGER := NULL;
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
        -- Buscar si ya existe un cliente (por documento o por correo de contacto)
        SELECT id_cliente, id_usuario
        INTO v_cli_por_doc
        FROM public.tb_cliente
        WHERE es_cliente_general = FALSE
          AND documento = v_doc
        LIMIT 1;

        SELECT id_cliente, id_usuario
        INTO v_cli_por_correo
        FROM public.tb_cliente
        WHERE es_cliente_general = FALSE
          AND LOWER(BTRIM(COALESCE(correo_contacto, ''))) = v_correo
        LIMIT 1;

        IF v_cli_por_doc.id_cliente IS NOT NULL AND v_cli_por_doc.id_usuario IS NOT NULL THEN
            RAISE EXCEPTION 'Ya existe una cuenta asociada a ese número de documento.'
                USING ERRCODE = '23505';
        END IF;

        IF v_cli_por_correo.id_cliente IS NOT NULL AND v_cli_por_correo.id_usuario IS NOT NULL THEN
            RAISE EXCEPTION 'Ya existe una cuenta asociada a ese correo.'
                USING ERRCODE = '23505';
        END IF;

        IF v_cli_por_doc.id_cliente IS NOT NULL
           AND v_cli_por_correo.id_cliente IS NOT NULL
           AND v_cli_por_doc.id_cliente <> v_cli_por_correo.id_cliente THEN
            RAISE EXCEPTION 'El documento y el correo pertenecen a clientes distintos registrados previamente.'
                USING ERRCODE = '23505';
        END IF;

        v_id_cli_enlazar := COALESCE(v_cli_por_doc.id_cliente, v_cli_por_correo.id_cliente);

        INSERT INTO public.tb_usuario (correo, contrasena, id_rol, estado)
        VALUES (
            v_correo,
            CASE WHEN p_contrasena IS NOT NULL THEN crypt(p_contrasena, gen_salt('bf', 12)) ELSE NULL END,
            p_id_rol,
            CASE WHEN p_contrasena IS NULL THEN 'Pendiente' ELSE 'Activo' END
        )
        RETURNING id_usuario INTO v_id_usuario;

        IF v_id_cli_enlazar IS NOT NULL THEN
            -- Enlazar cliente existente (el trigger sincroniza correo_contacto con tb_usuario.correo)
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
            WHERE id_cliente = v_id_cli_enlazar;
        ELSE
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
        -- Cuenta interna (Administrador, Empleado, Contador, etc.)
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

-- 5. sp_crear_token_usuario: resuelve nombres desde tb_empleado / tb_cliente
CREATE OR REPLACE FUNCTION public.sp_crear_token_usuario(
    p_correo character varying,
    p_tipo character varying,
    p_token_hash character varying,
    p_minutos integer DEFAULT 60
)
RETURNS TABLE(id_usuario integer, nombres character varying, correo character varying)
LANGUAGE plpgsql
AS $function$
#variable_conflict use_column
DECLARE
    v_id     INTEGER;
    v_estado VARCHAR;
BEGIN
    IF p_tipo NOT IN ('Activacion', 'Recuperacion') THEN
        RAISE EXCEPTION 'El tipo debe ser Activacion o Recuperacion.' USING ERRCODE = '22023';
    END IF;

    IF p_minutos IS NULL OR p_minutos < 1 THEN
        RAISE EXCEPTION 'La vigencia del enlace debe ser de al menos 1 minuto.' USING ERRCODE = '22023';
    END IF;

    SELECT u.id_usuario, u.estado
    INTO v_id, v_estado
    FROM public.tb_usuario u
    WHERE LOWER(u.correo) = LOWER(BTRIM(p_correo))
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF (p_tipo = 'Activacion' AND v_estado <> 'Pendiente')
       OR (p_tipo = 'Recuperacion' AND v_estado <> 'Activo') THEN
        RETURN;
    END IF;

    DELETE FROM public.tb_token_usuario
    WHERE id_usuario = v_id AND tipo = p_tipo AND fecha_uso IS NULL;

    INSERT INTO public.tb_token_usuario (id_usuario, tipo, token_hash, fecha_expira)
    VALUES (v_id, p_tipo, p_token_hash, now() + make_interval(mins => p_minutos));

    RETURN QUERY
    SELECT
        u.id_usuario,
        (CASE
            WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                THEN COALESCE(c.nombres, e.nombres, '')
            ELSE COALESCE(e.nombres, c.nombres, '')
        END)::character varying AS nombres,
        u.correo
    FROM public.tb_usuario u
    JOIN public.tb_roles r ON r.id_rol = u.id_rol
    LEFT JOIN public.tb_empleado e ON e.id_usuario = u.id_usuario
    LEFT JOIN public.tb_cliente c ON c.id_usuario = u.id_usuario
    WHERE u.id_usuario = v_id;
END;
$function$;

-- 6. sp_validar_token_usuario: resuelve nombres y apellidos desde tb_empleado / tb_cliente
CREATE OR REPLACE FUNCTION public.sp_validar_token_usuario(
    p_token_hash character varying,
    p_tipo character varying
)
RETURNS TABLE(
    id_usuario integer,
    nombres character varying,
    apellidos character varying,
    correo character varying,
    fecha_expira timestamp with time zone
)
LANGUAGE sql
STABLE
AS $function$
    SELECT
        u.id_usuario,
        (CASE
            WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                THEN COALESCE(c.nombres, e.nombres, '')
            ELSE COALESCE(e.nombres, c.nombres, '')
        END)::character varying AS nombres,
        (CASE
            WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                THEN COALESCE(c.apellidos, e.apellidos, '')
            ELSE COALESCE(e.apellidos, c.apellidos, '')
        END)::character varying AS apellidos,
        u.correo,
        t.fecha_expira
    FROM public.tb_token_usuario t
    JOIN public.tb_usuario u ON u.id_usuario = t.id_usuario
    JOIN public.tb_roles r ON r.id_rol = u.id_rol
    LEFT JOIN public.tb_empleado e ON e.id_usuario = u.id_usuario
    LEFT JOIN public.tb_cliente c ON c.id_usuario = u.id_usuario
    WHERE t.token_hash = p_token_hash
      AND t.tipo = p_tipo
      AND t.fecha_uso IS NULL
      AND t.fecha_expira > now()
      AND (
          (p_tipo = 'Activacion' AND u.estado = 'Pendiente')
          OR (p_tipo = 'Recuperacion' AND u.estado = 'Activo')
      );
$function$;

-- 7. sp_activar_cuenta
CREATE OR REPLACE FUNCTION public.sp_activar_cuenta(
    p_token_hash character varying,
    p_contrasena character varying
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_id_token   INTEGER;
    v_id_usuario INTEGER;
BEGIN
    IF p_contrasena IS NULL OR LENGTH(p_contrasena) < 8 THEN
        RAISE EXCEPTION 'La contraseña debe tener al menos 8 caracteres.' USING ERRCODE = '22023';
    END IF;

    SELECT t.id_token, t.id_usuario
    INTO v_id_token, v_id_usuario
    FROM public.tb_token_usuario t
    JOIN public.tb_usuario u ON u.id_usuario = t.id_usuario
    WHERE t.token_hash = p_token_hash
      AND t.tipo = 'Activacion'
      AND t.fecha_uso IS NULL
      AND t.fecha_expira > now()
      AND u.estado = 'Pendiente'
    FOR UPDATE OF t, u;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El enlace de activación no es válido o ya expiró.' USING ERRCODE = '28000';
    END IF;

    UPDATE public.tb_usuario
    SET contrasena = crypt(p_contrasena, gen_salt('bf', 12)),
        estado = 'Activo'
    WHERE id_usuario = v_id_usuario;

    UPDATE public.tb_token_usuario
    SET fecha_uso = now()
    WHERE id_token = v_id_token;

    DELETE FROM public.tb_token_usuario
    WHERE id_usuario = v_id_usuario AND tipo = 'Activacion' AND fecha_uso IS NULL;

    RETURN TRUE;
END;
$function$;

-- 8. sp_restablecer_contrasena
CREATE OR REPLACE FUNCTION public.sp_restablecer_contrasena(
    p_token_hash character varying,
    p_contrasena character varying
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_id_token   INTEGER;
    v_id_usuario INTEGER;
BEGIN
    IF p_contrasena IS NULL OR LENGTH(p_contrasena) < 8 THEN
        RAISE EXCEPTION 'La contraseña debe tener al menos 8 caracteres.' USING ERRCODE = '22023';
    END IF;

    SELECT t.id_token, t.id_usuario
    INTO v_id_token, v_id_usuario
    FROM public.tb_token_usuario t
    JOIN public.tb_usuario u ON u.id_usuario = t.id_usuario
    WHERE t.token_hash = p_token_hash
      AND t.tipo = 'Recuperacion'
      AND t.fecha_uso IS NULL
      AND t.fecha_expira > now()
      AND u.estado = 'Activo'
    FOR UPDATE OF t, u;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El enlace de recuperación no es válido o ya expiró.' USING ERRCODE = '28000';
    END IF;

    UPDATE public.tb_usuario
    SET contrasena = crypt(p_contrasena, gen_salt('bf', 12))
    WHERE id_usuario = v_id_usuario;

    UPDATE public.tb_token_usuario
    SET fecha_uso = now()
    WHERE id_token = v_id_token;

    DELETE FROM public.tb_token_usuario
    WHERE id_usuario = v_id_usuario AND tipo = 'Recuperacion' AND fecha_uso IS NULL;

    RETURN TRUE;
END;
$function$;

-- 9. sp_cambiar_contrasena
CREATE OR REPLACE FUNCTION public.sp_cambiar_contrasena(
    p_id_usuario integer,
    p_contrasena_actual character varying,
    p_contrasena_nueva character varying
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
    IF p_contrasena_nueva IS NULL OR LENGTH(p_contrasena_nueva) < 8 THEN
        RAISE EXCEPTION 'La contraseña nueva debe tener al menos 8 caracteres.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.tb_usuario
    SET contrasena = crypt(p_contrasena_nueva, gen_salt('bf', 12))
    WHERE id_usuario = p_id_usuario
      AND estado = 'Activo'
      AND contrasena IS NOT NULL
      AND contrasena = crypt(p_contrasena_actual, contrasena);

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La contraseña actual es incorrecta.' USING ERRCODE = '28000';
    END IF;

    RETURN TRUE;
END;
$function$;

-- 10. sp_validarcorreoregistrado
CREATE OR REPLACE FUNCTION public.sp_validarcorreoregistrado(p_correo character varying)
RETURNS boolean
LANGUAGE plpgsql
STABLE
AS $function$
BEGIN
    RETURN EXISTS (
        SELECT 1
        FROM public.tb_usuario
        WHERE LOWER(correo) = LOWER(BTRIM(p_correo))
    );
END;
$function$;

COMMIT;
