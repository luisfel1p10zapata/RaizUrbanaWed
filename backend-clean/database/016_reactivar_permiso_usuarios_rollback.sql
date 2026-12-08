-- Rollback del 016: vuelve a dejar inactivo el permiso "Usuarios"
UPDATE public.tb_permisos
   SET estado = FALSE
 WHERE LOWER(BTRIM(nombre)) = 'usuarios';
