"""Esquemas Pydantic (DTOs) para pagos con Mercado Pago."""

from typing import Any

from pydantic import Field

from app.shared.schemas import CamelModel


class CrearCheckoutMPRequest(CamelModel):
    """Inicia el pago del carrito del usuario autenticado (no crea venta)."""

    moneda: str = Field(default="COP", min_length=3, max_length=3)
    frontend_url: str | None = Field(
        default=None,
        max_length=255,
        description="URL base del frontend para back_urls (opcional)",
    )
    return_path: str | None = Field(
        default=None,
        max_length=120,
        description="Ruta interna de retorno en el frontend (/carrito o /checkout)",
    )


class CrearCheckoutMPResponse(CamelModel):
    """Respuesta segura al frontend (jamás incluye MP_ACCESS_TOKEN)."""

    preference_id: str
    init_point: str | None = None
    sandbox_init_point: str | None = None
    checkout_url: str
    pedido_id: int
    referencia: str
    monto: float
    moneda: str
    sandbox: bool = True


class WebhookMPResponse(CamelModel):
    """Respuesta estándar del webhook de Mercado Pago."""

    recibido: bool = True
    procesado: bool = False
    actualizado: bool = False
    payment_id: str | None = None
    status: str | None = None
    pedido_id: int | None = None
    venta_id: int | None = None
    mensaje: str = "OK"


class ConfigMercadoPagoResponse(CamelModel):
    """Configuración pública del entorno de Mercado Pago (sin exponer secretos)."""

    sandbox: bool = False
    configurado: bool = False


class VerificarPedidoMPResponse(CamelModel):
    """Resultado de consultar en Mercado Pago el pago de un pedido."""

    pedido_id: int
    referencia: str
    estado_pedido: str
    venta_id: int | None = None
    codigo_venta: str | None = None
    venta_creada: bool = False
    payment_id: str | None = None
    status: str | None = None
    faltantes: list[dict[str, Any]] | None = None
    sandbox: bool = False
    mensaje: str = "OK"
