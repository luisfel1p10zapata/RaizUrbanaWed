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


# =========================================================================
# FASE 2 - BLOQUE 1: PESTAÑAS B (VENTAS), C (ROPA) Y D (ACCESORIOS)
# =========================================================================

class SimpleKpiItem(CamelModel):
    clave: str
    nombre: str
    valor: float | int | None = None
    valor_formateado: str
    unidad: str = ""
    tooltip: str | None = None
    subtexto: str | None = None


class CanalResumenItem(CamelModel):
    clave: str
    canal: str
    pedidos: int = 0
    unidades: int = 0
    ingreso_real: float = 0.0
    ticket_promedio: float = 0.0
    participacion_pct: float = 0.0


class VentaMesItem(CamelModel):
    ym: str
    mes: str
    mes_largo: str
    ingreso_real: float = 0.0
    pedidos: int = 0
    unidades: int = 0
    ticket_promedio: float = 0.0


class MetodoPagoItem(CamelModel):
    metodo: str
    pedidos: int = 0
    ingreso_real: float = 0.0


class EstadoVentaItem(CamelModel):
    estado: str
    pedidos: int = 0
    monto: float = 0.0


class EmbudoCarritosInfo(CamelModel):
    carritos_activos: int = 0
    carritos_con_productos: int = 0
    articulos_en_carrito: int = 0
    valor_en_carrito: float = 0.0
    pedidos_web_periodo: int = 0
    nota_limitacion: str = ""


class DevolucionesResumen(CamelModel):
    total_devoluciones: int = 0
    monto_reembolsado: float = 0.0
    tasa_devolucion_pct: float = 0.0
    por_motivo: list[dict[str, Any]] = Field(default_factory=list)
    por_resolucion: list[dict[str, Any]] = Field(default_factory=list)
    detalle: list[dict[str, Any]] = Field(default_factory=list)


class ProductoVentaItem(CamelModel):
    id: int
    producto: str
    linea: str
    clave_linea: str
    categoria: str
    pedidos: int = 0
    unidades: int = 0
    ingreso_real: float = 0.0
    ingreso_con_costo: float = 0.0
    costo_vendido: float | None = None
    ganancia_bruta: float | None = None
    margen_bruto_pct: float | None = None
    cobertura_costo_pct: float = 0.0
    tiene_costo: bool = False
    estado_costo: str = "Sin costo registrado"


class DiaSemanaVentaItem(CamelModel):
    dia_num: int
    dia: str
    pedidos: int = 0
    ingreso_real: float = 0.0


class MercadoPagoEstadoItem(CamelModel):
    estado: str
    pedidos: int = 0
    monto: float = 0.0


class MercadoPagoResumen(CamelModel):
    total_pagos: int = 0
    aprobados: int = 0
    pendientes: int = 0
    rechazados: int = 0
    monto_total: float = 0.0
    por_estado: list[MercadoPagoEstadoItem] = Field(default_factory=list)


class CancelacionesResumen(CamelModel):
    total_canceladas: int = 0
    monto_cancelado: float = 0.0
    tasa_cancelacion_pct: float = 0.0
    por_motivo: list[dict[str, Any]] = Field(default_factory=list)
    detalle: list[dict[str, Any]] = Field(default_factory=list)


class VarianteRendimientoVentasItem(CamelModel):
    id: int
    producto: str
    variante: str
    linea: str
    clave_linea: str
    categoria: str
    unidades_vendidas: int = 0
    unidades_producidas: int = 0
    ingreso_real: float = 0.0
    stock: int = 0
    dias_sin_venta: int = 0
    dias_sin_venta_label: str = "Reciente"
    produccion_mayor_venta: bool = False


class DashboardVentasResponse(CamelModel):
    periodo_label: str
    linea_filtro: str = "todo"
    puede_ver_rentabilidad: bool = False
    cobertura_costo_pct: float = 0.0
    ingreso_con_costo: float = 0.0
    ingreso_real_total: float = 0.0
    pedidos_completados: int = 0
    resumen_canales: list[CanalResumenItem] = Field(default_factory=list)
    ventas_por_mes: list[VentaMesItem] = Field(default_factory=list)
    ventas_por_dia_semana: list[DiaSemanaVentaItem] = Field(default_factory=list)
    metodos_pago: list[MetodoPagoItem] = Field(default_factory=list)
    estados_venta: list[EstadoVentaItem] = Field(default_factory=list)
    mercado_pago: MercadoPagoResumen
    cancelaciones: CancelacionesResumen
    embudo_carritos: EmbudoCarritosInfo
    devoluciones: DevolucionesResumen
    top_productos: list[ProductoVentaItem] = Field(default_factory=list)
    todos_productos: list[ProductoVentaItem] = Field(default_factory=list)
    ropa_rendimiento_variantes: list[VarianteRendimientoVentasItem] = Field(default_factory=list)
    accesorios_rendimiento_variantes: list[VarianteRendimientoVentasItem] = Field(default_factory=list)


