"""Rutas HTTP de solo lectura del módulo de Dashboard."""

from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, Query  # type: ignore

from app.modules.accesos.presentation.dependencies import exigir_permiso
from app.modules.dashboard.controller import DashboardController
from app.modules.dashboard.schemas import DashboardResumenResponse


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
