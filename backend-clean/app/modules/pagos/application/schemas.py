"""Esquemas Pydantic (DTOs) para pagos con Mercado Pago."""

from pydantic import Field

from app.shared.schemas import CamelModel


class CrearPreferenciaMPRequest(CamelModel):
    """Datos mínimos para iniciar un cobro Checkout Pro en modo prueba."""

    venta_id: int = Field(..., gt=0, description="ID de la venta en PostgreSQL (tb_ventas)")
    moneda: str = Field(default="COP", min_length=3, max_length=3)
    frontend_url: str | None = Field(
        default=None,
        max_length=255,
        description="URL base del frontend para back_urls (opcional)",
    )


class CrearPreferenciaMPResponse(CamelModel):
    """Respuesta segura al frontend (jamás incluye MP_ACCESS_TOKEN)."""

    preference_id: str
    init_point: str | None = None
    sandbox_init_point: str | None = None
    checkout_url: str
    venta_id: int
    codigo_venta: str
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
    venta_id: int | None = None
    mensaje: str = "OK"
