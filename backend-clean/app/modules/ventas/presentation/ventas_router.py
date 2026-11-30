"""Controlador / Router de presentación para ventas."""
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.modules.accesos.presentation.dependencies import exigir_permiso
from app.modules.ventas.application.actualizar_venta import ActualizarVenta
from app.modules.ventas.application.cambiar_estado_venta import CambiarEstadoVenta
from app.modules.ventas.application.eliminar_venta import EliminarVenta
from app.modules.ventas.application.listar_ventas import ListarVentas
from app.modules.ventas.application.obtener_auxiliares_ventas import ObtenerAuxiliaresVentas
from app.modules.ventas.application.obtener_metricas_ventas import (
    ObtenerMetricasVentas,
)
from app.modules.ventas.application.obtener_venta import ObtenerVenta
from app.modules.ventas.application.registrar_venta import RegistrarVenta
from app.modules.ventas.application.schemas import (
    EstadoVenta,
    VentaCreate,
    VentaEstadoUpdate,
    VentaFiltros,
    VentaPagina,
    VentaResponse,
    VentasAuxiliaresResponse,
    VentasMetricas,
    VentaUpdate,
)
from app.modules.ventas.domain.exceptions import (
    EstadoVentaInvalidoError,
    VentaCancelacionNoPermitidaError,
    VentaConflictoError,
    VentaNoEncontradaError,
)

router = APIRouter(prefix="/ventas", tags=["Ventas"])

permiso_ventas = exigir_permiso("Ventas")


@router.get("", response_model=VentaPagina, status_code=status.HTTP_200_OK)
def listar_ventas(
    search: str | None = Query(default=None, description="Búsqueda por código o cliente"),
    estado_venta: str | None = Query(default=None, alias="estadoVenta", description="Filtrar por estado"),
    page: int = Query(default=1, ge=1, description="Número de página"),
    page_size: int = Query(default=8, ge=1, le=100, alias="pageSize", description="Registros por página"),
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Obtiene la lista de ventas ordenadas por fecha descendente."""
    filtros = VentaFiltros(
        search=search,
        estado_venta=estado_venta,
        page=page,
        page_size=page_size,
    )
    caso_uso = ListarVentas()
    return caso_uso.ejecutar(filtros)


@router.get("/metricas", response_model=VentasMetricas, status_code=status.HTTP_200_OK)
def obtener_metricas(
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Obtiene las 4 métricas KPI para el módulo de ventas."""
    caso_uso = ObtenerMetricasVentas()
    return caso_uso.ejecutar()


@router.get("/auxiliares", response_model=VentasAuxiliaresResponse, status_code=status.HTTP_200_OK)
def obtener_auxiliares(
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Obtiene los datos maestros necesarios para crear y editar ventas (clientes, métodos de pago, productos con variantes)."""
    caso_uso = ObtenerAuxiliaresVentas()
    return caso_uso.ejecutar()


@router.post("", response_model=VentaResponse, status_code=status.HTTP_201_CREATED)
def registrar_venta(
    datos: VentaCreate,
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Registra una nueva venta."""
    caso_uso = RegistrarVenta()
    try:
        return caso_uso.ejecutar(datos)
    except VentaConflictoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.get("/{venta_id}", response_model=VentaResponse, status_code=status.HTTP_200_OK)
def obtener_venta(
    venta_id: int,
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Obtiene el detalle de una venta por su ID."""
    caso_uso = ObtenerVenta()
    try:
        return caso_uso.ejecutar(venta_id)
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except EstadoVentaInvalidoError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.put("/{venta_id}", response_model=VentaResponse, status_code=status.HTTP_200_OK)
def actualizar_venta(
    venta_id: int,
    datos: VentaUpdate,
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Actualiza una venta existente en estado Pendiente."""
    caso_uso = ActualizarVenta()
    try:
        return caso_uso.ejecutar(venta_id, datos)
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except VentaConflictoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.patch("/{venta_id}/estado", response_model=VentaResponse, status_code=status.HTTP_200_OK)
def cambiar_estado(
    venta_id: int,
    datos: VentaEstadoUpdate,
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Cambia el estado de una venta validando las transiciones permitidas."""
    caso_uso = CambiarEstadoVenta()
    try:
        return caso_uso.ejecutar(
            venta_id,
            datos.estado_venta,
            id_estado_comp=datos.id_estado_comp,
        )
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except VentaConflictoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.delete("/{venta_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_venta(
    venta_id: int,
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Cancela una venta por su ID (requiere permiso 'Ventas' o 'Acceso Total')."""
    caso_uso = EliminarVenta()
    try:
        caso_uso.ejecutar(venta_id)
        return None
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except VentaCancelacionNoPermitidaError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
