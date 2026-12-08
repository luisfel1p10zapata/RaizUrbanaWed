"""Reglas de negocio puras para el módulo de Ventas.

Identifica estados, roles, origen de creación y métodos de pago por nombre normalizado
(nunca por ID), calcula la fecha actual en America/Bogota y valida edición y transiciones.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any
import unicodedata
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.modules.ventas.domain.exceptions import (
    VentaConflictoError,
    VentaPermisoDenegadoError,
)

ORIGEN_PANEL_ADMIN = "panel_admin"
ORIGEN_CARRITO_WEB = "carrito_web"

ROLES_EDITORES_VENTAS = {
    "administrador",
    "admin",
    "empleado",
}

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

ESTADOS_MP_EN_PROCESO_O_APROBADO = {
    "in_process",
    "authorized",
    "approved",
}

MIN_LONGITUD_MOTIVO_CANCELACION = 5


def normalizar_nombre(valor: Any) -> str:
    """Normaliza un texto (minúsculas, sin tildes y con espacios colapsados)."""
    raw = str(valor or "").strip().lower()
    sin_tildes = "".join(
        ch for ch in unicodedata.normalize("NFD", raw)
        if unicodedata.category(ch) != "Mn"
    )
    return " ".join(sin_tildes.split())


def ahora_colombia() -> datetime:
    """Retorna la fecha y hora actual con zona horaria America/Bogota."""
    try:
        tz = ZoneInfo("America/Bogota")
    except ZoneInfoNotFoundError:
        tz = timezone(timedelta(hours=-5))
    return datetime.now(tz)


def hoy_colombia() -> date:
    """Retorna la fecha actual en zona horaria America/Bogota."""
    return ahora_colombia().date()


def nombre_usuario_auditoria(usuario_actual: dict[str, Any] | None) -> str:
    """Construye una etiqueta legible del usuario responsable para auditoría."""
    if not usuario_actual:
        return "Sistema"
    nombres = str(usuario_actual.get("nombres") or "").strip()
    apellidos = str(usuario_actual.get("apellidos") or "").strip()
    completo = " ".join(p for p in (nombres, apellidos) if p).strip()
    if not completo:
        completo = str(usuario_actual.get("nombre") or usuario_actual.get("correo") or "Usuario").strip()
    rol = str(usuario_actual.get("rol") or "").strip()
    return f"{completo} ({rol})" if rol else completo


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


def es_rol_editor_ventas(usuario_actual: dict[str, Any] | None) -> bool:
    """Verifica si el usuario autenticado tiene rol Empleado o Administrador/Admin."""
    if not usuario_actual:
        return False
    rol_norm = normalizar_nombre(usuario_actual.get("rol"))
    return rol_norm in ROLES_EDITORES_VENTAS


def es_venta_creada_en_panel_admin(venta: dict[str, Any] | None) -> bool:
    """Indica si la venta fue creada desde el módulo administrativo interno de Ventas."""
    if not venta:
        return False
    origen = normalizar_nombre(venta.get("origen_creacion") or "")
    return origen == ORIGEN_PANEL_ADMIN


def tiene_pago_mp_iniciado_o_aprobado(venta: dict[str, Any]) -> bool:
    """Indica si la venta ya tiene una preferencia o pago de Mercado Pago iniciado o aprobado."""
    if str(venta.get("mp_preference_id") or "").strip():
        return True
    if str(venta.get("mp_payment_id") or "").strip():
        return True
    mp_status = normalizar_nombre(venta.get("mp_status"))
    return mp_status in ESTADOS_MP_INICIADOS_O_APROBADOS


def tiene_pago_mp_en_proceso_o_aprobado(venta: dict[str, Any]) -> bool:
    """Indica si la venta tiene un pago en proceso, autorizado o aprobado en Mercado Pago."""
    mp_status = normalizar_nombre(venta.get("mp_status"))
    return mp_status in ESTADOS_MP_EN_PROCESO_O_APROBADO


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


def es_administrador(usuario_actual: dict[str, Any] | None) -> bool:
    """Indica si el usuario autenticado tiene el rol Administrador."""
    if not usuario_actual:
        return False
    return normalizar_nombre(usuario_actual.get("rol")) in ("administrador", "admin")


def validar_puede_editar_venta(
    venta: dict[str, Any],
    usuario_actual: dict[str, Any] | None,
    *,
    tiene_devoluciones: bool = False,
) -> None:
    """Valida las reglas de edición de una venta desde el panel administrativo.

    Una venta ya está pagada desde que existe, así que productos, cantidades y método
    no se editan. Solo se permite cambiar notas y fecha de entrega de ventas en Procesando.
    """
    if not es_rol_editor_ventas(usuario_actual):
        raise VentaPermisoDenegadoError(
            "Solo los usuarios con rol de Empleado o Administrador pueden editar ventas."
        )

    estado_actual = str(venta.get("estado_venta") or "").strip()
    if normalizar_nombre(estado_actual) != "procesando":
        raise VentaConflictoError(
            f"Solo se pueden editar ventas en estado 'Procesando' (estado actual: '{estado_actual}')."
        )


def validar_motivo_cancelacion(motivo: Any) -> str:
    """Valida que exista un motivo obligatorio y descriptivo para cancelar una venta."""
    limpio = " ".join(str(motivo or "").strip().split())
    if len(limpio) < MIN_LONGITUD_MOTIVO_CANCELACION:
        raise VentaConflictoError(
            f"Debes indicar un motivo de cancelación obligatorio (mínimo {MIN_LONGITUD_MOTIVO_CANCELACION} caracteres)."
        )
    if len(limpio) > 300:
        raise VentaConflictoError(
            "El motivo de cancelación no puede superar los 300 caracteres."
        )
    return limpio


def validar_transicion_estado(
    venta: dict[str, Any],
    estado_destino: Any,
    *,
    origen_operacion: str = "manual",
    tiene_devoluciones: bool = False,
    motivo: str | None = None,
    usuario_actual: dict[str, Any] | None = None,
) -> str:
    """Valida la transición de estado y retorna el nombre canónico destino.

    Reglas (una venta solo existe si está pagada):
    - Procesando → Completada (entrega del pedido).
    - Procesando → Cancelada con motivo; devuelve el stock.
    - Completada → Cancelada solo como anulación de un Administrador, en Efectivo y el mismo día.
      En los demás casos se registra una devolución.
    - Ninguna venta puede pasar a Pendiente.
    La base de datos (sp_actualizar_estado_venta) vuelve a validar todo.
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
        raise VentaConflictoError(f"La venta ya se encuentra en estado '{destino_canonico}'.")

    if destino_norm == "pendiente":
        raise VentaConflictoError(
            "Una venta solo existe si ya está pagada: no puede pasar a estado 'Pendiente'."
        )

    if actual_norm == "cancelada":
        raise VentaConflictoError("No se puede cambiar el estado de una venta 'Cancelada' porque es un estado final.")

    if actual_norm == "procesando" and destino_norm == "completada":
        return destino_canonico

    if destino_norm != "cancelada":
        raise VentaConflictoError(
            f"No se permite cambiar el estado de la venta de '{actual_raw}' a '{destino_canonico}'. "
            "Solo se permite Procesando → Completada o cancelar."
        )

    # Cancelación
    if tiene_devoluciones:
        raise VentaConflictoError("No se puede cancelar la venta porque tiene devoluciones asociadas.")
    validar_motivo_cancelacion(motivo)

    if actual_norm == "completada":
        if not es_administrador(usuario_actual):
            raise VentaConflictoError(
                "Una venta Completada no se puede cancelar; registra una devolución. "
                "Solo un Administrador puede anular una venta en efectivo el mismo día."
            )
        if not es_metodo_efectivo(venta.get("metodo_pago")):
            raise VentaConflictoError(
                "Solo se pueden anular ventas en Efectivo; para las demás registra una devolución."
            )
        fecha_venta = venta.get("fecha")
        if isinstance(fecha_venta, datetime):
            fecha_venta = fecha_venta.date()
        if fecha_venta != hoy_colombia():
            raise VentaConflictoError(
                "Solo se puede anular una venta el mismo día de su registro; para esta venta registra una devolución."
            )
        return destino_canonico

    if actual_norm in ("procesando", "pendiente"):
        return destino_canonico

    raise VentaConflictoError(f"No se puede cancelar una venta en estado '{actual_raw}'.")
