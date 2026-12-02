"""Caso de uso: Cambiar el estado de una venta."""
from typing import Any

from app.modules.ventas.application.schemas import (
    EstadoVenta,
    VentaResponse,
)
from app.modules.ventas.infrastructure.venta_repository import (
    VentaRepository,
)


class CambiarEstadoVenta:
    def __init__(self, repositorio=None):
        self.repositorio = repositorio or VentaRepository()

    def ejecutar(
        self,
        venta_id: int,
        nuevo_estado: str | EstadoVenta,
        id_estado_comp: int | None = None,
        *,
        origen_operacion: str = "manual",
        motivo: str | None = None,
        usuario_actual: dict[str, Any] | None = None,
    ) -> VentaResponse:
        venta_actualizada = self.repositorio.cambiar_estado(
            venta_id,
            nuevo_estado=str(nuevo_estado),
            id_estado_comp=int(id_estado_comp) if id_estado_comp is not None else None,
            origen_operacion=origen_operacion,
            motivo=motivo,
            usuario_actual=usuario_actual,
        )
        return VentaResponse.model_validate(venta_actualizada)
