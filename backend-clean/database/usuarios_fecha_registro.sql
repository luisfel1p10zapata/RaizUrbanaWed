-- Script opcional para persistir la fecha real de registro en tb_usuario.
-- Ejecutar manualmente en el SQL Editor de Supabase si deseas guardar la fecha
-- histórica de creación de cada usuario (el backend funciona con o sin esta columna).

ALTER TABLE public.tb_usuario
ADD COLUMN IF NOT EXISTS fecha_registro DATE NOT NULL DEFAULT CURRENT_DATE;

-- Opcional: si deseas que Cliente General también tenga estado 'Activo' en la tabla
-- (sigue sin contraseña y bloqueado para login, sesiones y recuperación de clave):
-- UPDATE public.tb_usuario
-- SET estado = 'Activo'
-- WHERE LOWER(BTRIM(correo)) = 'cliente.general@raizurbana.local';
