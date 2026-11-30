# CLAUDE.md

Este archivo le da a Claude Code el contexto y las instrucciones para trabajar en este repositorio.

# Idioma y comunicación

- Responde siempre en español latinoamericano.
- Explica los conceptos técnicos en español, de manera clara y sencilla.
- Usa español en todas las explicaciones, recomendaciones y mensajes de error.
- No cambies al inglés sin que yo lo solicite.

# Contexto del negocio

**Raíz Urbana** es el aplicativo web (y en parte móvil) de **Manel Shop**, un negocio de economía popular en Medellín que vende ropa, bolsos, tenis y accesorios desde 2020. Es un proyecto formativo del SENA (Tecnología en Análisis y Desarrollo de Software, ficha 3228140). El proyecto empezó el 04/02/2026 y termina el 25/04/2027.

La idea central del negocio:
- **La ropa se compra a proveedores y se revende.** Se maneja como *producto* con variantes de talla y color.
- **Los accesorios se fabrican a mano** con *insumos* comprados a proveedores, mediante *órdenes de producción*.

Hoy una sola persona (la propietaria) hace todo: compras, producción, ventas y atención al cliente. Vende por WhatsApp, Instagram y en persona. Antes del sistema llevaba las compras en una agenda física y los pedidos en los chats, sin inventario, sin stock mínimo o máximo y sin estados en los pedidos. El sistema existe para resolver eso.

## Procesos y alcance

Ten en cuenta este alcance al proponer cambios y no agregues funcionalidades fuera de él sin consultarme.

- **Configuración (roles):** registrar, consultar, actualizar y cambiar el estado de roles con sus permisos.
- **Usuarios:** gestión de usuarios (registrar, consultar, actualizar, cambiar estado) y de acceso (login, recuperar contraseña, cerrar sesión).
- **Control de existencias:**
  - Categorías y subcategorías de productos e insumos.
  - Insumos: CRUD y estado, movimientos de entrada y salida, stock mínimo y máximo, reportes y notificación cuando un insumo llega al mínimo.
  - Productos (CRUD y estado) y variantes por talla y color.
  - Bajas de insumos (deteriorados, vencidos, defectuosos) con motivo y cantidad. Actualizan las existencias y quedan en el historial.
- **Compras:**
  - Proveedores: CRUD, búsqueda y filtro, estado activo o inactivo. **No se eliminan proveedores que tengan operaciones asociadas.**
  - Compras de productos (ropa para revender) e insumos (para fabricar accesorios), con estados y reportes.
- **Producción:** órdenes de producción con el producto a fabricar, la cantidad, los insumos necesarios, un empleado responsable y estados.
- **Ventas:**
  - Pedidos de clientes.
  - Ventas: registrar, consultar, cambiar estado y generar comprobante de pago.
  - Devoluciones con cantidad, motivo y fecha. Actualizan el inventario cuando corresponde.
  - Notificaciones según el rol: al cliente sobre sus compras, al empleado sobre sus órdenes de producción y al administrador sobre ventas nuevas y pedidos pendientes.
- **Medición y desempeño (dashboard):** ventas del día, ganancias mensuales, ventas pendientes, insumos con bajo stock, clientes que más compran y productos más vendidos.

# Comandos

Frontend (desde la raíz del repo):
- `npm run dev`: servidor de Vite en el puerto 5173. Redirige `/api` a `http://127.0.0.1:8000`.
- `npm run build` / `npm run preview`
- `npm run lint`: ESLint. Es la única verificación estática; no hay pruebas de frontend.

Backend (desde `backend-clean/`, con el entorno local `.venv`):
- `pip install -r requirements.txt`
- `uvicorn app.main:app --reload --port 8000`: Swagger UI queda en `/docs`. El `main.py` de la raíz del backend reexporta `app.main:app`.
- `python probar_conexion.py`: verifica la conexión a la base de datos.
- **Pruebas:** los archivos `test_*.py` corren contra la **base de datos real de Supabase**, no contra una base de pruebas, y algunos crean, actualizan y eliminan filas reales. **No los ejecutes sin pedirme permiso antes.** Se corren como script, por ejemplo `python test_ventas_crud.py`. Algunos tienen funciones `test_*` que pytest puede ejecutar, pero pytest no está en `requirements.txt`.

# Configuración y seguridad

