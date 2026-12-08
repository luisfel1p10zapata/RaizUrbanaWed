"""Repositorio PostgreSQL para el módulo de Clientes."""

from __future__ import annotations

import unicodedata
from typing import Any

from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection


def _norm(texto: str | None) -> str:
    base = unicodedata.normalize("NFD", str(texto or ""))
    return "".join(c for c in base if unicodedata.category(c) != "Mn").lower().strip()


class ClienteRepository:
    """Gestiona los clientes de tienda física y tienda online."""

    @staticmethod
    def _resolver_id_tipodoc(cursor, tipo_doc: str | None) -> int | None:
        if not tipo_doc:
            return None
        sigla = str(tipo_doc).replace(".", "").strip().upper()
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

    def obtener_auxiliares(self) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT id_tipodoc, sigla, nombre FROM public.tb_tipodoc ORDER BY id_tipodoc;"
                )
                tipos_doc = [dict(r) for r in cursor.fetchall()]

        return {
            "tipos_documento": tipos_doc,
            "generos": ["Masculino", "Femenino", "Otro"],
            "origenes": ["Tienda física", "Tienda online"],
        }

    def _select_base_sql(self) -> str:
        return """
            SELECT
                c.id_cliente,
                c.id_usuario,
                c.id_tipodoc,
                td.sigla AS tipo_doc,
                td.nombre AS tipo_doc_nombre,
                c.documento,
                c.nombres,
                c.apellidos,
                c.telefono,
                c.correo_contacto,
                c.direccion,
                c.genero,
                c.origen,
                c.es_cliente_general,
                c.fecha_registro,
                c.estado,
                u.correo AS correo_cuenta,
                u.estado AS estado_cuenta
            FROM public.tb_cliente c
            LEFT JOIN public.tb_usuario u ON u.id_usuario = c.id_usuario
            LEFT JOIN public.tb_tipodoc td ON td.id_tipodoc = c.id_tipodoc
        """

    @staticmethod
    def _serializar(fila: dict[str, Any]) -> dict[str, Any]:
        return {
            "id_cliente": fila["id_cliente"],
            "id_usuario": fila["id_usuario"],
            "tiene_cuenta": fila["id_usuario"] is not None,
            "id_tipodoc": fila["id_tipodoc"],
            "tipo_doc": fila["tipo_doc"] or "",
            "tipo_doc_nombre": fila["tipo_doc_nombre"] or "",
            "documento": fila["documento"] or "",
            "nombres": fila["nombres"],
            "apellidos": fila["apellidos"] or "",
            "nombre_completo": f"{fila['nombres']} {fila['apellidos'] or ''}".strip(),
            "telefono": fila["telefono"] or "",
            "correo_contacto": fila["correo_contacto"] or "",
            "correo_cuenta": fila["correo_cuenta"] or "",
            "estado_cuenta": fila["estado_cuenta"] or "",
            "direccion": fila["direccion"] or "",
            "genero": fila["genero"] or "",
            "origen": fila["origen"],
            "es_cliente_general": bool(fila["es_cliente_general"]),
            "fecha_registro": fila["fecha_registro"].isoformat() if fila["fecha_registro"] else None,
            "estado": fila["estado"],
        }

    def listar(
        self,
        *,
        search: str | None = None,
        estado: str | None = None,
        origen: str | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    self._select_base_sql()
                    + " ORDER BY c.es_cliente_general DESC, c.id_cliente DESC;"
                )
                filas = [self._serializar(dict(r)) for r in cursor.fetchall()]

        if estado and estado.strip().lower() in ("activo", "inactivo"):
            est_norm = estado.strip().lower()
            filas = [f for f in filas if f["estado"].lower() == est_norm]

        if origen and _norm(origen) in ("tienda fisica", "tienda online"):
            ori_norm = _norm(origen)
            filas = [f for f in filas if _norm(f["origen"]) == ori_norm]

        if search and search.strip():
            tokens = [t for t in _norm(search).split() if t]
            filtrados = []
            for f in filas:
                haystack = _norm(
                    " ".join(
                        [
                            str(f["id_cliente"]),
                            f["nombre_completo"],
                            f["documento"],
                            f["tipo_doc"],
                            f["telefono"],
                            f["correo_contacto"],
                            f["direccion"],
                            f["origen"],
                            f["estado"],
                            "con cuenta online" if f["tiene_cuenta"] else "sin cuenta",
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

    def obtener_por_id(self, id_cliente: int) -> dict[str, Any] | None:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    self._select_base_sql() + " WHERE c.id_cliente = %s;",
                    (id_cliente,),
                )
                fila = cursor.fetchone()
        return self._serializar(dict(fila)) if fila else None

    def crear(self, datos: dict[str, Any]) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_tipodoc = self._resolver_id_tipodoc(cursor, datos.get("tipo_doc"))
                cursor.execute(
                    """
                    SELECT public.sp_crear_cliente(
                        %s, %s, %s, %s, %s, %s, %s, %s
                    ) AS id_cliente;
                    """,
                    (
                        datos["nombres"],
                        datos.get("apellidos") or "",
                        id_tipodoc,
                        datos.get("documento"),
                        datos.get("telefono"),
                        str(datos["correo_contacto"]) if datos.get("correo_contacto") else None,
                        datos.get("direccion"),
                        datos.get("genero"),
                    ),
                )
                id_cliente = int(cursor.fetchone()["id_cliente"])

        return self.obtener_por_id(id_cliente)

    def actualizar(self, id_cliente: int, datos: dict[str, Any]) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_tipodoc = self._resolver_id_tipodoc(cursor, datos.get("tipo_doc"))
                cursor.execute(
                    """
                    SELECT public.sp_actualizar_cliente(
                        %s, %s, %s, %s, %s, %s, %s, %s, %s
                    ) AS ok;
                    """,
                    (
                        id_cliente,
                        datos["nombres"],
                        datos.get("apellidos") or "",
                        id_tipodoc,
                        datos.get("documento"),
                        datos.get("telefono"),
                        str(datos["correo_contacto"]) if datos.get("correo_contacto") else None,
                        datos.get("direccion"),
                        datos.get("genero"),
                    ),
                )

        cliente = self.obtener_por_id(id_cliente)
        if not cliente:
            raise LookupError("No se encontró el cliente.")
        return cliente

    def cambiar_estado(self, id_cliente: int, estado: str) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT public.sp_cambiar_estado_cliente(%s, %s) AS ok;",
                    (id_cliente, estado),
                )

        cliente = self.obtener_por_id(id_cliente)
        if not cliente:
            raise LookupError("No se encontró el cliente.")
        return cliente
