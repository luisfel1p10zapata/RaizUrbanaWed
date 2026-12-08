"""Repositorio de pedidos de pago (tb_pedido_pago).

Un pedido es la foto del carrito en el momento de ir a pagar con Mercado Pago.
No es una venta: la venta solo se crea cuando Mercado Pago aprueba el pago
(sp_confirmar_pedido_pago), que también descuenta el stock y limpia el carrito.
"""

from __future__ import annotations

from typing import Any

import psycopg  # type: ignore
from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection
from app.modules.pagos.domain.exceptions import PagoInvalidoError


def _mensaje_bd(exc: psycopg.Error, por_defecto: str) -> str:
    diag = getattr(exc, "diag", None)
    msg = diag.message_primary if diag and diag.message_primary else str(exc).split("\n")[0]
    return (msg or por_defecto).strip()


class PedidoPagoRepository:
    """Acceso a tb_pedido_pago mediante los procedimientos del script 019."""

    def crear_desde_carrito(self, id_usuario: int) -> dict[str, Any]:
        """Valida el stock del carrito y guarda el pedido. No crea venta ni descuenta stock."""
        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute("SELECT public.sp_crear_pedido_pago(%s::INT) AS id;", (int(id_usuario),))
                    id_pedido = int(cur.fetchone()["id"])
                    return self._leer(cur, id_pedido)
        except psycopg.Error as exc:
            raise PagoInvalidoError(_mensaje_bd(exc, "No fue posible preparar tu pedido.")) from exc

    def registrar_preferencia(self, id_pedido: int, preference_id: str) -> None:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT public.sp_registrar_preferencia_pedido(%s::INT, %s);",
                    (int(id_pedido), str(preference_id)),
                )

    def obtener(self, id_pedido: int) -> dict[str, Any] | None:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cur:
                return self._leer(cur, id_pedido)

    def confirmar(self, id_pedido: int, payment_id: str | None, mp_status: str) -> dict[str, Any]:
        """Aplica el resultado de Mercado Pago. Es idempotente: un pago aprobado crea una sola venta."""
        try:
            with get_connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT id_venta, venta_creada, estado_pedido, faltantes
                          FROM public.sp_confirmar_pedido_pago(%s::INT, %s, %s);
                        """,
                        (int(id_pedido), payment_id, mp_status),
                    )
                    fila = cur.fetchone() or {}
                    return {
                        "id_venta": fila.get("id_venta"),
                        "venta_creada": bool(fila.get("venta_creada")),
                        "estado_pedido": fila.get("estado_pedido"),
                        "faltantes": fila.get("faltantes"),
                    }
        except psycopg.Error as exc:
            raise PagoInvalidoError(_mensaje_bd(exc, "No fue posible confirmar el pago del pedido.")) from exc

    @staticmethod
    def _leer(cur, id_pedido: int) -> dict[str, Any] | None:
        cur.execute(
            """
            SELECT pp.id_pedido_pago AS id,
                   pp.id_cliente,
                   pp.id_usuario,
                   pp.detalles,
                   pp.total::float8 AS total,
                   pp.estado,
                   pp.mp_preference_id,
                   pp.mp_payment_id,
                   pp.mp_status,
                   pp.id_venta,
                   pp.faltantes,
                   BTRIM(concat_ws(' ', c.nombres, c.apellidos)) AS cliente_nombre,
                   COALESCE(u.correo, c.correo_contacto) AS cliente_correo
              FROM public.tb_pedido_pago pp
              JOIN public.tb_cliente c ON c.id_cliente = pp.id_cliente
              LEFT JOIN public.tb_usuario u ON u.id_usuario = pp.id_usuario
             WHERE pp.id_pedido_pago = %s::INT;
            """,
            (int(id_pedido),),
        )
        return cur.fetchone()
