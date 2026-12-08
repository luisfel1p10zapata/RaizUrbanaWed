"""DTO del módulo de ventas."""
from datetime import date, datetime
from enum import StrEnum

from pydantic import Field

from app.shared.schemas import CamelModel, Pagina


# --------------------------------------------------------------------------
# Valores permitidos (los mismos que maneja el frontend)
# --------------------------------------------------------------------------
class EstadoVenta(StrEnum):
    PENDIENTE = "Pendiente"
    PROCESANDO = "Procesando"
    COMPLETADA = "Completada"
    CANCELADA = "Cancelada"


class EstadoPago(StrEnum):
    PAGADO = "Pagado"
    PENDIENTE = "Pendiente"
    CANCELADO = "Cancelado"


class MetodoPago(StrEnum):
    EFECTIVO = "Efectivo"
    TARJETA = "Tarjeta"
    TRANSFERENCIA = "Transferencia"
    CHEQUE = "Cheque"


# --------------------------------------------------------------------------
# MODELOS BASE COMPARTIDOS
# --------------------------------------------------------------------------
class ClienteResumen(CamelModel):
    id: int = 1
    id_usuario: int | None = None
    nombre: str
    email: str = ""
    documento: str | None = None
    telefono: str | None = None
    es_cliente_general: bool = False
    rol: str | None = None


class EmpleadoResumen(CamelModel):
    id: int
    nombre: str
    cargo: str | None = None


class ClienteRapidoCreate(CamelModel):
    """Registro rápido de cliente sin cuenta (mostrador) desde el modal de venta."""

    nombres: str = Field(min_length=2, max_length=100)
    apellidos: str = Field(default="", max_length=100)
    tipo_doc: int | None = Field(default=None, gt=0)
    documento: str | None = Field(default=None, max_length=30)
    telefono: str | None = Field(default=None, max_length=20)
    correo: str | None = Field(default=None, max_length=150)


class ProductoResumen(CamelModel):
    id: int = 101
    nombre: str
    precio: float


# --------------------------------------------------------------------------
# ENTRADA (lo que RECIBE la API)
# --------------------------------------------------------------------------
class ItemVentaCreate(CamelModel):
    id_producto_vari: int | None = None
    producto_id: int | None = None
    producto: ProductoResumen | None = None
    cantidad: int = Field(default=1, ge=1, description="Mínimo 1 unidad")
    talla: str = Field(default="M", max_length=30)
    color: str = Field(default="Único", max_length=30)
    subtotal: float | None = None


class VentaCreate(CamelModel):
    cliente_id: int | None = None
    cliente: ClienteResumen | None = None
    id_metodo_pago: int | None = None
    metodo_pago: str = "Efectivo"
    id_estado_comp: int | None = None
    estado_venta: str = EstadoVenta.PENDIENTE.value
    estado_pago: EstadoPago = EstadoPago.PENDIENTE
    foto_comprobante: str | None = Field(default=None, max_length=255)
    fecha_entrega: date | None = None
    observaciones: str | None = Field(default=None, max_length=500)
    items: list[ItemVentaCreate] = Field(min_length=1, description="Al menos un producto")
    total: float | None = None


class VentaUpdate(CamelModel):
    """Editar venta en estado Pendiente (solo ventas creadas en panel administrativo)."""

    id_estado_comp: int | None = None
    estado_venta: str | None = None
    estado_pago: EstadoPago | None = None
    id_metodo_pago: int | None = None
    metodo_pago: str | None = None
    observaciones: str | None = Field(default=None, max_length=500)
    items: list[ItemVentaCreate] | None = Field(default=None, min_length=1)
    foto_comprobante: str | None = Field(default=None, max_length=255)
    fecha_entrega: date | None = None


class VentaEstadoUpdate(CamelModel):
    """Cambio de estado contextual (y cancelación con motivo obligatorio)."""

    id_estado_comp: int | None = None
    estado_venta: str
    motivo: str | None = Field(default=None, max_length=300)


class VentaCancelacionRequest(CamelModel):
    """Solicitud de cancelación auditada."""

    motivo: str = Field(..., min_length=5, max_length=300)


class VentaFiltros(CamelModel):
    """Parámetros de listado y métricas (búsqueda, filtro y paginación)."""

    id_cliente: int | None = None
    search: str | None = None
    estado_venta: str | None = None   # None = "Todos los estados"
    metodo_pago: str | None = None    # None = "Todos los métodos"
    fecha_desde: date | None = None
    fecha_hasta: date | None = None
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=8, ge=1, le=100)


# --------------------------------------------------------------------------
# SALIDA (lo que DEVUELVE la API)
# --------------------------------------------------------------------------
class ItemVentaResponse(CamelModel):
    id_det_venta: int | None = None
    id_producto_vari: int | None = None
    producto: ProductoResumen
    cantidad: int
    cantidad_devuelta: int = 0
    talla: str
    color: str
    subtotal: float


class HistorialVenta(CamelModel):
    id: int | None = None
    accion: str
    fecha: date
    fecha_hora: datetime | None = None
    detalle: str | None = None
    estado_anterior: str | None = None
    estado_nuevo: str | None = None
    motivo: str | None = None
    origen: str | None = None
    usuario_responsable: str | None = None


class VentaResponse(CamelModel):
    id: int
    codigo: str
    cliente: ClienteResumen
    id_empleado: int | None = None
    empleado: EmpleadoResumen | None = None
    fecha: date
    fecha_entrega: date | None = None
    foto_comprobante: str | None = None
    id_estado_comp: int | None = None
    estado_venta: str
    estado_pago: EstadoPago
    id_metodo_pago: int | None = None
    metodo_pago: str
    items: list[ItemVentaResponse]
    total: float
    historial: list[HistorialVenta]
    rol_usuario: str | None = None
    creado_por_admin: bool = False
    origen_creacion: str = "panel_admin"
    id_usuario_creador: int | None = None
    observaciones: str | None = None
    motivo_cancelacion: str | None = None
    tiene_devoluciones: bool = False
    mp_preference_id: str | None = None
    mp_payment_id: str | None = None
    mp_status: str | None = None
    mp_fecha_pago: datetime | None = None


class VentasMetricas(CamelModel):
    """Los 4 KPI de la pantalla."""

    ventas_totales: int
    ventas_del_mes: int
    monto_total: float
    ventas_pendientes: int


class ClienteAuxiliar(CamelModel):
    id: int
    nombre: str
    email: str = ""
    documento: str | None = None
    telefono: str | None = None
    origen: str | None = None
    tiene_cuenta: bool = False
    rol: str | None = None
    es_cliente_general: bool = False


class MetodoPagoAuxiliar(CamelModel):
    id: int
    nombre: str
    nro_cuenta: str | None = None
    estado: str = "Activo"


class EstadoVentaAuxiliar(CamelModel):
    id: int
    nombre: str


class ProductoVarianteAuxiliar(CamelModel):
    id_producto_vari: int
    id_producto: int
    nombre: str
    color: str
    talla: str
    precio: float
    stock: int
    foto_producto: str | None = None


class VentasAuxiliaresResponse(CamelModel):
    clientes: list[ClienteAuxiliar]
    metodos_pago: list[MetodoPagoAuxiliar]
    productos: list[ProductoVarianteAuxiliar]
    estados: list[EstadoVentaAuxiliar] = Field(default_factory=list)
    mp_sandbox: bool = False


# Listado paginado: GET /ventas  ->  { items, total, page, pageSize, totalPages }
VentaPagina = Pagina[VentaResponse]
