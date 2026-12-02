-- =============================================================================
-- Raíz Urbana — Mejoras de Ventas: origen de creación, observaciones,
-- cancelación auditada e historial real de eventos (tb_ventas_historial).
-- Idempotente y 100% compatible con los procedimientos almacenados actuales
-- (sp_registrar_venta, sp_actualizar_venta, sp_actualizar_estado_venta,
--  sp_obtener_venta, sp_listar_ventas).
-- =============================================================================

ALTER TABLE public.tb_ventas
    ADD COLUMN IF NOT EXISTS origen_creacion VARCHAR(30) NOT NULL DEFAULT 'panel_admin',
    ADD COLUMN IF NOT EXISTS id_usuario_creador INTEGER NULL REFERENCES public.tb_usuario(id_usuario) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS observaciones TEXT NULL,
    ADD COLUMN IF NOT EXISTS motivo_cancelacion TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_tb_ventas_origen_creacion
    ON public.tb_ventas (origen_creacion);

CREATE TABLE IF NOT EXISTS public.tb_ventas_historial (
    id_historial SERIAL PRIMARY KEY,
    id_venta INTEGER NOT NULL REFERENCES public.tb_ventas(id_venta) ON DELETE CASCADE,
    accion VARCHAR(80) NOT NULL,
    detalle TEXT NULL,
    estado_anterior VARCHAR(30) NULL,
    estado_nuevo VARCHAR(30) NULL,
    motivo TEXT NULL,
    origen VARCHAR(40) NULL,
    id_usuario_responsable INTEGER NULL REFERENCES public.tb_usuario(id_usuario) ON DELETE SET NULL,
    usuario_responsable VARCHAR(160) NULL,
    fecha_evento TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tb_ventas_historial_venta
    ON public.tb_ventas_historial (id_venta, fecha_evento ASC, id_historial ASC);

-- Sembrar evento inicial para ventas históricas que aún no tienen registros en tb_ventas_historial
INSERT INTO public.tb_ventas_historial (
    id_venta,
    accion,
    detalle,
    estado_nuevo,
    origen,
    usuario_responsable,
    fecha_evento
)
SELECT
    v.id_venta,
    'Venta registrada',
    CASE
        WHEN COALESCE(v.origen_creacion, 'panel_admin') = 'carrito_web'
            THEN 'Registro inicial desde carrito/checkout público.'
        ELSE 'Registro histórico de venta.'
    END,
    ec.nombre,
    COALESCE(v.origen_creacion, 'panel_admin'),
    'Sistema',
    (v.fecha::timestamp AT TIME ZONE 'America/Bogota')
FROM public.tb_ventas v
LEFT JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
WHERE NOT EXISTS (
    SELECT 1
    FROM public.tb_ventas_historial h
    WHERE h.id_venta = v.id_venta
);
