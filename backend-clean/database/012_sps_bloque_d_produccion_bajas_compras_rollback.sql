-- =============================================================================
-- Rollback 012: Revierte los procedimientos y triggers del Bloque D
-- =============================================================================

BEGIN;

DROP TRIGGER IF EXISTS trg_notif_asignacion_produccion ON public.tb_orden_produccion;
DROP FUNCTION IF EXISTS public.sp_listar_compras(text, integer, integer, date, date, integer, integer);
DROP FUNCTION IF EXISTS public.sp_anular_compra(integer, integer);
DROP FUNCTION IF EXISTS public.sp_actualizar_compra(integer, integer, integer, date, text, jsonb, integer, integer);
DROP FUNCTION IF EXISTS public.sp_actualizar_estado_compra(integer, integer, integer);
DROP FUNCTION IF EXISTS public.sp_registrar_compra(integer, integer, jsonb, integer, date, text, integer);
DROP FUNCTION IF EXISTS public.sp_listarempleadosproduccion();
DROP PROCEDURE IF EXISTS public.sp_insertarordenproduccion(integer, date, character varying, jsonb, integer, integer, date);
DROP PROCEDURE IF EXISTS public.sp_actualizarordenproduccion(integer, integer, date, character varying, jsonb, date);
DROP FUNCTION IF EXISTS public.sp_buscarordenproduccion(text);
DROP FUNCTION IF EXISTS public.sp_filtrarordenesproduccion(integer, date, date, integer);
DROP FUNCTION IF EXISTS public.sp_listarordenesproduccion();
DROP FUNCTION IF EXISTS public.sp_bajas_insumos_registrar(integer, integer, integer, character varying);
DROP FUNCTION IF EXISTS public.sp_insumos_registrar(text, integer, integer, integer, numeric, integer, integer, integer, text, integer);

COMMIT;
