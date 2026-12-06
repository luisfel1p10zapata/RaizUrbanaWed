"""Esquemas Pydantic del módulo de Dashboard (solo lectura)."""

from datetime import date
from typing import Any

from pydantic import Field  # type: ignore

from app.shared.schemas import CamelModel


class CategoriaFiltroOption(CamelModel):
    id: int
    nombre: str


class DashboardFiltrosOpciones(CamelModel):
    categorias: list[CategoriaFiltroOption] = Field(default_factory=list)


class DashboardPermisos(CamelModel):
    es_administrador: bool = False
    puede_ver_rentabilidad: bool = False
    pestanas_permitidas: list[str] = Field(default_factory=list)


class DashboardMetadata(CamelModel):
    fecha_desde: date
    fecha_hasta: date
    periodo_anterior_desde: date
    periodo_anterior_hasta: date
    periodo_label: str
    estados_compra_incluidos: list[str] = Field(default_factory=list)
    nota_estados_compra: str
    nota_ganancia_bruta: str
    cobertura_costo_pct: float = 0.0
    variantes_sin_costo: int = 0
    ingreso_con_costo: float = 0.0
    ingreso_sin_costo: float = 0.0


class KpiMetric(CamelModel):
    clave: str
    nombre: str
    valor: float | int | None = None
    valor_formateado: str
    unidad: str
    valor_anterior: float | int | None = None
    variacion_pct: float | None = None
    variacion_label: str
    tendencia: str = "neutral"  # up | down | neutral
    disponible: bool = True
    tooltip: str | None = None
    subtexto: str | None = None
    detalle_clave: str | None = None


class LineaRentabilidadItem(CamelModel):
    clave_linea: str  # ropa | accesorios
    linea: str
    unidades: int = 0
    pedidos: int = 0
    ingreso_real: float = 0.0
    ingreso_con_costo: float = 0.0
    costo_vendido: float | None = None
    ganancia_bruta: float | None = None
    margen_bruto_pct: float | None = None
    cobertura_costo_pct: float = 0.0
    tiene_costo_completo: bool = False


class FlujoCajaMesItem(CamelModel):
    ym: str
    mes: str
    mes_largo: str
    ingresos_reales: float = 0.0
    egresos: float = 0.0
    saldo: float = 0.0


class AlertaColumna(CamelModel):
    key: str
    label: str
    tipo: str = "texto"  # texto | moneda | numero | porcentaje | fecha | badge


class AlertaAccionable(CamelModel):
    id: str
    prioridad: str  # urgente | atencion
    categoria: str
    titulo: str
    descripcion: str
    accion_sugerida: str
    cantidad: int = 0
    valor_impacto: float | None = None
    columnas: list[AlertaColumna] = Field(default_factory=list)
    filas: list[dict[str, Any]] = Field(default_factory=list)


class DashboardResumenResponse(CamelModel):
    metadata: DashboardMetadata
    permisos: DashboardPermisos
    filtros_opciones: DashboardFiltrosOpciones
    kpis: list[KpiMetric] = Field(default_factory=list)
    rentabilidad_por_linea: list[LineaRentabilidadItem] = Field(default_factory=list)
    flujo_caja: list[FlujoCajaMesItem] = Field(default_factory=list)
    alertas: list[AlertaAccionable] = Field(default_factory=list)
    detalles_kpi: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)
