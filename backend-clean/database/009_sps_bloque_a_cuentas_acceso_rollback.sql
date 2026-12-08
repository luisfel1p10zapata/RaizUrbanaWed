-- =============================================================================
-- 009_sps_bloque_a_cuentas_acceso_rollback.sql
-- Restaura las definiciones previas a 009 de las funciones del Bloque A
-- (pensado para ejecutarse junto con 008_separar_usuario_empleado_cliente_rollback.sql).
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_es_cuenta_sistema(p_id_usuario integer)
RETURNS boolean
LANGUAGE sql
STABLE
AS $function$
    SELECT EXISTS (
        SELECT 1 FROM public.tb_usuario
        WHERE id_usuario = p_id_usuario
          AND correo = 'cliente.general@raizurbana.local'
    );
$function$;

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
    estado character varying
)
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions'
AS $function$
#variable_conflict use_column
BEGIN
    RETURN QUERY
    SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, r.nombre, u.estado
    FROM public.tb_usuario u
    JOIN public.tb_roles r ON r.id_rol = u.id_rol
    WHERE LOWER(u.correo) = LOWER(BTRIM(p_correo))
      AND u.estado = 'Activo'
      AND r.estado = TRUE
      AND u.contrasena = crypt(p_contrasena, u.contrasena);
END;
$function$;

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
    v_id INTEGER;
    v_estado VARCHAR;
BEGIN
    IF p_tipo NOT IN ('Activacion', 'Recuperacion') THEN
        RAISE EXCEPTION 'El tipo debe ser Activacion o Recuperacion.' USING ERRCODE = '22023';
    END IF;
    IF p_minutos IS NULL OR p_minutos < 1 THEN
        RAISE EXCEPTION 'La vigencia del enlace debe ser de al menos 1 minuto.' USING ERRCODE = '22023';
    END IF;
    SELECT u.id_usuario, u.estado INTO v_id, v_estado
    FROM public.tb_usuario u
    WHERE LOWER(u.correo) = LOWER(BTRIM(p_correo))
    FOR UPDATE;
    IF NOT FOUND OR fn_es_cuenta_sistema(v_id) THEN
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
    SELECT u.id_usuario, u.nombres, u.correo FROM public.tb_usuario u WHERE u.id_usuario = v_id;
END;
$function$;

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
    SELECT u.id_usuario, u.nombres, u.apellidos, u.correo, t.fecha_expira
    FROM public.tb_token_usuario t
    JOIN public.tb_usuario u ON u.id_usuario = t.id_usuario
    WHERE t.token_hash = p_token_hash
      AND t.tipo = p_tipo
      AND t.fecha_uso IS NULL
      AND t.fecha_expira > now()
      AND ((p_tipo = 'Activacion' AND u.estado = 'Pendiente')
        OR (p_tipo = 'Recuperacion' AND u.estado = 'Activo'));
$function$;

COMMIT;
