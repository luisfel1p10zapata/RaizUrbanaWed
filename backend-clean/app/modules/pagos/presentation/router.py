"""Router FastAPI para la integración con Mercado Pago."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status  # type: ignore

from app.modules.accesos.presentation.dependencies import obtener_usuario_actual
from app.modules.pagos.application.schemas import (
    ConfigMercadoPagoResponse,
    CrearCheckoutMPRequest,
    CrearCheckoutMPResponse,
    VerificarPedidoMPResponse,
    WebhookMPResponse,
)
from app.modules.pagos.application.service import MercadoPagoService
from app.modules.pagos.domain.exceptions import (
    PagoConfiguracionError,
    PagoInvalidoError,
    PagoNoAutorizadoError,
    PagoPasarelaError,
    PagoVentaNoEncontradaError,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/pagos/mercadopago", tags=["Pagos - Mercado Pago"])


@router.get(
    "/config",
    response_model=ConfigMercadoPagoResponse,
    status_code=status.HTTP_200_OK,
    summary="Configuración pública del entorno de Mercado Pago (sandbox/producción)",
)
def obtener_config_mercadopago(
    _usuario_actual: dict[str, Any] = Depends(obtener_usuario_actual),
) -> ConfigMercadoPagoResponse:
    """Devuelve si el backend opera en entorno sandbox y si Mercado Pago está configurado."""
    return MercadoPagoService.obtener_config()


@router.post(
    "/checkout",
    response_model=CrearCheckoutMPResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Pagar el carrito con Mercado Pago (crea un pedido, no una venta)",
)
def crear_checkout_mercadopago(
    datos: CrearCheckoutMPRequest,
    usuario_actual: dict[str, Any] = Depends(obtener_usuario_actual),
) -> CrearCheckoutMPResponse:
    """Valida el stock del carrito, guarda el pedido (tb_pedido_pago) y crea la preferencia.

    La venta se registra solo cuando Mercado Pago aprueba el pago.
    """
    try:
        return MercadoPagoService().crear_checkout(datos, usuario_actual=usuario_actual)
    except PagoNoAutorizadoError as err:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(err)) from err
    except PagoInvalidoError as err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(err)) from err
    except PagoConfiguracionError as err:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(err)) from err
    except PagoPasarelaError as err:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(err)) from err


@router.post(
    "/pedidos/{pedido_id}/verificar",
    response_model=VerificarPedidoMPResponse,
    status_code=status.HTTP_200_OK,
    summary="Verificar en Mercado Pago el pago de un pedido",
)
def verificar_pedido_mercadopago(
    pedido_id: int,
    usuario_actual: dict[str, Any] = Depends(obtener_usuario_actual),
) -> VerificarPedidoMPResponse:
    """Respaldo del webhook: consulta el pago y, si fue aprobado, crea la venta (una sola vez)."""
    try:
        return MercadoPagoService().verificar_pedido(pedido_id, usuario_actual=usuario_actual)
    except PagoNoAutorizadoError as err:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(err)) from err
    except PagoVentaNoEncontradaError as err:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(err)) from err
    except PagoInvalidoError as err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(err)) from err
    except PagoConfiguracionError as err:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(err)) from err
    except PagoPasarelaError as err:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(err)) from err


@router.post(
    "/webhook",
    response_model=WebhookMPResponse,
    status_code=status.HTTP_200_OK,
    summary="Webhook de notificaciones de Mercado Pago",
)
async def webhook_mercadopago(request: Request) -> WebhookMPResponse:
    """Recibe notificaciones de Mercado Pago, consulta el pago real con MP_ACCESS_TOKEN
    y lo aplica al pedido: si está aprobado se crea la venta en Procesando.
    """
    try:
        payload: dict[str, Any] | None = await request.json()
    except Exception:
        payload = None

    query_params = {k: v for k, v in request.query_params.items()}
    servicio = MercadoPagoService()

    try:
        return servicio.procesar_webhook(payload=payload, query_params=query_params)
    except PagoConfiguracionError as err:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(err),
        ) from err
    except PagoPasarelaError as err:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(err),
        ) from err
    except (PagoInvalidoError, ValueError) as err:
        logger.warning("Regla de negocio al aplicar webhook MP: %s", err)
        return WebhookMPResponse(
            recibido=True,
            procesado=True,
            actualizado=False,
            mensaje=str(err),
        )
