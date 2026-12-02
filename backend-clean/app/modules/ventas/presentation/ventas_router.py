"""Controlador / Router de presentación para ventas."""
from datetime import date
from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status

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
    VentaCancelacionRequest,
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
    VentaPermisoDenegadoError,
)
from app.modules.ventas.domain.reglas import ORIGEN_PANEL_ADMIN

router = APIRouter(prefix="/ventas", tags=["Ventas"])

permiso_ventas = exigir_permiso("Ventas")


@router.get("", response_model=VentaPagina, status_code=status.HTTP_200_OK)
def listar_ventas(
    search: str | None = Query(default=None, description="Búsqueda por código o cliente"),
    estado_venta: str | None = Query(default=None, alias="estadoVenta", description="Filtrar por estado"),
    metodo_pago: str | None = Query(default=None, alias="metodoPago", description="Filtrar por método de pago"),
    fecha_desde: date | None = Query(default=None, alias="fechaDesde", description="Fecha de venta desde (YYYY-MM-DD)"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta", description="Fecha de venta hasta (YYYY-MM-DD)"),
    page: int = Query(default=1, ge=1, description="Número de página"),
    page_size: int = Query(default=8, ge=1, le=100, alias="pageSize", description="Registros por página"),
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Obtiene la lista paginada de ventas con hidratación agrupada (sin N+1)."""
    filtros = VentaFiltros(
        search=search,
        estado_venta=estado_venta,
        metodo_pago=metodo_pago,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        page=page,
        page_size=page_size,
    )
    caso_uso = ListarVentas()
    return caso_uso.ejecutar(filtros)


@router.get("/metricas", response_model=VentasMetricas, status_code=status.HTTP_200_OK)
def obtener_metricas(
    search: str | None = Query(default=None, description="Búsqueda activa para contextualizar KPIs"),
    estado_venta: str | None = Query(default=None, alias="estadoVenta", description="Filtro de estado activo"),
    metodo_pago: str | None = Query(default=None, alias="metodoPago", description="Filtro de método de pago activo"),
    fecha_desde: date | None = Query(default=None, alias="fechaDesde", description="Fecha desde activa"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta", description="Fecha hasta activa"),
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Obtiene las 4 métricas KPI para el módulo de ventas (respetando filtros activos cuando aplique)."""
    filtros = VentaFiltros(
        search=search,
        estado_venta=estado_venta,
        metodo_pago=metodo_pago,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
    )
    caso_uso = ObtenerMetricasVentas()
    return caso_uso.ejecutar(filtros)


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
    usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Registra una nueva venta desde el módulo administrativo de Ventas."""
    caso_uso = RegistrarVenta()
    try:
        return caso_uso.ejecutar(
            datos,
            usuario_actual=usuario,
            origen_creacion=ORIGEN_PANEL_ADMIN,
        )
    except VentaConflictoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err),
        )
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err),
        )


@router.get("/{venta_id}", response_model=VentaResponse, status_code=status.HTTP_200_OK)
def obtener_venta(
    venta_id: int,
    _usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Obtiene el detalle de una venta por su ID (incluyendo historial real de auditoría)."""
    caso_uso = ObtenerVenta()
    try:
        return caso_uso.ejecutar(venta_id)
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err),
        )
    except EstadoVentaInvalidoError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err),
        )


@router.put("/{venta_id}", response_model=VentaResponse, status_code=status.HTTP_200_OK)
def actualizar_venta(
    venta_id: int,
    datos: VentaUpdate,
    usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Actualiza una venta en estado Pendiente creada desde el panel administrativo (solo rol Empleado o Admin)."""
    caso_uso = ActualizarVenta()
    try:
        return caso_uso.ejecutar(venta_id, datos, usuario_actual=usuario)
    except VentaPermisoDenegadoError as err:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(err),
        )
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err),
        )
    except VentaConflictoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err),
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err),
        )


@router.patch("/{venta_id}/estado", response_model=VentaResponse, status_code=status.HTTP_200_OK)
def cambiar_estado(
    venta_id: int,
    datos: VentaEstadoUpdate,
    usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Cambia el estado de una venta validando transiciones permitidas y exigiendo motivo al cancelar."""
    caso_uso = CambiarEstadoVenta()
    try:
        return caso_uso.ejecutar(
            venta_id,
            datos.estado_venta,
            id_estado_comp=datos.id_estado_comp,
            motivo=datos.motivo,
            usuario_actual=usuario,
        )
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err),
        )
    except VentaConflictoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err),
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err),
        )


@router.delete("/{venta_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_venta(
    venta_id: int,
    motivo: str | None = Query(default=None, max_length=300, description="Motivo obligatorio de cancelación"),
    cuerpo: VentaCancelacionRequest | None = Body(default=None),
    usuario: dict[str, Any] = Depends(permiso_ventas),
):
    """Cancela una venta por su ID exigiendo motivo obligatorio (requiere permiso 'Ventas' o 'Acceso Total')."""
    motivo_final = cuerpo.motivo if cuerpo and cuerpo.motivo else motivo
    caso_uso = EliminarVenta()
    try:
        caso_uso.ejecutar(
            venta_id,
            motivo=motivo_final,
            usuario_actual=usuario,
        )
        return None
    except VentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err),
        )
    except VentaCancelacionNoPermitidaError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err),
        )
