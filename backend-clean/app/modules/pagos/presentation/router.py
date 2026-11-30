"""Router FastAPI para la integración con Mercado Pago (Sandbox)."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status  # type: ignore

from app.modules.accesos.presentation.dependencies import exigir_permiso
from app.modules.pagos.application.schemas import (
    CrearPreferenciaMPRequest,
    CrearPreferenciaMPResponse,
    WebhookMPResponse,
)
from app.modules.pagos.application.service import MercadoPagoService
from app.modules.pagos.domain.exceptions import (
    PagoConfiguracionError,
    PagoConflictoError,
    PagoInvalidoError,
    PagoPasarelaError,
    PagoVentaNoEncontradaError,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/pagos/mercadopago", tags=["Pagos - Mercado Pago"])

permiso_ventas = exigir_permiso("Ventas")


@router.post(
    "/crear",
    response_model=CrearPreferenciaMPResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear preferencia de pago en Mercado Pago (Sandbox)",
)
def crear_preferencia_mercadopago(
    datos: CrearPreferenciaMPRequest,
    _usuario: dict[str, Any] = Depends(permiso_ventas),
) -> CrearPreferenciaMPResponse:
    """Crea una preferencia Checkout Pro en modo prueba vinculada por external_reference al ID de la venta."""
    servicio = MercadoPagoService()
    try:
        return servicio.crear_preferencia(datos)
    except PagoVentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err),
        ) from err
    except PagoInvalidoError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err),
        ) from err
    except PagoConflictoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err),
        ) from err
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


@router.post(
    "/webhook",
    response_model=WebhookMPResponse,
    status_code=status.HTTP_200_OK,
    summary="Webhook de notificaciones de Mercado Pago",
)
async def webhook_mercadopago(request: Request) -> WebhookMPResponse:
    """Recibe notificaciones de Mercado Pago, consulta el pago real con MP_ACCESS_TOKEN
    y actualiza el estado de la venta en PostgreSQL únicamente si status == 'approved'.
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
    except ValueError as err:
        logger.warning("Regla de negocio al actualizar venta desde webhook MP: %s", err)
        return WebhookMPResponse(
            recibido=True,
            procesado=True,
            actualizado=False,
            mensaje=str(err),
        )
