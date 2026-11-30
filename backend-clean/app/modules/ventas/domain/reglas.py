"""Reglas de negocio puras para el módulo de Ventas.

Identifica estados y métodos de pago por nombre normalizado (nunca por ID),
calcula la fecha actual en America/Bogota y valida la matriz de transiciones.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any
import unicodedata
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.modules.ventas.domain.exceptions import VentaConflictoError

ESTADOS_VENTA_CANONICOS: dict[str, str] = {
    "pendiente": "Pendiente",
    "procesando": "Procesando",
    "completada": "Completada",
    "cancelada": "Cancelada",
}

ESTADOS_MP_INICIADOS_O_APROBADOS = {
    "pending",
    "in_process",
    "authorized",
    "approved",
}


def normalizar_nombre(valor: Any) -> str:
    """Normaliza un texto (minúsculas, sin tildes y con espacios colapsados)."""
    raw = str(valor or "").strip().lower()
    sin_tildes = "".join(
        ch for ch in unicodedata.normalize("NFD", raw)
        if unicodedata.category(ch) != "Mn"
    )
    return " ".join(sin_tildes.split())


def hoy_colombia() -> date:
    """Retorna la fecha actual en zona horaria America/Bogota."""
    try:
        tz = ZoneInfo("America/Bogota")
    except ZoneInfoNotFoundError:
        tz = timezone(timedelta(hours=-5))
    return datetime.now(tz).date()


def resolver_estado_canonico(estado: Any) -> str | None:
    """Devuelve el nombre canónico si pertenece a los 4 estados válidos de Ventas."""
    return ESTADOS_VENTA_CANONICOS.get(normalizar_nombre(estado))


def es_metodo_efectivo(nombre: Any) -> bool:
    """Indica si el método de pago corresponde a Efectivo (por nombre normalizado)."""
    return normalizar_nombre(nombre) == "efectivo"


def es_metodo_mercado_pago(nombre: Any) -> bool:
    """Indica si el método de pago corresponde a Mercado Pago (por nombre normalizado)."""
    norm = normalizar_nombre(nombre)
    return norm == "mercado pago" or norm.replace(" ", "") == "mercadopago"


def es_metodo_permitido_panel(nombre: Any) -> bool:
    """Solo Efectivo y Mercado Pago están permitidos al registrar o cambiar método desde el panel."""
    return es_metodo_efectivo(nombre) or es_metodo_mercado_pago(nombre)


def tiene_pago_mp_iniciado_o_aprobado(venta: dict[str, Any]) -> bool:
    """Indica si la venta ya tiene una preferencia o pago de Mercado Pago iniciado o aprobado."""
    if str(venta.get("mp_preference_id") or "").strip():
        return True
    if str(venta.get("mp_payment_id") or "").strip():
        return True
    mp_status = normalizar_nombre(venta.get("mp_status"))
    return mp_status in ESTADOS_MP_INICIADOS_O_APROBADOS


def fue_pagada_por_mercado_pago(venta: dict[str, Any]) -> bool:
    """Determina si una venta fue pagada (o corresponde) a Mercado Pago.

    Considera el método de pago normalizado y también mp_payment_id o mp_status aprobado
    para cubrir ventas antiguas cobradas por Mercado Pago registradas con otro método.
    """
    if es_metodo_mercado_pago(venta.get("metodo_pago")):
        return True
    if str(venta.get("mp_payment_id") or "").strip():
        return True
    return normalizar_nombre(venta.get("mp_status")) == "approved"


def validar_transicion_estado(
    venta: dict[str, Any],
    estado_destino: Any,
    *,
    origen_operacion: str = "manual",
    tiene_devoluciones: bool = False,
) -> str:
    """Valida la transición de estado y retorna el nombre canónico destino.

    Lanza VentaConflictoError (HTTP 409) ante cualquier transición no permitida,
    incluyendo Registrada, Anulada, sin cambios, retrocesos o restricciones por método/devoluciones.
    """
    destino_canonico = resolver_estado_canonico(estado_destino)
    if not destino_canonico:
        raise VentaConflictoError(
            f"El estado '{str(estado_destino or '').strip()}' no es válido para el módulo de ventas."
        )

    actual_raw = str(venta.get("estado_venta") or "").strip()
    actual_norm = normalizar_nombre(actual_raw)
    destino_norm = normalizar_nombre(destino_canonico)

    if actual_norm == destino_norm:
        raise VentaConflictoError(
            f"La venta ya se encuentra en estado '{destino_canonico}'."
        )

    if actual_norm in ("completada", "cancelada"):
        etiqueta = ESTADOS_VENTA_CANONICOS.get(actual_norm, actual_raw)
        raise VentaConflictoError(
            f"No se puede cambiar el estado de una venta '{etiqueta}' porque es un estado final."
        )

    metodo_actual = venta.get("metodo_pago")
    es_efectivo = es_metodo_efectivo(metodo_actual)
    es_mp = es_metodo_mercado_pago(metodo_actual)
    pagada_mp = fue_pagada_por_mercado_pago(venta)

    if destino_norm == "cancelada" and tiene_devoluciones:
        raise VentaConflictoError(
            "No se puede cancelar la venta porque tiene devoluciones asociadas."
        )

    # Desde Pendiente
    if actual_norm == "pendiente":
        if destino_norm == "procesando":
            if origen_operacion == "webhook_mp":
                return destino_canonico
            if es_efectivo and not pagada_mp:
                return destino_canonico
            if es_mp or pagada_mp:
                raise VentaConflictoError(
                    "En ventas con Mercado Pago, solo el webhook de confirmación de pago puede pasar la venta a Procesando."
                )
            raise VentaConflictoError(
                "Solo las ventas en Efectivo pueden pasar manualmente de Pendiente a Procesando."
            )

        if destino_norm == "completada":
            if es_efectivo and not pagada_mp:
                return destino_canonico
            raise VentaConflictoError(
                "Solo las ventas en Efectivo pueden pasar directamente de Pendiente a Completada."
            )

        if destino_norm == "cancelada":
            return destino_canonico

    # Desde Procesando
    if actual_norm == "procesando":
        if destino_norm == "completada":
            return destino_canonico

        if destino_norm == "cancelada":
            if pagada_mp:
                raise VentaConflictoError(
                    "Esta venta fue pagada por Mercado Pago y no puede cancelarse directamente; requiere gestionar un reembolso."
                )
            if es_efectivo:
                return destino_canonico
            raise VentaConflictoError(
                "Solo las ventas en Efectivo en estado Procesando pueden cancelarse directamente."
            )

    raise VentaConflictoError(
        f"No se permite cambiar el estado de la venta de '{actual_raw or actual_norm}' a '{destino_canonico}'."
    )
