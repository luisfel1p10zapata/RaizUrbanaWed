"""Acceso a PostgreSQL para el módulo de Insumos."""

import logging
from typing import Any

import psycopg # pyright: ignore[reportMissingImports]
from psycopg.rows import dict_row # type: ignore

from app.core.database import get_connection
from app.modules.insumos.domain.exceptions import (
    InsumoBaseDatosError,
    InsumoDuplicadoError,
    InsumoInvalidoError,
    InsumoNoEncontradoError,
    InsumoRelacionadoError,
)


logger = logging.getLogger(__name__)


# Agrega a cada insumo los nombres de su categoría de insumo, material
# y tamaño. LEFT JOIN: los insumos antiguos sin categoría de insumo
# (id_categoria_insumo NULL) se siguen listando.
CONSULTA_INSUMOS_CON_NOMBRES = """
    SELECT
        i.*,
        ci.nombre AS nombre_categoria_insumo,
        ci.estado AS estado_categoria_insumo,
        m.nombre AS nombre_material,
        t.nombre AS nombre_tamano
    FROM {origen} AS i
    LEFT JOIN public.tb_categoria_insumos AS ci
        ON ci.id_categoria_insumo = i.id_categoria_insumo
    LEFT JOIN public.tb_materiales AS m
        ON m.id_material = i.id_material
    LEFT JOIN public.tb_tamanos_ins AS t
        ON t.id_tamano = i.id_tamano
"""


