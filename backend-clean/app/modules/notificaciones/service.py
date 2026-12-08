"""Capa de servicios del módulo de Notificaciones."""

import unicodedata
from typing import Iterable

from app.modules.notificaciones.repository import (
    NotificacionNoEncontradaError,
    NotificacionRepository,
)
from app.modules.notificaciones.schemas import (
    MarcarTodasLeidasResponse,
    NotificacionResponse,
    NotificacionesListadoResponse,
)


# Filtros válidos del listado según el estado de lectura
ESTADOS_LECTURA = {"todas", "no_leidas", "leidas"}


def _normalizar_texto(valor: str | None) -> str:
    texto = str(valor or "").strip().lower()
    if not texto:
        return ""
    descompuesto = unicodedata.normalize("NFD", texto)
    return "".join(ch for ch in descompuesto if unicodedata.category(ch) != "Mn")


def notificacion_permitida_para_usuario(
    tipo: str | None,
    mensaje: str | None,
    rol: str | None = None,
    permisos: Iterable[str] | None = None,
) -> bool:
    """Valida si un usuario puede ver una notificación según su rol y permisos."""
    tipo_norm = _normalizar_texto(tipo)
    if not tipo_norm:
        return False

    if tipo_norm == "estado_pedido":
        return True

    rol_norm = _normalizar_texto(rol)
    if rol_norm == "cliente":
        return False

    if permisos is None:
        return True

    permisos_norm = {_normalizar_texto(p) for p in permisos if p}
    if "acceso total" in permisos_norm:
        return True

    msg_norm = _normalizar_texto(mensaje)

    # Ventas nuevas pagadas y alertas de ventas pagadas sin stock (pago_pendiente queda por historial)
    if tipo_norm in {"venta_nueva", "venta_sin_stock", "pago_pendiente"}:
        return "ventas" in permisos_norm

    if tipo_norm == "asignacion_produccion":
        return bool({"orden de produccion", "produccion"} & permisos_norm)

    if tipo_norm in {"stock_bajo", "stockminimo"}:
        if tipo_norm == "stockminimo" or "insumo" in msg_norm:
            return bool(
                {"insumos", "control de existencias", "inventario"} & permisos_norm
            )
        if "producto" in msg_norm:
            return bool(
                {
                    "productos",
                    "producto variante",
                    "control de existencias",
                    "inventario",
                }
                & permisos_norm
            )
        return bool(
            {
                "productos",
                "insumos",
                "control de existencias",
                "inventario",
            }
            & permisos_norm
        )

    return "notificaciones" in permisos_norm


class NotificacionService:
    """Casos de uso para listar y actualizar el estado de lectura de notificaciones."""

    def __init__(self, repositorio: NotificacionRepository | None = None):
        self.repositorio = (
            repositorio if repositorio is not None else NotificacionRepository()
        )

    def listar_notificaciones(
        self,
        id_usuario: int,
        limite: int = 20,
        offset: int = 0,
        rol: str | None = None,
        permisos: Iterable[str] | None = None,
        estado: str = "todas",
    ) -> NotificacionesListadoResponse:
        if id_usuario <= 0:
            raise ValueError("El identificador de usuario no es válido.")

        estado_norm = str(estado or "todas").strip().lower()
        if estado_norm not in ESTADOS_LECTURA:
            raise ValueError("El estado debe ser 'todas', 'no_leidas' o 'leidas'.")

        limite_seguro = max(1, min(int(limite), 100))
        offset_seguro = max(0, int(offset))

        registros, total_no_leidas, total_leidas = self.repositorio.listar_por_usuario(
            id_usuario=id_usuario,
            limite=limite_seguro,
            offset=offset_seguro,
            estado=estado_norm,
        )

        if rol is not None or permisos is not None:
            filtrados = [
                registro
                for registro in registros
                if notificacion_permitida_para_usuario(
                    registro.get("tipo"),
                    registro.get("mensaje"),
                    rol=rol,
                    permisos=permisos,
                )
            ]
            if len(filtrados) != len(registros) and estado_norm == "todas":
                total_no_leidas = sum(
                    1 for registro in filtrados if not registro.get("leida")
                )
                total_leidas = sum(1 for registro in filtrados if registro.get("leida"))
            registros = filtrados

        items = [
            NotificacionResponse.model_validate(registro)
            for registro in registros
        ]
        return NotificacionesListadoResponse(
            items=items,
            total_no_leidas=total_no_leidas,
            total_leidas=total_leidas,
        )

    def marcar_como_leida(
        self,
        id_notificacion: int,
        id_usuario: int,
        rol: str | None = None,
        permisos: Iterable[str] | None = None,
    ) -> NotificacionResponse:
        if id_notificacion <= 0:
            raise ValueError("El identificador de la notificación debe ser mayor que cero.")
        if id_usuario <= 0:
            raise ValueError("El identificador de usuario no es válido.")

        actualizada = self.repositorio.marcar_como_leida(
            id_notificacion=id_notificacion,
            id_usuario=id_usuario,
        )

        if actualizada is None or (
            (rol is not None or permisos is not None)
            and not notificacion_permitida_para_usuario(
                actualizada.get("tipo"),
                actualizada.get("mensaje"),
                rol=rol,
                permisos=permisos,
            )
        ):
            raise NotificacionNoEncontradaError(id_notificacion)

        return NotificacionResponse.model_validate(actualizada)

    def marcar_todas_como_leidas(
        self,
        id_usuario: int,
    ) -> MarcarTodasLeidasResponse:
        if id_usuario <= 0:
            raise ValueError("El identificador de usuario no es válido.")

        cantidad = self.repositorio.marcar_todas_como_leidas(id_usuario=id_usuario)
        return MarcarTodasLeidasResponse(actualizadas=cantidad)
