# Investigación de Viabilidad: Reforma de `tb_usuario` y Creación de `tb_empleado` y `tb_cliente`

> [!IMPORTANT]
> **Alcance estrictamente de solo lectura:** Esta investigación se ejecutó con conexión PostgreSQL en modo `READ ONLY` (`SELECT` únicamente) y lectura de código fuente. **No se modificó ningún dato, tabla, función ni archivo fuera del rediseño frontend del Dashboard.**

---

## 1. Estructura actual de `tb_usuario`

La tabla `public.tb_usuario` concentra hoy **autenticación, datos personales de empleados, datos personales de clientes y cuentas centinela del sistema** en una sola entidad.

### Columnas (13) y restricciones (7)

| Columna | Tipo | Nullable | Default | Observación |
|---|---|---|---|---|
| `id_usuario` | `integer` | NO | — | `PK` (`tb_usuario_pkey`) |
| `nombres` | `varchar(50)` | NO | — | Dato personal (empleado o cliente) |
| `apellidos` | `varchar(50)` | NO | — | Dato personal (empleado o cliente) |
| `id_tipodoc` | `integer` | NO | — | `FK` → `tb_tipodoc(id_tipodoc)` |
| `numerodoc` | `varchar(20)` | NO | — | `UNIQUE` (`tb_usuario_numerodoc_key`) |
| `telefono` | `varchar(15)` | NO | — | Dato de contacto |
| `direccion` | `varchar(100)` | NO | — | Dato de contacto / envío |
| `correo` | `varchar(100)` | NO | — | `UNIQUE` (`tb_usuario_correo_key`), credencial de login |
| `contrasena` | `varchar(255)` | SÍ | — | Hash `bcrypt` (`pgcrypto`). `CHECK`: obligatoria si `estado = 'Activo'` |
| `genero` | `varchar(20)` | NO | — | Dato personal |
| `id_rol` | `integer` | NO | — | `FK` → `tb_roles(id_rol)` |
| `estado` | `varchar(15)` | NO | `'Pendiente'` | `CHECK`: `Pendiente`, `Activo`, `Inactivo` |
| `fecha_registro` | `date` | SÍ | `timezone('America/Bogota', now())::date` | Agregada en migración `004` |

### Roles configurados (`tb_roles`) y distribución actual (21 usuarios)

| Rol (`id_rol`) | Activo | Pendiente | Inactivo | Total | Notas relevantes |
|---|---:|---:|---:|---:|---|
| **Administrador** (`1`) | 2 | 0 | 0 | **2** | `Laura Martinez`, `Sebastian Agudelo` |
| **Empleado** (`2`) | 4 | 1 | 0 | **5** | Incluye 1 cuenta de prueba (`hghgdhgq mondongo`) y 1 pendiente |
| **Cliente** (`3`) | 13 | 1 | 0 | **14** | El único `Pendiente` es **`Cliente General`** (`id_usuario = 11`, `cliente.general@raizurbana.local`, `fecha_registro = NULL`). Incluye cuentas de prueba (`mondongo el papoy`, `prueba.terminos.2026@example.com`). |
| **Contador** (`5`) | 0 | 0 | 0 | **0** | Rol activo en `tb_roles` sin usuarios asignados |
| **Total** | **19** | **2** | **0** | **21** | |

---

## 2. Dependencias completas en la base de datos

Existen **12 llaves foráneas formales** apuntando a `tb_usuario(id_usuario)` distribuidas en **11 tablas** (`tb_ventas` tiene 2 FKs). No se encontraron columnas `id_usuario*` huérfanas sin FK formal.

### Tablas hijas directas (12 FKs)

