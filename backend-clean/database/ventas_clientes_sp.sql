-- =============================================================================
-- Raíz Urbana — Función en BD para listar únicamente clientes elegibles
-- al registrar ventas desde el panel administrativo:
--   1. Usuarios activos con rol 'Cliente' (rol activo).
--   2. Usuario del sistema 'Cliente General' (cliente.general@raizurbana.local)
--      siempre que no esté 'Inactivo', listado en primer lugar.
-- Excluye roles administrativos/internos (Administrador, Empleado, Contador, etc.).
-- Idempotente.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.sp_listar_clientes_venta()
RETURNS TABLE (
    id INTEGER,
    nombre TEXT,
    email VARCHAR,
    documento VARCHAR,
    telefono VARCHAR,
    rol VARCHAR,
    es_cliente_general BOOLEAN
)
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $$
    SELECT
        u.id_usuario AS id,
        BTRIM(concat_ws(' ', u.nombres, u.apellidos)) AS nombre,
        u.correo AS email,
        u.numerodoc AS documento,
        u.telefono,
        r.nombre AS rol,
        (LOWER(BTRIM(u.correo)) = 'cliente.general@raizurbana.local') AS es_cliente_general
    FROM public.tb_usuario u
    JOIN public.tb_roles r ON r.id_rol = u.id_rol
    WHERE (
        LOWER(BTRIM(r.nombre)) = 'cliente'
        AND r.estado = TRUE
        AND LOWER(BTRIM(u.estado)) = 'activo'
    )
    OR (
        LOWER(BTRIM(u.correo)) = 'cliente.general@raizurbana.local'
        AND LOWER(BTRIM(u.estado)) <> 'inactivo'
    )
    ORDER BY
        (LOWER(BTRIM(u.correo)) = 'cliente.general@raizurbana.local') DESC,
        u.nombres ASC,
        u.apellidos ASC;
$$;
