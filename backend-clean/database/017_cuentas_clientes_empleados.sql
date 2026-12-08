-- =====================================================================
-- Script 017: Cuentas de ejemplo para clientes y empleados
-- ---------------------------------------------------------------------
-- Completa los datos de ejemplo del script 015:
--   - Deja 20 clientes (sin contar el Cliente General): 10 con cuenta web
--     y 10 sin cuenta.
--       * 5 clientes existentes del 015 reciben su cuenta (se enlazan por
--         documento y correo, igual que cuando se registran en la tienda).
--       * 5 clientes nuevos se registran directamente en la tienda online.
--       * 7 clientes nuevos de tienda física, sin cuenta.
--   - Crea 5 empleados con el rol "Empleado" y cuenta activa.
--
-- Contraseñas de prueba:
--   Clientes:  Cliente123*
--   Empleados: Empleado123*
--
-- Solo se ejecuta una vez: si ya existe alguno de los correos de este
-- script, se aborta sin cambiar nada.
-- =====================================================================

DO $$
DECLARE
    v_rol_cliente  INTEGER;
    v_rol_empleado INTEGER;
    v_id_usuario   INTEGER;
    v_id_cliente   INTEGER;
    r              RECORD;
BEGIN
    -- Protección contra doble ejecución
    IF EXISTS (
        SELECT 1 FROM public.tb_usuario
         WHERE LOWER(correo) IN ('valentina.restrepo@correo.com', 'laura.mejia@correo.com', 'andres.quintero@raizurbana.com')
    ) THEN
        RAISE EXCEPTION 'El script 017 ya fue ejecutado: las cuentas de ejemplo ya existen.';
    END IF;

    SELECT id_rol INTO v_rol_cliente  FROM public.tb_roles WHERE LOWER(BTRIM(nombre)) = 'cliente'  AND estado;
    SELECT id_rol INTO v_rol_empleado FROM public.tb_roles WHERE LOWER(BTRIM(nombre)) = 'empleado' AND estado;

    IF v_rol_cliente IS NULL OR v_rol_empleado IS NULL THEN
        RAISE EXCEPTION 'No se encontraron activos los roles Cliente y Empleado.';
    END IF;

    -- -----------------------------------------------------------------
    -- 1. Cuenta web para 5 clientes existentes (creados en el 015).
    --    sp_registrar_usuario los enlaza por documento + correo.
    -- -----------------------------------------------------------------
    FOR r IN
        SELECT c.id_cliente, c.nombres, c.apellidos, c.id_tipodoc, c.documento,
               c.telefono, c.direccion, c.correo_contacto, c.genero, x.dias
          FROM public.tb_cliente c
          JOIN (VALUES
                ('1036456789', 160),   -- Valentina Restrepo
                ('1152345678', 120),   -- Camila Zapata
                ('1001234567',  95),   -- Isabella Cardona
                ('1037654321',  60),   -- Mariana Giraldo
                ('1020456123',  25)    -- Daniela López
               ) AS x(documento, dias) ON x.documento = c.documento
         WHERE c.id_usuario IS NULL
           AND c.es_cliente_general = FALSE
    LOOP
        v_id_usuario := public.sp_registrar_usuario(
            r.nombres, r.apellidos, r.id_tipodoc, r.documento, r.telefono,
            r.direccion, r.correo_contacto, 'Cliente123*', r.genero, v_rol_cliente
        );
        UPDATE public.tb_usuario
           SET fecha_registro = CURRENT_DATE - r.dias
         WHERE id_usuario = v_id_usuario;
    END LOOP;

    -- -----------------------------------------------------------------
    -- 2. 5 clientes nuevos registrados en la tienda online (con cuenta)
    -- -----------------------------------------------------------------
    FOR r IN
        SELECT * FROM (VALUES
            ('Laura',     'Mejía Duque',      '1035112233', '3051234567', 'laura.mejia@correo.com',      'Calle 50 # 45-20, Medellín',         'Femenino',  150),
            ('Juan José', 'Patiño Rendón',    '1017998877', '3169876543', 'juanjose.patino@correo.com',  'Carrera 43A # 1-50, El Poblado',     'Masculino', 110),
            ('Sara',      'Vásquez Montoya',  '1152778899', '3014567788', 'sara.vasquez@correo.com',     'Calle 10 # 32-40, Medellín',         'Femenino',   75),
            ('Tomás',     'Escobar Álvarez',  '1000654987', '3208885566', 'tomas.escobar@correo.com',    'Carrera 80 # 34-12, Laureles',       'Masculino',  40),
            ('Manuela',   'Hincapié Correa',  '1036321654', '3117779911', 'manuela.hincapie@correo.com', 'Calle 33 # 65-80, Belén',            'Femenino',   12)
        ) AS t(nombres, apellidos, documento, telefono, correo, direccion, genero, dias)
    LOOP
        v_id_usuario := public.sp_registrar_usuario(
            r.nombres, r.apellidos, 1, r.documento, r.telefono,
            r.direccion, r.correo, 'Cliente123*', r.genero, v_rol_cliente
        );
        UPDATE public.tb_usuario
           SET fecha_registro = CURRENT_DATE - r.dias
         WHERE id_usuario = v_id_usuario;
        UPDATE public.tb_cliente
           SET fecha_registro = CURRENT_DATE - r.dias
         WHERE id_usuario = v_id_usuario;
    END LOOP;

    -- -----------------------------------------------------------------
    -- 3. 7 clientes nuevos de tienda física (sin cuenta)
    -- -----------------------------------------------------------------
    FOR r IN
        SELECT * FROM (VALUES
            ('Alejandro', 'Gómez Betancur',  '1017445566', '3134445566', 'alejandro.gomez@correo.com',  'Carrera 65 # 48-30, Medellín',  'Masculino', 170),
            ('Paula',     'Salazar Gil',     '1039887766', '3046667788', 'paula.salazar@correo.com',    'Calle 44 # 79-10, Medellín',    'Femenino',  140),
            ('Felipe',    'Arboleda Ramírez','1128334455', '3159990011', NULL,                          'Carrera 52 # 14-25, Medellín',  'Masculino', 100),
            ('Natalia',   'Ruiz Echeverri',  '1001998822', '3002221133', 'natalia.ruiz@correo.com',     'Calle 30 # 70-15, Medellín',    'Femenino',   80),
            ('Esteban',   'Londoño Pérez',   '1040556677', '3187773355', NULL,                          'Carrera 76 # 50-40, Medellín',  'Masculino',  55),
            ('Juliana',   'Castro Marín',    '1152889900', '3124448899', 'juliana.castro@correo.com',   'Calle 52 # 49-60, Medellín',    'Femenino',   30),
            ('Kevin',     'Montoya Uribe',   '1000112244', '3216665544', NULL,                          'Carrera 45 # 38-20, Medellín',  'Masculino',   8)
        ) AS t(nombres, apellidos, documento, telefono, correo, direccion, genero, dias)
    LOOP
        v_id_cliente := public.sp_crear_cliente(
            r.nombres, r.apellidos, 1, r.documento, r.telefono,
            r.correo, r.direccion, r.genero
        );
        UPDATE public.tb_cliente
           SET fecha_registro = CURRENT_DATE - r.dias
         WHERE id_cliente = v_id_cliente;
    END LOOP;

    -- Fechas de registro escalonadas para los 8 clientes del script 015
    UPDATE public.tb_cliente c
       SET fecha_registro = CURRENT_DATE - x.dias
      FROM (VALUES
            ('1036456789', 200), ('1017234567', 190), ('1152345678', 185), ('1040987654', 180),
            ('1001234567', 175), ('1128765432', 168), ('1037654321', 165), ('1020456123', 160)
           ) AS x(documento, dias)
     WHERE c.documento = x.documento;

    -- -----------------------------------------------------------------
    -- 4. 5 empleados con rol "Empleado" y cuenta activa
    --    sp_crear_empleado deja la cuenta Pendiente; para los datos de
    --    ejemplo se activa con una contraseña de prueba.
    -- -----------------------------------------------------------------
    FOR r IN
        SELECT * FROM (VALUES
            ('Andrés',   'Quintero Gaviria', '1017556677', '3145556677', 'Calle 48 # 70-12, Medellín',   'Vendedor',   'andres.quintero@raizurbana.com', 210),
            ('Carolina', 'Bedoya Arias',     '1036778899', '3017788990', 'Carrera 81 # 30-45, Medellín', 'Vendedor',   'carolina.bedoya@raizurbana.com', 180),
            ('Luisa',    'Franco Ochoa',     '1152667788', '3106677889', 'Calle 35 # 76-20, Medellín',   'Producción', 'luisa.franco@raizurbana.com',    150),
            ('Miguel',   'Sierra Cano',      '1001445599', '3229988776', 'Carrera 50 # 58-33, Medellín', 'Producción', 'miguel.sierra@raizurbana.com',    90),
            ('Diana',    'Orozco Lopera',    '1040223344', '3132233445', 'Calle 60 # 42-18, Medellín',   'Bodega',     'diana.orozco@raizurbana.com',     45)
        ) AS t(nombres, apellidos, documento, telefono, direccion, cargo, correo, dias)
    LOOP
        SELECT e.id_usuario INTO v_id_usuario
          FROM public.sp_crear_empleado(
                r.nombres, r.apellidos, 1, r.documento, r.telefono,
                r.direccion, r.cargo, r.correo, v_rol_empleado, NULL, 2880
               ) AS e;

        UPDATE public.tb_usuario
           SET contrasena     = extensions.crypt('Empleado123*', extensions.gen_salt('bf', 12)),
               estado         = 'Activo',
               fecha_registro = CURRENT_DATE - r.dias
         WHERE id_usuario = v_id_usuario;

        UPDATE public.tb_empleado
           SET fecha_ingreso = CURRENT_DATE - r.dias
         WHERE id_usuario = v_id_usuario;
    END LOOP;

    RAISE NOTICE 'Script 017 aplicado: 10 clientes con cuenta, 10 sin cuenta y 5 empleados con rol Empleado.';
END;
$$;
