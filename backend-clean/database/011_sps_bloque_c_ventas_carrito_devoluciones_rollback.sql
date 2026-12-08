-- =============================================================================
-- Rollback 011: Revierte los procedimientos y funciones del Bloque C
-- =============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.sp_asegurar_cliente_usuario(integer);
DROP FUNCTION IF EXISTS public.sp_listar_clientes_venta();
DROP FUNCTION IF EXISTS public.sp_insertarventa(integer, integer, character varying, date, integer, json, integer);
DROP FUNCTION IF EXISTS public.sp_registrar_venta(integer, integer, character varying, date, integer, json, integer);
DROP FUNCTION IF EXISTS public.sp_listarventas(integer, integer, integer, date, date, text);
DROP FUNCTION IF EXISTS public.sp_listar_ventas(integer, integer, integer, date, date, text);
DROP PROCEDURE IF EXISTS public.sp_insertardevolucion(integer, integer, integer, character varying, date, integer, boolean, integer);
DROP PROCEDURE IF EXISTS public.sp_completardevolucion(integer, integer);
DROP FUNCTION IF EXISTS public.sp_listardevoluciones();
DROP FUNCTION IF EXISTS public.sp_buscardevolucion_v2(text);
DROP FUNCTION IF EXISTS public.sp_filtrardevoluciones_v2(date, date, integer, character varying, integer);
DROP FUNCTION IF EXISTS public.sp_listardevoluciones_v2();
DROP FUNCTION IF EXISTS public.sp_obtenerdevolucionporid(integer);

-- Nota: Para restaurar las definiciones previas a la separación, usar los scripts en
-- backend-clean/database/respaldo_antes_separacion/objetos/funciones_y_procedimientos/
-- después de ejecutar el rollback 008.

COMMIT;
