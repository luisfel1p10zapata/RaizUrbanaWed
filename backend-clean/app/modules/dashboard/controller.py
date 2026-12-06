"""Controlador HTTP del módulo de Dashboard."""

from datetime import date
import logging
from typing import Any

from fastapi import HTTPException, status  # type: ignore

from app.modules.dashboard.schemas import (
    DashboardAccesoriosResponse,
    DashboardClientesResponse,
    DashboardComprasResponse,
    DashboardResumenResponse,
    DashboardRopaResponse,
    DashboardVentasResponse,
)
from app.modules.dashboard.service import DashboardService


logger = logging.getLogger(__name__)


class DashboardController:
    """Maneja las peticiones HTTP del Dashboard delegando al servicio."""

    def __init__(self, servicio: DashboardService | None = None):
        self.servicio = servicio if servicio is not None else DashboardService()

    def obtener_resumen(
        self,
        *,
        usuario_actual: dict[str, Any] | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
    ) -> DashboardResumenResponse:
        try:
            return self.servicio.obtener_resumen(
                usuario_actual=usuario_actual,
                fecha_desde=fecha_desde,
                fecha_hasta=fecha_hasta,
                linea=linea,
                categoria_id=categoria_id,
                canal=canal,
            )
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Error al calcular el resumen del Dashboard.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible cargar las estadísticas del Dashboard.",
            ) from error

    def obtener_ventas(
        self,
        *,
        usuario_actual: dict[str, Any] | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
    ) -> DashboardVentasResponse:
        try:
            return self.servicio.obtener_ventas(
                usuario_actual=usuario_actual,
                fecha_desde=fecha_desde,
                fecha_hasta=fecha_hasta,
                linea=linea,
                categoria_id=categoria_id,
                canal=canal,
            )
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Error al calcular la pestaña Ventas del Dashboard.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible cargar las estadísticas de Ventas.",
            ) from error

    def obtener_ropa(
        self,
        *,
        usuario_actual: dict[str, Any] | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
    ) -> DashboardRopaResponse:
        try:
            return self.servicio.obtener_ropa(
                usuario_actual=usuario_actual,
                fecha_desde=fecha_desde,
                fecha_hasta=fecha_hasta,
                linea=linea,
                categoria_id=categoria_id,
                canal=canal,
            )
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Error al calcular la pestaña Ropa del Dashboard.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible cargar las estadísticas de Ropa.",
            ) from error

    def obtener_accesorios(
        self,
        *,
        usuario_actual: dict[str, Any] | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
    ) -> DashboardAccesoriosResponse:
        try:
            return self.servicio.obtener_accesorios(
                usuario_actual=usuario_actual,
                fecha_desde=fecha_desde,
                fecha_hasta=fecha_hasta,
                linea=linea,
                categoria_id=categoria_id,
                canal=canal,
            )
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Error al calcular la pestaña Accesorios del Dashboard.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible cargar las estadísticas de Accesorios.",
            ) from error

    def obtener_compras(
        self,
        *,
        usuario_actual: dict[str, Any] | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
    ) -> DashboardComprasResponse:
        try:
            return self.servicio.obtener_compras(
                usuario_actual=usuario_actual,
                fecha_desde=fecha_desde,
                fecha_hasta=fecha_hasta,
                linea=linea,
                categoria_id=categoria_id,
            )
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Error al calcular la pestaña Compras del Dashboard.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible cargar las estadísticas de Compras.",
            ) from error

    def obtener_clientes(
        self,
        *,
        usuario_actual: dict[str, Any] | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
    ) -> DashboardClientesResponse:
        try:
            return self.servicio.obtener_clientes(
                usuario_actual=usuario_actual,
                fecha_desde=fecha_desde,
                fecha_hasta=fecha_hasta,
                linea=linea,
                categoria_id=categoria_id,
                canal=canal,
            )
        except HTTPException:
            raise
        except Exception as error:
            logger.exception("Error al calcular la pestaña Clientes del Dashboard.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="No fue posible cargar las estadísticas de Clientes.",
            ) from error
