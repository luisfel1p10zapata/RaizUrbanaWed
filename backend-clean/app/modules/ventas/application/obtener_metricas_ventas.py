"""Caso de uso: Obtener métricas / KPIs de ventas (globales o filtradas)."""
from app.modules.ventas.application.schemas import VentaFiltros, VentasMetricas
from app.modules.ventas.infrastructure.venta_repository import (
    VentaRepository,
)


class ObtenerMetricasVentas:
    def __init__(self, repositorio=None):
        self.repositorio = repositorio or VentaRepository()

    def ejecutar(self, filtros: VentaFiltros | None = None) -> VentasMetricas:
        return self.repositorio.obtener_metricas(filtros=filtros)
