"""Repositorio PostgreSQL para el módulo de Empleados."""

from __future__ import annotations

import hashlib
import logging
import secrets
import unicodedata
from typing import Any

from psycopg.rows import dict_row  # type: ignore

from app.core.config import settings
from app.core.database import get_connection
from app.core.email import enviar_correo_activacion
from app.modules.empleados.schemas import CARGOS_EMPLEADO

logger = logging.getLogger(__name__)


def _norm(texto: str | None) -> str:
    base = unicodedata.normalize("NFD", str(texto or ""))
    return "".join(c for c in base if unicodedata.category(c) != "Mn").lower().strip()


class EmpleadoRepository:
    """Gestiona empleados y su cuenta asociada en tb_usuario."""

    MINUTOS_ACTIVACION = 2880  # 48 horas

    @staticmethod
    def _hash_token(token: str) -> str:
        return hashlib.sha256(token.encode("utf-8")).hexdigest()

    @staticmethod
    def _resolver_id_tipodoc(cursor, tipo_doc: str) -> int:
        sigla = str(tipo_doc or "").replace(".", "").strip().upper()
        cursor.execute(
            """
            SELECT id_tipodoc
            FROM public.tb_tipodoc
            WHERE UPPER(REPLACE(sigla, '.', '')) = %s
               OR UPPER(nombre) = %s
            LIMIT 1;
            """,
            (sigla, sigla),
        )
        row = cursor.fetchone()
        if not row:
            raise ValueError(f"El tipo de documento '{tipo_doc}' no existe.")
        return int(row["id_tipodoc"])

    @staticmethod
    def _resolver_id_rol(cursor, rol_nombre: str) -> int:
        cursor.execute(
            """
            SELECT id_rol
            FROM public.tb_roles
            WHERE LOWER(BTRIM(nombre)) = LOWER(BTRIM(%s))
              AND estado = TRUE
            LIMIT 1;
            """,
            (rol_nombre,),
        )
        row = cursor.fetchone()
        if not row:
            raise ValueError(f"El rol '{rol_nombre}' no existe o está inactivo.")
        return int(row["id_rol"])

    def obtener_auxiliares(self) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT id_tipodoc, sigla, nombre FROM public.tb_tipodoc ORDER BY id_tipodoc;"
                )
                tipos_doc = [dict(r) for r in cursor.fetchall()]

                cursor.execute(
                    """
                    SELECT id_rol, nombre, descripcion
                    FROM public.tb_roles
                    WHERE estado = TRUE
                      AND LOWER(BTRIM(nombre)) IN ('administrador', 'empleado')
                    ORDER BY id_rol;
                    """
                )
                roles = [dict(r) for r in cursor.fetchall()]

        return {
            "tipos_documento": tipos_doc,
            "roles": roles,
            "cargos": list(CARGOS_EMPLEADO),
        }

    def listar_clientes_con_cuenta(self, search: str | None = None) -> list[dict[str, Any]]:
        """Lista clientes activos que YA tienen cuenta en tb_usuario y aún no son empleados."""
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    SELECT
                        c.id_cliente,
                        c.id_usuario,
                        c.nombres,
                        c.apellidos,
                        COALESCE(td.sigla, 'CC') AS tipo_doc,
                        COALESCE(c.documento, '') AS documento,
                        COALESCE(c.telefono, '') AS telefono,
                        COALESCE(c.direccion, '') AS direccion,
                        u.correo,
                        u.estado AS estado_cuenta
                    FROM public.tb_cliente c
                    JOIN public.tb_usuario u ON u.id_usuario = c.id_usuario
                    LEFT JOIN public.tb_tipodoc td ON td.id_tipodoc = c.id_tipodoc
                    WHERE c.id_usuario IS NOT NULL
                      AND COALESCE(c.es_cliente_general, FALSE) = FALSE
                      AND LOWER(BTRIM(COALESCE(c.estado, ''))) = 'activo'
                      AND LOWER(BTRIM(COALESCE(u.estado, ''))) IN ('activo', 'pendiente')
                      AND NOT EXISTS (
                          SELECT 1
                          FROM public.tb_empleado e
                          WHERE e.id_usuario = c.id_usuario
                      )
                    ORDER BY c.nombres ASC, c.apellidos ASC, c.id_cliente ASC;
                    """
                )
                filas = [
                    {
                        "id_cliente": r["id_cliente"],
                        "id_usuario": r["id_usuario"],
                        "nombres": r["nombres"] or "",
                        "apellidos": r["apellidos"] or "",
                        "nombre_completo": f"{r['nombres'] or ''} {r['apellidos'] or ''}".strip(),
                        "tipo_doc": r["tipo_doc"] or "CC",
                        "documento": r["documento"] or "",
                        "telefono": r["telefono"] or "",
                        "direccion": r["direccion"] or "",
                        "correo": r["correo"] or "",
                        "estado_cuenta": r["estado_cuenta"] or "Activo",
                    }
                    for r in cursor.fetchall()
                ]

        if search and search.strip():
            tokens = [t for t in _norm(search).split() if t]
            filas = [
                f
                for f in filas
                if all(
                    tok
                    in _norm(
                        f"{f['nombre_completo']} {f['correo']} {f['documento']} {f['telefono']}"
                    )
                    for tok in tokens
                )
            ]

        return filas

    def _select_base_sql(self) -> str:
        return """
            SELECT
                e.id_empleado,
                e.id_usuario,
                e.id_tipodoc,
                td.sigla AS tipo_doc,
                td.nombre AS tipo_doc_nombre,
                e.documento,
                e.nombres,
                e.apellidos,
                e.telefono,
                e.direccion,
                e.cargo,
                e.fecha_ingreso,
                e.estado,
                u.correo,
                u.estado AS estado_cuenta,
                u.fecha_registro,
                r.id_rol,
                r.nombre AS rol,
                public.fn_es_ultimo_administrador(u.id_usuario) AS es_ultimo_administrador
            FROM public.tb_empleado e
            JOIN public.tb_usuario u ON u.id_usuario = e.id_usuario
            JOIN public.tb_roles r ON r.id_rol = u.id_rol
            JOIN public.tb_tipodoc td ON td.id_tipodoc = e.id_tipodoc
        """

    @staticmethod
    def _serializar(fila: dict[str, Any]) -> dict[str, Any]:
        return {
            "id_empleado": fila["id_empleado"],
            "id_usuario": fila["id_usuario"],
            "id_tipodoc": fila["id_tipodoc"],
            "tipo_doc": fila["tipo_doc"],
            "tipo_doc_nombre": fila["tipo_doc_nombre"],
            "documento": fila["documento"],
            "nombres": fila["nombres"],
            "apellidos": fila["apellidos"],
            "nombre_completo": f"{fila['nombres']} {fila['apellidos']}".strip(),
            "telefono": fila["telefono"],
            "direccion": fila["direccion"] or "",
            "cargo": fila["cargo"],
            "fecha_ingreso": fila["fecha_ingreso"].isoformat() if fila["fecha_ingreso"] else None,
            "estado": fila["estado"],
            "correo": fila["correo"],
            "estado_cuenta": fila["estado_cuenta"],
            "id_rol": fila["id_rol"],
            "rol": fila["rol"],
            "es_ultimo_administrador": bool(fila["es_ultimo_administrador"]),
        }

    def listar(
        self,
        *,
        search: str | None = None,
        estado: str | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    self._select_base_sql() + " ORDER BY e.id_empleado DESC;"
                )
                filas = [self._serializar(dict(r)) for r in cursor.fetchall()]

        if estado and estado.strip().lower() in ("activo", "inactivo"):
            est_norm = estado.strip().lower()
            filas = [f for f in filas if f["estado"].lower() == est_norm]

        if search and search.strip():
            tokens = [t for t in _norm(search).split() if t]
            filtrados = []
            for f in filas:
                haystack = _norm(
                    " ".join(
                        [
                            str(f["id_empleado"]),
                            f["nombre_completo"],
                            f["correo"],
                            f["documento"],
                            f["tipo_doc"],
                            f["telefono"],
                            f["cargo"],
                            f["rol"],
                            f["estado"],
                            f["estado_cuenta"],
                        ]
                    )
                )
                if all(tok in haystack for tok in tokens):
                    filtrados.append(f)
            filas = filtrados

        total = len(filas)
        offset = (page - 1) * page_size
        return {
            "items": filas[offset : offset + page_size],
            "total": total,
            "page": page,
            "page_size": page_size,
        }

    def obtener_por_id(self, id_empleado: int) -> dict[str, Any] | None:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    self._select_base_sql() + " WHERE e.id_empleado = %s;",
                    (id_empleado,),
                )
                fila = cursor.fetchone()
        return self._serializar(dict(fila)) if fila else None

    def crear(self, datos: dict[str, Any]) -> dict[str, Any]:
        id_cliente_origen = datos.get("id_cliente_origen")

        if id_cliente_origen is not None:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    id_tipodoc = self._resolver_id_tipodoc(cursor, datos["tipo_doc"])
                    id_rol = self._resolver_id_rol(cursor, datos["rol"])

                    cursor.execute(
                        """
                        SELECT *
                        FROM public.sp_crear_empleado_desde_cliente(
                            %s, %s, %s, %s, %s, %s, %s, %s, %s
                        );
                        """,
                        (
                            int(id_cliente_origen),
                            datos["nombres"],
                            datos["apellidos"],
                            id_tipodoc,
                            datos["documento"],
                            datos["telefono"],
                            datos.get("direccion"),
                            datos["cargo"],
                            id_rol,
                        ),
                    )
                    creado = cursor.fetchone()
                    id_empleado = int(creado["id_empleado"])

            empleado = self.obtener_por_id(id_empleado)
            return {
                **empleado,
                "correo_activacion_enviado": False,
                "vinculado_desde_cliente": True,
            }

        token = secrets.token_urlsafe(32)
        token_hash = self._hash_token(token)

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_tipodoc = self._resolver_id_tipodoc(cursor, datos["tipo_doc"])
                id_rol = self._resolver_id_rol(cursor, datos["rol"])

                cursor.execute(
                    """
                    SELECT *
                    FROM public.sp_crear_empleado(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                    );
                    """,
                    (
                        datos["nombres"],
                        datos["apellidos"],
                        id_tipodoc,
                        datos["documento"],
                        datos["telefono"],
                        datos.get("direccion"),
                        datos["cargo"],
                        str(datos["correo"]),
                        id_rol,
                        token_hash,
                        self.MINUTOS_ACTIVACION,
                    ),
                )
                creado = cursor.fetchone()
                id_empleado = int(creado["id_empleado"])

        empleado = self.obtener_por_id(id_empleado)

        frontend_url = (settings.FRONTEND_URL or "http://localhost:5173").strip().rstrip("/")
        enlace = f"{frontend_url}/activar-cuenta?token={token}"
        correo_enviado = False
        try:
            correo_enviado = enviar_correo_activacion(
                destinatario=empleado["correo"],
                nombre_usuario=empleado["nombre_completo"],
                enlace_activacion=enlace,
            )
        except Exception:
            logger.exception("No se pudo enviar el correo de activación del empleado.")

        return {
            **empleado,
            "correo_activacion_enviado": correo_enviado,
            "vinculado_desde_cliente": False,
        }

    def reenviar_activacion(self, id_empleado: int) -> dict[str, Any]:
        empleado = self.obtener_por_id(id_empleado)
        if not empleado:
            raise LookupError("No se encontró el empleado.")
        if empleado["estado"] != "Activo" or empleado["estado_cuenta"] != "Pendiente":
            raise ValueError(
                "Solo se puede reenviar la activación a empleados activos con cuenta pendiente."
            )

        token = secrets.token_urlsafe(32)
        token_hash = self._hash_token(token)

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    SELECT *
                    FROM public.sp_crear_token_usuario(%s, 'Activacion', %s, %s);
                    """,
                    (empleado["correo"], token_hash, self.MINUTOS_ACTIVACION),
                )
                res = cursor.fetchone()
                if res is None:
                    raise ValueError("No fue posible generar el enlace de activación.")

        frontend_url = (settings.FRONTEND_URL or "http://localhost:5173").strip().rstrip("/")
        enlace = f"{frontend_url}/activar-cuenta?token={token}"
        correo_enviado = False
        try:
            correo_enviado = enviar_correo_activacion(
                destinatario=empleado["correo"],
                nombre_usuario=empleado["nombre_completo"],
                enlace_activacion=enlace,
            )
        except Exception:
            logger.exception("No se pudo reenviar el correo de activación.")

        return {
            "mensaje": "Se generó y reenvió el enlace de activación.",
            "correo_activacion_enviado": correo_enviado,
        }

    def actualizar(self, id_empleado: int, datos: dict[str, Any]) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_tipodoc = self._resolver_id_tipodoc(cursor, datos["tipo_doc"])
                id_rol = self._resolver_id_rol(cursor, datos["rol"])

                cursor.execute(
                    """
                    SELECT public.sp_actualizar_empleado(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                    ) AS actualizado;
                    """,
                    (
                        id_empleado,
                        datos["nombres"],
                        datos["apellidos"],
                        id_tipodoc,
                        datos["documento"],
                        datos["telefono"],
                        datos.get("direccion"),
                        datos["cargo"],
                        str(datos["correo"]),
                        id_rol,
                    ),
                )

        empleado = self.obtener_por_id(id_empleado)
        if not empleado:
            raise LookupError("No se encontró el empleado.")
        return empleado

    def cambiar_estado(self, id_empleado: int, estado: str) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT public.sp_cambiar_estado_empleado(%s, %s) AS ok;",
                    (id_empleado, estado),
                )

        empleado = self.obtener_por_id(id_empleado)
        if not empleado:
            raise LookupError("No se encontró el empleado.")
        return empleado
