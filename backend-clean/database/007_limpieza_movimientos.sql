-- =============================================================================
-- 007_limpieza_movimientos.sql (FASE 3)
-- Limpieza transaccional de datos operativos de prueba, usuarios de prueba y
-- registros de catálogo de prueba aprobados en la Fase 2.
--
-- Conserva:
--   - Catálogo limpio (categorías, subcategorías, productos, variantes, fotos,
--     fichas técnicas, tallas, colores, insumos, materiales, tamaños,
--     proveedores, roles, permisos, privilegios, estados, motivos, métodos pago).
--   - Usuario administrador principal: id_usuario = 14 (Sebastian Agudelo).
-- Reinicia:
--   - Stock de variantes de productos e insumos a 0.
--   - Secuencias de todas las tablas operativas vaciadas a 1.
-- =============================================================================

BEGIN;

-- 0. Verificación de seguridad: el administrador principal debe existir
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.tb_usuario u
        JOIN public.tb_roles r ON r.id_rol = u.id_rol
        WHERE u.id_usuario = 14
          AND LOWER(r.nombre) = 'administrador'
    ) THEN
        RAISE EXCEPTION 'Abortado: no existe el administrador principal id_usuario = 14.';
    END IF;
END $$;

-- 1. Deshabilitar temporalmente triggers que bloquean borrado o generan notificaciones de stock bajo
ALTER TABLE public.tb_devoluciones DISABLE TRIGGER trg_devolucion_proteger_borrado;
ALTER TABLE public.tb_insumos DISABLE TRIGGER trg_notif_stock_bajo_insumo;
ALTER TABLE public.tb_producto_variante DISABLE TRIGGER trg_notif_stock_bajo_producto_variante;

-- 2. Vaciar las 18 tablas de movimientos (orden de hijas a padres por FK)
DELETE FROM public.tb_producto_no_conforme;
DELETE FROM public.tb_detalle_produccion;
DELETE FROM public.tb_costo_orden_insumo;
DELETE FROM public.tb_orden_produccion;

DELETE FROM public.tb_devoluciones;
DELETE FROM public.tb_det_ventas;
DELETE FROM public.tb_ventas_historial;
DELETE FROM public.tb_ventas;

DELETE FROM public.tb_det_compras;
DELETE FROM public.tb_compras;

DELETE FROM public.tb_bajas_insumo;
DELETE FROM public.tb_movimiento_insumo;

DELETE FROM public.tb_det_carrito;
DELETE FROM public.tb_carrito;

DELETE FROM public.tb_sesiones_acceso;
DELETE FROM public.tb_token_usuario;
DELETE FROM public.tb_aceptacion_terminos;
DELETE FROM public.tb_notificacion;

-- 3. Eliminar todos los usuarios excepto el administrador principal (id_usuario = 14)
DELETE FROM public.tb_usuario
WHERE id_usuario <> 14;

-- 4. Depuración aprobada de registros de prueba en catálogo
--    - Productos de prueba: id 14 ("mondongo") e id 23 ("Anillo")
--    - Insumo de prueba: id 14 ("Insumo prueba frontend")
--      (también elimina la fila de ficha técnica de "Collar de perlas" id 21 que apuntaba a ese insumo)
DELETE FROM public.tb_detalle_ficha
WHERE id_insumo = 14
   OR id_producto_vari IN (
       SELECT id_producto_vari
       FROM public.tb_producto_variante
       WHERE id_producto IN (14, 23)
   );

DELETE FROM public.tb_producto_fotos
WHERE id_producto IN (14, 23);

DELETE FROM public.tb_producto_variante
WHERE id_producto IN (14, 23);

DELETE FROM public.tb_productos
WHERE id_producto IN (14, 23);

DELETE FROM public.tb_insumos
WHERE id_insumo = 14;

--    - Métodos de pago de prueba: id 6 ("hola") e id 7 ("ad")
DELETE FROM public.tb_metodo_pago
WHERE id_metodo_pago IN (6, 7);

--    - Corrección ortográfica y de ícono en subcategoría 19
UPDATE public.tb_subcategoria
SET nombre = 'Brazaletes',
    icono  = 'diamond'
WHERE id_subcategoria = 19;

-- 5. Reiniciar stock de catálogo a 0 (ingresará solo por compras y producción)
UPDATE public.tb_producto_variante SET stock = 0;
UPDATE public.tb_insumos SET stock = 0;

-- 6. Reiniciar a 1 las 17 secuencias de las tablas operativas vaciadas
SELECT pg_catalog.setval('public."tb_producto_no_conforme_id_producto_no_conforme_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_detalle_produccion_id_detalle_produccion_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_orden_produccion_id_orden_produccion_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_devoluciones_id_devoluciones_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_det_ventas_id_det_venta_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_ventas_historial_id_historial_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_ventas_id_venta_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_det_compras_id_det_compra_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_compras_id_compra_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_bajas_insumo_id_bajas_insumos_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_movimiento_insumo_id_movimiento_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_det_carrito_id_det_carrito_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_carrito_id_carrito_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_sesiones_acceso_id_sesion_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_token_usuario_id_token_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_aceptacion_terminos_id_aceptacion_seq"', 1, false);
SELECT pg_catalog.setval('public."tb_notificacion_id_notificacion_seq"', 1, false);

-- Sincronizar secuencia de tb_usuario con el administrador conservado (14)
SELECT pg_catalog.setval(
    'public."tb_usuario_id_usuario_seq"',
    COALESCE((SELECT MAX(id_usuario) FROM public.tb_usuario), 1),
    true
);

-- 7. Reactivar los triggers
ALTER TABLE public.tb_devoluciones ENABLE TRIGGER trg_devolucion_proteger_borrado;
ALTER TABLE public.tb_insumos ENABLE TRIGGER trg_notif_stock_bajo_insumo;
ALTER TABLE public.tb_producto_variante ENABLE TRIGGER trg_notif_stock_bajo_producto_variante;

COMMIT;
