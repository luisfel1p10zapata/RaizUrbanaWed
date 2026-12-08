-- =====================================================================
-- 016 - Reactivar el permiso "Usuarios"
-- El módulo de Usuarios se volvió a habilitar en el frontend
-- (ruta /administracion/usuarios y menú lateral). El permiso había
-- quedado inactivo; se reactiva para que el rol Administrador lo vea.
-- Requiere que el script 014 (sp_listar_usuarios nuevo) esté aplicado.
-- =====================================================================
UPDATE public.tb_permisos
   SET estado = TRUE
 WHERE LOWER(BTRIM(nombre)) = 'usuarios';
