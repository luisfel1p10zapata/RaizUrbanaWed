"""Rutas HTTP para categorías de insumos."""

import logging
from typing import Any

import psycopg  # type: ignore
from fastapi import (  # type: ignore
    APIRouter,
    Depends,
    HTTPException,
    Path,
    Response,
    status,
)

from app.modules.categoria_insumos.application.service import (
    CategoriaInsumoNoEncontradaError,
    CategoriaInsumoRelacionadaError,
    CategoriaInsumoService,
)
from app.modules.categoria_insumos.domain.schemas import (
    CategoriaInsumoDatos,
    CategoriaInsumoEstado,
    CategoriaInsumoRespuesta,
)
from app.modules.insumos.presentation.controller import (
    verificar_gestion_insumos,
)


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/categorias-insumos",
    tags=["Categorías de insumos"],
)


def manejar_error_categoria(error: Exception) -> None:
    """Convierte errores del módulo en respuestas HTTP."""

    if isinstance(
        error,
        CategoriaInsumoNoEncontradaError,
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="La categoría de insumos no existe.",
        ) from error

    if isinstance(
        error,
        CategoriaInsumoRelacionadaError,
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error

    if isinstance(error, psycopg.Error):
        if error.sqlstate == "23505":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "Ya existe una categoría de insumos "
                    "con ese nombre."
                ),
            ) from error

        if error.sqlstate == "23503":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    "No se puede eliminar la categoría porque "
                    "tiene insumos relacionados. "
                    "Puedes inactivarla."
                ),
            ) from error

        if error.sqlstate in ("22001", "23502", "23514"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Los datos de la categoría no son válidos."
                ),
            ) from error

    logger.exception(
        "Error al procesar una categoría de insumos."
    )

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail=(
            "No fue posible completar la operación "
            "de categorías de insumos."
        ),
    ) from error


@router.get(
    "",
    response_model=list[CategoriaInsumoRespuesta],
)
def listar_categorias(
    usuario: dict[str, Any] = Depends(
        verificar_gestion_insumos
    ),
):
    """Lista las categorías de insumos."""

    try:
        return CategoriaInsumoService().listar()

    except Exception as error:
        manejar_error_categoria(error)


@router.get(
    "/{categoria_id}",
    response_model=CategoriaInsumoRespuesta,
)
def obtener_categoria(
    categoria_id: int = Path(..., gt=0),
    usuario: dict[str, Any] = Depends(
        verificar_gestion_insumos
    ),
):
    """Consulta una categoría de insumos por su ID."""

    try:
        return CategoriaInsumoService().obtener_por_id(
            categoria_id
        )

    except Exception as error:
        manejar_error_categoria(error)


@router.post(
    "",
    response_model=CategoriaInsumoRespuesta,
    status_code=status.HTTP_201_CREATED,
)
def registrar_categoria(
    datos: CategoriaInsumoDatos,
    usuario: dict[str, Any] = Depends(
        verificar_gestion_insumos
    ),
):
    """Registra una nueva categoría de insumos."""

    try:
        return CategoriaInsumoService().registrar(
            datos
        )

    except Exception as error:
        manejar_error_categoria(error)


@router.put(
    "/{categoria_id}",
    response_model=CategoriaInsumoRespuesta,
)
def actualizar_categoria(
    datos: CategoriaInsumoDatos,
    categoria_id: int = Path(..., gt=0),
    usuario: dict[str, Any] = Depends(
        verificar_gestion_insumos
    ),
):
    """Edita el nombre de una categoría de insumos."""

    try:
        return CategoriaInsumoService().actualizar(
            categoria_id=categoria_id,
            datos=datos,
        )

    except Exception as error:
        manejar_error_categoria(error)


@router.patch(
    "/{categoria_id}/estado",
    response_model=CategoriaInsumoRespuesta,
)
def cambiar_estado_categoria(
    datos: CategoriaInsumoEstado,
    categoria_id: int = Path(..., gt=0),
    usuario: dict[str, Any] = Depends(
        verificar_gestion_insumos
    ),
):
    """Activa o inactiva una categoría."""

    try:
        return CategoriaInsumoService().cambiar_estado(
            categoria_id=categoria_id,
            datos=datos,
        )

    except Exception as error:
        manejar_error_categoria(error)


@router.delete(
    "/{categoria_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def eliminar_categoria(
    categoria_id: int = Path(..., gt=0),
    usuario: dict[str, Any] = Depends(
        verificar_gestion_insumos
    ),
):
    """Elimina una categoría sin insumos relacionados."""

    try:
        CategoriaInsumoService().eliminar(
            categoria_id
        )

        return Response(
            status_code=status.HTTP_204_NO_CONTENT
        )

    except Exception as error:
        manejar_error_categoria(error)