| Tabla | Columna FK | `ON DELETE` | Filas totales | Filas con FK | Usuarios distintos | Roles referenciados en datos actuales |
|---|---|---|---:|---:|---:|---|
| `tb_ventas` | `id_usuario` | `NO ACTION` | 27 | 27 | 14 | **Cliente: 21, Empleado: 5, Admin: 1** |
| `tb_ventas` | `id_usuario_creador` | `SET NULL` | 27 | 2 | 2 | Cliente: 1, Empleado: 1 |
| `tb_ventas_historial` | `id_usuario_responsable` | `SET NULL` | 28 | 3 | 2 | Cliente: 2, Empleado: 1 |
| `tb_devoluciones` | `id_usuario_realizo` | `NO ACTION` | 3 | 0 | 0 | *(todas en `NULL`)* |
| `tb_orden_produccion` | `id_usuario` | `NO ACTION` | 4 | 4 | 2 | Empleado: 4 |
| `tb_bajas_insumo` | `id_usuario` | `NO ACTION` | 6 | 6 | 3 | Empleado: 5, Admin: 1 |
| `tb_movimiento_insumo` | `id_usuario` | `NO ACTION` | 25 | 11 | 3 | Empleado: 10, Admin: 1 *(14 en `NULL`)* |
| `tb_carrito` | `id_usuario` | `CASCADE` | 3 | 3 | 3 | Admin: 1, Cliente: 1, Empleado: 1 |
| `tb_aceptacion_terminos` | `id_usuario` | `NO ACTION` | 4 | 4 | 4 | Cliente: 4 |
| `tb_notificacion` | `id_usuario` | `CASCADE` | 111 | 111 | 9 | Empleado: 68, Admin: 39, Cliente: 4 |
| `tb_sesiones_acceso` | `id_usuario` | `NO ACTION` | 151 | 151 | 8 | Admin: 123, Cliente: 20, Empleado: 8 |
| `tb_token_usuario` | `id_usuario` | `CASCADE` | 12 | 12 | 8 | Admin: 5, Empleado: 4, Cliente: 3 |

> [!WARNING]
> **Hallazgo clave en `tb_ventas.id_usuario`:** De las 27 ventas existentes, **6 pertenecen a usuarios internos** (5 a `Empleado` y 1 a `Administrador`). Al separar `tb_cliente` y `tb_empleado`, esas 6 ventas históricas requieren una regla explícita (crear perfil espejo en `tb_cliente` vinculado al mismo `id_usuario` o reasignarlas).

### Tablas nietas (en cascada indirecta)

| Tabla nieta | FK hacia tabla padre | `ON DELETE` | Filas actuales |
|---|---|---|---:|
| `tb_det_ventas` | `id_ventas` → `tb_ventas` | `NO ACTION` | 37 |
| `tb_ventas_historial` | `id_venta` → `tb_ventas` | `CASCADE` | 28 |
| `tb_devoluciones` | depende de `tb_ventas` / `tb_det_ventas` | `NO ACTION` | 3 |
| `tb_detalle_produccion` | `id_orden_produccion` → `tb_orden_produccion` | `NO ACTION` | 10 |
| `tb_costo_orden_insumo` | `id_orden_produccion` → `tb_orden_produccion` | `CASCADE` | 6 |
| `tb_det_carrito` | `id_carrito` → `tb_carrito` | `CASCADE` | 9 |
| `tb_producto_no_conforme` *(bisnieta)* | depende de `tb_detalle_produccion` | — | *(7 uds registradas)* |

---

## 3. Objetos de base de datos que referencian `tb_usuario` / `tb_roles`

### Resumen cuantitativo en Supabase (`schema public`)
- **Funciones y Procedimientos Almacenados (`pg_proc`):** **51 objetos** referencian `tb_usuario` o `tb_roles`.
- **Triggers (`information_schema.triggers`):** **8 triggers** activos en 5 tablas (4 directamente ligados a notificaciones de usuarios).
- **Vistas (`pg_views`):** **0 vistas**.
- **Políticas RLS (`pg_policies`):** **0 políticas** *(aunque 7 tablas tienen `relrowsecurity = true`, incluyendo `tb_aceptacion_terminos` y `tb_sesiones_acceso`, sin políticas porque el backend conecta con rol privilegiado)*.

### Inventario de los 51 SPs y Funciones por dominio

