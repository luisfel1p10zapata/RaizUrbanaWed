"""Consultas de base de datos para categorías de insumos."""

from typing import Any

from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection


class CategoriaInsumoRepository:
    """Gestiona las categorías de insumos en PostgreSQL."""

    def listar(self) -> list[dict[str, Any]]:
        """Lista todas las categorías de insumos."""

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    SELECT
                        c.id_categoria_insumo,
                        c.nombre,
                        c.estado,
                        (
                            SELECT COUNT(*)
                            FROM public.tb_insumos AS i
                            WHERE i.id_categoria_insumo
                                = c.id_categoria_insumo
                        )::int AS cantidad_insumos
                    FROM public.tb_categoria_insumos AS c
                    ORDER BY
                        LOWER(c.nombre),
                        c.id_categoria_insumo
                    """
                )

                return cursor.fetchall()

    def obtener_por_id(
        self,
        categoria_id: int,
    ) -> dict[str, Any] | None:
        """Consulta una categoría por su identificador."""

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    SELECT
                        c.id_categoria_insumo,
                        c.nombre,
                        c.estado,
                        (
                            SELECT COUNT(*)
                            FROM public.tb_insumos AS i
                            WHERE i.id_categoria_insumo
                                = c.id_categoria_insumo
                        )::int AS cantidad_insumos
                    FROM public.tb_categoria_insumos AS c
                    WHERE c.id_categoria_insumo = %s
                    """,
                    (categoria_id,),
                )

                return cursor.fetchone()

    def contar_insumos(
        self,
        categoria_id: int,
    ) -> int:
        """Cuenta los insumos que usan la categoría."""

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    SELECT COUNT(*)::int AS total
                    FROM public.tb_insumos
                    WHERE id_categoria_insumo = %s
                    """,
                    (categoria_id,),
                )

                return cursor.fetchone()["total"]

    def registrar(
        self,
        nombre: str,
    ) -> dict[str, Any]:
        """Registra una nueva categoría activa."""

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    INSERT INTO public.tb_categoria_insumos (
                        nombre,
                        estado
                    )
                    VALUES (
                        %s,
                        'Activo'
                    )
                    RETURNING
                        id_categoria_insumo,
                        nombre,
                        estado
                    """,
                    (nombre,),
                )

                categoria = cursor.fetchone()

                if categoria is None:
                    raise RuntimeError(
                        "La base de datos no devolvió "
                        "la categoría registrada."
                    )

                return categoria

    def actualizar(
        self,
        categoria_id: int,
        nombre: str,
    ) -> dict[str, Any] | None:
        """Actualiza el nombre de una categoría."""

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    UPDATE public.tb_categoria_insumos
                    SET nombre = %s
                    WHERE id_categoria_insumo = %s
                    RETURNING
                        id_categoria_insumo,
                        nombre,
                        estado
                    """,
                    (
                        nombre,
                        categoria_id,
                    ),
                )

                return cursor.fetchone()

    def cambiar_estado(
        self,
        categoria_id: int,
        estado: str,
    ) -> dict[str, Any] | None:
        """Activa o inactiva una categoría."""

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    UPDATE public.tb_categoria_insumos
                    SET estado = %s
                    WHERE id_categoria_insumo = %s
                    RETURNING
                        id_categoria_insumo,
                        nombre,
                        estado
                    """,
                    (
                        estado,
                        categoria_id,
                    ),
                )

                return cursor.fetchone()

    def eliminar(
        self,
        categoria_id: int,
    ) -> bool:
        """Elimina una categoría y devuelve si existía.

        Si tiene insumos relacionados, PostgreSQL impedirá
        la eliminación mediante la llave foránea.
        """

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    DELETE FROM public.tb_categoria_insumos
                    WHERE id_categoria_insumo = %s
                    RETURNING id_categoria_insumo
                    """,
                    (categoria_id,),
                )

                return cursor.fetchone() is not None