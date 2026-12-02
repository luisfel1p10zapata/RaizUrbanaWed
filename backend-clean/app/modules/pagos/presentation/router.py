"""Router FastAPI para la integración con Mercado Pago."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status  # type: ignore

from app.modules.accesos.presentation.dependencies import obtener_usuario_actual
from app.modules.pagos.application.schemas import (
    ConfigMercadoPagoResponse,
    CrearPreferenciaMPRequest,
    CrearPreferenciaMPResponse,
    VerificarPagoMPResponse,
    WebhookMPResponse,
)
from app.modules.pagos.application.service import MercadoPagoService
from app.modules.pagos.domain.exceptions import (
    PagoConfiguracionError,
    PagoConflictoError,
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
    "/crear",
    response_model=CrearPreferenciaMPResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear preferencia de pago en Mercado Pago",
)
def crear_preferencia_mercadopago(
    datos: CrearPreferenciaMPRequest,
    usuario_actual: dict[str, Any] = Depends(obtener_usuario_actual),
) -> CrearPreferenciaMPResponse:
    """Crea una preferencia Checkout Pro vinculada por external_reference al ID de la venta.

    Permite cobrar cualquier venta a usuarios con permiso 'Ventas' o 'Acceso Total',
    y permite a un cliente autenticado iniciar el pago de su propia venta.
    """
    servicio = MercadoPagoService()
    try:
        return servicio.crear_preferencia(datos, usuario_actual=usuario_actual)
    except PagoNoAutorizadoError as err:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(err),
        ) from err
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
    "/verificar/{venta_id}",
    response_model=VerificarPagoMPResponse,
    status_code=status.HTTP_200_OK,
    summary="Verificar y sincronizar estado de pago en Mercado Pago",
)
def verificar_pago_mercadopago(
    venta_id: int,
    usuario_actual: dict[str, Any] = Depends(obtener_usuario_actual),
) -> VerificarPagoMPResponse:
    """Consulta en Mercado Pago el estado del pago de la venta y la actualiza si ya fue aprobado."""
    servicio = MercadoPagoService()
    try:
        return servicio.verificar_y_sincronizar_pago(venta_id, usuario_actual=usuario_actual)
    except PagoNoAutorizadoError as err:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(err),
        ) from err
    except PagoVentaNoEncontradaError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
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