| Dominio | Cant. | Objetos en Supabase |
|---|---:|---|
| **Dashboard** | 4 | `fn_dashboard_resumen`, `fn_dashboard_periodo_stats`, `fn_dashboard_ventas`, `fn_dashboard_clientes` |
| **Autenticación, tokens y cuentas** | 10 | `sp_login_usuario`, `sp_registrar_usuario`, `sp_activar_cuenta`, `sp_cambiar_contrasena`, `sp_crear_token_usuario`, `sp_validar_token_usuario`, `sp_restablecer_contrasena`, `sp_validarcorreoregistrado`, `fn_es_cuenta_sistema`, `fn_es_ultimo_administrador` |
| **Usuarios CRUD** | 6 | `sp_listar_usuarios`, `sp_actualizar_usuario`, `sp_actualizarusuario` *(legacy duplicado)*, `sp_cambiar_estado_usuario`, `sp_asignarrolusuario`, `sp_eliminar_usuario` |
| **Roles y permisos** | 11 | `sp_listarroles`, `sp_obtenerrolporid`, `sp_buscarrol`, `sp_insertarrol`, `sp_actualizarrol`, `sp_cambiarestadorol`, `sp_eliminarrol`, `sp_asignarpermisos`, `sp_asignarprivilegiosrol`, `sp_asignarpermisosprivilegiosrol`, `sp_obtener_permisos_usuario` |
| **Ventas y devoluciones** | 9 | `sp_registrar_venta`, `sp_listar_ventas`, `sp_obtener_venta`, `sp_listar_clientes_venta`, `sp_obtener_cliente_general`, `sp_listardevoluciones`, `sp_listardevoluciones_v2`, `sp_obtenerdetalledevolucion`, `sp_obtenerdevolucionporid` |
| **Producción** | 5 | `sp_listarempleadosproduccion`, `sp_insertarordenproduccion`, `sp_actualizarordenproduccion`, `sp_listarordenesproduccion`, `sp_obtenerordenproduccionporid` |
| **Compras, insumos y bajas** | 4 | `sp_registrar_compra`, `sp_actualizar_estado_compra`, `sp_insumos_registrar`, `sp_bajas_insumos_registrar` |
| **Notificaciones** | 2 | `fn_usuario_puede_ver_notificacion`, `sp_notificar_por_permiso_modulo` |

> [!CAUTION]
> **Riesgo operativo clave:** Gran parte de estos 51 SPs **viven únicamente en Supabase** y no tienen copia `.sql` en `backend-clean/database/`. Antes de modificar cualquier columna de `tb_usuario`, es obligatorio exportar el código exacto de los 51 SPs mediante `pg_get_functiondef()`.

### Triggers relevantes
- `trg_notif_ventas` (`INSERT/UPDATE` en `tb_ventas`): usa `NEW.id_usuario` para crear notificaciones `estado_pedido` en `tb_notificacion`. Si `tb_ventas` pasa a usar `id_cliente`, el trigger debe buscar `tb_cliente.id_usuario` y omitir la notificación cuando el cliente no tenga cuenta web (`id_usuario IS NULL`).
- `trg_notif_asignacion_produccion` (`INSERT/UPDATE` en `tb_orden_produccion`): usa `NEW.id_usuario`. Si pasa a `id_empleado`, debe resolver `tb_empleado.id_usuario`.
- `trg_notif_stock_bajo_insumo` y `trg_notif_stock_bajo_producto_variante`: delegan en `sp_notificar_por_permiso_modulo`, que consulta `tb_usuario JOIN tb_roles` excluyendo `Cliente`.

---

## 4. Referencias en el código (Backend y Frontend)

### Backend (`backend-clean/app/modules/`) — 14 módulos afectados

| Nivel de acoplamiento | Módulos | Qué hacen y por qué se ven afectados |
|---|---|---|
| **Crítico** | `accesos` (incl. `perfil_router.py`), `usuarios`, `roles` | Login por tokens opacos SHA-256 en `tb_sesiones_acceso` (no JWT); `perfil_router.py` ejecuta `SELECT`/`UPDATE` directos de `nombres`, `apellidos`, `telefono`, `direccion`, `genero` sobre `tb_usuario`; `usuarios` gestiona los 3 roles mezclados y permite cambiar de rol arbitrariamente (incluso de `Cliente` a `Empleado`); `roles` cuenta `total_usuarios`. |
| **Alto** | `ventas`, `carrito`, `pagos`, `orden_produccion`, `devoluciones`, `baja_insumos`, `notificaciones`, `dashboard` | Sobrecarga de `id_usuario`: `pagos/application/service.py` valida propiedad comparando `venta["cliente"]["id"] == usuario_actual["id"]` (daría **403** si `id_cliente ≠ id_usuario`); `carrito` envía `id_usuario_sesion` como cliente a `sp_registrar_venta`; `orden_produccion` consume `id_usuario` desde `GET /empleados`; `dashboard` hace `JOIN tb_usuario` y filtra `rol = 'cliente'` y `cliente general`. |
| **Medio / Bajo** | `compras`, `insumos`, `uploads` | `compras` pasa `p_id_usuario` opcional a SPs (`None` hoy); `insumos` quema `rol ∈ {"Administrador", "Empleado"}` (sin contemplar `"Acceso Total"`); `uploads` solo valida sesión. |

