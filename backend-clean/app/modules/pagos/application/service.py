"""Servicios / casos de uso de integración con Mercado Pago (Sandbox)."""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any

import mercadopago  # type: ignore

from app.core.config import leer_variable_entorno, settings
from app.modules.pagos.application.schemas import (
    CrearPreferenciaMPRequest,
    CrearPreferenciaMPResponse,
    WebhookMPResponse,
)
from app.modules.pagos.domain.exceptions import (
    PagoConfiguracionError,
    PagoConflictoError,
    PagoInvalidoError,
    PagoPasarelaError,
    PagoVentaNoEncontradaError,
)
from app.modules.ventas.domain.exceptions import VentaConflictoError
from app.modules.ventas.domain.reglas import normalizar_nombre
from app.modules.ventas.infrastructure.venta_repository import VentaRepository

logger = logging.getLogger(__name__)
uvicorn_logger = logging.getLogger("uvicorn.error")


class MercadoPagoService:
    """Gestiona la creación de preferencias Checkout Pro y la verificación de webhooks."""

    def __init__(self, venta_repo=None):
        self._venta_repo = venta_repo or VentaRepository()

    @staticmethod
    def _obtener_access_token() -> str:
        """Lee MP_ACCESS_TOKEN exclusivamente desde el entorno del backend."""
        token = (os.getenv("MP_ACCESS_TOKEN") or settings.MP_ACCESS_TOKEN or "").strip()
        if not token:
            raise PagoConfiguracionError(
                "MP_ACCESS_TOKEN no está configurado en el servidor (backend-clean/.env)."
            )
        return token

    @staticmethod
    def _es_modo_sandbox(access_token: str) -> bool:
        if access_token.startswith("TEST-"):
            return True
        return bool(settings.MP_SANDBOX)

    @staticmethod
    def _normalizar_frontend_url(frontend_url: str | None) -> str:
        raw = (frontend_url or settings.FRONTEND_URL or "http://localhost:5173").strip().rstrip("/")
        if not re.match(r"^https?://[^\s/]+", raw, flags=re.IGNORECASE):
            return "http://localhost:5173"
        return raw

    def crear_preferencia(
        self, datos: CrearPreferenciaMPRequest
    ) -> CrearPreferenciaMPResponse:
        """Valida la venta real en PostgreSQL y crea una preferencia de cobro en Mercado Pago."""
        access_token = self._obtener_access_token()

        venta = self._venta_repo.obtener_por_id(datos.venta_id)
        if not venta:
            raise PagoVentaNoEncontradaError(
                f"No existe la venta con ID {datos.venta_id}."
            )

        estado_venta = normalizar_nombre(venta.get("estado_venta"))
        estado_pago_raw = venta.get("estado_pago")
        estado_pago = normalizar_nombre(
            estado_pago_raw.value
            if hasattr(estado_pago_raw, "value")
            else estado_pago_raw or ""
        )

        if estado_venta == "cancelada":
            raise PagoInvalidoError(
                "No se puede iniciar un cobro para una venta cancelada."
            )

        if estado_venta in ("procesando", "completada") or estado_pago == "pagado":
            raise PagoConflictoError(
                "Esta venta ya se encuentra pagada, en procesamiento o completada."
            )

        if estado_venta != "pendiente":
            raise PagoInvalidoError(
                "Solo se puede iniciar un cobro de Mercado Pago para una venta en estado Pendiente."
            )

        monto_raw = venta.get("total")
        if monto_raw is None:
            raise PagoInvalidoError(
                "El monto de la venta no es válido para generar el cobro."
            )

        moneda = (datos.moneda or "COP").strip().upper() or "COP"
        if len(moneda) != 3 or not moneda.isalpha():
            moneda = "COP"

        monto_total = (
            float(int(round(float(monto_raw))))
            if moneda == "COP"
            else round(float(monto_raw), 2)
        )
        if monto_total <= 0:
            raise PagoInvalidoError(
                "El monto de la venta debe ser mayor a cero para generar el cobro."
            )

        es_sandbox = self._es_modo_sandbox(access_token)

        # Construir ítems reales desde PostgreSQL (quantity int, unit_price limpio > 0, currency_id COP)
        mp_items: list[dict[str, Any]] = []
        suma_items = 0.0
        for it in venta.get("items") or []:
            cant_raw = it.get("cantidad")
            prod = it.get("producto") or {}
            precio_raw = prod.get("precio")
            if cant_raw is None or precio_raw is None:
                continue

            cant = int(cant_raw)
            precio_unit = (
                float(int(round(float(precio_raw))))
                if moneda == "COP"
                else round(float(precio_raw), 2)
            )
            if cant <= 0 or precio_unit <= 0:
                continue

            nombre_prod = str(prod.get("nombre") or "Producto Raíz Urbana").strip()
            talla = str(it.get("talla") or "").strip()
            color = str(it.get("color") or "").strip()
            detalle_var = " / ".join(p for p in (talla, color) if p)
            titulo = f"{nombre_prod} ({detalle_var})" if detalle_var else nombre_prod

            mp_items.append(
                {
                    "id": str(it.get("id_producto_vari") or prod.get("id") or datos.venta_id),
                    "title": titulo[:250],
                    "quantity": int(cant),
                    "currency_id": moneda,
                    "unit_price": float(precio_unit),
                }
            )
            suma_items += precio_unit * cant

        # Respaldo seguro si no hay detalle o si difiere del total persistido en tb_ventas
        if not mp_items or abs(round(suma_items, 2) - monto_total) > 1.0:
            mp_items = [
                {
                    "id": str(datos.venta_id),
                    "title": f"Venta #{venta.get('codigo') or datos.venta_id} - Raíz Urbana",
                    "quantity": 1,
                    "currency_id": moneda,
                    "unit_price": float(monto_total),
                }
            ]

        frontend_base = self._normalizar_frontend_url(datos.frontend_url)
        es_frontend_local = (
            "localhost" in frontend_base.lower()
            or "127.0.0.1" in frontend_base.lower()
        )
        back_urls = {
            "success": f"{frontend_base}/ventas?mp_status=approved&venta_id={datos.venta_id}",
            "pending": f"{frontend_base}/ventas?mp_status=pending&venta_id={datos.venta_id}",
            "failure": f"{frontend_base}/ventas?mp_status=failure&venta_id={datos.venta_id}",
        }

        preference_payload: dict[str, Any] = {
            "items": mp_items,
            "external_reference": str(datos.venta_id),
            "statement_descriptor": "RAIZ URBANA",
            "back_urls": back_urls,
            "metadata": {
                "venta_id": int(datos.venta_id),
                "codigo_venta": str(venta.get("codigo") or f"{datos.venta_id:03d}"),
            },
        }

        # Nunca enviar auto_return en localhost / 127.0.0.1 (causa errores en Checkout Pro Sandbox)
        if frontend_base.lower().startswith("https://") and not es_frontend_local:
            preference_payload["auto_return"] = "approved"

        # Leer MP_WEBHOOK_URL de forma fresca desde backend-clean/.env / os.getenv / settings
        webhook_url = (
            leer_variable_entorno("MP_WEBHOOK_URL")
            or os.getenv("MP_WEBHOOK_URL")
            or settings.MP_WEBHOOK_URL
            or ""
        ).strip().strip('"').strip("'")

        if webhook_url:
            if (
                webhook_url.lower().startswith("https://")
                and "localhost" not in webhook_url.lower()
                and "127.0.0.1" not in webhook_url.lower()
            ):
                preference_payload["notification_url"] = webhook_url
                uvicorn_logger.info(
                    "[MercadoPago] notification_url incluida: %s",
                    webhook_url,
                )
            else:
                uvicorn_logger.warning(
                    "[MercadoPago] MP_WEBHOOK_URL ignorada porque debe ser una URL pública HTTPS (actual: %s).",
                    webhook_url,
                )
        else:
            uvicorn_logger.info(
                "[MercadoPago] MP_WEBHOOK_URL no tiene valor en backend-clean/.env; se omite notification_url."
            )

        # En modo sandbox NO enviar datos/correo real del vendedor o cliente que puedan chocar con la cuenta dueña.
        # Si se configura MP_TEST_PAYER_EMAIL se usa; de lo contrario se omite payer para que el usuario lo ingrese en Checkout Pro.
        if es_sandbox:
            test_payer_email = (os.getenv("MP_TEST_PAYER_EMAIL") or "").strip()
            if test_payer_email and "@" in test_payer_email:
                preference_payload["payer"] = {"email": test_payer_email}
        else:
            cliente = venta.get("cliente") or {}
            correo_cliente = str(cliente.get("email") or "").strip()
            nombre_cliente = str(cliente.get("nombre") or "").strip()
            payer: dict[str, Any] = {}
            if nombre_cliente:
                payer["name"] = nombre_cliente[:120]
            if correo_cliente and "@" in correo_cliente and "." in correo_cliente.split("@")[-1]:
                payer["email"] = correo_cliente
            if payer:
                preference_payload["payer"] = payer

        payload_log = json.dumps(preference_payload, ensure_ascii=False)
        logger.info("[MercadoPago] Payload preference_data: %s", payload_log)
        uvicorn_logger.info("[MercadoPago] Payload preference_data: %s", payload_log)

        try:
            sdk = mercadopago.SDK(access_token)
            resultado = sdk.preference().create(preference_payload)
        except Exception as err:
            logger.exception("Error de red o SDK al crear preferencia en Mercado Pago.")
            raise PagoPasarelaError(
                "No fue posible conectar con Mercado Pago para generar el enlace de pago."
            ) from err

        status_code = resultado.get("status") if isinstance(resultado, dict) else None
        resp_body = resultado.get("response") if isinstance(resultado, dict) else None

        resumen_resp = {
            "status": status_code,
            "response": resp_body,
        }
        resp_log = json.dumps(resumen_resp, ensure_ascii=False, default=str)
        logger.info("[MercadoPago] Respuesta sdk.preference().create: %s", resp_log)
        uvicorn_logger.info("[MercadoPago] Respuesta sdk.preference().create: %s", resp_log)

        if status_code not in (200, 201) or not isinstance(resp_body, dict) or not resp_body.get("id"):
            detalle_mp = ""
            if isinstance(resp_body, dict):
                detalle_mp = str(resp_body.get("message") or resp_body.get("error") or "")
            logger.error(
                "Mercado Pago rechazó creación de preferencia (HTTP %s): %s",
                status_code,
                detalle_mp,
            )
            raise PagoPasarelaError(
                detalle_mp or f"Mercado Pago rechazó la creación de la orden (HTTP {status_code})."
            )

        init_point = resp_body.get("init_point")
        sandbox_init_point = resp_body.get("sandbox_init_point")

        # En credenciales modernas APP_USR- (incluidas cuentas de prueba de Mercado Pago),
        # sandbox_init_point está deprecado y suele redirigir a /fatal/; init_point abre Checkout Pro
        # en el entorno correspondiente al token sin fallar. Solo preferir sandbox_init_point para tokens TEST-.
        if access_token.startswith("TEST-") and sandbox_init_point:
            checkout_url = sandbox_init_point
        else:
            checkout_url = init_point or sandbox_init_point

        if not checkout_url:
            raise PagoPasarelaError(
                "Mercado Pago no devolvió una URL válida de checkout."
            )

        # Guardar preferencia en tb_ventas para trazabilidad (no bloqueante si el repo es mock/sin columnas)
        if hasattr(self._venta_repo, "registrar_trazabilidad_mp"):
            try:
                self._venta_repo.registrar_trazabilidad_mp(
                    datos.venta_id,
                    preference_id=str(resp_body["id"]),
                    mp_status="pending",
                )
            except Exception as err:
                logger.warning("No se pudo guardar mp_preference_id en tb_ventas: %s", err)

        return CrearPreferenciaMPResponse(
            preference_id=str(resp_body["id"]),
            init_point=init_point,
            sandbox_init_point=sandbox_init_point,
            checkout_url=str(checkout_url),
            venta_id=datos.venta_id,
            codigo_venta=str(venta.get("codigo") or f"{datos.venta_id:03d}"),
            monto=monto_total,
            moneda=moneda,
            sandbox=es_sandbox,
        )

    @staticmethod
    def extraer_datos_webhook(
        payload: dict[str, Any] | None,
        query_params: dict[str, str],
    ) -> tuple[str | None, str | None]:
        """Extrae (topic, payment_id) soportando los distintos formatos de webhook de MP."""
        body = payload if isinstance(payload, dict) else {}

        topic = (
            body.get("type")
            or body.get("topic")
            or query_params.get("type")
            or query_params.get("topic")
            or ""
        )
        topic_limpio = str(topic).strip().lower()

        payment_id: Any = None
        data_obj = body.get("data")
        if isinstance(data_obj, dict) and data_obj.get("id") is not None:
            payment_id = data_obj.get("id")

        if payment_id is None:
            payment_id = (
                query_params.get("data.id")
                or query_params.get("id")
                or body.get("id")
            )

        # Formato IPN clásico: resource = "https://api.mercadopago.com/v1/payments/12345" o "12345"
        if payment_id is None and body.get("resource"):
            recurso = str(body.get("resource")).strip()
            match = re.search(r"(\d+)$", recurso)
            if match:
                payment_id = match.group(1)

        payment_id_str = str(payment_id).strip() if payment_id is not None else None
        if payment_id_str and not payment_id_str.isdigit():
            # Si vino un resource URL con dígitos al final, extraer solo el ID numérico
            match = re.search(r"(\d+)$", payment_id_str)
            payment_id_str = match.group(1) if match else None

        return (topic_limpio or None), payment_id_str

    def procesar_webhook(
        self,
        payload: dict[str, Any] | None,
        query_params: dict[str, str],
    ) -> WebhookMPResponse:
        """Verifica el estado real del pago en Mercado Pago y actualiza PostgreSQL solo si status == 'approved'."""
        topic, payment_id = self.extraer_datos_webhook(payload, query_params)

        if not payment_id:
            return WebhookMPResponse(
                recibido=True,
                procesado=False,
                actualizado=False,
                mensaje="Notificación recibida sin payment_id numérico.",
            )

        if topic and topic not in ("payment", "payments"):
            return WebhookMPResponse(
                recibido=True,
                procesado=False,
                actualizado=False,
                payment_id=payment_id,
                mensaje=f"Evento '{topic}' ignorado (solo se procesan pagos).",
            )

        access_token = self._obtener_access_token()

        try:
            sdk = mercadopago.SDK(access_token)
            resultado = sdk.payment().get(int(payment_id))
        except Exception as err:
            logger.exception("Error consultando pago %s en Mercado Pago.", payment_id)
            raise PagoPasarelaError(
                "No fue posible consultar el estado del pago en Mercado Pago."
            ) from err

        status_code = resultado.get("status") if isinstance(resultado, dict) else None
        payment_data = resultado.get("response") if isinstance(resultado, dict) else None

        if status_code != 200 or not isinstance(payment_data, dict):
            logger.warning(
                "Mercado Pago no devolvió el pago %s (HTTP %s).",
                payment_id,
                status_code,
            )
            return WebhookMPResponse(
                recibido=True,
                procesado=False,
                actualizado=False,
                payment_id=payment_id,
                mensaje=f"Pago {payment_id} no encontrado o aún no disponible en Mercado Pago.",
            )

        mp_status = str(payment_data.get("status") or "").strip().lower()
        ext_ref = str(payment_data.get("external_reference") or "").strip()
        venta_id = int(ext_ref) if ext_ref.isdigit() else None

        if mp_status != "approved":
            if venta_id and hasattr(self._venta_repo, "registrar_trazabilidad_mp"):
                try:
                    self._venta_repo.registrar_trazabilidad_mp(
                        venta_id,
                        payment_id=payment_id,
                        mp_status=mp_status,
                        marcar_fecha_pago=False,
                    )
                except Exception as err:
                    logger.warning("No se pudo registrar estado MP '%s' en tb_ventas: %s", mp_status, err)
            return WebhookMPResponse(
                recibido=True,
                procesado=True,
                actualizado=False,
                payment_id=payment_id,
                status=mp_status,
                venta_id=venta_id,
                mensaje=f"Pago en estado '{mp_status}'; la venta no se marca como pagada.",
            )

        if not venta_id:
            return WebhookMPResponse(
                recibido=True,
                procesado=True,
                actualizado=False,
                payment_id=payment_id,
                status=mp_status,
                mensaje="Pago aprobado sin external_reference válido vinculado a una venta.",
            )

        venta = self._venta_repo.obtener_por_id(venta_id)
        if not venta:
            return WebhookMPResponse(
                recibido=True,
                procesado=True,
                actualizado=False,
                payment_id=payment_id,
                status=mp_status,
                venta_id=venta_id,
                mensaje=f"Venta {venta_id} no encontrada en PostgreSQL.",
            )

        estado_actual = normalizar_nombre(venta.get("estado_venta"))
        if estado_actual in ("procesando", "completada"):
            return WebhookMPResponse(
                recibido=True,
                procesado=True,
                actualizado=False,
                payment_id=payment_id,
                status=mp_status,
                venta_id=venta_id,
                mensaje=f"La venta ya se encontraba pagada en estado '{venta.get('estado_venta')}'.",
            )

        if estado_actual == "cancelada":
            return WebhookMPResponse(
                recibido=True,
                procesado=True,
                actualizado=False,
                payment_id=payment_id,
                status=mp_status,
                venta_id=venta_id,
                mensaje="La venta está cancelada; no se modificó su estado.",
            )

        # Actualizar estado de venta a Procesando (estadoPago = Pagado) vía webhook de Mercado Pago
        try:
            if hasattr(self._venta_repo, "cambiar_estado"):
                self._venta_repo.cambiar_estado(
                    venta_id,
                    "Procesando",
                    origen_operacion="webhook_mp",
                )
            else:
                self._venta_repo.actualizar(
                    venta_id,
                    {"estado_venta": "Procesando"},
                )
        except VentaConflictoError as err:
            logger.warning("Conflicto al aplicar webhook MP en venta %s: %s", venta_id, err)
            return WebhookMPResponse(
                recibido=True,
                procesado=True,
                actualizado=False,
                payment_id=payment_id,
                status=mp_status,
                venta_id=venta_id,
                mensaje=str(err),
            )

        # Persistir referencia de pago aprobado de Mercado Pago en tb_ventas
        if hasattr(self._venta_repo, "registrar_trazabilidad_mp"):
            try:
                self._venta_repo.registrar_trazabilidad_mp(
                    venta_id,
                    payment_id=payment_id,
                    mp_status=mp_status,
                    marcar_fecha_pago=True,
                )
            except Exception as err:
                logger.warning("No se pudo registrar mp_payment_id en tb_ventas: %s", err)

        return WebhookMPResponse(
            recibido=True,
            procesado=True,
            actualizado=True,
            payment_id=payment_id,
            status=mp_status,
            venta_id=venta_id,
            mensaje=f"Pago aprobado confirmado y venta #{venta_id} actualizada a Procesando (Pagado).",
        )
