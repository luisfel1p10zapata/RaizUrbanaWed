-- ============================================================================
-- Rollback 006: Elimina todas las funciones SQL de solo lectura del Dashboard
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fn_dashboard_clientes(date, date, text, integer, text);
DROP FUNCTION IF EXISTS public.fn_dashboard_compras(date, date, text, integer);
DROP FUNCTION IF EXISTS public.fn_dashboard_accesorios(date, date, text, integer, text);
DROP FUNCTION IF EXISTS public.fn_dashboard_ropa(date, date, text, integer, text);
DROP FUNCTION IF EXISTS public.fn_dashboard_ventas(date, date, text, integer, text);
DROP FUNCTION IF EXISTS public.fn_dashboard_resumen(date, date, text, integer, text);
DROP FUNCTION IF EXISTS public.fn_dashboard_periodo_stats(date, date, text, integer, text);
DROP FUNCTION IF EXISTS public.fn_dashboard_catalogo_variantes();

COMMIT;
