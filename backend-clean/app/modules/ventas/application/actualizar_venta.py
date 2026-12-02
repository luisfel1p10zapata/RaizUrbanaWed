"""Caso de uso: Actualizar información de una venta en estado Pendiente (solo origen administrativo)."""
from typing import Any

from app.modules.ventas.application.schemas import (
    VentaResponse,
    VentaUpdate,
)
from app.modules.ventas.infrastructure.venta_repository import (
    VentaRepository,
)


class ActualizarVenta:
    def __init__(self, repositorio=None):
        self.repositorio = repositorio or VentaRepository()

    def ejecutar(
        self,
        venta_id: int,
        datos: VentaUpdate,
        *,
        usuario_actual: dict[str, Any] | None = None,
    ) -> VentaResponse:
        datos_dict = datos.model_dump(exclude_unset=True)
        venta_actualizada = self.repositorio.actualizar(
            venta_id,
            datos_dict,
            usuario_actual=usuario_actual,
        )
        return VentaResponse.model_validate(venta_actualizada)