**Hallazgos transversales detectados en código:**
1. **Centinela quemado:** `cliente.general@raizurbana.local` está codificado en `accesos`, `usuarios`, `ventas`, `ventas_clientes_sp.sql`, `006_dashboard_funciones.sql`, `Usuarios.jsx` y `ModalsVentas.jsx`.
2. **Nombres de rol quemados:** 6 archivos del backend (`baja_insumos`, `insumos`, `ventas/domain/reglas.py`, `dashboard/service.py`, `accesos`, `notificaciones_sp.sql`) y 5 del frontend (`RutaProtegida.jsx`, `MainNavbar.jsx`, `InicioSesion.jsx`, `Perfil.jsx`, `ventasRules.js`) verifican cadenas literales `"Administrador"` / `"Empleado"` / `"Cliente"`.
3. **Endpoints sin guard en backend:** `roles`, `devoluciones`, `orden_produccion` y `compras` no tienen `Depends(exigir_permiso(...))` en sus routers y sus servicios frontend (`src/services/api.js`) no envían cabecera `Authorization: Bearer`.

### Frontend (`src/`)
- **Sesión sin Contexto centralizado:** `src/features/usuarios/services/authService.js` guarda el token en `sessionStorage` y notifica vía evento `raiz_urbana_sesion_actualizada`.
- **Módulos a adaptar:**
  - `src/features/usuarios/` (`Usuarios.jsx`, `Perfil.jsx`, `Registro.jsx`, `InicioSesion.jsx`, `ActivarCuenta.jsx`, `RutaProtegida.jsx` — nótese que `Perfil.jsx`, `CambiarContrasena.jsx` y `RestablecerContrasena.jsx` tienen `http://localhost:8000` quemado).
  - `src/features/config/` (`Roles.jsx` y modales).
  - `src/features/ventas/` (`ModalsVentas.jsx`, `Ventas.jsx`, `Carrito.jsx`, `Devoluciones.jsx`) + `src/context/CarritoProvider.jsx`.
  - `src/features/produccion/` (`Produccion.jsx`, modales y `SearchableSelect.jsx`, ligados directamente a `opt.id_usuario`).
  - `src/features/control-de-existencias/` (`BajasInsumos.jsx`).
  - `src/features/dashboard/` y `src/components/notificaciones/NotificacionesBell.jsx`.

---

## 5. Impacto de "limpiar" los datos existentes

Como 7 de las 12 FKs son `ON DELETE NO ACTION`, PostgreSQL **no permite borrar `tb_usuario`** sin eliminar primero los registros dependientes. Una limpieza total implica borrar:

| Categoría | Tablas y registros que se eliminarían | Impacto en el sistema |
|---|---|---|
| **Ventas y cobros** | 27 `tb_ventas`, 37 `tb_det_ventas`, 28 `tb_ventas_historial`, 3 `tb_devoluciones` | Módulo de Ventas y Devoluciones en blanco. |
| **Producción** | 4 `tb_orden_produccion`, 10 `tb_detalle_produccion`, 6 `tb_costo_orden_insumo`, no conformes | Módulo de Producción vacío. |
| **Movimientos de insumos** | 6 `tb_bajas_insumo` y 11 filas con usuario de `tb_movimiento_insumo` | Pérdida de trazabilidad de mermas y consumos. |
| **Sesiones y operación** | 3 `tb_carrito`, 9 `tb_det_carrito`, 111 `tb_notificacion`, 151 `tb_sesiones_acceso`, 12 `tb_token_usuario`, 4 `tb_aceptacion_terminos` | Cierre forzado de sesiones y pérdida de historial de aceptación de términos. |

