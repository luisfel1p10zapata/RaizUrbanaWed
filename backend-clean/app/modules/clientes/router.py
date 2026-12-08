"""Router HTTP para el módulo de Clientes."""

from __future__ import annotations

import logging
from typing import Any

import psycopg  # type: ignore
from fastapi import APIRouter, Depends, HTTPException, Query, status  # type: ignore

from app.modules.accesos.presentation.dependencies import exigir_permiso
from app.modules.clientes.repository import ClienteRepository
from app.modules.clientes.schemas import (
    CambiarEstadoClienteRequest,
    ClienteCreate,
    ClienteUpdate,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/clientes", tags=["Clientes"])
permiso_clientes = exigir_permiso("Clientes")


def _manejar_error(error: Exception) -> None:
    if isinstance(error, LookupError):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error

    if isinstance(error, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error

    if isinstance(error, psycopg.Error):
        codigo = error.sqlstate
        mensaje = (
            getattr(getattr(error, "diag", None), "message_primary", None)
            or str(error).split("\n")[0].replace("ERROR:", "").strip()
        )
        if codigo == "P0002":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=mensaje) from error
        if codigo == "23505":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=mensaje) from error
        if codigo in ("22023", "23503", "23514"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=mensaje) from error

    logger.exception("Error inesperado en módulo Clientes.")
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Ocurrió un error al procesar la solicitud de clientes.",
    ) from error


@router.get("/auxiliares")
def obtener_auxiliares_clientes(
    _usuario: dict[str, Any] = Depends(permiso_clientes),
):
    try:
        return ClienteRepository().obtener_auxiliares()
    except Exception as err:
        _manejar_error(err)


@router.get("")
def listar_clientes(
    search: str | None = Query(default=None),
    estado: str | None = Query(default=None),
    origen: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100, alias="pageSize"),
    _usuario: dict[str, Any] = Depends(permiso_clientes),
):
    try:
        return ClienteRepository().listar(
            search=search,
            estado=estado,
            origen=origen,
            page=page,
            page_size=page_size,
        )
    except Exception as err:
        _manejar_error(err)


@router.get("/{id_cliente}")
def obtener_cliente(
    id_cliente: int,
    _usuario: dict[str, Any] = Depends(permiso_clientes),
):
    try:
        cli = ClienteRepository().obtener_por_id(id_cliente)
        if not cli:
            raise LookupError("No se encontró el cliente.")
        return cli
    except HTTPException:
        raise
    except Exception as err:
        _manejar_error(err)


@router.post("", status_code=status.HTTP_201_CREATED)
def crear_cliente(
    datos: ClienteCreate,
    _usuario: dict[str, Any] = Depends(permiso_clientes),
):
    try:
        return ClienteRepository().crear(datos.model_dump())
    except Exception as err:
        _manejar_error(err)


@router.put("/{id_cliente}")
def actualizar_cliente(
    id_cliente: int,
    datos: ClienteUpdate,
    _usuario: dict[str, Any] = Depends(permiso_clientes),
):
    try:
        return ClienteRepository().actualizar(id_cliente, datos.model_dump())
    except Exception as err:
        _manejar_error(err)


@router.patch("/{id_cliente}/estado")
def cambiar_estado_cliente(
    id_cliente: int,
    datos: CambiarEstadoClienteRequest,
    _usuario: dict[str, Any] = Depends(permiso_clientes),
):
    try:
        return ClienteRepository().cambiar_estado(id_cliente, datos.estado)
    except Exception as err:
        _manejar_error(err)
