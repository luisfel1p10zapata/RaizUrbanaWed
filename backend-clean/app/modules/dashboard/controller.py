"""Controlador HTTP del módulo de Dashboard."""

from datetime import date
import logging
from typing import Any

from fastapi import HTTPException, status  # type: ignore

from app.modules.dashboard.schemas import DashboardResumenResponse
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
