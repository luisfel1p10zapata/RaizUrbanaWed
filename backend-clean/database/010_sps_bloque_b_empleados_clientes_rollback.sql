-- =============================================================================
-- 010_sps_bloque_b_empleados_clientes_rollback.sql
-- Revierte los SPs y cambios de permisos del Bloque B.
-- =============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.sp_cambiar_estado_cliente(integer, character varying);
DROP FUNCTION IF EXISTS public.sp_actualizar_cliente(integer, character varying, character varying, integer, character varying, character varying, character varying, character varying, character varying);
DROP FUNCTION IF EXISTS public.sp_crear_cliente(character varying, character varying, integer, character varying, character varying, character varying, character varying, character varying);
DROP FUNCTION IF EXISTS public.sp_cambiar_estado_empleado(integer, character varying);
DROP FUNCTION IF EXISTS public.sp_actualizar_empleado(integer, character varying, character varying, integer, character varying, character varying, character varying, character varying, character varying, integer);
DROP FUNCTION IF EXISTS public.sp_crear_empleado(character varying, character varying, integer, character varying, character varying, character varying, character varying, character varying, integer, character varying, integer);

-- Reactivar permiso Usuarios y retirar Empleados/Clientes
UPDATE public.tb_permisos SET estado = TRUE WHERE LOWER(BTRIM(nombre)) = 'usuarios';

DELETE FROM public.tb_roles_privilegio
WHERE id_privilegio IN (
    SELECT pr.id_privilegio
    FROM public.tb_privilegio pr
    JOIN public.tb_permisos p ON p.id_permiso = pr.id_permiso
    WHERE LOWER(BTRIM(p.nombre)) IN ('empleados', 'clientes')
);

DELETE FROM public.tb_roles_permiso
WHERE id_permiso IN (
    SELECT id_permiso FROM public.tb_permisos
    WHERE LOWER(BTRIM(nombre)) IN ('empleados', 'clientes')
);

DELETE FROM public.tb_privilegio
WHERE id_permiso IN (
    SELECT id_permiso FROM public.tb_permisos
    WHERE LOWER(BTRIM(nombre)) IN ('empleados', 'clientes')
);

DELETE FROM public.tb_permisos
WHERE LOWER(BTRIM(nombre)) IN ('empleados', 'clientes');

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
    GROUP BY p.id_permiso, p.nombre
    ORDER BY p.id_permiso;
$function$;

ALTER TABLE public.tb_permisos DROP COLUMN IF EXISTS estado;

COMMIT;
