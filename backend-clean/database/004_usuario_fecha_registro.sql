-- ============================================================================
-- Migración 004: fecha_registro en public.tb_usuario
--   - Agrega columna fecha_registro DATE NULL (luego SET DEFAULT CURRENT_DATE).
--   - Para los usuarios existentes, rellena con la fecha más antigua disponible
--     entre: tb_ventas, tb_sesiones_acceso, tb_aceptacion_terminos,
--     tb_token_usuario, tb_carrito, tb_orden_produccion y tb_bajas_insumo.
--   - Si no existe ninguna fecha histórica (ej. Cliente General), queda en NULL.
--   - Todo usuario nuevo recibirá automáticamente CURRENT_DATE por defecto.
-- ============================================================================

BEGIN;

-- 1. Agregar columna nullable inicialmente (sin llenar existentes con hoy)
ALTER TABLE public.tb_usuario
ADD COLUMN IF NOT EXISTS fecha_registro DATE NULL;

-- 2. Rellenar con la fecha histórica más antigua disponible por usuario
WITH fechas_usuario AS (
    SELECT
        u.id_usuario,
        LEAST(
            (SELECT MIN(v.fecha) FROM public.tb_ventas v WHERE v.id_usuario = u.id_usuario),
            (SELECT MIN((s.fecha_creacion AT TIME ZONE 'America/Bogota')::date) FROM public.tb_sesiones_acceso s WHERE s.id_usuario = u.id_usuario),
            (SELECT MIN((at.fecha_aceptacion AT TIME ZONE 'America/Bogota')::date) FROM public.tb_aceptacion_terminos at WHERE at.id_usuario = u.id_usuario),
            (SELECT MIN((tk.fecha_creacion AT TIME ZONE 'America/Bogota')::date) FROM public.tb_token_usuario tk WHERE tk.id_usuario = u.id_usuario),
            (SELECT MIN((c.fecha_creacion AT TIME ZONE 'America/Bogota')::date) FROM public.tb_carrito c WHERE c.id_usuario = u.id_usuario),
            (SELECT MIN(op.fecha) FROM public.tb_orden_produccion op WHERE op.id_usuario = u.id_usuario),
            (SELECT MIN(b.fecha_baja) FROM public.tb_bajas_insumo b WHERE b.id_usuario = u.id_usuario)
        ) AS primera_fecha
    FROM public.tb_usuario u
)
UPDATE public.tb_usuario u
SET fecha_registro = f.primera_fecha
FROM fechas_usuario f
WHERE u.id_usuario = f.id_usuario
  AND u.fecha_registro IS NULL;

-- 3. Establecer valor por defecto CURRENT_DATE para usuarios nuevos
ALTER TABLE public.tb_usuario
ALTER COLUMN fecha_registro SET DEFAULT ((timezone('America/Bogota', now()))::date);

COMMIT;
