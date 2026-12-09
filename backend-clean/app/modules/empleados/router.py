"""Router HTTP para el módulo de Empleados."""

from __future__ import annotations

import logging
from typing import Any

import psycopg  # type: ignore
from fastapi import APIRouter, Depends, HTTPException, Query, status  # type: ignore

from app.modules.accesos.presentation.dependencies import exigir_permiso
from app.modules.empleados.repository import EmpleadoRepository
from app.modules.empleados.schemas import (
    CambiarEstadoEmpleadoRequest,
    EmpleadoCreate,
    EmpleadoUpdate,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/empleados", tags=["Empleados"])
permiso_empleados = exigir_permiso("Empleados")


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

    logger.exception("Error inesperado en módulo Empleados.")
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Ocurrió un error al procesar la solicitud de empleados.",
    ) from error


@router.get("/auxiliares")
def obtener_auxiliares_empleados(
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    try:
        return EmpleadoRepository().obtener_auxiliares()
    except Exception as err:
        _manejar_error(err)


@router.get("/clientes-con-cuenta")
def listar_clientes_con_cuenta_para_empleado(
    search: str | None = Query(default=None),
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    """Devuelve clientes activos que ya tienen cuenta en tb_usuario y aún no son empleados."""
    try:
        return EmpleadoRepository().listar_clientes_con_cuenta(search=search)
    except Exception as err:
        _manejar_error(err)


@router.get("")
def listar_empleados(
    search: str | None = Query(default=None),
    estado: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100, alias="pageSize"),
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    try:
        return EmpleadoRepository().listar(
            search=search,
            estado=estado,
            page=page,
            page_size=page_size,
        )
    except Exception as err:
        _manejar_error(err)


@router.get("/{id_empleado}")
def obtener_empleado(
    id_empleado: int,
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    try:
        emp = EmpleadoRepository().obtener_por_id(id_empleado)
        if not emp:
            raise LookupError("No se encontró el empleado.")
        return emp
    except HTTPException:
        raise
    except Exception as err:
        _manejar_error(err)


@router.post("", status_code=status.HTTP_201_CREATED)
def crear_empleado(
    datos: EmpleadoCreate,
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    try:
        return EmpleadoRepository().crear(datos.model_dump())
    except Exception as err:
        _manejar_error(err)


@router.put("/{id_empleado}")
def actualizar_empleado(
    id_empleado: int,
    datos: EmpleadoUpdate,
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    try:
        return EmpleadoRepository().actualizar(id_empleado, datos.model_dump())
    except Exception as err:
        _manejar_error(err)


@router.patch("/{id_empleado}/estado")
def cambiar_estado_empleado(
    id_empleado: int,
    datos: CambiarEstadoEmpleadoRequest,
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    try:
        return EmpleadoRepository().cambiar_estado(id_empleado, datos.estado)
    except Exception as err:
        _manejar_error(err)


@router.post("/{id_empleado}/reenviar-activacion")
def reenviar_activacion_empleado(
    id_empleado: int,
    _usuario: dict[str, Any] = Depends(permiso_empleados),
):
    try:
        return EmpleadoRepository().reenviar_activacion(id_empleado)
    except Exception as err:
        _manejar_error(err)
