
"""Esquemas de entrada y salida del módulo de Compras."""

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from pydantic import Field, field_validator
from app.shared.schemas import CamelModel, Pagina


def fecha_hoy_colombia() -> date:
    """Retorna la fecha actual en la zona horaria de Colombia (America/Bogota)."""
    try:
        tz_colombia = ZoneInfo("America/Bogota")
    except ZoneInfoNotFoundError:
        tz_colombia = timezone(timedelta(hours=-5))
    return datetime.now(tz_colombia).date()


# Estados de una compra: toda compra nueva queda Registrada (suma stock) y solo puede pasar a Anulada.
ESTADO_POR_DEFECTO = "Registrada"

ESTADOS_COMPRA = {
    "Registrada",
    "Anulada",
}

# Estado final irreversible: una compra Anulada no puede editarse ni volver a Registrada.
ESTADOS_FINALES = {"Anulada"}

ESTADOS_MAPA_REAL = {
    "registrada": "Registrada",
    "anulada": "Anulada",
}

MENSAJE_ESTADO_INVALIDO = (
    "El estado '{valor}' no es válido. Los estados permitidos son Registrada y Anulada."
)


def normalizar_estado(valor: str) -> str:
    """Valida y normaliza el nombre del estado de una compra."""
    s = str(valor or "").strip().lower()
    if s not in ESTADOS_MAPA_REAL:
        raise ValueError(MENSAJE_ESTADO_INVALIDO.format(valor=valor))
    return ESTADOS_MAPA_REAL[s]

TIPOS_COMPRA = {"Productos", "Insumos"}

# Tipos que se muestran en el listado: se deducen de los detalles de la compra.
TIPO_COMPRA_MIXTA = "Mixta"

# Valores aceptados por el filtro "Tipo" del listado.
TIPOS_FILTRO = {
    "productos": "Producto",
    "producto": "Producto",
    "insumos": "Insumo",
    "insumo": "Insumo",
}


class CompraDetalleCreate(CamelModel):
    """Información de un producto o insumo incluido en una compra."""

    producto_id: int | str = Field(
        ...,
        description="Identificador o código del producto o insumo",
    )
    producto_nombre: str | None = None
    cantidad: int = Field(..., gt=0)
    precio_unitario: float = Field(..., ge=0)
    color: str | None = None
    talla: str | None = None
    categoria: str | None = None
    material: str | None = None

    @field_validator("precio_unitario")
    @classmethod
    def validar_precio(cls, valor: float) -> float:
        return round(float(valor), 2)


class CompraCreate(CamelModel):
    """Datos necesarios para registrar una compra."""

    proveedor_id: int | str
    metodo_pago: str = Field(default="Transferencia")
    detalles: list[CompraDetalleCreate] = Field(..., min_length=1)
    observaciones: str | None = Field(default=None, max_length=500)
    # Toda compra nueva se registra como Registrada (suma stock); el backend lo fuerza.
    estado: str = Field(default=ESTADO_POR_DEFECTO)
    tipo_compra: str = Field(default="Productos")
    fecha: date | None = Field(default=None)

    @field_validator("fecha")
    @classmethod
    def validar_fecha(cls, valor: date | None) -> date | None:
        if valor is None:
            return None
        if valor > fecha_hoy_colombia():
            raise ValueError("No se permiten fechas futuras para la compra.")
        return valor

    @field_validator("estado", mode="before")
    @classmethod
    def validar_estado(cls, valor: str | None) -> str:
        if valor is None or not str(valor).strip():
            return ESTADO_POR_DEFECTO
        return normalizar_estado(valor)

    @field_validator("tipo_compra")
    @classmethod
    def validar_tipo(cls, valor: str) -> str:
        if valor not in TIPOS_COMPRA:
            raise ValueError(
                "El tipo de compra debe ser Productos o Insumos."
            )
        return valor


class CompraUpdate(CompraCreate):
    """Datos para reemplazar la información de una compra existente.

    El estado es opcional: si no se envía, la compra conserva su estado actual.
    """

    estado: str | None = Field(default=None)

    @field_validator("estado", mode="before")
    @classmethod
    def validar_estado(cls, valor: str | None) -> str | None:
        if valor is None or not str(valor).strip():
            return None
        return normalizar_estado(valor)


class CompraEstadoUpdate(CamelModel):
    """Datos para cambiar únicamente el estado de una compra."""

    estado: str

    @field_validator("estado")
    @classmethod
    def validar_estado(cls, valor: str) -> str:
        return normalizar_estado(valor)


class CompraDetalleResponse(CamelModel):
    """Información de un detalle registrado."""

    id: int
    producto_id: int | str
    producto_nombre: str
    cantidad: int
    precio_unitario: float
    subtotal: float
    color: str | None = None
    talla: str | None = None
    categoria: str | None = None
    material: str | None = None
    # Tipo del ítem: "Producto" o "Insumo"
    tipo_item: str | None = None


class CompraResponse(CamelModel):
    """Información de una compra registrada."""

    id: int
    fecha: date
    proveedor_id: int | str
    proveedor_nombre: str
    metodo_pago: str
    estado: str
    detalles: list[CompraDetalleResponse]
    total: float
    total_articulos: int
    observaciones: str | None = None
    tipo_compra: str = "Productos"
    id_empleado: int | None = None
    empleado: str | None = None


class CompraMetricasResponse(CamelModel):
    """Métricas y estadísticas del módulo de compras."""
    total_compras: int = 0
    compras_mes: int = 0
    monto_total: float = 0.0
    promedio: float = 0.0
    por_estado: dict[str, int] = Field(default_factory=dict)
    # Por tipo, solo compras Registradas (una compra mixta cuenta en ambos)
    compras_productos: int = 0
    monto_productos: float = 0.0
    compras_insumos: int = 0
    monto_insumos: float = 0.0


CompraPagina = Pagina[CompraResponse]