- La configuración se lee de archivos `.env`, que están ignorados en git.
  - `backend-clean/.env` tiene `DATABASE_URL` (o `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `MP_ACCESS_TOKEN`, `MP_SANDBOX`, `FRONTEND_URL` y `MP_WEBHOOK_URL`.
  - El frontend puede definir `VITE_API_URL`.
- **No leas, muestres ni modifiques archivos `.env`.** Si hace falta una variable nueva, dime su nombre y para qué sirve, y yo la agrego.
- **Cambios en la base de datos:** se hacen con scripts `.sql` (`database/*.sql` y los `supabase_*.sql` de la raíz) que yo ejecuto a mano en Supabase. No asumas que un script ya está aplicado. Si un cambio necesita SQL nuevo, entrégame el script y avísame que debo ejecutarlo.

# Arquitectura del backend (`backend-clean/app`)

- `main.py` importa y registra el router de cada módulo. La mayoría se monta con `prefix="/api"`, pero `roles`, `devoluciones` y `orden_produccion` definen su propio prefijo completo, así que revisa el router antes de suponer la URL. **Todo módulo nuevo debe registrarse aquí.**
- `core/database.py`: usa `with get_connection() as conn:`. Entrega una conexión de un pool pequeño y seguro entre hilos (máximo 5). **Hace commit automático** al salir del bloque sin errores, o rollback si hay una excepción. Los repositorios no deben llamar a commit. Los hosts directos `db.<ref>.supabase.co` se reescriben para pasar por el pooler IPv4 de Supabase.
- `core/config.py` contiene el singleton `settings`. `leer_variable_entorno()` relee el `.env` en cada llamada, para valores que deben actualizarse sin reiniciar.
- Base de datos: PostgreSQL en Supabase, consultada con SQL directo mediante psycopg (**no hay ORM**).
- Cada módulo en `modules/<nombre>/` sigue una arquitectura limpia:
  - `presentation/`: router de FastAPI (`router.py`, `controller.py` o `<nombre>_router.py`) y esquemas de request y response.
  - `application/`: una clase `service.py`, o un caso de uso por archivo con un método `ejecutar()` (como en `ventas`, `usuarios` y `roles`).
  - `domain/`: esquemas de Pydantic, entidades y excepciones de dominio. Los routers convierten esas excepciones en `HTTPException`.
  - `infrastructure/`: repositorios que ejecutan SQL. Algunos módulos llaman procedimientos almacenados.

  Esta estructura no se aplica igual en todos los módulos. `carrito`, `dashboard`, `notificaciones` y `uploads` son planos (`router.py`, `service.py`, `repository.py` y `schemas.py` juntos). Los muchos archivos `hola.py` son marcadores vacíos. **Al modificar un módulo, sigue el patrón que ese módulo ya usa.**
- Autenticación (`modules/accesos`):
  - El login crea un token de sesión opaco guardado en la base de datos; no es un JWT.
  - Los endpoints se protegen con `Depends(exigir_permiso("<Permiso>"))` de `accesos/presentation/dependencies.py`, que valida el token Bearer y revisa la lista de `permisos` del usuario.
  - El permiso `"Acceso Total"` pasa todas las validaciones.
  - Las contraseñas usan bcrypt (`core/security.py`).
- Los pagos van por Mercado Pago en modo sandbox (`modules/pagos`). Las imágenes se suben a Supabase Storage (`modules/uploads`).

# Arquitectura del frontend (`src/`)

- `routes/AppRoutes.jsx` define todas las rutas.
  - Las páginas de administración se renderizan dentro de `components/layout/AdminLayout` y van envueltas en `RutaProtegida`, que llama a `consultarSesion()` y revisa la prop `permiso` o `soloAdministrativo`.
  - Las páginas públicas de la tienda (Inicio, catálogo, carrito) usan `MainNavbar`.
  - Las opciones del menú lateral están en `components/navegacion/NavigationConfig.jsx`.
- El código está organizado por funcionalidad: `features/<feature>/{components,hooks,services,styles,validations,utils}`.
  - `ventas`: ventas, catálogo, carrito, devoluciones y métodos de pago.
  - `compras`
  - `control-de-existencias`: inventario, productos y categorías.
  - `produccion`
  - `usuarios`: autenticación y usuarios.
  - `config`: roles.
- Hay dos clientes HTTP:
  - `utils/apiClient.js` → `apiRequest(modulo, ruta, opciones)` es **el preferido**. Prueba varias URL base en orden (`VITE_API_URL`, luego el proxy `/api` de Vite, luego `127.0.0.1:8000`…) y solo pasa a la siguiente cuando hay un error de red. Los mensajes `detail` del backend se relanzan como `Error.message`. Cada servicio tiene un envoltorio local `solicitar()` que agrega el token Bearer; ver `features/ventas/services/ventasService.js`.
  - `services/api.js` → `apiClient.get/post/...` es un cliente antiguo con una sola URL base que algunos servicios de `src/services/` todavía usan. El código nuevo debe usar `apiRequest`.
- El token de sesión se guarda en `sessionStorage` con la clave `raiz_urbana_token`. Usa `obtenerToken()`, `guardarToken()` y `consultarSesion()` de `features/usuarios/services/authService.js`.
- Los componentes compartidos están en `components/ui/` (`TableGlobal`, `FiltrarBuscarGlobal`, `KpiGlobal`, `ConfirmModal`, `AppAlert`, `SearchableSelect`…). Sus estilos están en `src/styles/` y los tokens de diseño en `styles/variables.css`. **Reutilízalos antes de crear componentes nuevos.**
- Los estilos son archivos CSS planos. Tailwind aparece en `package.json` pero no está configurado en `vite.config.js` ni en el CSS, así que no lo uses.
- Las gráficas usan `recharts` y los íconos `lucide-react`.
- `src/data/` tiene datos de prueba antiguos. Prefiere los servicios reales de la API.

# Programación

- Los nombres de variables, funciones, clases y archivos siguen las convenciones del lenguaje (camelCase en JS/React, PascalCase en componentes, snake_case en Python). El proyecto ya usa identificadores en español; mantén esa convención.
- Los comentarios del código van en español.
- Los mensajes de consola, notificaciones y errores de la API van en español.
- Mantén los términos técnicos originales cuando sea necesario (por ejemplo: hook, endpoint, props, commit).

# Forma de trabajar

- Antes de modificar código, analiza la estructura del proyecto y los archivos relacionados.
- Explica brevemente qué vas a modificar y por qué antes de hacerlo.
- No elimines funcionalidades existentes.
- Respeta la arquitectura y los patrones actuales del proyecto.
- Entrega código completo cuando sea necesario.
- Identifica y corrige errores sin generar cambios innecesarios.
- Después de cambios en el frontend, sugiere correr `npm run lint`.