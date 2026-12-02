"""Caso de uso: Registrar una nueva venta desde el módulo administrativo."""
from typing import Any

from app.modules.ventas.application.schemas import (
    VentaCreate,
    VentaResponse,
)
from app.modules.ventas.domain.reglas import ORIGEN_PANEL_ADMIN
from app.modules.ventas.infrastructure.venta_repository import (
    VentaRepository,
)


class RegistrarVenta:
    def __init__(self, repositorio=None):
        self.repositorio = repositorio or VentaRepository()

    def ejecutar(
        self,
        datos: VentaCreate,
        *,
        usuario_actual: dict[str, Any] | None = None,
        origen_creacion: str = ORIGEN_PANEL_ADMIN,
    ) -> VentaResponse:
        datos_dict = datos.model_dump(exclude_unset=True)
        venta_creada = self.repositorio.guardar(
            datos_dict,
            usuario_actual=usuario_actual,
            origen_creacion=origen_creacion,
        )
        return VentaResponse.model_validate(venta_creada)