### Consecuencias colaterales críticas si se limpia todo
1. **Dashboard casi vacío:** *Resumen ejecutivo*, *Ventas y tienda online*, *Ropa (reventa)* y *Accesorios (fabricación)* quedarían en **\$0 y sin gráficas** (solo quedaría *Compras y proveedores* y stock actual).
2. **Descuadre de inventario:** Si borras ventas, producción y bajas pero mantienes `tb_compras` y el `stock` actual de `tb_producto_variante` / `tb_insumos`, el stock ya no cuadrará con los movimientos registrados (requeriría un inventario físico / reseteo de stock).
3. **Bloqueo de inicio de sesión:** Sin sembrar al menos 1 usuario `Administrador` activo y el registro `Cliente General`, el panel administrativo y el módulo de ventas quedarían inutilizables.

---

## 6. Comparativa de alternativas

| Criterio | Alternativa A: Limpiar datos y empezar de cero | Alternativa B: Migrar datos preservando historial *(Recomendada)* |
|---|---|---|
| **Historial en Dashboard y módulos** | Se pierden las 27 ventas, 4 órdenes, 3 devoluciones y 6 bajas; Dashboard en \$0 hasta crear datos nuevos. | **100 % preservado:** todas las métricas del Dashboard, ventas, costos congelados (`costo_unitario`) y producción siguen intactos. |
| **Consistencia de inventario** | Requiere recalcular o resetear stocks de productos e insumos para no dejar descuadres. | Stocks y movimientos quedan consistentes sin tocar inventarios. |
| **Complejidad de la migración SQL** | Menor (no requiere backfill de `id_cliente` / `id_empleado` en filas viejas). | Moderada (requiere backfill determinista por `id_usuario` + resolver las 6 ventas de usuarios internos). |
| **Riesgo de datos basura** | Queda base limpia desde día 1. | Se resuelve fácilmente con una variante **B+**: migrar todo el historial real e inactivar (sin borrar) las 2-3 cuentas de prueba sin ventas. |
| **Cuándo conviene** | Solo si todos los registros actuales son 100 % datos desechables de prueba y el sistema va a arrancar operación real desde cero. | **En el escenario actual del proyecto:** ya invertiste migraciones `001–006`, validaste el Dashboard y necesitas demostrar el aplicativo con datos reales/coherentes. |

> [!TIP]
> **Recomendación:** **Alternativa B (migrar conservando historial)** con limpieza selectiva solo de sesiones/notificaciones expiradas y desactivación opcional de cuentas de prueba sin movimientos.

---

## 7. Propuesta de diseño del nuevo esquema

```mermaid
erDiagram
    tb_roles ||--o{ tb_usuario : "define permisos"
    tb_usuario ||--o| tb_empleado : "1 a 1 obligatorio"
    tb_usuario |o--o| tb_cliente : "0..1 opcional (cuenta web)"
    tb_tipodoc ||--o{ tb_empleado : "tipo doc"
    tb_tipodoc ||--o{ tb_cliente : "tipo doc"

    tb_usuario ||--o{ tb_sesiones_acceso : "sesiones"
    tb_usuario ||--o{ tb_token_usuario : "tokens"
    tb_usuario ||--o{ tb_notificacion : "notificaciones"
    tb_usuario ||--o{ tb_aceptacion_terminos : "terminos"
    tb_usuario ||--o{ tb_carrito : "carrito web"

    tb_cliente ||--o{ tb_ventas : "compra (id_cliente)"
    tb_empleado |o--o{ tb_ventas : "registra panel (id_empleado_creador)"
    tb_empleado ||--o{ tb_orden_produccion : "responsable (id_empleado)"
    tb_empleado ||--o{ tb_bajas_insumo : "registra (id_empleado)"
    tb_empleado |o--o{ tb_movimiento_insumo : "registra (id_empleado)"
    tb_empleado |o--o{ tb_devoluciones : "gestiona (id_empleado_realizo)"

    tb_usuario {
        int id_usuario PK
        varchar correo UK
        varchar contrasena
        int id_rol FK
        varchar estado
        date fecha_registro
    }

    tb_empleado {
        int id_empleado PK
        int id_usuario FK_UK
        varchar nombres
        varchar apellidos
        int id_tipodoc FK
        varchar numerodoc UK
        varchar telefono
        varchar direccion
        varchar genero
        varchar cargo
        date fecha_ingreso
        varchar estado
    }

    tb_cliente {
        int id_cliente PK
        int id_usuario FK_UK_NULL
        varchar nombres
        varchar apellidos
        int id_tipodoc FK
        varchar numerodoc UK_NULL
        varchar telefono
        varchar direccion
        varchar genero
        varchar correo_contacto
        boolean es_cliente_general
        date fecha_registro
        varchar estado
    }
```

