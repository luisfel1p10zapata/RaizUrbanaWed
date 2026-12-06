"""Rutas HTTP de solo lectura del módulo de Dashboard."""

from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, Query  # type: ignore

from app.modules.accesos.presentation.dependencies import exigir_permiso
from app.modules.dashboard.controller import DashboardController
from app.modules.dashboard.schemas import (
    DashboardAccesoriosResponse,
    DashboardClientesResponse,
    DashboardComprasResponse,
    DashboardResumenResponse,
    DashboardRopaResponse,
    DashboardVentasResponse,
)


router = APIRouter(
    prefix="/dashboard",
    tags=["Dashboard"],
)

permiso_dashboard = exigir_permiso("Dashboard")


@router.get(
    "/resumen",
    response_model=DashboardResumenResponse,
)
def obtener_resumen_dashboard(
    fecha_desde: date | None = Query(default=None, alias="fechaDesde"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta"),
    linea: str = Query(default="todo", description="todo | ropa | accesorios"),
    categoria_id: int | None = Query(default=None, alias="categoriaId"),
    canal: str = Query(default="todos", description="todos | web | fisico"),
    usuario_actual: dict[str, Any] = Depends(permiso_dashboard),
):
    """Devuelve KPIs, rentabilidad por línea, flujo de caja y alertas accionables desde Supabase."""
    return DashboardController().obtener_resumen(
        usuario_actual=usuario_actual,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        linea=linea,
        categoria_id=categoria_id,
        canal=canal,
    )


@router.get(
    "/ventas",
    response_model=DashboardVentasResponse,
)
def obtener_ventas_dashboard(
    fecha_desde: date | None = Query(default=None, alias="fechaDesde"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta"),
    linea: str = Query(default="todo", description="todo | ropa | accesorios"),
    categoria_id: int | None = Query(default=None, alias="categoriaId"),
    canal: str = Query(default="todos", description="todos | web | fisico"),
    usuario_actual: dict[str, Any] = Depends(permiso_dashboard),
):
    """Pestaña B: Ventas y tienda online (solo lectura)."""
    return DashboardController().obtener_ventas(
        usuario_actual=usuario_actual,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        linea=linea,
        categoria_id=categoria_id,
        canal=canal,
    )


@router.get(
    "/ropa",
    response_model=DashboardRopaResponse,
)
def obtener_ropa_dashboard(
    fecha_desde: date | None = Query(default=None, alias="fechaDesde"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta"),
    linea: str = Query(default="todo", description="todo | ropa | accesorios"),
    categoria_id: int | None = Query(default=None, alias="categoriaId"),
    canal: str = Query(default="todos", description="todos | web | fisico"),
    usuario_actual: dict[str, Any] = Depends(permiso_dashboard),
):
    """Pestaña C: Ropa (reventa) (solo lectura)."""
    return DashboardController().obtener_ropa(
        usuario_actual=usuario_actual,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        linea=linea,
        categoria_id=categoria_id,
        canal=canal,
    )


@router.get(
    "/accesorios",
    response_model=DashboardAccesoriosResponse,
)
def obtener_accesorios_dashboard(
    fecha_desde: date | None = Query(default=None, alias="fechaDesde"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta"),
    linea: str = Query(default="todo", description="todo | ropa | accesorios"),
    categoria_id: int | None = Query(default=None, alias="categoriaId"),
    canal: str = Query(default="todos", description="todos | web | fisico"),
    usuario_actual: dict[str, Any] = Depends(permiso_dashboard),
):
    """Pestaña D: Accesorios (fabricación) (solo lectura)."""
    return DashboardController().obtener_accesorios(
        usuario_actual=usuario_actual,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        linea=linea,
        categoria_id=categoria_id,
        canal=canal,
    )


@router.get(
    "/compras",
    response_model=DashboardComprasResponse,
)
def obtener_compras_dashboard(
    fecha_desde: date | None = Query(default=None, alias="fechaDesde"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta"),
    linea: str = Query(default="todo", description="todo | ropa | accesorios"),
    categoria_id: int | None = Query(default=None, alias="categoriaId"),
    usuario_actual: dict[str, Any] = Depends(permiso_dashboard),
):
    """Pestaña E: Compras y proveedores (solo lectura)."""
    return DashboardController().obtener_compras(
        usuario_actual=usuario_actual,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        linea=linea,
        categoria_id=categoria_id,
    )


@router.get(
    "/clientes",
    response_model=DashboardClientesResponse,
)
def obtener_clientes_dashboard(
    fecha_desde: date | None = Query(default=None, alias="fechaDesde"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta"),
    linea: str = Query(default="todo", description="todo | ropa | accesorios"),
    categoria_id: int | None = Query(default=None, alias="categoriaId"),
    canal: str = Query(default="todos", description="todos | web | fisico"),
    usuario_actual: dict[str, Any] = Depends(permiso_dashboard),
):
    """Pestaña F: Clientes (solo lectura)."""
    return DashboardController().obtener_clientes(
        usuario_actual=usuario_actual,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        linea=linea,
        categoria_id=categoria_id,
        canal=canal,
    )
