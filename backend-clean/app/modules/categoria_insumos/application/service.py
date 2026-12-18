"""Lógica de negocio para categorías de insumos."""

from app.modules.categoria_insumos.domain.schemas import (
    CategoriaInsumoDatos,
    CategoriaInsumoEstado,
    CategoriaInsumoRespuesta,
)
from app.modules.categoria_insumos.infrastructure.repository import (
    CategoriaInsumoRepository,
)


class CategoriaInsumoNoEncontradaError(Exception):
    """Se produce cuando la categoría solicitada no existe."""

    def __init__(self, categoria_id: int):
        self.categoria_id = categoria_id

        super().__init__(
            "La categoría de insumos no existe."
        )


class CategoriaInsumoRelacionadaError(Exception):
    """Se produce al eliminar una categoría que tiene insumos."""

    def __init__(self, cantidad: int):
        self.cantidad = cantidad

        super().__init__(
            "No se puede eliminar la categoría porque tiene "
            f"{cantidad} insumo(s) relacionado(s). "
            "Puedes inactivarla."
        )


class CategoriaInsumoService:
    """Coordina las operaciones de categorías de insumos."""

    def __init__(self, repositorio=None):
        self.repositorio = (
            repositorio
            if repositorio is not None
            else CategoriaInsumoRepository()
        )

    def listar(self) -> list[CategoriaInsumoRespuesta]:
        """Devuelve todas las categorías de insumos."""

        registros = self.repositorio.listar()

        return [
            CategoriaInsumoRespuesta.model_validate(registro)
            for registro in registros
        ]

    def obtener_por_id(
        self,
        categoria_id: int,
    ) -> CategoriaInsumoRespuesta:
        """Consulta una categoría por su identificador."""

        registro = self.repositorio.obtener_por_id(
            categoria_id
        )

        if registro is None:
            raise CategoriaInsumoNoEncontradaError(
                categoria_id
            )

        return CategoriaInsumoRespuesta.model_validate(
            registro
        )

    def registrar(
        self,
        datos: CategoriaInsumoDatos,
    ) -> CategoriaInsumoRespuesta:
        """Registra una categoría de insumos."""

        registro = self.repositorio.registrar(
            nombre=datos.nombre
        )

        return CategoriaInsumoRespuesta.model_validate(
            registro
        )

    def actualizar(
        self,
        categoria_id: int,
        datos: CategoriaInsumoDatos,
    ) -> CategoriaInsumoRespuesta:
        """Actualiza el nombre de una categoría."""

        registro = self.repositorio.actualizar(
            categoria_id=categoria_id,
            nombre=datos.nombre,
        )

        if registro is None:
            raise CategoriaInsumoNoEncontradaError(
                categoria_id
            )

        # Se vuelve a consultar para incluir la cantidad de insumos.
        return self.obtener_por_id(categoria_id)

    def cambiar_estado(
        self,
        categoria_id: int,
        datos: CategoriaInsumoEstado,
    ) -> CategoriaInsumoRespuesta:
        """Cambia el estado de una categoría."""

        registro = self.repositorio.cambiar_estado(
            categoria_id=categoria_id,
            estado=datos.estado,
        )

        if registro is None:
            raise CategoriaInsumoNoEncontradaError(
                categoria_id
            )

        # Se vuelve a consultar para incluir la cantidad de insumos.
        return self.obtener_por_id(categoria_id)

    def eliminar(
        self,
        categoria_id: int,
    ) -> None:
        """Elimina una categoría que no tenga insumos asociados.

        Se comprueba antes de borrar para dar un mensaje claro; la
        llave foránea de PostgreSQL sigue protegiendo el caso en que
        otro usuario asocie un insumo al mismo tiempo.
        """

        cantidad = self.repositorio.contar_insumos(
            categoria_id
        )

        if cantidad > 0:
            raise CategoriaInsumoRelacionadaError(cantidad)

        eliminada = self.repositorio.eliminar(
            categoria_id
        )

        if not eliminada:
            raise CategoriaInsumoNoEncontradaError(
                categoria_id
            )