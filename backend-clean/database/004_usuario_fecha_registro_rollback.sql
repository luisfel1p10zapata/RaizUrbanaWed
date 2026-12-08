-- ============================================================================
-- Rollback 004: Elimina columna fecha_registro de public.tb_usuario
-- ============================================================================

BEGIN;

ALTER TABLE public.tb_usuario
DROP COLUMN IF EXISTS fecha_registro;

COMMIT;
