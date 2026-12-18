-- =============================================================================
-- Rollback 022: revierte categorías de insumo en Insumos, edición restringida
--               y motivos normalizados de bajas.
--
-- ATENCIÓN ANTES DE EJECUTAR:
--   - Se eliminan las columnas tipo_motivo y descripcion de tb_bajas_insumo.
--     Las bajas registradas después de la 022 conservan su información en la
--     columna motivo («Dañado: descripción»), así que no se pierde el texto,
--     pero sí la clasificación separada.
--   - NO se borra la columna tb_insumos.id_categoria_insumo ni la tabla
--     tb_categoria_insumos: no fueron creadas por esta migración.
--   - El backend nuevo deja de funcionar para registrar/editar insumos y
--     bajas después de este rollback: restaura también el código anterior.
-- =============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.sp_bajas_insumos_registrar_normalizado(
    integer, integer, integer, varchar, varchar
);

ALTER TABLE public.tb_bajas_insumo
    DROP CONSTRAINT IF EXISTS tb_bajas_insumo_otro_requiere_descripcion;

ALTER TABLE public.tb_bajas_insumo
    DROP CONSTRAINT IF EXISTS tb_bajas_insumo_tipo_motivo_check;

ALTER TABLE public.tb_bajas_insumo
    DROP COLUMN IF EXISTS descripcion,
    DROP COLUMN IF EXISTS tipo_motivo;

DROP FUNCTION IF EXISTS public.sp_insumos_asignar_categoria_insumo(integer, integer);

DROP FUNCTION IF EXISTS public.sp_insumos_actualizar_restringido(integer, integer, text);

DROP FUNCTION IF EXISTS public.sp_insumos_registrar_con_categoria(
    text, integer, integer, integer, numeric, integer, integer, integer, text, integer
);

ALTER TABLE public.tb_insumos
    DROP CONSTRAINT IF EXISTS tb_insumos_nombre_con_letras;

COMMIT;
