-- =============================================================================
-- 008_separar_usuario_empleado_cliente_rollback.sql
-- Revierte 008_separar_usuario_empleado_cliente.sql restaurando las columnas
-- originales en tb_usuario y las llaves foráneas anteriores en tablas vacías.
-- =============================================================================

BEGIN;

-- 1. Revertir llaves foráneas de tablas operativas
DROP INDEX IF EXISTS public.idx_tb_compras_empleado;
ALTER TABLE public.tb_compras
    DROP COLUMN IF EXISTS id_empleado;

ALTER TABLE public.tb_movimiento_insumo
    DROP COLUMN IF EXISTS id_empleado,
    ADD COLUMN id_usuario integer REFERENCES public.tb_usuario(id_usuario);

ALTER TABLE public.tb_devoluciones
    DROP COLUMN IF EXISTS id_empleado,
    ADD COLUMN id_usuario_realizo integer REFERENCES public.tb_usuario(id_usuario);

DROP INDEX IF EXISTS public.idx_tb_bajas_insumo_empleado;
ALTER TABLE public.tb_bajas_insumo
    DROP COLUMN IF EXISTS id_empleado,
    ADD COLUMN id_usuario integer NOT NULL REFERENCES public.tb_usuario(id_usuario);

DROP TRIGGER IF EXISTS trg_notif_asignacion_produccion ON public.tb_orden_produccion;
DROP INDEX IF EXISTS public.idx_tb_orden_produccion_empleado;
ALTER TABLE public.tb_orden_produccion
    DROP COLUMN IF EXISTS id_empleado,
    ADD COLUMN id_usuario integer NOT NULL REFERENCES public.tb_usuario(id_usuario);

CREATE OR REPLACE FUNCTION public.fn_trg_notif_asignacion_produccion()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
DECLARE
    v_new_json       JSONB := to_jsonb(NEW);
    v_old_json       JSONB := CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) ELSE '{}'::jsonb END;
    v_id_usuario_new INT;
    v_id_usuario_old INT;
    v_id_orden       INT;
BEGIN
    v_id_usuario_new := NULLIF(v_new_json->>'id_usuario', '')::INT;
    v_id_usuario_old := NULLIF(v_old_json->>'id_usuario', '')::INT;
    v_id_orden := COALESCE(NULLIF(v_new_json->>'id_orden_produccion', '')::INT, 0);

    IF v_id_usuario_new IS NOT NULL AND (
        TG_OP = 'INSERT' OR v_id_usuario_new IS DISTINCT FROM v_id_usuario_old
    ) THEN
        PERFORM public.sp_crear_notificacion_usuario(
            v_id_usuario_new,
            'asignacion_produccion',
            'Has sido asignado a la orden de producción #' || v_id_orden || '.'
        );
    END IF;
    RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_notif_asignacion_produccion
    AFTER INSERT OR UPDATE OF id_usuario
    ON public.tb_orden_produccion
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_notif_asignacion_produccion();

ALTER TABLE public.tb_carrito
    DROP COLUMN IF EXISTS id_cliente,
    ADD COLUMN id_usuario integer NOT NULL UNIQUE REFERENCES public.tb_usuario(id_usuario) ON DELETE CASCADE;

DROP INDEX IF EXISTS public.idx_tb_ventas_cliente;
DROP INDEX IF EXISTS public.idx_tb_ventas_empleado;
ALTER TABLE public.tb_ventas
    DROP COLUMN IF EXISTS id_cliente,
    DROP COLUMN IF EXISTS id_empleado,
    ADD COLUMN id_usuario         integer NOT NULL REFERENCES public.tb_usuario(id_usuario),
    ADD COLUMN id_usuario_creador integer REFERENCES public.tb_usuario(id_usuario) ON DELETE SET NULL;

-- 2. Restaurar columnas personales en tb_usuario usando los datos de tb_empleado
ALTER TABLE public.tb_usuario
    ADD COLUMN nombres    character varying(50),
    ADD COLUMN apellidos  character varying(50),
    ADD COLUMN id_tipodoc integer,
    ADD COLUMN numerodoc  character varying(20),
    ADD COLUMN telefono   character varying(15),
    ADD COLUMN direccion  character varying(100),
    ADD COLUMN genero     character varying(20);

UPDATE public.tb_usuario u
SET nombres    = e.nombres,
    apellidos  = e.apellidos,
    id_tipodoc = e.id_tipodoc,
    numerodoc  = e.documento,
    telefono   = e.telefono,
    direccion  = COALESCE(e.direccion, ''),
    genero     = 'Masculino'
FROM public.tb_empleado e
WHERE e.id_usuario = u.id_usuario;

UPDATE public.tb_usuario
SET nombres    = COALESCE(nombres, 'Admin'),
    apellidos  = COALESCE(apellidos, 'Principal'),
    id_tipodoc = COALESCE(id_tipodoc, 1),
    numerodoc  = COALESCE(numerodoc, '00000000' || id_usuario::text),
    telefono   = COALESCE(telefono, '0000000000'),
    direccion  = COALESCE(direccion, ''),
    genero     = COALESCE(genero, 'Otro');

ALTER TABLE public.tb_usuario
    ALTER COLUMN nombres    SET NOT NULL,
    ALTER COLUMN apellidos  SET NOT NULL,
    ALTER COLUMN id_tipodoc SET NOT NULL,
    ALTER COLUMN numerodoc  SET NOT NULL,
    ALTER COLUMN telefono   SET NOT NULL,
    ALTER COLUMN direccion  SET NOT NULL,
    ALTER COLUMN genero     SET NOT NULL,
    ALTER COLUMN fecha_registro DROP NOT NULL;

ALTER TABLE public.tb_usuario
    ADD CONSTRAINT tb_usuario_id_tipodoc_fkey FOREIGN KEY (id_tipodoc) REFERENCES public.tb_tipodoc(id_tipodoc),
    ADD CONSTRAINT tb_usuario_numerodoc_key UNIQUE (numerodoc);

-- 3. Eliminar triggers de sincronización y tablas nuevas
DROP TRIGGER IF EXISTS trg_usuario_sync_correo_a_cliente ON public.tb_usuario;
DROP FUNCTION IF EXISTS public.fn_trg_usuario_sync_correo_a_cliente();

DROP TRIGGER IF EXISTS trg_cliente_sync_correo_desde_usuario ON public.tb_cliente;
DROP FUNCTION IF EXISTS public.fn_trg_cliente_sync_correo_desde_usuario();

DROP TABLE IF EXISTS public.tb_cliente;
DROP TABLE IF EXISTS public.tb_empleado;

COMMIT;
