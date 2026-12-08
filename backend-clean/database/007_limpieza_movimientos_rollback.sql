-- =============================================================================
-- 007_limpieza_movimientos_rollback.sql
-- Procedimiento de reversión para 007_limpieza_movimientos.sql (Fase 3).
--
-- IMPORTANTE:
--   Por seguridad, los datos personales eliminados en 007 NO se incluyen en
--   este script versionado en Git; residen exclusivamente en el respaldo local
--   excluido por .gitignore:
--     backend-clean/database/respaldo_antes_separacion/01_datos_todas_las_tablas.sql
--
-- Cómo revertir 007 completamente (sobre el esquema previo a 008):
--   1. Ejecutar este script para vaciar las tablas con triggers desactivados.
--   2. Ejecutar inmediatamente respaldo_antes_separacion/01_datos_todas_las_tablas.sql.
--   3. Reactivar los triggers de negocio (último bloque de este archivo).
-- =============================================================================

BEGIN;

-- Paso 1: Desactivar triggers de negocio antes de recargar el respaldo
ALTER TABLE public.tb_devoluciones DISABLE TRIGGER trg_devolucion_proteger;
ALTER TABLE public.tb_devoluciones DISABLE TRIGGER trg_devolucion_proteger_borrado;
ALTER TABLE public.tb_insumos DISABLE TRIGGER trg_notif_stock_bajo_insumo;
ALTER TABLE public.tb_orden_produccion DISABLE TRIGGER trg_notif_asignacion_produccion;
ALTER TABLE public.tb_producto_variante DISABLE TRIGGER trg_notif_stock_bajo_producto_variante;
ALTER TABLE public.tb_ventas DISABLE TRIGGER trg_notif_ventas;

-- Paso 2: Limpiar tablas para recarga íntegra desde respaldo_antes_separacion/01_datos_todas_las_tablas.sql
TRUNCATE TABLE
    public.tb_producto_no_conforme,
    public.tb_detalle_produccion,
    public.tb_costo_orden_insumo,
    public.tb_orden_produccion,
    public.tb_devoluciones,
    public.tb_det_ventas,
    public.tb_ventas_historial,
    public.tb_ventas,
    public.tb_det_compras,
    public.tb_compras,
    public.tb_bajas_insumo,
    public.tb_movimiento_insumo,
    public.tb_det_carrito,
    public.tb_carrito,
    public.tb_sesiones_acceso,
    public.tb_token_usuario,
    public.tb_aceptacion_terminos,
    public.tb_notificacion,
    public.tb_detalle_ficha,
    public.tb_producto_fotos,
    public.tb_producto_variante,
    public.tb_productos,
    public.tb_insumos,
    public.tb_proveedores,
    public.tb_subcategoria,
    public.tb_categorias,
    public.tb_colores,
    public.tb_tallas,
    public.tb_materiales,
    public.tb_tamanos_ins,
    public.tb_pub_obj,
    public.tb_metodo_pago,
    public.tb_motivo,
    public.tb_estado_comp,
    public.tb_estado_orden_produccion,
    public.tb_accion_no_conforme,
    public.tb_tipo_resolucion,
    public.tb_tipodoc,
    public.tb_roles_privilegio,
    public.tb_roles_permiso,
    public.tb_privilegio,
    public.tb_permisos,
    public.tb_usuario,
    public.tb_roles
CASCADE;

COMMIT;

-- A continuación ejecute (por ejemplo con psql o Python):
--   \i backend-clean/database/respaldo_antes_separacion/01_datos_todas_las_tablas.sql
--
-- Y luego reactive los triggers:
--   ALTER TABLE public.tb_devoluciones ENABLE TRIGGER trg_devolucion_proteger;
--   ALTER TABLE public.tb_devoluciones ENABLE TRIGGER trg_devolucion_proteger_borrado;
--   ALTER TABLE public.tb_insumos ENABLE TRIGGER trg_notif_stock_bajo_insumo;
--   ALTER TABLE public.tb_orden_produccion ENABLE TRIGGER trg_notif_asignacion_produccion;
--   ALTER TABLE public.tb_producto_variante ENABLE TRIGGER trg_notif_stock_bajo_producto_variante;
--   ALTER TABLE public.tb_ventas ENABLE TRIGGER trg_notif_ventas;
