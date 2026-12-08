"""Repositorio de infraestructura para la gestión de usuarios conectado a PostgreSQL (Supabase).

Utiliza los procedimientos almacenados y funciones oficiales desplegados en Supabase:
- sp_registrar_usuario: Registro validado en PostgreSQL; si no se envía contraseña, queda en 'Pendiente' con contraseña NULL.
- sp_crear_token_usuario: Generación de tokens de activación en tb_token_usuario con expiración y revocación previa.
- sp_validar_token_usuario: Verificación de vigencia y no-uso de tokens de activación.
- sp_activar_cuenta: Asignación de contraseña crypt blowfish, transición a 'Activo' y consumo del token en una sola transacción.
- sp_actualizar_usuario: Actualización de datos personales y rol con protección de cuenta sistema y último administrador.
- sp_cambiar_estado_usuario: Cambio seguro de estado con validaciones de clave existente.
- sp_eliminar_usuario: Eliminación con control estricto de integridad (ventas, producción, bajas).
- sp_obtener_usuario: Consulta individual por ID.
- sp_listar_usuarios: Listado y búsqueda global con exclusión de cuentas de sistema.
"""
from datetime import date
import hashlib
import re
import secrets
from typing import Any
import unicodedata
import psycopg # type: ignore
from psycopg.rows import dict_row # type: ignore

from app.core.config import settings
from app.core.database import get_connection
from app.core.email import enviar_correo_activacion
from app.modules.usuarios.application.schemas import (
    EstadoUsuario,
    Genero,
    TipoDocumento,
    UsuarioFiltros,
)
from app.modules.usuarios.domain.exceptions import (
    CorreoDuplicadoError,
    DocumentoDuplicadoError,
    TokenInvalidoError,
    UsuarioConDependenciasError,
    UsuarioNoEncontradoError,
)


CORREO_CLIENTE_GENERAL = "cliente.general@raizurbana.local"


