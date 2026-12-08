"""Servicios / casos de uso de integración con Mercado Pago (Sandbox).

Una venta solo existe si está pagada: al ir a pagar se guarda un pedido (tb_pedido_pago)
y la venta se crea cuando Mercado Pago aprueba el pago.
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any

import mercadopago  # type: ignore

from app.core.config import leer_variable_entorno, settings
from app.modules.pagos.application.schemas import (
    ConfigMercadoPagoResponse,
    CrearCheckoutMPRequest,
    CrearCheckoutMPResponse,
    VerificarPedidoMPResponse,
    WebhookMPResponse,
)
from app.modules.pagos.domain.exceptions import (
    PagoConfiguracionError,
    PagoNoAutorizadoError,
    PagoPasarelaError,
    PagoVentaNoEncontradaError,
)
from app.modules.pagos.infrastructure.pedido_pago_repository import PedidoPagoRepository

logger = logging.getLogger(__name__)
uvicorn_logger = logging.getLogger("uvicorn.error")

# Prefijo del external_reference: el pago se vincula a un pedido, no a una venta
PREFIJO_PEDIDO = "PED-"


class MercadoPagoService:
    """Cobro con Checkout Pro: pedido → preferencia → pago aprobado → venta."""

    def __init__(self, pedido_repo=None):
        self._pedido_repo = pedido_repo or PedidoPagoRepository()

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

    @classmethod
    def obtener_config(cls) -> ConfigMercadoPagoResponse:
        """Devuelve si el entorno actual de Mercado Pago opera en sandbox y si está configurado."""
        token = (os.getenv("MP_ACCESS_TOKEN") or settings.MP_ACCESS_TOKEN or "").strip()
        return ConfigMercadoPagoResponse(
            sandbox=cls._es_modo_sandbox(token),
            configurado=bool(token),
        )

    @staticmethod
    def _normalizar_frontend_url(frontend_url: str | None) -> str:
        raw = (frontend_url or settings.FRONTEND_URL or "http://localhost:5173").strip().rstrip("/")
        if not re.match(r"^https?://[^\s/]+", raw, flags=re.IGNORECASE):
            return "http://localhost:5173"
        return raw

    @staticmethod
    def _normalizar_return_path(return_path: str | None) -> str:
        ruta = (return_path or "/carrito").strip()
        if ruta in ("/carrito", "/checkout"):
            return ruta
        return "/carrito"

    @staticmethod
    def _es_personal_ventas(usuario_actual: dict[str, Any] | None) -> bool:
        permisos = {
            str(p or "").strip().lower()
            for p in ((usuario_actual or {}).get("permisos") or [])
        }
        return "ventas" in permisos or "acceso total" in permisos

    @classmethod
    def _usuario_puede_ver_pedido(
        cls,
        usuario_actual: dict[str, Any] | None,
        pedido: dict[str, Any],
    ) -> bool:
        if usuario_actual is None or cls._es_personal_ventas(usuario_actual):
            return True
        try:
            if pedido.get("id_usuario") is not None and int(pedido["id_usuario"]) == int(usuario_actual.get("id")):
                return True
            id_cliente_sesion = usuario_actual.get("id_cliente")
            return id_cliente_sesion is not None and int(pedido["id_cliente"]) == int(id_cliente_sesion)
        except (TypeError, ValueError):
            return False

    @staticmethod
    def referencia_pedido(id_pedido: int) -> str:
        """external_reference que se envía a Mercado Pago para identificar el pedido."""
        return f"{PREFIJO_PEDIDO}{int(id_pedido)}"

    @staticmethod
    def extraer_id_pedido(external_reference: str | None) -> int | None:
        ref = str(external_reference or "").strip().upper()
        if ref.startswith(PREFIJO_PEDIDO) and ref[len(PREFIJO_PEDIDO):].isdigit():
            return int(ref[len(PREFIJO_PEDIDO):])
        return None

    def crear_checkout(
        self,
        datos: CrearCheckoutMPRequest,
        usuario_actual: dict[str, Any],
    ) -> CrearCheckoutMPResponse:
        """Valida el stock del carrito, guarda el pedido y crea la preferencia Checkout Pro.

        No crea ninguna venta ni descuenta stock: eso ocurre cuando el pago es aprobado.
        """
        access_token = self._obtener_access_token()
        id_usuario = usuario_actual.get("id")
        if not id_usuario:
            raise PagoNoAutorizadoError("Debes iniciar sesión para pagar tu pedido.")

        moneda = (datos.moneda or "COP").upper()
        pedido = self._pedido_repo.crear_desde_carrito(int(id_usuario))
        id_pedido = int(pedido["id"])
        referencia = self.referencia_pedido(id_pedido)
        monto_total = round(float(pedido.get("total") or 0), 2)
        es_sandbox = self._es_modo_sandbox(access_token)

        # Ítems desde la foto del carrito guardada en el pedido (precio del momento)
        mp_items: list[dict[str, Any]] = []
        suma_items = 0.0
        for it in pedido.get("detalles") or []:
            cant = int(it.get("cantidad") or 0)
            precio_raw = float(it.get("precio_unitario") or 0)
            precio_unit = float(int(round(precio_raw))) if moneda == "COP" else round(precio_raw, 2)
            if cant <= 0 or precio_unit <= 0:
                continue
            nombre_prod = str(it.get("nombre") or "Producto Raíz Urbana").strip()
            detalle_var = " / ".join(
                p for p in (str(it.get("talla") or "").strip(), str(it.get("color") or "").strip()) if p
            )
            titulo = f"{nombre_prod} ({detalle_var})" if detalle_var else nombre_prod
            mp_items.append(
                {
                    "id": str(it.get("id_producto_vari") or id_pedido),
                    "title": titulo[:250],
                    "quantity": cant,
                    "currency_id": moneda,
                    "unit_price": precio_unit,
                }
            )
            suma_items += precio_unit * cant

        if not mp_items or abs(round(suma_items, 2) - monto_total) > 1.0:
            mp_items = [
                {
                    "id": referencia,
                    "title": f"Pedido {referencia} - Raíz Urbana",
                    "quantity": 1,
                    "currency_id": moneda,
                    "unit_price": float(monto_total),
                }
            ]

        frontend_base = self._normalizar_frontend_url(datos.frontend_url)
        ruta_retorno = self._normalizar_return_path(datos.return_path or "/carrito")
        es_frontend_local = "localhost" in frontend_base.lower() or "127.0.0.1" in frontend_base.lower()
        back_urls = {
            clave: f"{frontend_base}{ruta_retorno}?mp_status={valor}&pedido_id={id_pedido}"
            for clave, valor in (("success", "approved"), ("pending", "pending"), ("failure", "failure"))
        }

        preference_payload: dict[str, Any] = {
            "items": mp_items,
            "external_reference": referencia,
            "statement_descriptor": "RAIZ URBANA",
            "back_urls": back_urls,
            "metadata": {"pedido_id": id_pedido},
        }

        # Nunca enviar auto_return en localhost / 127.0.0.1 (causa errores en Checkout Pro Sandbox)
        if frontend_base.lower().startswith("https://") and not es_frontend_local:
            preference_payload["auto_return"] = "approved"

        webhook_url = self._obtener_webhook_url()
        if webhook_url:
            preference_payload["notification_url"] = webhook_url

        # En sandbox no se envían datos reales del cliente (chocan con la cuenta de prueba)
        if es_sandbox:
            test_payer_email = (os.getenv("MP_TEST_PAYER_EMAIL") or "").strip()
            if test_payer_email and "@" in test_payer_email:
                preference_payload["payer"] = {"email": test_payer_email}
        else:
            payer: dict[str, Any] = {}
            nombre_cliente = str(pedido.get("cliente_nombre") or "").strip()
            correo_cliente = str(pedido.get("cliente_correo") or "").strip()
            if nombre_cliente:
                payer["name"] = nombre_cliente[:120]
            if correo_cliente and "@" in correo_cliente and "." in correo_cliente.split("@")[-1]:
                payer["email"] = correo_cliente
            if payer:
                preference_payload["payer"] = payer

        uvicorn_logger.info(
            "[MercadoPago] Preferencia para %s: %s",
            referencia,
            json.dumps(preference_payload, ensure_ascii=False),
        )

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

        if status_code not in (200, 201) or not isinstance(resp_body, dict) or not resp_body.get("id"):
            detalle_mp = ""
            if isinstance(resp_body, dict):
                detalle_mp = str(resp_body.get("message") or resp_body.get("error") or "")
            logger.error("Mercado Pago rechazó la preferencia (HTTP %s): %s", status_code, detalle_mp)
            raise PagoPasarelaError(
                detalle_mp or f"Mercado Pago rechazó la creación de la orden (HTTP {status_code})."
            )

        init_point = resp_body.get("init_point")
        sandbox_init_point = resp_body.get("sandbox_init_point")
        # Con credenciales APP_USR- sandbox_init_point está deprecado; solo se prefiere con tokens TEST-.
        if access_token.startswith("TEST-") and sandbox_init_point:
            checkout_url = sandbox_init_point
        else:
            checkout_url = init_point or sandbox_init_point
        if not checkout_url:
            raise PagoPasarelaError("Mercado Pago no devolvió una URL válida de checkout.")

        try:
            self._pedido_repo.registrar_preferencia(id_pedido, str(resp_body["id"]))
        except Exception as err:
            logger.warning("No se pudo guardar la preferencia del pedido %s: %s", id_pedido, err)

        return CrearCheckoutMPResponse(
            preference_id=str(resp_body["id"]),
            init_point=init_point,
            sandbox_init_point=sandbox_init_point,
            checkout_url=str(checkout_url),
            pedido_id=id_pedido,
            referencia=referencia,
            monto=monto_total,
            moneda=moneda,
            sandbox=es_sandbox,
        )

    @staticmethod
    def _obtener_webhook_url() -> str | None:
        """Lee MP_WEBHOOK_URL en caliente; solo se usa si es una URL pública HTTPS."""
        webhook_url = (
            leer_variable_entorno("MP_WEBHOOK_URL")
            or os.getenv("MP_WEBHOOK_URL")
            or settings.MP_WEBHOOK_URL
            or ""
        ).strip().strip('"').strip("'")
        if not webhook_url:
            return None
        url_min = webhook_url.lower()
        if url_min.startswith("https://") and "localhost" not in url_min and "127.0.0.1" not in url_min:
            return webhook_url
        uvicorn_logger.warning(
            "[MercadoPago] MP_WEBHOOK_URL ignorada: debe ser una URL pública HTTPS (actual: %s).",
            webhook_url,
        )
        return None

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
        """Consulta el pago real en Mercado Pago y lo aplica al pedido (PED-<id>).

        Si el pago está aprobado se crea la venta (una sola vez aunque el aviso se repita).
        """
        topic, payment_id = self.extraer_datos_webhook(payload, query_params)

        if not payment_id:
            return WebhookMPResponse(mensaje="Notificación recibida sin payment_id numérico.")

        if topic and topic not in ("payment", "payments"):
            return WebhookMPResponse(
                payment_id=payment_id,
                mensaje=f"Evento '{topic}' ignorado (solo se procesan pagos).",
            )

        access_token = self._obtener_access_token()
        try:
            sdk = mercadopago.SDK(access_token)
            resultado = sdk.payment().get(int(payment_id))
        except Exception as err:
            logger.exception("Error consultando pago %s en Mercado Pago.", payment_id)
            raise PagoPasarelaError("No fue posible consultar el estado del pago en Mercado Pago.") from err

        status_code = resultado.get("status") if isinstance(resultado, dict) else None
        payment_data = resultado.get("response") if isinstance(resultado, dict) else None
        if status_code != 200 or not isinstance(payment_data, dict):
            return WebhookMPResponse(
                payment_id=payment_id,
                mensaje=f"Pago {payment_id} no encontrado o aún no disponible en Mercado Pago.",
            )

        mp_status = str(payment_data.get("status") or "").strip().lower()
        id_pedido = self.extraer_id_pedido(payment_data.get("external_reference"))
        if not id_pedido:
            return WebhookMPResponse(
                procesado=True,
                payment_id=payment_id,
                status=mp_status,
                mensaje="El pago no corresponde a un pedido de la tienda (external_reference sin formato PED-<id>).",
            )

        res = self._pedido_repo.confirmar(id_pedido, payment_id, mp_status)
        return WebhookMPResponse(
            procesado=True,
            actualizado=bool(res["venta_creada"]),
            payment_id=payment_id,
            status=mp_status,
            pedido_id=id_pedido,
            venta_id=res["id_venta"],
            mensaje=self._mensaje_resultado(id_pedido, mp_status, res),
        )

    def verificar_pedido(
        self,
        id_pedido: int,
        usuario_actual: dict[str, Any] | None = None,
    ) -> VerificarPedidoMPResponse:
        """Consulta en Mercado Pago los pagos del pedido y aplica el resultado.

        Sirve de respaldo cuando el webhook no llega (por ejemplo, en localhost).
        """
        access_token = self._obtener_access_token()
        es_sandbox = self._es_modo_sandbox(access_token)

        pedido = self._pedido_repo.obtener(id_pedido)
        if not pedido:
            raise PagoVentaNoEncontradaError(f"No existe el pedido #{id_pedido}.")
        if not self._usuario_puede_ver_pedido(usuario_actual, pedido):
            raise PagoNoAutorizadoError("No tienes permiso para consultar este pedido.")

        # Ya resuelto: no se vuelve a consultar Mercado Pago
        if pedido["estado"] in ("Aprobado", "Rechazado", "Expirado"):
            return self._respuesta_pedido(pedido, es_sandbox, venta_creada=False)

        try:
            sdk = mercadopago.SDK(access_token)
            res_search = sdk.payment().search(
                {
                    "external_reference": self.referencia_pedido(id_pedido),
                    "sort": "date_created",
                    "criteria": "desc",
                    "limit": 10,
                }
            )
        except Exception as err:
            logger.exception("Error consultando pagos del pedido %s en Mercado Pago.", id_pedido)
            raise PagoPasarelaError("No fue posible consultar el estado del pago en Mercado Pago.") from err

        resultados: list[dict[str, Any]] = []
        if isinstance(res_search, dict) and res_search.get("status") == 200:
            body = res_search.get("response") or {}
            resultados = [p for p in (body.get("results") or []) if isinstance(p, dict)]

        pago = next(
            (p for p in resultados if str(p.get("status") or "").lower() == "approved"),
            resultados[0] if resultados else None,
        )
        if not pago:
            return self._respuesta_pedido(
                pedido, es_sandbox, venta_creada=False,
                mensaje=f"Mercado Pago aún no registra pagos para el pedido {self.referencia_pedido(id_pedido)}.",
            )

        payment_id = str(pago.get("id") or "").strip() or None
        mp_status = str(pago.get("status") or "").strip().lower() or "pending"
        res = self._pedido_repo.confirmar(id_pedido, payment_id, mp_status)
        pedido = self._pedido_repo.obtener(id_pedido) or pedido
        return self._respuesta_pedido(
            pedido, es_sandbox,
            venta_creada=bool(res["venta_creada"]),
            mensaje=self._mensaje_resultado(id_pedido, mp_status, res),
        )

    def _respuesta_pedido(
        self,
        pedido: dict[str, Any],
        es_sandbox: bool,
        venta_creada: bool,
        mensaje: str | None = None,
    ) -> VerificarPedidoMPResponse:
        id_venta = pedido.get("id_venta")
        faltantes = pedido.get("faltantes") or None
        if mensaje is None:
            mensaje = {
                "Aprobado": f"Pago aprobado. Tu pedido quedó registrado como la venta #{int(id_venta or 0):03d}.",
                "Rechazado": "Mercado Pago rechazó el pago. Tu carrito sigue disponible para intentarlo de nuevo.",
                "Expirado": "El pedido expiró sin pago. Tu carrito sigue disponible para intentarlo de nuevo.",
            }.get(pedido["estado"], "El pago aún no ha sido confirmado por Mercado Pago.")
        return VerificarPedidoMPResponse(
            pedido_id=int(pedido["id"]),
            referencia=self.referencia_pedido(int(pedido["id"])),
            estado_pedido=pedido["estado"],
            venta_id=id_venta,
            codigo_venta=f"{int(id_venta):03d}" if id_venta else None,
            venta_creada=venta_creada,
            payment_id=pedido.get("mp_payment_id"),
            status=pedido.get("mp_status"),
            faltantes=faltantes,
            sandbox=es_sandbox,
            mensaje=mensaje,
        )

    def _mensaje_resultado(self, id_pedido: int, mp_status: str, res: dict[str, Any]) -> str:
        ref = self.referencia_pedido(id_pedido)
        if res.get("id_venta"):
            codigo = f"{int(res['id_venta']):03d}"
            if res.get("faltantes"):
                return (
                    f"Pago aprobado. Tu pedido quedó registrado como la venta #{codigo}; "
                    "algunos productos se agotaron y la tienda se comunicará contigo."
                )
            if res.get("venta_creada"):
                return f"Pago aprobado. Tu pedido {ref} quedó registrado como la venta #{codigo}."
            return f"El pago ya estaba aplicado a la venta #{codigo}."
        etiquetas = {
            "pending": "pendiente de acreditación",
            "in_process": "en revisión por Mercado Pago",
            "authorized": "autorizado, pendiente de captura",
            "rejected": "rechazado",
            "cancelled": "cancelado",
            "refunded": "reembolsado",
            "charged_back": "contracargado",
        }
        return f"El pago del pedido {ref} está {etiquetas.get(mp_status, mp_status)}. No se registró ninguna venta."