class RopaMargenProductoItem(CamelModel):
    id: int
    producto: str
    categoria: str
    proveedor: str
    unidades: int = 0
    ingreso_real: float = 0.0
    ingreso_con_costo: float = 0.0
    costo_vendido: float | None = None
    ganancia_bruta: float | None = None
    margen_bruto_pct: float | None = None
    cobertura_costo_pct: float = 0.0
    tiene_costo: bool = False
    estado_costo: str = "Sin costo registrado"


class TallaRendimientoItem(CamelModel):
    talla: str
    unidades: int = 0
    ingreso_real: float = 0.0


class ColorRendimientoItem(CamelModel):
    color: str
    unidades: int = 0
    ingreso_real: float = 0.0


class InventarioInmovilizadoItem(CamelModel):
    id: int
    producto: str
    variante: str
    categoria: str
    stock: int = 0
    valor_unitario: float = 0.0
    valor_inmovilizado: float = 0.0
    base_valor: str = "A costo"
    tiene_costo: bool = False
    ultima_venta: str = "Nunca vendido"
    dias_sin_venta: int = 0


class SellThroughProductoItem(CamelModel):
    id: int
    producto: str
    categoria: str
    unidades_vendidas: int = 0
    stock_actual: int = 0
    total_disponible: int = 0
    sell_through_pct: float = 0.0


class SellThroughResumen(CamelModel):
    total_vendidas: int = 0
    total_stock: int = 0
    total_disponible: int = 0
    sell_through_total_pct: float = 0.0
    nota_formula: str = "Porcentaje vendido del total disponible (vendido + stock actual)."
    productos: list[SellThroughProductoItem] = Field(default_factory=list)
    todos_productos: list[SellThroughProductoItem] = Field(default_factory=list)


class DashboardRopaResponse(CamelModel):
    periodo_label: str
    puede_ver_rentabilidad: bool = False
    excluida_por_filtro: bool = False
    mensaje_filtro: str | None = None
    nota_estados_compra: str = ""
    nota_ganancia_bruta: str = ""
    kpis: list[SimpleKpiItem] = Field(default_factory=list)
    cobertura_costo_pct: float = 0.0
    ingreso_con_costo: float = 0.0
    ingreso_real: float = 0.0
    margen_productos: list[RopaMargenProductoItem] = Field(default_factory=list)
    todos_margen_productos: list[RopaMargenProductoItem] = Field(default_factory=list)
    sell_through: SellThroughResumen
    por_talla: list[TallaRendimientoItem] = Field(default_factory=list)
    por_color: list[ColorRendimientoItem] = Field(default_factory=list)
    inmovilizado_30d: list[InventarioInmovilizadoItem] = Field(default_factory=list)
    inmovilizado_60d: list[InventarioInmovilizadoItem] = Field(default_factory=list)
    inmovilizado_90d: list[InventarioInmovilizadoItem] = Field(default_factory=list)


class AccesorioCostoPrecioItem(CamelModel):
    id: int
    accesorio: str
    producto: str
    variante: str
    stock: int = 0
    unidades_vendidas: int = 0
    precio_venta: float = 0.0
    costo_produccion: float | None = None
    ganancia_unitaria: float | None = None
    margen_bruto_pct: float | None = None
    tiene_costo: bool = False
    estado_costo: str = "Sin costo registrado"


class OrdenesProduccionResumen(CamelModel):
    total: int = 0
    finalizadas: int = 0
    retrasadas: int = 0
    en_proceso: int = 0
    por_estado: list[dict[str, Any]] = Field(default_factory=list)
    detalle: list[dict[str, Any]] = Field(default_factory=list)


class InsumoCriticoItem(CamelModel):
    id: int
    insumo: str
    stock: int = 0
    stock_minimo: int = 0
    consumo_periodo: int = 0
    costo_consumo: float = 0.0
    precio_unitario: float = 0.0
    estado_stock: str = "Óptimo"


class NoConformesResumen(CamelModel):
    total_unidades_no_conformes: int = 0
    total_unidades_producidas: int = 0
    tasa_no_conforme_pct: float = 0.0
    por_motivo: list[dict[str, Any]] = Field(default_factory=list)
    detalle: list[dict[str, Any]] = Field(default_factory=list)


class ProduccionVsVentasItem(CamelModel):
    id: int
    accesorio: str
    producto: str
    unidades_producidas: int = 0
    unidades_vendidas: int = 0
    diferencia: int = 0


class CapacidadFabricacionItem(CamelModel):
    id: int
    accesorio: str
    producto: str
    variante: str
    stock_actual: int = 0
    unidades_fabricables: int = 0
    insumo_limitante: str = "Sin ficha"
    stock_insumo_limitante: int = 0


class BajasInsumosResumen(CamelModel):
    total_registros: int = 0
    total_unidades: int = 0
    perdida_total_cop: float = 0.0
    por_motivo: list[dict[str, Any]] = Field(default_factory=list)
    detalle: list[dict[str, Any]] = Field(default_factory=list)


