-- =============================================================================
-- Raíz Urbana — Columnas opcionales de trazabilidad de pasarela (Mercado Pago)
-- Compatible 100% con tb_ventas y todos los procedimientos almacenados actuales
-- (sp_registrar_venta, sp_actualizar_venta, sp_actualizar_estado_venta,
--  sp_obtener_venta, sp_listar_ventas) sin tocar tb_metodo_pago.
-- =============================================================================

ALTER TABLE public.tb_ventas
    ADD COLUMN IF NOT EXISTS mp_preference_id VARCHAR(120) NULL,
    ADD COLUMN IF NOT EXISTS mp_payment_id VARCHAR(64) NULL,
    ADD COLUMN IF NOT EXISTS mp_status VARCHAR(30) NULL,
    ADD COLUMN IF NOT EXISTS mp_fecha_pago TIMESTAMPTZ NULL;

-- Índice único parcial para garantizar idempotencia del webhook de Mercado Pago
CREATE UNIQUE INDEX IF NOT EXISTS uq_tb_ventas_mp_payment_id
    ON public.tb_ventas (mp_payment_id)
    WHERE mp_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tb_ventas_mp_preference_id
    ON public.tb_ventas (mp_preference_id)
    WHERE mp_preference_id IS NOT NULL;