class InsumoRepository:
    """Ejecuta las funciones de Insumos en PostgreSQL."""

    @staticmethod
    def _manejar_error(
        error: psycopg.Error,
        insumo_id: int | None = None,
    ) -> None:
        """Convierte errores conocidos de PostgreSQL."""

        codigo = error.sqlstate
        mensaje = error.diag.message_primary or ""

        if codigo == "P0002" and insumo_id is not None:
            raise InsumoNoEncontradoError(insumo_id) from error

        if codigo == "23505":
            raise InsumoDuplicadoError(
                mensaje or "Ya existe un registro con esos datos."
            ) from error

        if codigo == "23503":
            raise InsumoRelacionadoError(
                mensaje
                or (
                    "El registro tiene datos relacionados "
                    "o la referencia seleccionada no existe."
                )
            ) from error

        if codigo in ("22023", "23514", "23502"):
            raise InsumoInvalidoError(
                mensaje or "Los datos enviados no son válidos."
            ) from error

        logger.exception(
            "Error de PostgreSQL en el módulo de Insumos."
        )

        raise InsumoBaseDatosError(
            "No fue posible procesar la solicitud de insumos."
        ) from error
        
        
    def listar(self) -> list[dict[str, Any]]:
        """Lista los insumos registrados en Supabase."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        CONSULTA_INSUMOS_CON_NOMBRES.format(
                            origen="public.sp_insumos_listar()"
                        )
                        + " ORDER BY i.id_insumo DESC"
                    )
                    return cursor.fetchall()

        except psycopg.Error as error:
            self._manejar_error(error)

    @staticmethod
    def _consultar_con_nombres(
        cursor,
        insumo_id: int,
    ) -> dict[str, Any] | None:
        """Consulta un insumo con sus nombres relacionados."""

        cursor.execute(
            CONSULTA_INSUMOS_CON_NOMBRES.format(
                origen="public.sp_insumos_obtener_por_id(%s)"
            ),
            (insumo_id,),
        )
        return cursor.fetchone()

    def obtener_por_id(
        self,
        insumo_id: int,
    ) -> dict[str, Any] | None:
        """Consulta un insumo por su ID."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    return self._consultar_con_nombres(
                        cursor,
                        insumo_id,
                    )

        except psycopg.Error as error:
            self._manejar_error(error, insumo_id)

    def guardar(
        self,
        datos: dict[str, Any],
        id_empleado: int | None = None,
    ) -> dict[str, Any]:
        """Registra un insumo con su categoría de insumo."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    # La función SQL llena el campo antiguo id_categoria
                    # con «Accesorios» y guarda id_categoria_insumo.
                    cursor.execute(
                        """
                        SELECT public.sp_insumos_registrar_con_categoria(
                            %s, %s, %s, %s, %s,
                            %s, %s, %s, %s, %s
                        ) AS id_insumo
                        """,
                        (
                            datos["nombre"],
                            datos["id_categoria_insumo"],
                            datos["id_tamano"],
                            datos["id_material"],
                            datos["precio_unitario"],
                            datos["stock"],
                            datos["stock_minimo"],
                            datos.get("stock_maximo"),
                            datos.get("foto_insumo"),
                            id_empleado,
                        ),
                    )

                    resultado = cursor.fetchone()

                    creado = self._consultar_con_nombres(
                        cursor,
                        resultado["id_insumo"],
                    )

                conn.commit()
                return creado

        except psycopg.Error as error:
            self._manejar_error(error)

    def actualizar(
        self,
        insumo_id: int,
        datos: dict[str, Any],
    ) -> dict[str, Any]:
        """Actualiza solo el stock mínimo y la imagen.

        Usa sp_insumos_actualizar_restringido, que no recibe ni toca
        nombre, categorías, material, tamaño, costo, stock ni stock
        máximo. Así no se sobrescriben datos con valores antiguos.
        """

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        """
                        SELECT id_insumo
                        FROM public.sp_insumos_actualizar_restringido(
                            %s, %s, %s
                        )
                        """,
                        (
                            insumo_id,
                            datos["stock_minimo"],
                            datos.get("foto_insumo"),
                        ),
                    )

                    actualizado = self._consultar_con_nombres(
                        cursor,
                        insumo_id,
                    )

                conn.commit()
                return actualizado

        except psycopg.Error as error:
            self._manejar_error(error, insumo_id)

    def asignar_categoria_insumo(
        self,
        insumo_id: int,
        id_categoria_insumo: int,
    ) -> dict[str, Any]:
        """Asigna categoría de insumo a un registro que no la tiene."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        """
                        SELECT id_insumo
                        FROM public.sp_insumos_asignar_categoria_insumo(
                            %s, %s
                        )
                        """,
                        (insumo_id, id_categoria_insumo),
                    )

                    actualizado = self._consultar_con_nombres(
                        cursor,
                        insumo_id,
                    )

                conn.commit()
                return actualizado

        except psycopg.Error as error:
            self._manejar_error(error, insumo_id)

    def cambiar_estado(
        self,
        insumo_id: int,
        estado: str,
    ) -> dict[str, Any]:
        """Cambia el estado a Activo o Inactivo."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        """
                        SELECT id_insumo
                        FROM public.sp_insumos_cambiar_estado(%s, %s)
                        """,
                        (insumo_id, estado),
                    )

                    actualizado = self._consultar_con_nombres(
                        cursor,
                        insumo_id,
                    )

                conn.commit()
                return actualizado

        except psycopg.Error as error:
            self._manejar_error(error, insumo_id)

    def eliminar(
        self,
        insumo_id: int,
    ) -> None:
        """Elimina un insumo si la base de datos lo permite."""

        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT public.sp_insumos_eliminar(%s)
                        """,
                        (insumo_id,),
                    )

                conn.commit()

        except psycopg.Error as error:
            self._manejar_error(error, insumo_id)

    def listar_materiales(self) -> list[dict[str, Any]]:
        """Lista los materiales activos."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        """
                        SELECT *
                        FROM public.sp_insumos_listar_materiales()
                        """
                    )
                    return cursor.fetchall()

        except psycopg.Error as error:
            self._manejar_error(error)

    def registrar_material(
        self,
        nombre: str,
    ) -> dict[str, Any]:
        """Crea un material y devuelve sus datos."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        """
                        SELECT *
                        FROM public.sp_insumos_registrar_material(%s)
                        """,
                        (nombre,),
                    )

                    creado = cursor.fetchone()

                conn.commit()
                return creado

        except psycopg.Error as error:
            self._manejar_error(error)

    def listar_tamanos(self) -> list[dict[str, Any]]:
        """Lista los tamaños activos."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        """
                        SELECT *
                        FROM public.sp_insumos_listar_tamanos()
                        """
                    )
                    return cursor.fetchall()

        except psycopg.Error as error:
            self._manejar_error(error)

    def registrar_tamano(
        self,
        nombre: str,
    ) -> dict[str, Any]:
        """Crea un tamaño y devuelve sus datos."""

        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cursor:
                    cursor.execute(
                        """
                        SELECT *
                        FROM public.sp_insumos_registrar_tamano(%s)
                        """,
                        (nombre,),
                    )

                    creado = cursor.fetchone()

                conn.commit()
                return creado

        except psycopg.Error as error:
            self._manejar_error(error)
            
            