class DashboardAccesoriosResponse(CamelModel):
    periodo_label: str
    puede_ver_rentabilidad: bool = False
    excluida_por_filtro: bool = False
    mensaje_filtro: str | None = None
    nota_ganancia_bruta: str = ""
    kpis: list[SimpleKpiItem] = Field(default_factory=list)
    cobertura_costo_pct: float = 0.0
    ingreso_con_costo: float = 0.0
    ingreso_real: float = 0.0
    costo_vs_precio: list[AccesorioCostoPrecioItem] = Field(default_factory=list)
    todos_costo_vs_precio: list[AccesorioCostoPrecioItem] = Field(default_factory=list)
    produccion_vs_ventas: list[ProduccionVsVentasItem] = Field(default_factory=list)
    todos_produccion_vs_ventas: list[ProduccionVsVentasItem] = Field(default_factory=list)
    capacidad_fabricacion: list[CapacidadFabricacionItem] = Field(default_factory=list)
    toda_capacidad_fabricacion: list[CapacidadFabricacionItem] = Field(default_factory=list)
    no_conformes: NoConformesResumen
    bajas_insumos: BajasInsumosResumen
    ordenes_resumen: OrdenesProduccionResumen
    insumos_criticos: list[InsumoCriticoItem] = Field(default_factory=list)
    todos_insumos: list[InsumoCriticoItem] = Field(default_factory=list)


# =========================================================================
# FASE 2 - BLOQUE 2: PESTAÑAS E (COMPRAS Y PROVEEDORES) Y F (CLIENTES)
# =========================================================================

class EgresoMesLineaItem(CamelModel):
    ym: str
    mes: str
    mes_largo: str
    egresos_ropa: float = 0.0
    egresos_insumos: float = 0.0
    total_egresos: float = 0.0
    compras: int = 0


class ProveedorConcentracionItem(CamelModel):
    id: int | None = None
    proveedor: str
    compras: int = 0
    monto: float | None = None
    participacion_pct: float = 0.0


class VariacionPrecioInsumoItem(CamelModel):
    id: int
    insumo: str
    compras_count: int = 0
    unidades_compradas: int = 0
    precio_inicial: float | None = None
    precio_reciente: float | None = None
    variacion_pct: float | None = None
    fecha_inicial: str = ""
    fecha_reciente: str = ""


class InsumoReposicionItem(CamelModel):
    id: int
    insumo: str
    stock: int = 0
    stock_minimo: int = 0
    faltante: int = 0
    precio_unitario: float | None = None
    costo_reposicion: float | None = None


class DashboardComprasResponse(CamelModel):
    periodo_label: str
    puede_ver_rentabilidad: bool = False
    nota_estados_compra: str = ""
    kpis: list[SimpleKpiItem] = Field(default_factory=list)
    egresos_por_mes: list[EgresoMesLineaItem] = Field(default_factory=list)
    concentracion_proveedores: list[ProveedorConcentracionItem] = Field(default_factory=list)
    todos_proveedores: list[ProveedorConcentracionItem] = Field(default_factory=list)
    variacion_precios_insumos: list[VariacionPrecioInsumoItem] = Field(default_factory=list)
    insumos_reposicion: list[InsumoReposicionItem] = Field(default_factory=list)
    todos_insumos_reposicion: list[InsumoReposicionItem] = Field(default_factory=list)


class ClienteValorItem(CamelModel):
    id: int
    cliente: str
    correo: str = ""
    pedidos: int = 0
    unidades: int = 0
    ingreso_real: float = 0.0
    ticket_promedio: float = 0.0
    ultima_compra: str = ""
    tipo: str = "Nuevo"


class ClienteInactivoItem(CamelModel):
    id: int
    cliente: str
    correo: str = ""
    telefono: str = ""
    pedidos_historicos: int = 0
    total_historico: float = 0.0
    ultima_compra: str = ""
    dias_sin_comprar: int = 0


class ClienteSinComprasItem(CamelModel):
    id: int
    cliente: str
    correo: str = ""
    telefono: str = ""


class DashboardClientesResponse(CamelModel):
    periodo_label: str
    nota_clientes_nuevos: str = ""
    ventas_usuarios_internos: int = 0
    total_clientes_registrados: int = 0
    kpis: list[SimpleKpiItem] = Field(default_factory=list)
    clientes_nuevos: int = 0
    clientes_recurrentes: int = 0
    tasa_recompra_pct: float = 0.0
    top_clientes: list[ClienteValorItem] = Field(default_factory=list)
    todos_clientes: list[ClienteValorItem] = Field(default_factory=list)
    clientes_inactivos: list[ClienteInactivoItem] = Field(default_factory=list)
    todos_inactivos: list[ClienteInactivoItem] = Field(default_factory=list)
    clientes_sin_compras: list[ClienteSinComprasItem] = Field(default_factory=list)
    todos_sin_compras: list[ClienteSinComprasItem] = Field(default_factory=list)