### Principios del diseño propuesto
1. **`tb_usuario` (solo autenticación y autorización):** Contiene únicamente cuentas que pueden iniciar sesión (`correo`, `contrasena`, `id_rol`, `estado`, `fecha_registro`). **`Cliente General` sale de `tb_usuario`** y deja de necesitar bloqueos artificiales en login/recuperación.
2. **`tb_empleado` (perfil del personal interno):** Vinculado `1:1` a `tb_usuario` (`id_usuario UNIQUE NOT NULL`). Agrupa `Administrador`, `Empleado`, `Contador` y cualquier nuevo rol interno.
3. **`tb_cliente` (perfil comercial del cliente):** `id_usuario` es **`UNIQUE NULLABLE`**:
   - Si el cliente se registra en la tienda online → tiene fila en `tb_usuario` + fila en `tb_cliente` enlazadas por `id_usuario`.
   - Si es `Cliente General` (`es_cliente_general = TRUE`) o un cliente presencial creado en mostrador sin cuenta web → existe solo en `tb_cliente` con `id_usuario = NULL`.
   - Si un empleado compra en la tienda → puede tener perfil espejo en `tb_cliente` apuntando a su mismo `id_usuario` (sin duplicar cuenta ni contraseña).

### Reasignación exacta de llaves foráneas

| Tabla dependiente | Apuntará a | Columna sugerida | Razón |
|---|---|---|---|
| `tb_sesiones_acceso`, `tb_token_usuario`, `tb_notificacion`, `tb_aceptacion_terminos`, `tb_carrito` | **`tb_usuario`** | `id_usuario` *(sin cambio)* | Son eventos de una cuenta autenticada en la plataforma. |
| `tb_ventas_historial` | **`tb_usuario`** | `id_usuario_responsable` *(sin cambio)* | Puede actuar tanto un empleado como un cliente (ej. pago/cancelación web). |
| `tb_ventas` (comprador) | **`tb_cliente`** | `id_cliente` *(NOT NULL)* | Separa claramente el comprador (incluye POS sin cuenta y `Cliente General`). |
| `tb_ventas` (creador en panel) | **`tb_empleado`** | `id_empleado_creador` *(NULLABLE)* | `NULL` cuando la venta viene de la tienda web; `id_empleado` cuando la crea el personal. |
| `tb_orden_produccion` | **`tb_empleado`** | `id_empleado` *(NOT NULL)* | Solo el personal interno ejecuta órdenes de producción. |
| `tb_bajas_insumo` | **`tb_empleado`** | `id_empleado` *(NOT NULL)* | Solo el personal interno registra bajas de insumos. |
| `tb_movimiento_insumo` | **`tb_empleado`** | `id_empleado` *(NULLABLE)* | Trazabilidad de movimientos manuales de inventario. |
| `tb_devoluciones` | **`tb_empleado`** | `id_empleado_realizo` *(NULLABLE)* | Personal que aprobó/completó la devolución. |

---

## 8. Plan de ejecución sugerido (en fases seguras)

Cada fase debe ir con su script de migración (`007..011`) y su correspondiente script de rollback en `backend-clean/database/`:

1. **Fase 0 — Respaldo y línea base (prerequisito obligatorio):**
   - Backup completo de Supabase (`pg_dump`).
   - Exportar a `backend-clean/database/backup_sp_pre_refactor.sql` la definición exacta (`pg_get_functiondef`) de los **51 SPs** y **8 triggers** actuales.
2. **Fase 1 — Migración aditiva (`007_crear_empleado_cliente.sql`):**
   - Crear `tb_empleado` y `tb_cliente` (sin borrar ninguna columna de `tb_usuario`).
   - Migrar los 7 usuarios internos (2 Admin + 5 Empleado) a `tb_empleado` y los 14 clientes (incl. `Cliente General` con `es_cliente_general = TRUE, id_usuario = NULL`) a `tb_cliente`.
   - Crear perfiles espejo en `tb_cliente` para los empleados/admin que figuran como compradores en las 6 ventas históricas.
