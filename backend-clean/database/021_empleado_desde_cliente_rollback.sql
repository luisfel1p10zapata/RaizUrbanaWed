-- =============================================================================
-- Rollback 021: Eliminar sp_crear_empleado_desde_cliente
-- =============================================================================

DROP FUNCTION IF EXISTS public.sp_crear_empleado_desde_cliente(
    integer,
    character varying,
    character varying,
    integer,
    character varying,
    character varying,
    character varying,
    character varying,
    integer
);