class UsuarioPostgresRepository:
    """Implementación de persistencia conectada a las funciones y procedimientos oficiales de Supabase."""

    def __init__(self):
        self._get_connection = get_connection

    def _resolver_tipo_doc_enum(self, sigla: str | None, nombre: str | None = None) -> TipoDocumento:
        s = (sigla or "").upper().strip()
        n = (nombre or "").upper().strip()
        if s == "CC" or "CIUDADAN" in n:
            return TipoDocumento.CC
        if s == "CE" or "EXTRANJER" in n:
            return TipoDocumento.CE
        if s == "TI" or "IDENTIDAD" in n:
            return TipoDocumento.TI
        if s == "PA" or "PASAPORTE" in n:
            return TipoDocumento.PASAPORTE
        return TipoDocumento.CC

    def _resolver_id_tipodoc(self, cursor, tipo_doc_val: str | TipoDocumento) -> int:
        td_str = str(tipo_doc_val).replace(".", "").strip().upper()
        cursor.execute(
            "SELECT id_tipodoc FROM tb_tipodoc WHERE UPPER(sigla) = %s OR UPPER(nombre) LIKE %s LIMIT 1;",
            (td_str, f"%{td_str}%")
        )
        fila = cursor.fetchone()
        if fila:
            return fila[0]

        cursor.execute("SELECT id_tipodoc FROM tb_tipodoc ORDER BY id_tipodoc ASC LIMIT 1;")
        fila = cursor.fetchone()
        return fila[0] if fila else 1

    def _resolver_id_rol(self, cursor, rol_nombre: str) -> int:
        nombre_limpio = (rol_nombre or "").strip()
        cursor.execute(
            "SELECT id_rol FROM tb_roles WHERE LOWER(BTRIM(nombre)) = LOWER(%s) AND estado = true LIMIT 1;",
            (nombre_limpio,)
        )
        fila = cursor.fetchone()
        if fila:
            return fila[0]
        raise ValueError(f"El rol '{nombre_limpio}' no existe o está inactivo en el sistema.")

    def _mapear_fila(self, f: dict[str, Any]) -> dict[str, Any]:
        sigla_doc = f.get("tipodoc") or f.get("tipo_doc_sigla")
        tipo_doc_enum = self._resolver_tipo_doc_enum(sigla_doc)

        genero_raw = (f.get("genero") or "").lower().strip()
        if "fem" in genero_raw or genero_raw == "f":
            genero_enum = Genero.FEMENINO
        elif "masc" in genero_raw or genero_raw == "m":
            genero_enum = Genero.MASCULINO
        else:
            genero_enum = Genero.OTRO

        estado_raw = f.get("estado") or "Activo"
        if estado_raw == "Inactivo":
            estado_enum = EstadoUsuario.INACTIVO
        elif estado_raw == "Pendiente":
            estado_enum = EstadoUsuario.PENDIENTE
        else:
            estado_enum = EstadoUsuario.ACTIVO

        correo_limpio = str(f.get("correo") or "").strip()
        es_sistema = correo_limpio.lower() == CORREO_CLIENTE_GENERAL
        if es_sistema:
            estado_enum = EstadoUsuario.ACTIVO

        fecha_reg = f.get("fecha_registro")
        if isinstance(fecha_reg, date):
            fecha_final = fecha_reg
        elif fecha_reg:
            try:
                fecha_final = date.fromisoformat(str(fecha_reg)[:10])
            except ValueError:
                fecha_final = date.today()
        else:
            fecha_final = date.today()

        return {
            "id": f["id_usuario"],
            "nombres": f["nombres"],
            "apellidos": f["apellidos"],
            "tipo_doc": tipo_doc_enum,
            "numero_doc": f["numerodoc"],
            "correo": correo_limpio,
            "telefono": f.get("telefono"),
            "direccion": f.get("direccion"),
            "genero": genero_enum,
            "rol": f.get("rol") or f.get("rol_nombre") or "Empleado",
            "estado": estado_enum,
            "es_cuenta_sistema": es_sistema,
            "fecha_registro": fecha_final,
        }

    @staticmethod
    def _cargar_fechas_registro(cursor) -> dict[int, date]:
        """Obtiene fechas de registro reales si existe tb_usuario.fecha_registro o desde tablas auxiliares."""
        fechas: dict[int, date] = {}
        try:
            cursor.execute(
                """
                SELECT 1
                FROM information_schema.columns
                WHERE table_schema = 'public'
                  AND table_name = 'tb_usuario'
                  AND column_name = 'fecha_registro'
                LIMIT 1;
                """
            )
            tiene_col = cursor.fetchone() is not None
        except psycopg.Error:
            tiene_col = False

        if tiene_col:
            cursor.execute(
                "SELECT id_usuario, fecha_registro::date AS fecha_registro FROM public.tb_usuario WHERE fecha_registro IS NOT NULL;"
            )
            for row in cursor.fetchall():
                if row["fecha_registro"]:
                    fechas[int(row["id_usuario"])] = row["fecha_registro"]
            return fechas

        # Respaldo sin modificar la BD: usar la fecha de aceptación de términos o primer token si existe
        try:
            cursor.execute("SAVEPOINT sp_fecha_term;")
            cursor.execute(
                """
                SELECT id_usuario, MIN(fecha_aceptacion)::date AS fecha
                FROM public.tb_aceptacion_terminos
                GROUP BY id_usuario;
                """
            )
            for row in cursor.fetchall():
                if row["fecha"]:
                    fechas[int(row["id_usuario"])] = row["fecha"]
            cursor.execute("RELEASE SAVEPOINT sp_fecha_term;")
        except psycopg.Error:
            cursor.execute("ROLLBACK TO SAVEPOINT sp_fecha_term;")

        try:
            cursor.execute("SAVEPOINT sp_fecha_tok;")
            cursor.execute(
                """
                SELECT id_usuario, MIN(fecha_creacion)::date AS fecha
                FROM public.tb_token_usuario
                GROUP BY id_usuario;
                """
            )
            for row in cursor.fetchall():
                uid = int(row["id_usuario"])
                if row["fecha"] and uid not in fechas:
                    fechas[uid] = row["fecha"]
            cursor.execute("RELEASE SAVEPOINT sp_fecha_tok;")
        except psycopg.Error:
            cursor.execute("ROLLBACK TO SAVEPOINT sp_fecha_tok;")

        return fechas

    def obtener_por_id(self, usuario_id: int) -> dict[str, Any] | None:
        """Obtiene un usuario utilizando sp_obtener_usuario de Supabase."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute("SELECT * FROM sp_obtener_usuario(%s);", (usuario_id,))
                fila = cursor.fetchone()
                return self._mapear_fila(fila) if fila else None

    def obtener_por_correo(self, correo: str) -> dict[str, Any] | None:
        """Busca un usuario por correo mediante sp_listar_usuarios de Supabase."""
        c_clean = correo.strip().lower()
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT * FROM sp_listar_usuarios(NULL, NULL, %s, true) WHERE LOWER(BTRIM(correo)) = %s LIMIT 1;",
                    (c_clean, c_clean)
                )
                fila = cursor.fetchone()
                return self._mapear_fila(fila) if fila else None

    def obtener_por_documento(self, numero_doc: str) -> dict[str, Any] | None:
        """Busca un usuario por documento mediante sp_listar_usuarios de Supabase."""
        doc_clean = numero_doc.strip()
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT * FROM sp_listar_usuarios(NULL, NULL, %s, true) WHERE BTRIM(numerodoc) = %s LIMIT 1;",
                    (doc_clean, doc_clean)
                )
                fila = cursor.fetchone()
                return self._mapear_fila(fila) if fila else None

    @staticmethod
    def _normalizar_texto(texto: Any) -> str:
        raw = str(texto or "").strip().lower()
        sin_tildes = "".join(
            ch for ch in unicodedata.normalize("NFD", raw)
            if unicodedata.category(ch) != "Mn"
        )
        return sin_tildes

    @staticmethod
    def _formatos_fecha(fecha_obj: Any) -> list[str]:
        if not fecha_obj:
            return []
        d: date | None = None
        if isinstance(fecha_obj, date):
            d = fecha_obj
        else:
            try:
                d = date.fromisoformat(str(fecha_obj)[:10])
            except ValueError:
                return [str(fecha_obj)]
        meses = [
            "", "enero", "febrero", "marzo", "abril", "mayo", "junio",
            "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
        ]
        mes_nom = meses[d.month]
        return [
            d.strftime("%Y-%m-%d"),
            d.strftime("%d/%m/%Y"),
            d.strftime("%d-%m-%Y"),
            d.strftime("%Y/%m/%d"),
            mes_nom,
            mes_nom[:3],
            str(d.year),
        ]

    def listar(self, filtros: UsuarioFiltros) -> tuple[list[dict[str, Any]], int]:
        """Obtiene la lista paginada y filtrada invocando sp_listar_usuarios de Supabase.
        La búsqueda global compara absolutamente todos los campos visibles y técnicos de la tabla
        (ID, fila, tipo y número de documento, nombre, correo, teléfono, dirección, género, rol, estado y fecha),
        tolerando tildes, mayúsculas, separadores y búsquedas combinadas.
        """
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_rol = None
                if filtros.rol and filtros.rol.strip():
                    cursor.execute(
                        "SELECT id_rol FROM tb_roles WHERE LOWER(BTRIM(nombre)) = LOWER(BTRIM(%s)) LIMIT 1;",
                        (filtros.rol.strip(),)
                    )
                    r_f = cursor.fetchone()
                    if not r_f:
                        return [], 0
                    id_rol = r_f["id_rol"]

                estado_param = str(filtros.estado) if filtros.estado else None
                buscar_param = filtros.search.strip() if filtros.search else None

                # Incluir la cuenta especial del sistema (Cliente General) en el listado.
                # El filtro por estado se aplica tras mapear (Cliente General figura como Activo sin acceso web).
                cursor.execute(
                    "SELECT * FROM sp_listar_usuarios(%s, NULL, NULL, true);",
                    (id_rol,)
                )
                todas_filas = cursor.fetchall()
                fechas_por_usuario = self._cargar_fechas_registro(cursor)
                for f in todas_filas:
                    uid = int(f["id_usuario"])
                    if uid in fechas_por_usuario:
                        f["fecha_registro"] = fechas_por_usuario[uid]

                todos_items = [self._mapear_fila(f) for f in todas_filas]
                # Mostrar primero las cuentas especiales del sistema (Cliente General) para fácil referencia
                todos_items.sort(key=lambda u: (0 if u.get("es_cuenta_sistema") else 1, u["id"]))

                if estado_param:
                    est_obj = self._normalizar_texto(estado_param)
                    todos_items = [
                        u for u in todos_items
                        if self._normalizar_texto(
                            u["estado"].value if hasattr(u["estado"], "value") else u["estado"]
                        ) == est_obj
                    ]

                if filtros.fecha_desde:
                    todos_items = [
                        u for u in todos_items
                        if isinstance(u.get("fecha_registro"), date)
                        and u["fecha_registro"] >= filtros.fecha_desde
                    ]

                if filtros.fecha_hasta:
                    todos_items = [
                        u for u in todos_items
                        if isinstance(u.get("fecha_registro"), date)
                        and u["fecha_registro"] <= filtros.fecha_hasta
                    ]

                if buscar_param:
                    # Enriquecer con sigla y nombre completo de tb_tipodoc (ej. "Cédula de Ciudadanía")
                    cursor.execute("SELECT id_tipodoc, sigla, nombre FROM tb_tipodoc;")
                    tipodoc_map = {
                        r["id_tipodoc"]: (r["sigla"] or "", r["nombre"] or "")
                        for r in cursor.fetchall()
                    }
                    id_tipodoc_por_usuario = {
                        f["id_usuario"]: f.get("id_tipodoc")
                        for f in todas_filas
                    }

                    q_norm = self._normalizar_texto(buscar_param)
                    # Separar por espacios o separadores comunes de celdas copiadas (·, |, ;, ,)
                    raw_tokens = re.split(r"[\s·|,;]+", q_norm)
                    tokens = [t for t in raw_tokens if t and re.search(r"[a-z0-9#]", t)]
                    if not tokens and q_norm:
                        tokens = [q_norm]

                    def _coincide_token(tok: str, haystack: str, haystack_clean: str, haystack_compact: str) -> bool:
                        tok_clean = re.sub(r"[^a-z0-9@#]+", " ", tok).strip()
                        tok_alnum = re.sub(r"[^a-z0-9]+", "", tok)

                        # Evitar que buscar "activo" coincida por subcadena dentro de "inactivo"
                        if tok in ("act", "acti", "activ", "activo", "activos"):
                            tok_base = "activo" if tok == "activos" else tok
                            return bool(re.search(rf"(?<![a-z0-9]){re.escape(tok_base)}", haystack_clean))

                        if tok in haystack or (tok_clean and tok_clean in haystack_clean):
                            return True
                        if tok.startswith("#") and len(tok) > 1 and tok in haystack:
                            return True
                        # Coincidencia flexible sin puntos/guiones (ej: 1.038.475.621, 300-412-7856, C.C.1038)
                        if len(tok_alnum) >= 2 and tok_alnum in haystack_compact:
                            return True
                        return False

                    filtrados = []
                    for idx, item in enumerate(todos_items, start=1):
                        tipo_val = str(item["tipo_doc"].value if hasattr(item["tipo_doc"], "value") else item["tipo_doc"])
                        tipo_sigla = tipo_val.replace(".", "")
                        td_sigla_bd, td_nombre_bd = tipodoc_map.get(
                            id_tipodoc_por_usuario.get(item["id"]), ("", "")
                        )
                        genero_val = str(item["genero"].value if hasattr(item["genero"], "value") else item["genero"])
                        estado_val = str(item["estado"].value if hasattr(item["estado"], "value") else item["estado"])
                        num_doc = str(item.get("numero_doc") or "")
                        num_doc_solo_dig = re.sub(r"\D+", "", num_doc)
                        num_doc_fmt = f"{int(num_doc_solo_dig):,}".replace(",", ".") if num_doc_solo_dig.isdigit() else ""
                        tel_val = str(item.get("telefono") or "")
                        tel_dig = re.sub(r"\D+", "", tel_val)
                        fechas_txt = self._formatos_fecha(item.get("fecha_registro"))

                        partes = [
                            f"#{idx}",
                            str(idx),
                            f"#{item['id']}",
                            str(item["id"]),
                            f"{int(item['id']):03d}",
                            tipo_val,
                            tipo_sigla,
                            td_sigla_bd,
                            td_nombre_bd,
                            num_doc,
                            num_doc_fmt,
                            f"{tipo_val} {num_doc}",
                            f"{tipo_sigla} {num_doc}",
                            f"{tipo_sigla}{num_doc}",
                            str(item["nombres"] or ""),
                            str(item["apellidos"] or ""),
                            f"{item['nombres'] or ''} {item['apellidos'] or ''}",
                            str(item["correo"] or ""),
                            tel_val,
                            tel_dig,
                            str(item.get("direccion") or ""),
                            genero_val,
                            str(item.get("rol") or ""),
                            estado_val,
                            "cuenta sistema ventas fisicas mostrador sin acceso web" if item.get("es_cuenta_sistema") else "",
                            *fechas_txt,
                        ]
                        haystack = self._normalizar_texto(" ".join(p for p in partes if p))
                        haystack_clean = re.sub(r"[^a-z0-9@#]+", " ", haystack)
                        haystack_compact = re.sub(r"[^a-z0-9]+", "", haystack)

                        if all(_coincide_token(tok, haystack, haystack_clean, haystack_compact) for tok in tokens):
                            filtrados.append(item)
                    todos_items = filtrados

                total = len(todos_items)
                offset = (filtros.page - 1) * filtros.page_size
                items_paginados = todos_items[offset:offset + filtros.page_size]
                return items_paginados, total

    @staticmethod
    def _hash_token(token: str) -> str:
        """Obtiene el hash SHA-256 de un token de activación."""
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    def crear_token_activacion(self, usuario_id: int) -> tuple[str, str]:
        """Genera un token de activación, guarda su hash SHA-256 en Supabase y arma el enlace con FRONTEND_URL."""
        usr = self.obtener_por_id(usuario_id)
        if not usr:
            raise UsuarioNoEncontradoError(usuario_id)
        if usr.get("es_cuenta_sistema"):
            raise ValueError(
                "La cuenta Cliente General no tiene acceso web y no admite enlaces de activación."
            )

        token = secrets.token_urlsafe(32)
        token_hash = self._hash_token(token)
        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                # sp_crear_token_usuario: 2880 minutos = 48 horas
                cursor.execute(
                    "SELECT * FROM sp_crear_token_usuario(%s, 'Activacion', %s, 2880);",
                    (usr["correo"], token_hash)
                )
                conn.commit()

        frontend_url = (settings.FRONTEND_URL or "http://localhost:5173").strip().rstrip("/")
        enlace = f"{frontend_url}/activar-cuenta?token={token}"
        return token, enlace

    def validar_token_activacion(self, token: str) -> dict[str, Any]:
        """Valida el hash SHA-256 del token de activación mediante sp_validar_token_usuario de Supabase."""
        token_hash = self._hash_token(token.strip())
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT * FROM sp_validar_token_usuario(%s, 'Activacion');",
                    (token_hash,)
                )
                fila = cursor.fetchone()

        if not fila:
            return {
                "valido": False,
                "mensaje": "El enlace de activación no es válido, ya fue utilizado o ha expirado."
            }

        nombre_completo = f"{fila['nombres']} {fila['apellidos']}".strip()
        return {
            "valido": True,
            "usuario_id": fila["id_usuario"],
            "nombre": nombre_completo,
            "correo": fila["correo"],
            "mensaje": "Token válido para establecer contraseña.",
        }

    def activar_con_token(self, token: str, contrasena: str) -> dict[str, Any]:
        """Activa la cuenta y establece la contraseña invocando sp_activar_cuenta con el hash SHA-256 del token."""
        token_limpio = token.strip()
        # 1. Obtener el id_usuario antes de activar
        val = self.validar_token_activacion(token_limpio)
        if not val["valido"]:
            raise TokenInvalidoError(val["mensaje"] or "Enlace de activación inválido o expirado.")

        usuario_id = val["usuario_id"]
        token_hash = self._hash_token(token_limpio)

        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                try:
                    # sp_activar_cuenta en Supabase
                    cursor.execute(
                        "SELECT sp_activar_cuenta(%s, %s);",
                        (token_hash, contrasena.strip())
                    )
                    conn.commit()
                except psycopg.errors.RaiseException as e:
                    conn.rollback()
                    msg = str(e).split("\n")[0]
                    raise TokenInvalidoError(msg)

        return self.obtener_por_id(usuario_id)

    def guardar(self, datos_usuario: dict[str, Any]) -> dict[str, Any]:
        """Registra un nuevo usuario con sp_registrar_usuario de Supabase."""
        correo = datos_usuario["correo"].strip().lower()
        numero_doc = datos_usuario["numero_doc"].strip()

        if self.obtener_por_correo(correo):
            raise CorreoDuplicadoError(correo)
        if self.obtener_por_documento(numero_doc):
            raise DocumentoDuplicadoError(numero_doc)

        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                id_tipodoc = self._resolver_id_tipodoc(cursor, datos_usuario["tipo_doc"])
                id_rol = self._resolver_id_rol(cursor, datos_usuario.get("rol", "Empleado"))

                clave = datos_usuario.get("contrasena")
                genero_val = str(datos_usuario.get("genero") or "Masculino")
                tel_val = (datos_usuario.get("telefono") or "").strip()
                dir_val = (datos_usuario.get("direccion") or "").strip()
                nombres_val = datos_usuario["nombres"].strip()
                apellidos_val = datos_usuario["apellidos"].strip()

                try:
                    cursor.execute("""
                        SELECT sp_registrar_usuario(
                            %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                        );
                    """, (
                        nombres_val,
                        apellidos_val,
                        id_tipodoc,
                        numero_doc,
                        tel_val,
                        dir_val,
                        correo,
                        clave,
                        genero_val,
                        id_rol,
                    ))
                    nuevo_id = cursor.fetchone()[0]
                    conn.commit()
                except psycopg.errors.RaiseException as e:
                    conn.rollback()
                    msg = str(e).lower()
                    if "correo" in msg:
                        raise CorreoDuplicadoError(correo)
                    elif "documento" in msg or "numerodoc" in msg:
                        raise DocumentoDuplicadoError(numero_doc)
                    raise ValueError(str(e).split("\n")[0])

        if not clave:
            _, enlace_act = self.crear_token_activacion(nuevo_id)
            enviar_correo_activacion(correo, f"{nombres_val} {apellidos_val}".strip(), enlace_act)

        return self.obtener_por_id(nuevo_id)

    def actualizar(self, usuario_id: int, datos: dict[str, Any]) -> dict[str, Any]:
        """Actualiza un usuario mediante sp_actualizar_usuario y sp_cambiar_estado_usuario de Supabase."""
        usuario_actual = self.obtener_por_id(usuario_id)
        if not usuario_actual:
            raise UsuarioNoEncontradoError(usuario_id)

        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                rol_nombre = datos.get("rol") or usuario_actual["rol"]
                id_rol = self._resolver_id_rol(cursor, rol_nombre)

                nombres = datos.get("nombres") or usuario_actual["nombres"]
                apellidos = datos.get("apellidos") or usuario_actual["apellidos"]
                telefono = (datos.get("telefono") or "").strip() if "telefono" in datos and datos.get("telefono") is not None else (usuario_actual["telefono"] or "").strip()
                direccion = (datos.get("direccion") or "").strip() if "direccion" in datos and datos.get("direccion") is not None else (usuario_actual["direccion"] or "").strip()
                genero_raw = datos.get("genero") if "genero" in datos and datos.get("genero") is not None else usuario_actual["genero"]
                genero = str(genero_raw.value if hasattr(genero_raw, "value") else genero_raw)

                if not telefono or not direccion:
                    raise ValueError("Teléfono y dirección son obligatorios.")

                try:
                    cursor.execute("""
                        SELECT sp_actualizar_usuario(%s, %s, %s, %s, %s, %s, %s);
                    """, (
                        usuario_id,
                        nombres.strip(),
                        apellidos.strip(),
                        telefono,
                        direccion,
                        genero,
                        id_rol,
                    ))
                except psycopg.errors.RaiseException as e:
                    conn.rollback()
                    raise ValueError(str(e).split("\n")[0])

                if "correo" in datos and datos["correo"]:
                    correo_nuevo = datos["correo"].strip().lower()
                    if correo_nuevo != usuario_actual["correo"].strip().lower():
                        existente = self.obtener_por_correo(correo_nuevo)
                        if existente and existente["id"] != usuario_id:
                            raise CorreoDuplicadoError(correo_nuevo)
                        cursor.execute("UPDATE tb_usuario SET correo = %s WHERE id_usuario = %s;", (correo_nuevo, usuario_id))

                if "estado" in datos and datos["estado"] is not None:
                    estado_raw = datos["estado"]
                    estado_str = str(estado_raw.value if hasattr(estado_raw, "value") else estado_raw).strip()
                    estado_actual_raw = usuario_actual.get("estado")
                    estado_actual_str = str(
                        estado_actual_raw.value if hasattr(estado_actual_raw, "value") else estado_actual_raw
                    ).strip()
                    if estado_str in ("Activo", "Inactivo", "Pendiente") and estado_str != estado_actual_str:
                        try:
                            cursor.execute("SELECT sp_cambiar_estado_usuario(%s, %s);", (usuario_id, estado_str))
                        except psycopg.errors.RaiseException as e:
                            conn.rollback()
                            raise ValueError(str(e).split("\n")[0])

                conn.commit()

        return self.obtener_por_id(usuario_id)

    def reemplazar_rol(self, usuario_id: int, nuevo_rol: str) -> dict[str, Any]:
        """Asigna un nuevo rol al usuario en PostgreSQL utilizando sp_actualizar_usuario."""
        usuario = self.obtener_por_id(usuario_id)
        if not usuario:
            raise UsuarioNoEncontradoError(usuario_id)

        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                id_rol = self._resolver_id_rol(cursor, nuevo_rol)
                cursor.execute("""
                    SELECT sp_actualizar_usuario(%s, %s, %s, %s, %s, %s, %s);
                """, (
                    usuario_id,
                    usuario["nombres"],
                    usuario["apellidos"],
                    usuario["telefono"] or "3000000000",
                    usuario["direccion"] or "Sin direccion",
                    str(usuario["genero"]),
                    id_rol,
                ))
                conn.commit()

        return self.obtener_por_id(usuario_id)

    def eliminar(self, usuario_id: int) -> bool:
        """Elimina un usuario invocando sp_eliminar_usuario de Supabase."""
        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                try:
                    cursor.execute("SELECT sp_eliminar_usuario(%s);", (usuario_id,))
                    conn.commit()
                    return True
                except psycopg.errors.RaiseException as e:
                    conn.rollback()
                    msg = str(e).split("\n")[0]
                    if "No existe el usuario" in msg:
                        raise UsuarioNoEncontradoError(usuario_id)
                    else:
                        raise UsuarioConDependenciasError(usuario_id)

    def existe_rol(self, rol_nombre: str) -> bool:
        """Verifica dinámicamente si el rol existe y está activo en tb_roles."""
        nombre_limpio = (rol_nombre or "").strip()
        if not nombre_limpio:
            return False
        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    "SELECT 1 FROM tb_roles WHERE LOWER(BTRIM(nombre)) = LOWER(%s) AND estado = true LIMIT 1;",
                    (nombre_limpio,)
                )
                return cursor.fetchone() is not None

    def obtener_auxiliares(self) -> dict[str, Any]:
        """Obtiene roles activos (tb_roles) y tipos de documento (tb_tipodoc) desde PostgreSQL."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute("""
                    SELECT id_rol AS id, nombre, estado
                    FROM tb_roles
                    WHERE estado = true
                    ORDER BY id_rol;
                """)
                roles = cursor.fetchall()

                cursor.execute("""
                    SELECT id_tipodoc AS id, sigla, nombre
                    FROM tb_tipodoc
                    ORDER BY id_tipodoc;
                """)
                filas_doc = cursor.fetchall()
                tipos_doc = []
                for f in filas_doc:
                    enum_val = self._resolver_tipo_doc_enum(f["sigla"], f["nombre"])
                    tipos_doc.append({
                        "id": f["id"],
                        "sigla": f["sigla"],
                        "valor": enum_val.value,
                        "nombre": f["nombre"],
                    })

                return {
                    "roles": roles,
                    "tipos_doc": tipos_doc,
                }


def UsuarioRepository() -> UsuarioPostgresRepository:
    """Fábrica de repositorio conectada a PostgreSQL Supabase."""
    return UsuarioPostgresRepository()
