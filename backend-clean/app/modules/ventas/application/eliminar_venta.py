"""Caso de uso: Cancelar una venta por su ID con motivo obligatorio y auditoría."""
from typing import Any

from app.modules.ventas.infrastructure.venta_repository import (
    VentaRepository,
)


class EliminarVenta:
    def __init__(self, repositorio=None):
        self.repositorio = repositorio or VentaRepository()

    def ejecutar(
        self,
        venta_id: int,
        *,
        motivo: str | None = None,
        usuario_actual: dict[str, Any] | None = None,
    ) -> bool:
        return self.repositorio.eliminar(
            venta_id,
            motivo=motivo,
            usuario_actual=usuario_actual,
        )