3. **Fase 2 — Columnas puente en tablas transaccionales (`008_fk_cliente_empleado.sql`):**
   - Agregar `id_cliente` en `tb_ventas` e `id_empleado` en `tb_orden_produccion`, `tb_bajas_insumo`, `tb_movimiento_insumo`, `tb_devoluciones`, `tb_ventas(id_empleado_creador)`.
   - Hacer backfill verificando 0 huérfanos y crear índices + FKs nuevas.
4. **Fase 3 — Migrar SPs, Triggers y Funciones del Dashboard (`009_sps_y_triggers_refactor.sql`):**
   - Actualizar los 51 SPs (aprovechando para eliminar el duplicado legacy `sp_actualizarusuario`).
   - Actualizar `trg_notif_ventas` y `trg_notif_asignacion_produccion` para resolver `id_usuario` vía `JOIN` y omitir notificación si `id_usuario IS NULL`.
   - Actualizar `fn_dashboard_resumen`, `fn_dashboard_periodo_stats`, `fn_dashboard_ventas` y `fn_dashboard_clientes` para leer `tb_cliente` y `tb_empleado` (y validar que las cifras del Dashboard coincidan exactamente antes vs. después).
5. **Fase 4 — Adaptar Backend (14 módulos) y Frontend (~30 archivos):**
   - Ajustar `accesos` (`obtener_sesion` + `perfil_router.py`), `usuarios` (separar creación/edición de empleados vs. clientes e impedir el cambio de rol cruzado), `ventas`, `carrito`, `pagos` (comparar `venta.cliente.idUsuario == usuarioActual.id` en lugar de `id_cliente`), `devoluciones`, `orden_produccion`, `baja_insumos`, `dashboard`.
   - Eliminar chequeos quemados de `cliente.general@raizurbana.local` (reemplazar por `es_cliente_general`) y unificar clientes HTTP en frontend.
   - Proteger los 4 routers actualmente expuestos (`roles`, `devoluciones`, `orden_produccion`, `compras`).
6. **Fase 5 — Depuración final (`010_limpiar_columnas_legacy_usuario.sql`):**
   - Solo tras pasar pruebas integrales (login, registro, perfil, ventas POS/web, Mercado Pago, producción, bajas, devoluciones, notificaciones y Dashboard), eliminar columnas personales antiguas de `tb_usuario`, FKs viejas y la fila legacy de `Cliente General` en `tb_usuario`.

### Estimación de complejidad y riesgo

| Dimensión | Evaluación | Motivo |
|---|---|---|
| **Complejidad técnica** | **Alta** | 12 FKs, 51 SPs en Supabase, 4 triggers, 14 módulos backend y ~30 componentes/servicios frontend. |
| **Riesgo si se hace de golpe ("big bang")** | **Muy alto** | Un SP sin versionar o un cambio de ID en `pagos`/`carrito` rompería ventas, checkout o login. |
| **Riesgo con migración por fases aditivas** | **Medio (controlable)** | Permite convivir columnas viejas y nuevas mientras se migra módulo por módulo con rollback por fase. |

---

## 9. Conclusión

1. **¿Es viable?** **Sí, totalmente viable y recomendable a nivel de arquitectura.** Resuelve problemas estructurales reales: elimina el parche de `Cliente General` como cuenta falsa en `tb_usuario`, separa credenciales de perfiles, permite clientes presenciales sin cuenta web y evita que un empleado figure por accidente como comprador en métricas de clientes.
2. **¿Qué tan riesgoso es?** **Riesgo alto** si no se planifica en fases, debido a que **51 SPs en Supabase** (muchos no respaldados en el repositorio) y flujos críticos (`pagos`, `carrito`, `perfil`, `trg_notif_*`, `fn_dashboard_*`) asumen hoy que `id_usuario` es a la vez cuenta, cliente y empleado.
3. **¿Qué hacer primero?**
   - **Paso 1:** Definir si prefieres **Alternativa B (migrar preservando historial — recomendada)** o **Alternativa A (empezar con tablas operativas limpias)**.
   - **Paso 2:** Exportar y versionar en `backend-clean/database/` el código actual de los **51 SPs y 8 triggers** desde Supabase + hacer respaldo completo de la BD.
   - **Paso 3:** Ejecutar la reforma en fases aditivas (`Fase 1` → `Fase 5`) validando módulo por módulo antes de borrar columnas antiguas de `tb_usuario`.
