"""Repositorio de infraestructura para la gestión de ventas conectado a PostgreSQL (Supabase).

Utiliza los procedimientos almacenados oficiales desplegados en Supabase:
- sp_registrar_venta: Registro transaccional de venta y descuento atómico de stock (fn_cargar_detalles_venta).
- sp_actualizar_estado_venta: Cambio de estado con reintegro automático de stock al cancelar (fn_reintegrar_stock_venta).
- sp_actualizar_venta: Edición transaccional de método de pago y detalles con recálculo de total y ajuste atómico de stock.
- sp_listar_ventas: Listado base de ventas en base de datos, hidratado en lote (sin consultas N+1).
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import json
import os
import re
from typing import Any
import unicodedata
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import psycopg
from psycopg.rows import dict_row

from app.core.config import settings
from app.core.database import get_connection
from app.modules.ventas.application.schemas import (
    EstadoPago,
    EstadoVenta,
    MetodoPago,
    VentaFiltros,
    VentasMetricas,
)
from app.modules.ventas.domain.exceptions import (
    VentaCancelacionNoPermitidaError,
    VentaConflictoError,
    VentaNoEncontradaError,
)
from app.modules.ventas.domain.reglas import (
    ORIGEN_PANEL_ADMIN,
    es_metodo_permitido_panel,
    hoy_colombia,
    nombre_usuario_auditoria,
    normalizar_nombre,
    resolver_estado_canonico,
    tiene_pago_mp_iniciado_o_aprobado,
    validar_motivo_cancelacion,
    validar_puede_editar_venta,
    validar_transicion_estado,
)


CORREO_CLIENTE_GENERAL = "cliente.general@raizurbana.local"


def _tz_bogota():
    try:
        return ZoneInfo("America/Bogota")
    except ZoneInfoNotFoundError:
        return timezone(timedelta(hours=-5))


def _es_mp_sandbox_servidor() -> bool:
    token = (os.getenv("MP_ACCESS_TOKEN") or settings.MP_ACCESS_TOKEN or "").strip()
    if token.startswith("TEST-"):
        return True
    return bool(settings.MP_SANDBOX)


class VentaPostgresRepository:
    """Implementación de persistencia conectada a PostgreSQL (Supabase)."""

    def __init__(self):
        self._get_connection = get_connection

    @staticmethod
    def _extraer_mensaje_pg(error: psycopg.Error, fallback: str) -> str:
        diag = getattr(error, "diag", None)
        msg = (diag.message_primary if diag and diag.message_primary else str(error).split("\n")[0]).strip()
        return msg or fallback

    @staticmethod
    def _parsear_fecha(valor: Any, default: date | None = None) -> date | None:
        if isinstance(valor, datetime):
            return valor.astimezone(_tz_bogota()).date() if valor.tzinfo else valor.date()
        if isinstance(valor, date):
            return valor
        if isinstance(valor, str) and valor.strip():
            try:
                return date.fromisoformat(valor.strip()[:10])
            except ValueError:
                return default
        return default

    def _obtener_id_estado_por_nombre(self, cursor, estado_nombre: str) -> tuple[int, str]:
        """Resuelve (id_estado_comp, nombre_canonico) en tb_estado_comp por nombre normalizado."""
        canonico = resolver_estado_canonico(estado_nombre)
        if not canonico:
            raise VentaConflictoError(
                f"El estado '{str(estado_nombre or '').strip()}' no es válido para el módulo de ventas."
            )
        objetivo_norm = normalizar_nombre(canonico)
        cursor.execute("SELECT id_estado_comp, nombre FROM tb_estado_comp ORDER BY id_estado_comp;")
        for fila in cursor.fetchall():
            nom = fila["nombre"] if isinstance(fila, dict) else fila[1]
            if normalizar_nombre(nom) == objetivo_norm:
                eid = fila["id_estado_comp"] if isinstance(fila, dict) else fila[0]
                return int(eid), canonico
        raise VentaConflictoError(f"El estado '{canonico}' no existe en el catálogo de base de datos.")

    def _obtener_nombre_estado_por_id(self, cursor, id_estado_comp: int) -> str | None:
        cursor.execute(
            "SELECT nombre FROM tb_estado_comp WHERE id_estado_comp = %s LIMIT 1;",
            (int(id_estado_comp),),
        )
        fila = cursor.fetchone()
        if not fila:
            return None
        return str(fila["nombre"] if isinstance(fila, dict) else fila[0]).strip()

    def _tiene_devoluciones(self, cursor, venta_id: int) -> bool:
        cursor.execute(
            """
            SELECT 1
            FROM tb_devoluciones d
            JOIN tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
            WHERE dv.id_ventas = %s
            LIMIT 1;
            """,
            (int(venta_id),),
        )
        return cursor.fetchone() is not None

    def _registrar_evento_historial(
        self,
        cursor,
        venta_id: int,
        *,
        accion: str,
        detalle: str | None = None,
        estado_anterior: str | None = None,
        estado_nuevo: str | None = None,
        motivo: str | None = None,
        origen: str | None = None,
        usuario_actual: dict[str, Any] | None = None,
        usuario_responsable_override: str | None = None,
    ) -> None:
        """Inserta un evento real de auditoría en public.tb_ventas_historial dentro de la transacción activa."""
        id_resp = None
        if usuario_actual and usuario_actual.get("id") is not None:
            try:
                id_resp = int(usuario_actual["id"])
            except (TypeError, ValueError):
                id_resp = None

        etiqueta_resp = (
            str(usuario_responsable_override).strip()
            if usuario_responsable_override and str(usuario_responsable_override).strip()
            else nombre_usuario_auditoria(usuario_actual)
        )

        cursor.execute("SAVEPOINT sp_venta_hist;")
        try:
            cursor.execute(
                """
                INSERT INTO public.tb_ventas_historial (
                    id_venta,
                    accion,
                    detalle,
                    estado_anterior,
                    estado_nuevo,
                    motivo,
                    origen,
                    id_usuario_responsable,
                    usuario_responsable
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s);
                """,
                (
                    int(venta_id),
                    str(accion).strip()[:80],
                    str(detalle).strip() if detalle else None,
                    str(estado_anterior).strip()[:30] if estado_anterior else None,
                    str(estado_nuevo).strip()[:30] if estado_nuevo else None,
                    str(motivo).strip() if motivo else None,
                    str(origen).strip()[:40] if origen else None,
                    id_resp,
                    etiqueta_resp[:160] if etiqueta_resp else None,
                ),
            )
            cursor.execute("RELEASE SAVEPOINT sp_venta_hist;")
        except psycopg.Error:
            cursor.execute("ROLLBACK TO SAVEPOINT sp_venta_hist;")

    def registrar_evento_externo(
        self,
        venta_id: int,
        *,
        accion: str,
        detalle: str | None = None,
        estado_anterior: str | None = None,
        estado_nuevo: str | None = None,
        motivo: str | None = None,
        origen: str | None = None,
        usuario_actual: dict[str, Any] | None = None,
        usuario_responsable_override: str | None = None,
    ) -> None:
        """Registra un evento real de auditoría desde servicios externos (p. ej. Mercado Pago)."""
        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                self._registrar_evento_historial(
                    cursor,
                    venta_id,
                    accion=accion,
                    detalle=detalle,
                    estado_anterior=estado_anterior,
                    estado_nuevo=estado_nuevo,
                    motivo=motivo,
                    origen=origen,
                    usuario_actual=usuario_actual,
                    usuario_responsable_override=usuario_responsable_override,
                )
                conn.commit()

    def _resolver_metodo_pago_permitido(
        self,
        cursor,
        *,
        id_metodo_pago: int | None = None,
        metodo_pago: str | None = None,
        como_conflicto: bool = False,
    ) -> tuple[int, str]:
        """Valida por nombre normalizado que el método de pago esté Activo y sea Efectivo o Mercado Pago."""
        err_cls = VentaConflictoError if como_conflicto else ValueError
        fila = None

        if id_metodo_pago is not None:
            cursor.execute(
                """
                SELECT id_metodo_pago, nombre, estado
                FROM tb_metodo_pago
                WHERE id_metodo_pago = %s
                LIMIT 1;
                """,
                (int(id_metodo_pago),),
            )
            fila = cursor.fetchone()
        elif metodo_pago is not None and str(metodo_pago).strip():
            objetivo_norm = normalizar_nombre(metodo_pago)
            cursor.execute(
                """
                SELECT id_metodo_pago, nombre, estado
                FROM tb_metodo_pago
                ORDER BY id_metodo_pago;
                """
            )
            for r in cursor.fetchall():
                nom = r["nombre"] if isinstance(r, dict) else r[1]
                norm = normalizar_nombre(nom)
                if norm == objetivo_norm or norm.replace(" ", "") == objetivo_norm.replace(" ", ""):
                    fila = r
                    break

        if not fila:
            raise err_cls("El método de pago indicado no existe en el catálogo.")

        mp_id = int(fila["id_metodo_pago"] if isinstance(fila, dict) else fila[0])
        mp_nombre = str(fila["nombre"] if isinstance(fila, dict) else fila[1]).strip()
        mp_estado = str(fila["estado"] if isinstance(fila, dict) else fila[2]).strip()

        if normalizar_nombre(mp_estado) != "activo":
            raise err_cls(f"El método de pago '{mp_nombre}' está inactivo.")

        if not es_metodo_permitido_panel(mp_nombre):
            raise err_cls(
                f"El método de pago '{mp_nombre}' no está permitido para nuevas ventas o cambios desde el panel; solo se permiten Efectivo y Mercado Pago."
            )

        return mp_id, mp_nombre

    def _mapear_estado_venta(self, estado_comp_nombre: str) -> EstadoVenta:
        s = normalizar_nombre(estado_comp_nombre)
        if s == "completada":
            return EstadoVenta.COMPLETADA
        if s == "procesando":
            return EstadoVenta.PROCESANDO
        if s == "cancelada":
            return EstadoVenta.CANCELADA
        return EstadoVenta.PENDIENTE

    def _mapear_estado_pago(self, estado_comp_nombre: str) -> EstadoPago:
        s = normalizar_nombre(estado_comp_nombre)
        if s in ("completada", "procesando"):
            return EstadoPago.PAGADO
        if s == "cancelada":
            return EstadoPago.CANCELADO
        return EstadoPago.PENDIENTE

    def _mapear_metodo_pago(self, mp_nombre: str) -> MetodoPago:
        s = normalizar_nombre(mp_nombre)
        if "tarjeta" in s:
            return MetodoPago.TARJETA
        elif "transfer" in s or "nequi" in s or "bancolombia" in s:
            return MetodoPago.TRANSFERENCIA
        elif "cheque" in s:
            return MetodoPago.CHEQUE
        return MetodoPago.EFECTIVO

    def _formatear_evento_historial(self, fila: dict[str, Any], fecha_fallback: date) -> dict[str, Any]:
        fecha_ev = fila.get("fecha_evento")
        if isinstance(fecha_ev, datetime):
            fecha_local = fecha_ev.astimezone(_tz_bogota()) if fecha_ev.tzinfo else fecha_ev
            fecha_dia = fecha_local.date()
        else:
            fecha_local = None
            fecha_dia = self._parsear_fecha(fecha_ev, fecha_fallback) or fecha_fallback

        return {
            "id": int(fila["id_historial"]) if fila.get("id_historial") is not None else None,
            "accion": str(fila.get("accion") or "Evento").strip(),
            "fecha": fecha_dia,
            "fecha_hora": fecha_local,
            "detalle": fila.get("detalle"),
            "estado_anterior": fila.get("estado_anterior"),
            "estado_nuevo": fila.get("estado_nuevo"),
            "motivo": fila.get("motivo"),
            "origen": fila.get("origen"),
            "usuario_responsable": fila.get("usuario_responsable"),
        }

    def _hidratar_ventas_batch(
        self,
        cursor,
        ids_ordenados: list[int],
    ) -> list[dict[str, Any]]:
        """Carga cabeceras, detalles, devoluciones, trazabilidad MP e historial real en lote (sin N+1)."""
        if not ids_ordenados:
            return []

        ids_unicos = list(dict.fromkeys(int(i) for i in ids_ordenados))

        # 1. Cabeceras + cliente + rol + método de pago + estado + MP + auditoría (1 sola consulta)
        cursor.execute("SAVEPOINT sp_cab_ext;")
        try:
            cursor.execute(
                """
                SELECT
                    v.id_venta,
                    v.id_usuario,
                    concat_ws(' ', u.nombres, u.apellidos) AS cliente,
                    u.correo,
                    r.nombre AS rol_usuario,
                    v.fecha,
                    v.fecha_entrega,
                    v.foto_comprobante,
                    v.id_estado_comp,
                    ec.nombre AS estado,
                    v.id_metodo_pago,
                    mp.nombre AS metodo_pago,
                    v.costo_total,
                    v.mp_preference_id,
                    v.mp_payment_id,
                    v.mp_status,
                    v.mp_fecha_pago,
                    COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                    v.id_usuario_creador,
                    v.observaciones,
                    v.motivo_cancelacion
                FROM tb_ventas v
                JOIN tb_usuario u ON u.id_usuario = v.id_usuario
                JOIN tb_roles r ON r.id_rol = u.id_rol
                JOIN tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
                JOIN tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                WHERE v.id_venta = ANY(%s);
                """,
                (ids_unicos,),
            )
            cabeceras_rows = cursor.fetchall()
            cursor.execute("RELEASE SAVEPOINT sp_cab_ext;")
        except psycopg.errors.UndefinedColumn:
            cursor.execute("ROLLBACK TO SAVEPOINT sp_cab_ext;")
            cursor.execute(
                """
                SELECT
                    v.id_venta,
                    v.id_usuario,
                    concat_ws(' ', u.nombres, u.apellidos) AS cliente,
                    u.correo,
                    r.nombre AS rol_usuario,
                    v.fecha,
                    v.fecha_entrega,
                    v.foto_comprobante,
                    v.id_estado_comp,
                    ec.nombre AS estado,
                    v.id_metodo_pago,
                    mp.nombre AS metodo_pago,
                    v.costo_total
                FROM tb_ventas v
                JOIN tb_usuario u ON u.id_usuario = v.id_usuario
                JOIN tb_roles r ON r.id_rol = u.id_rol
                JOIN tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
                JOIN tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                WHERE v.id_venta = ANY(%s);
                """,
                (ids_unicos,),
            )
            cabeceras_rows = cursor.fetchall()

        cab_por_id = {int(r["id_venta"]): r for r in cabeceras_rows}
        if not cab_por_id:
            return []

        # 2. Detalles de productos/variantes agrupados para todos los IDs de la página (1 sola consulta)
        cursor.execute(
            """
            SELECT
                dv.id_det_venta,
                dv.id_ventas AS id_venta,
                dv.id_producto_vari,
                p.id_producto,
                p.nombre AS producto,
                c.nombre AS color,
                t.nombre AS talla,
                dv.cantidad,
                dv.precio_unitario,
                (dv.cantidad * dv.precio_unitario) AS subtotal
            FROM tb_det_ventas dv
            JOIN tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
            JOIN tb_productos p ON p.id_producto = pv.id_producto
            JOIN tb_colores c ON c.id_color = pv.id_color
            JOIN tb_tallas t ON t.id_talla = pv.id_talla
            WHERE dv.id_ventas = ANY(%s)
            ORDER BY dv.id_ventas ASC, dv.id_det_venta ASC;
            """,
            (ids_unicos,),
        )
        detalles_por_venta: dict[int, list[dict[str, Any]]] = {}
        for d in cursor.fetchall():
            vid = int(d["id_venta"])
            detalles_por_venta.setdefault(vid, []).append(d)

        # 3. Cantidades devueltas activas y bandera tiene_devoluciones agrupadas (1 sola consulta)
        dev_por_det: dict[int, int] = {}
        ventas_con_dev: set[int] = set()
        cursor.execute("SAVEPOINT sp_dev_batch;")
        try:
            cursor.execute(
                """
                SELECT
                    dv.id_ventas AS id_venta,
                    dv.id_det_venta,
                    COALESCE(SUM(d.cantidad) FILTER (
                        WHERE LOWER(BTRIM(COALESCE(d.estado, ''))) <> 'anulada'
                          AND UPPER(BTRIM(COALESCE(d.observaciones, ''))) NOT LIKE '[ANULADA]%%'
                    ), 0)::INTEGER AS cantidad_devuelta,
                    COUNT(d.id_devoluciones)::INTEGER AS total_devoluciones
                FROM tb_det_ventas dv
                LEFT JOIN tb_devoluciones d ON d.id_det_venta = dv.id_det_venta
                WHERE dv.id_ventas = ANY(%s)
                GROUP BY dv.id_ventas, dv.id_det_venta;
                """,
                (ids_unicos,),
            )
            for row_dev in cursor.fetchall():
                det_id = int(row_dev["id_det_venta"])
                dev_por_det[det_id] = int(row_dev["cantidad_devuelta"] or 0)
                if int(row_dev["total_devoluciones"] or 0) > 0:
                    ventas_con_dev.add(int(row_dev["id_venta"]))
            cursor.execute("RELEASE SAVEPOINT sp_dev_batch;")
        except psycopg.Error:
            cursor.execute("ROLLBACK TO SAVEPOINT sp_dev_batch;")

        # 4. Historial real de auditoría agrupado para todos los IDs de la página (1 sola consulta)
        historial_por_venta: dict[int, list[dict[str, Any]]] = {}
        cursor.execute("SAVEPOINT sp_hist_batch;")
        try:
            cursor.execute(
                """
                SELECT
                    id_historial,
                    id_venta,
                    accion,
                    detalle,
                    estado_anterior,
                    estado_nuevo,
                    motivo,
                    origen,
                    usuario_responsable,
                    fecha_evento
                FROM public.tb_ventas_historial
                WHERE id_venta = ANY(%s)
                ORDER BY id_venta ASC, fecha_evento ASC, id_historial ASC;
                """,
                (ids_unicos,),
            )
            for row_h in cursor.fetchall():
                vid = int(row_h["id_venta"])
                historial_por_venta.setdefault(vid, []).append(row_h)
            cursor.execute("RELEASE SAVEPOINT sp_hist_batch;")
        except psycopg.Error:
            cursor.execute("ROLLBACK TO SAVEPOINT sp_hist_batch;")

        # 5. Ensamblar en el orden exacto recibido
        resultados: list[dict[str, Any]] = []
        for vid in ids_ordenados:
            cab = cab_por_id.get(int(vid))
            if not cab:
                continue

            fecha_val = self._parsear_fecha(cab.get("fecha"), hoy_colombia()) or hoy_colombia()
            fecha_entrega_val = self._parsear_fecha(cab.get("fecha_entrega"), None)
            estado_nom = (cab.get("estado") or "Pendiente").strip()
            rol_usuario = (cab.get("rol_usuario") or "Cliente").strip()
            origen_creacion = (cab.get("origen_creacion") or ORIGEN_PANEL_ADMIN).strip()

            items_armados = []
            for d in detalles_por_venta.get(int(vid), []):
                det_id = int(d["id_det_venta"]) if d.get("id_det_venta") is not None else None
                items_armados.append({
                    "id_det_venta": det_id,
                    "id_producto_vari": int(d["id_producto_vari"]) if d.get("id_producto_vari") is not None else None,
                    "producto": {
                        "id": int(d["id_producto"]),
                        "nombre": d["producto"],
                        "precio": float(d["precio_unitario"]),
                    },
                    "cantidad": int(d["cantidad"]),
                    "cantidad_devuelta": dev_por_det.get(det_id, 0) if det_id else 0,
                    "talla": d.get("talla") or "Única",
                    "color": d.get("color") or "Único",
                    "subtotal": float(d["subtotal"]),
                })

            eventos_raw = historial_por_venta.get(int(vid), [])
            if eventos_raw:
                historial = [self._formatear_evento_historial(ev, fecha_val) for ev in eventos_raw]
            else:
                historial = [
                    {
                        "id": None,
                        "accion": "Venta registrada",
                        "fecha": fecha_val,
                        "fecha_hora": None,
                        "detalle": "Registro histórico de venta.",
                        "estado_anterior": None,
                        "estado_nuevo": estado_nom,
                        "motivo": None,
                        "origen": origen_creacion,
                        "usuario_responsable": "Sistema",
                    }
                ]

            resultados.append({
                "id": int(vid),
                "codigo": f"{int(vid):03d}",
                "cliente": {
                    "id": int(cab.get("id_usuario") or 1),
                    "nombre": (cab.get("cliente") or "").strip() or "Cliente",
                    "email": cab.get("correo") or "cliente@empresa.com",
                    "rol": rol_usuario,
                },
                "rol_usuario": rol_usuario,
                "creado_por_admin": normalizar_nombre(origen_creacion) == ORIGEN_PANEL_ADMIN,
                "origen_creacion": origen_creacion,
                "id_usuario_creador": (
                    int(cab["id_usuario_creador"])
                    if cab.get("id_usuario_creador") is not None
                    else None
                ),
                "observaciones": cab.get("observaciones"),
                "motivo_cancelacion": cab.get("motivo_cancelacion"),
                "tiene_devoluciones": int(vid) in ventas_con_dev,
                "fecha": fecha_val,
                "fecha_entrega": fecha_entrega_val,
                "foto_comprobante": cab.get("foto_comprobante"),
                "id_estado_comp": cab.get("id_estado_comp"),
                "estado_venta": estado_nom,
                "estado_pago": self._mapear_estado_pago(estado_nom),
                "id_metodo_pago": cab.get("id_metodo_pago"),
                "metodo_pago": (cab.get("metodo_pago") or "Efectivo").strip(),
                "items": items_armados,
                "total": float(cab.get("costo_total") or 0.0),
                "historial": historial,
                "mp_preference_id": cab.get("mp_preference_id"),
                "mp_payment_id": cab.get("mp_payment_id"),
                "mp_status": cab.get("mp_status"),
                "mp_fecha_pago": cab.get("mp_fecha_pago"),
            })

        return resultados

    def obtener_por_id(self, venta_id: int) -> dict[str, Any] | None:
        """Obtiene el detalle completo de una venta incluyendo historial real, devoluciones y trazabilidad MP."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                lista = self._hidratar_ventas_batch(cursor, [int(venta_id)])
                return lista[0] if lista else None

    def registrar_trazabilidad_mp(
        self,
        venta_id: int,
        *,
        preference_id: str | None = None,
        payment_id: str | None = None,
        mp_status: str | None = None,
        marcar_fecha_pago: bool = False,
    ) -> None:
        """Persiste metadatos opcionales de Mercado Pago en tb_ventas sin afectar campos contables."""
        with self._get_connection() as conn:
            with conn.cursor() as cursor:
                try:
                    cursor.execute(
                        """
                        UPDATE tb_ventas
                           SET mp_preference_id = COALESCE(%s, mp_preference_id),
                               mp_payment_id = COALESCE(%s, mp_payment_id),
                               mp_status = COALESCE(%s, mp_status),
                               mp_fecha_pago = CASE WHEN %s THEN COALESCE(mp_fecha_pago, NOW()) ELSE mp_fecha_pago END
                         WHERE id_venta = %s;
                        """,
                        (
                            preference_id,
                            payment_id,
                            mp_status,
                            marcar_fecha_pago,
                            venta_id,
                        ),
                    )
                    conn.commit()
                except psycopg.errors.UndefinedColumn:
                    conn.rollback()

    @staticmethod
    def _normalizar_texto(texto: Any) -> str:
        raw = str(texto or "").strip().lower()
        return "".join(
            ch for ch in unicodedata.normalize("NFD", raw)
            if unicodedata.category(ch) != "Mn"
        )

    @staticmethod
    def _formatos_fecha(fecha_obj: Any) -> list[str]:
        if not fecha_obj:
            return []
        d: date | None = None
        if isinstance(fecha_obj, date):
            d = fecha_obj
        else:
            try:
                d = date.fromisoformat(str(fecha_obj)[:10])
            except ValueError:
                return [str(fecha_obj)]
        meses = [
            "", "enero", "febrero", "marzo", "abril", "mayo", "junio",
            "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
        ]
        mes_nom = meses[d.month]
        return [
            d.strftime("%Y-%m-%d"),
            d.strftime("%d/%m/%Y"),
            d.strftime("%d-%m-%Y"),
            d.strftime("%Y/%m/%d"),
            mes_nom,
            mes_nom[:3],
            str(d.year),
        ]

    def _filtrar_cabeceras(self, cursor, filtros: VentaFiltros) -> list[dict[str, Any]]:
        """Aplica todos los filtros (estado, método, rango de fechas y búsqueda global) sobre sp_listar_ventas."""
        id_estado_comp = None
        if filtros.estado_venta:
            try:
                id_estado_comp, _ = self._obtener_id_estado_por_nombre(
                    cursor, str(filtros.estado_venta)
                )
            except VentaConflictoError:
                return []

        buscar_param = filtros.search.strip() if filtros.search else None

        cursor.execute(
            "SELECT * FROM sp_listar_ventas(NULL, %s, NULL, NULL, NULL, NULL);",
            (id_estado_comp,),
        )
        todas_filas = cursor.fetchall()
        todas_filas.sort(key=lambda r: r["id_venta"])

        # Filtro de método de pago
        if filtros.metodo_pago and filtros.metodo_pago.strip():
            metodo_obj_compact = normalizar_nombre(filtros.metodo_pago).replace(" ", "")
            todas_filas = [
                r for r in todas_filas
                if normalizar_nombre(r.get("metodo_pago")).replace(" ", "") == metodo_obj_compact
            ]

        # Filtro por rango de fechas (desde - hasta)
        if filtros.fecha_desde or filtros.fecha_hasta:
            filtradas_fecha = []
            for r in todas_filas:
                f_row = self._parsear_fecha(r.get("fecha"), None)
                if f_row is None:
                    continue
                if filtros.fecha_desde and f_row < filtros.fecha_desde:
                    continue
                if filtros.fecha_hasta and f_row > filtros.fecha_hasta:
                    continue
                filtradas_fecha.append(r)
            todas_filas = filtradas_fecha

        if buscar_param and todas_filas:
            ids_candidatos = [int(r["id_venta"]) for r in todas_filas]
            cursor.execute("SAVEPOINT sp_search_ext;")
            try:
                cursor.execute(
                    """
                    SELECT
                        v.id_venta,
                        u.correo,
                        u.numerodoc,
                        u.telefono,
                        u.direccion,
                        r.nombre AS rol_usuario,
                        mp.nro_cuenta,
                        v.observaciones,
                        v.motivo_cancelacion,
                        v.origen_creacion,
                        v.mp_payment_id,
                        v.mp_preference_id,
                        v.mp_status,
                        COALESCE(STRING_AGG(DISTINCT p.nombre, ' '), '') AS productos_txt,
                        COALESCE(STRING_AGG(DISTINCT c.nombre, ' '), '') AS colores_txt,
                        COALESCE(STRING_AGG(DISTINCT t.nombre, ' '), '') AS tallas_txt
                    FROM tb_ventas v
                    JOIN tb_usuario u ON u.id_usuario = v.id_usuario
                    JOIN tb_roles r ON r.id_rol = u.id_rol
                    LEFT JOIN tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
                    LEFT JOIN tb_det_ventas dv ON dv.id_ventas = v.id_venta
                    LEFT JOIN tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
                    LEFT JOIN tb_productos p ON p.id_producto = pv.id_producto
                    LEFT JOIN tb_colores c ON c.id_color = pv.id_color
                    LEFT JOIN tb_tallas t ON t.id_talla = pv.id_talla
                    WHERE v.id_venta = ANY(%s)
                    GROUP BY
                        v.id_venta, u.correo, u.numerodoc, u.telefono, u.direccion,
                        r.nombre, mp.nro_cuenta, v.observaciones, v.motivo_cancelacion,
                        v.origen_creacion, v.mp_payment_id, v.mp_preference_id, v.mp_status;
                    """,
                    (ids_candidatos,),
                )
                extras = {int(row["id_venta"]): row for row in cursor.fetchall()}
                cursor.execute("RELEASE SAVEPOINT sp_search_ext;")
            except psycopg.errors.UndefinedColumn:
                cursor.execute("ROLLBACK TO SAVEPOINT sp_search_ext;")
                cursor.execute(
                    """
                    SELECT
                        v.id_venta,
                        u.correo,
                        u.numerodoc,
                        u.telefono,
                        u.direccion,
                        r.nombre AS rol_usuario,
                        mp.nro_cuenta,
                        COALESCE(STRING_AGG(DISTINCT p.nombre, ' '), '') AS productos_txt,
                        COALESCE(STRING_AGG(DISTINCT c.nombre, ' '), '') AS colores_txt,
                        COALESCE(STRING_AGG(DISTINCT t.nombre, ' '), '') AS tallas_txt
                    FROM tb_ventas v
                    JOIN tb_usuario u ON u.id_usuario = v.id_usuario
                    JOIN tb_roles r ON r.id_rol = u.id_rol
                    LEFT JOIN tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
                    LEFT JOIN tb_det_ventas dv ON dv.id_ventas = v.id_venta
                    LEFT JOIN tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
                    LEFT JOIN tb_productos p ON p.id_producto = pv.id_producto
                    LEFT JOIN tb_colores c ON c.id_color = pv.id_color
                    LEFT JOIN tb_tallas t ON t.id_talla = pv.id_talla
                    WHERE v.id_venta = ANY(%s)
                    GROUP BY v.id_venta, u.correo, u.numerodoc, u.telefono, u.direccion, r.nombre, mp.nro_cuenta;
                    """,
                    (ids_candidatos,),
                )
                extras = {int(row["id_venta"]): row for row in cursor.fetchall()}

            q_norm = self._normalizar_texto(buscar_param)
            raw_tokens = re.split(r"(?:[\s\u00a0·|;]+|,(?=\s))", q_norm)
            tokens = [t for t in raw_tokens if t and re.search(r"[a-z0-9#]", t)]
            if not tokens and q_norm:
                tokens = [q_norm]

            filtradas = []
            for row in todas_filas:
                vid = int(row["id_venta"])
                ext = extras.get(vid, {})
                codigo = f"{vid:03d}"
                total_num = int(round(float(row.get("costo_total") or 0)))
                total_fmt_dot = f"{total_num:,}".replace(",", ".")
                total_fmt_comma = f"{total_num:,}"
                estado_nom = str(row.get("estado") or "")
                estado_pago_val = str(self._mapear_estado_pago(estado_nom).value)
                tel_val = str(ext.get("telefono") or "")
                tel_dig = re.sub(r"\D+", "", tel_val)
                doc_val = str(ext.get("numerodoc") or "")
                doc_dig = re.sub(r"\D+", "", doc_val)
                doc_fmt = f"{int(doc_dig):,}".replace(",", ".") if doc_dig.isdigit() else ""
                comprobante_txt = "comprobante con comprobante" if row.get("foto_comprobante") else "sin comprobante"
                origen_raw = str(ext.get("origen_creacion") or "")
                origen_norm = normalizar_nombre(origen_raw)
                origen_alias = (
                    "checkout tienda web cliente"
                    if "cliente" in origen_norm or "checkout" in origen_norm or "carrito" in origen_norm
                    else "panel administrativo admin"
                )
                total_items_num = int(row.get("total_items") or 0)

                fechas_venta = self._formatos_fecha(row.get("fecha"))
                fechas_entrega = self._formatos_fecha(row.get("fecha_entrega"))

                partes = [
                    codigo,
                    str(vid),
                    f"#{codigo}",
                    f"#{vid}",
                    f"vt-{codigo}",
                    f"vt-{vid}",
                    str(row.get("cliente") or ""),
                    str(ext.get("correo") or ""),
                    doc_val,
                    doc_dig,
                    doc_fmt,
                    tel_val,
                    tel_dig,
                    str(ext.get("direccion") or ""),
                    str(ext.get("rol_usuario") or ""),
                    *fechas_venta,
                    *fechas_entrega,
                    str(total_num),
                    total_fmt_dot,
                    total_fmt_comma,
                    f"${total_fmt_dot}",
                    f"$ {total_fmt_dot}",
                    f"${total_num}",
                    estado_nom,
                    estado_pago_val,
                    str(row.get("metodo_pago") or ""),
                    str(ext.get("nro_cuenta") or ""),
                    str(ext.get("productos_txt") or ""),
                    str(ext.get("colores_txt") or ""),
                    str(ext.get("tallas_txt") or ""),
                    str(ext.get("observaciones") or ""),
                    str(ext.get("motivo_cancelacion") or ""),
                    origen_raw,
                    origen_alias,
                    str(ext.get("mp_payment_id") or ""),
                    str(ext.get("mp_preference_id") or ""),
                    str(ext.get("mp_status") or ""),
                    str(total_items_num),
                    f"{total_items_num} items {total_items_num} unidades",
                    comprobante_txt,
                ]
                haystack = self._normalizar_texto(" ".join(p for p in partes if p))
                haystack_clean = re.sub(r"[^a-z0-9@#]+", " ", haystack)
                haystack_num = re.sub(r"[$.,]+", "", haystack)
                haystack_compact = re.sub(r"[^a-z0-9]+", "", haystack)

                def _match_token(tok: str) -> bool:
                    tok_sin_moneda = tok.lstrip("$")
                    tok_clean = re.sub(r"[^a-z0-9@#]+", " ", tok_sin_moneda).strip()

                    if tok in haystack or (tok_sin_moneda and tok_sin_moneda in haystack):
                        return True
                    if tok_clean and tok_clean in haystack_clean:
                        return True

                    tok_monto = re.sub(r"[,.]00$", "", tok_sin_moneda)
                    tok_num = re.sub(r"[$.,]+", "", tok_monto)
                    if tok_num.isdigit() and tok_num in haystack_num:
                        return True

                    tok_alnum = re.sub(r"[^a-z0-9]+", "", tok_sin_moneda)
                    if len(tok_alnum) >= 2 and tok_alnum in haystack_compact:
                        return True
                    return False

                if all(_match_token(tok) for tok in tokens):
                    filtradas.append(row)

            todas_filas = filtradas

        return todas_filas

    def listar(self, filtros: VentaFiltros) -> tuple[list[dict[str, Any]], int]:
        """Obtiene la lista paginada de ventas con carga agrupada en lote (cero consultas N+1)."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                todas_filas = self._filtrar_cabeceras(cursor, filtros)
                total = len(todas_filas)

                offset = (filtros.page - 1) * filtros.page_size
                paginadas = todas_filas[offset:offset + filtros.page_size]
                ids_pagina = [int(p["id_venta"]) for p in paginadas]

                items = self._hidratar_ventas_batch(cursor, ids_pagina)
                return items, total

    def obtener_metricas(self, filtros: VentaFiltros | None = None) -> VentasMetricas:
        """Calcula los KPIs reales de ventas respetando zona horaria America/Bogota y filtros activos.

        - ventas_totales: ventas activas (excluye Cancelada).
        - ventas_del_mes: ventas activas del mes actual en America/Bogota (excluye Cancelada).
        - monto_total: ingresos efectivamente cobrados (solo Procesando y Completada; no infla con Pendiente ni Cancelada).
        - ventas_pendientes: ventas en estado Pendiente por cobrar/procesar.
        """
        hoy = hoy_colombia()
        hay_filtros = bool(
            filtros
            and (
                (filtros.search and filtros.search.strip())
                or (filtros.estado_venta and str(filtros.estado_venta).strip())
                or (filtros.metodo_pago and str(filtros.metodo_pago).strip())
                or filtros.fecha_desde
                or filtros.fecha_hasta
            )
        )

        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                if hay_filtros and filtros is not None:
                    filas = self._filtrar_cabeceras(cursor, filtros)
                    ventas_totales = 0
                    ventas_del_mes = 0
                    monto_total = 0.0
                    ventas_pendientes = 0

                    for r in filas:
                        est_norm = normalizar_nombre(r.get("estado"))
                        if est_norm == "pendiente":
                            ventas_pendientes += 1
                        if est_norm != "cancelada":
                            ventas_totales += 1
                            f_row = self._parsear_fecha(r.get("fecha"), None)
                            if f_row and f_row.month == hoy.month and f_row.year == hoy.year:
                                ventas_del_mes += 1
                        if est_norm in ("procesando", "completada"):
                            monto_total += float(r.get("costo_total") or 0.0)

                    return VentasMetricas(
                        ventas_totales=ventas_totales,
                        ventas_del_mes=ventas_del_mes,
                        monto_total=round(monto_total, 2),
                        ventas_pendientes=ventas_pendientes,
                    )

                sql = """
                    SELECT
                        COUNT(*) FILTER (
                            WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
                        ) AS ventas_totales,
                        COALESCE(
                            SUM(v.costo_total) FILTER (
                                WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) IN ('procesando', 'completada')
                            ),
                            0
                        ) AS monto_total,
                        COUNT(*) FILTER (
                            WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'pendiente'
                        ) AS ventas_pendientes,
                        COUNT(*) FILTER (
                            WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
                              AND EXTRACT(MONTH FROM v.fecha) = %s
                              AND EXTRACT(YEAR FROM v.fecha) = %s
                        ) AS ventas_del_mes
                    FROM tb_ventas v
                    LEFT JOIN tb_estado_comp ec ON v.id_estado_comp = ec.id_estado_comp;
                """
                cursor.execute(sql, (hoy.month, hoy.year))
                fila = cursor.fetchone()
                return VentasMetricas(
                    ventas_totales=int(fila["ventas_totales"] or 0),
                    ventas_del_mes=int(fila["ventas_del_mes"] or 0),
                    monto_total=float(fila["monto_total"] or 0.0),
                    ventas_pendientes=int(fila["ventas_pendientes"] or 0),
                )

    def _preparar_detalles_agrupados(
        self,
        cursor,
        items_in: list[Any],
        *,
        cantidades_originales: dict[int, int] | None = None,
    ) -> dict[int, int]:
        """Resuelve y valida ítems (cantidades enteras > 0, variantes/productos activos y stock)."""
        if not items_in:
            raise ValueError("Debe incluir al menos un producto en la venta.")

        detalles_agrupados: dict[int, int] = {}

        for item in items_in:
            cant_raw = item.get("cantidad") if isinstance(item, dict) else getattr(item, "cantidad", None)
            if isinstance(cant_raw, bool) or not isinstance(cant_raw, int) or cant_raw < 1:
                raise ValueError("La cantidad de cada producto debe ser un número entero mayor que cero.")
            cant = int(cant_raw)

            id_vari = item.get("id_producto_vari") if isinstance(item, dict) else getattr(item, "id_producto_vari", None)
            if not id_vari and isinstance(item, dict):
                id_vari = item.get("idProductoVari")

            if not id_vari:
                prod_id = item.get("producto_id") if isinstance(item, dict) else getattr(item, "producto_id", None)
                if not prod_id and isinstance(item, dict):
                    prod_id = item.get("productoId")
                if not prod_id:
                    prod_dict = item.get("producto") if isinstance(item, dict) else getattr(item, "producto", None)
                    if prod_dict:
                        prod_id = prod_dict.get("id") if isinstance(prod_dict, dict) else getattr(prod_dict, "id", None)

                talla_val = item.get("talla") if isinstance(item, dict) else getattr(item, "talla", None)
                color_val = item.get("color") if isinstance(item, dict) else getattr(item, "color", None)

                cursor.execute(
                    """
                    SELECT pv.id_producto_vari
                    FROM tb_producto_variante pv
                    JOIN tb_productos p ON p.id_producto = pv.id_producto
                    JOIN tb_colores c ON c.id_color = pv.id_color
                    JOIN tb_tallas t ON t.id_talla = pv.id_talla
                    WHERE pv.id_producto = %s
                      AND pv.estado = true
                      AND p.estado = true
                      AND (%s::TEXT IS NULL OR LOWER(BTRIM(t.nombre)) = LOWER(BTRIM(%s::TEXT)))
                      AND (%s::TEXT IS NULL OR LOWER(BTRIM(c.nombre)) = LOWER(BTRIM(%s::TEXT)))
                    ORDER BY pv.id_producto_vari ASC
                    LIMIT 1;
                    """,
                    (prod_id or 0, talla_val, talla_val, color_val, color_val),
                )
                f_vari = cursor.fetchone()
                if not f_vari and prod_id:
                    cursor.execute(
                        """
                        SELECT pv.id_producto_vari
                        FROM tb_producto_variante pv
                        JOIN tb_productos p ON p.id_producto = pv.id_producto
                        WHERE (pv.id_producto_vari = %s OR pv.id_producto = %s)
                          AND pv.estado = true
                          AND p.estado = true
                        ORDER BY pv.id_producto_vari ASC
                        LIMIT 1;
                        """,
                        (prod_id, prod_id),
                    )
                    f_vari = cursor.fetchone()

                if not f_vari:
                    raise ValueError("La variante o el producto seleccionado no existe o está inactivo.")

                id_vari = f_vari["id_producto_vari"]

            id_vari_int = int(id_vari)
            detalles_agrupados[id_vari_int] = detalles_agrupados.get(id_vari_int, 0) + cant

        orig_map = cantidades_originales or {}
        for vid, cant_total in detalles_agrupados.items():
            cursor.execute(
                """
                SELECT
                    pv.id_producto_vari,
                    pv.stock,
                    pv.estado AS vari_activa,
                    p.estado AS prod_activo,
                    p.nombre
                FROM tb_producto_variante pv
                JOIN tb_productos p ON p.id_producto = pv.id_producto
                WHERE pv.id_producto_vari = %s
                LIMIT 1;
                """,
                (vid,),
            )
            fila_var = cursor.fetchone()
            if not fila_var:
                raise ValueError(f"La variante de producto #{vid} no existe.")
            if not fila_var["vari_activa"] or not fila_var["prod_activo"]:
                raise ValueError(
                    f'El producto "{fila_var["nombre"]}" o la variante seleccionada está inactivo.'
                )
            stock_disp = int(fila_var["stock"] or 0) + int(orig_map.get(vid, 0))
            if cant_total > stock_disp:
                raise ValueError(
                    f'Stock insuficiente para "{fila_var["nombre"]}". Disponible: {stock_disp}, solicitado: {cant_total}.'
                )

        return detalles_agrupados

    def guardar(
        self,
        datos: dict[str, Any],
        *,
        usuario_actual: dict[str, Any] | None = None,
        origen_creacion: str = ORIGEN_PANEL_ADMIN,
    ) -> dict[str, Any]:
        """Registra una venta desde el panel utilizando sp_registrar_venta + metadatos de origen y auditoría."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                # 1. Determinar el cliente / id_usuario y validar que esté Activo
                id_usuario = None
                if "cliente_id" in datos and datos["cliente_id"]:
                    id_usuario = datos["cliente_id"]
                elif "clienteId" in datos and datos["clienteId"]:
                    id_usuario = datos["clienteId"]
                elif "cliente" in datos and isinstance(datos["cliente"], dict) and datos["cliente"].get("id"):
                    id_usuario = datos["cliente"]["id"]
                elif hasattr(datos.get("cliente"), "id"):
                    id_usuario = getattr(datos.get("cliente"), "id")

                if id_usuario is not None:
                    cursor.execute(
                        """
                        SELECT
                            u.id_usuario,
                            u.estado,
                            u.correo,
                            r.nombre AS rol_nombre,
                            r.estado AS rol_estado
                        FROM tb_usuario u
                        JOIN tb_roles r ON r.id_rol = u.id_rol
                        WHERE u.id_usuario = %s;
                        """,
                        (int(id_usuario),),
                    )
                    fila_usr = cursor.fetchone()
                    if not fila_usr:
                        raise ValueError("El cliente seleccionado no existe en la base de datos.")
                    es_cliente_general = (
                        str(fila_usr.get("correo") or "").strip().lower()
                        == CORREO_CLIENTE_GENERAL
                    )
                    es_rol_cliente = (
                        normalizar_nombre(fila_usr.get("rol_nombre")) == "cliente"
                        and bool(fila_usr.get("rol_estado"))
                    )
                    estado_usr = normalizar_nombre(fila_usr.get("estado"))

                    if es_cliente_general:
                        if estado_usr == "inactivo":
                            raise ValueError("El usuario Cliente General se encuentra inactivo.")
                    else:
                        if origen_creacion == ORIGEN_PANEL_ADMIN and not es_rol_cliente:
                            raise ValueError(
                                "Solo se pueden registrar ventas para usuarios con rol Cliente o para Cliente General."
                            )
                        if estado_usr != "activo":
                            raise ValueError(
                                "El cliente seleccionado debe estar en estado Activo para registrar una venta."
                            )
                    id_usuario = int(fila_usr["id_usuario"])
                else:
                    cursor.execute(
                        """
                        SELECT id_usuario, estado, correo
                        FROM tb_usuario
                        WHERE LOWER(BTRIM(correo)) = %s
                        LIMIT 1;
                        """,
                        (CORREO_CLIENTE_GENERAL,),
                    )
                    fila_gen = cursor.fetchone()
                    if not fila_gen or normalizar_nombre(fila_gen.get("estado")) == "inactivo":
                        raise ValueError("Debes seleccionar un cliente válido para registrar la venta.")
                    id_usuario = int(fila_gen["id_usuario"])

                # 2. Resolver método de pago (solo Efectivo o Mercado Pago activos, por nombre normalizado)
                id_mp_in = datos.get("id_metodo_pago") or datos.get("idMetodoPago")
                metodo_in = datos.get("metodo_pago")
                id_metodo_pago, mp_nombre = self._resolver_metodo_pago_permitido(
                    cursor,
                    id_metodo_pago=int(id_mp_in) if id_mp_in else None,
                    metodo_pago=str(metodo_in) if metodo_in else None,
                    como_conflicto=False,
                )

                # 3. Estado inicial obligatorio: Pendiente
                estado_in = datos.get("estado_venta")
                id_estado_in = datos.get("id_estado_comp") or datos.get("idEstadoComp")
                if estado_in is not None and str(estado_in).strip():
                    if normalizar_nombre(estado_in) != "pendiente":
                        raise VentaConflictoError("Toda nueva venta debe registrarse en estado 'Pendiente'.")
                elif id_estado_in is not None:
                    nom_est_in = self._obtener_nombre_estado_por_id(cursor, int(id_estado_in))
                    if not nom_est_in or normalizar_nombre(nom_est_in) != "pendiente":
                        raise VentaConflictoError("Toda nueva venta debe registrarse en estado 'Pendiente'.")
                id_estado_comp, _ = self._obtener_id_estado_por_nombre(cursor, "Pendiente")

                # 4. Validar ítems y stock
                detalles_agrupados = self._preparar_detalles_agrupados(cursor, datos.get("items") or [])
                detalles_json_str = json.dumps(
                    [{"id_producto_vari": vid, "cantidad": q} for vid, q in detalles_agrupados.items()]
                )

                obs_limpia = str(datos.get("observaciones") or "").strip() or None
                id_creador = (
                    int(usuario_actual["id"])
                    if usuario_actual and usuario_actual.get("id") is not None
                    else None
                )

                # 5. Invocar sp_registrar_venta + registrar origen, observaciones y auditoría en la misma transacción
                try:
                    cursor.execute(
                        """
                        SELECT sp_registrar_venta(
                            %s, %s, %s, %s, %s, %s::json
                        );
                        """,
                        (
                            id_usuario,
                            int(id_metodo_pago),
                            None,
                            None,
                            int(id_estado_comp),
                            detalles_json_str,
                        ),
                    )
                    nuevo_id_venta = int(cursor.fetchone()["sp_registrar_venta"])

                    cursor.execute("SAVEPOINT sp_meta_creacion;")
                    try:
                        cursor.execute(
                            """
                            UPDATE public.tb_ventas
                               SET origen_creacion = %s,
                                   id_usuario_creador = %s,
                                   observaciones = %s
                             WHERE id_venta = %s;
                            """,
                            (origen_creacion, id_creador, obs_limpia, nuevo_id_venta),
                        )
                        cursor.execute("RELEASE SAVEPOINT sp_meta_creacion;")
                    except psycopg.errors.UndefinedColumn:
                        cursor.execute("ROLLBACK TO SAVEPOINT sp_meta_creacion;")

                    total_und = sum(detalles_agrupados.values())
                    etiqueta_origen = (
                        "panel administrativo de Ventas"
                        if origen_creacion == ORIGEN_PANEL_ADMIN
                        else "carrito/checkout público"
                    )
                    self._registrar_evento_historial(
                        cursor,
                        nuevo_id_venta,
                        accion="Venta registrada",
                        detalle=f"Creada desde {etiqueta_origen} · Método: {mp_nombre} · {total_und} unidad(es).",
                        estado_nuevo="Pendiente",
                        origen=origen_creacion,
                        usuario_actual=usuario_actual,
                    )

                    conn.commit()
                except psycopg.Error as e:
                    conn.rollback()
                    if e.sqlstate is None:
                        raise
                    raise ValueError(self._extraer_mensaje_pg(e, "No fue posible registrar la venta.")) from e

        return self.obtener_por_id(nuevo_id_venta)

    def cambiar_estado(
        self,
        venta_id: int,
        nuevo_estado: str | None = None,
        *,
        id_estado_comp: int | None = None,
        origen_operacion: str = "manual",
        motivo: str | None = None,
        usuario_actual: dict[str, Any] | None = None,
        usuario_responsable_override: str | None = None,
    ) -> dict[str, Any]:
        """Valida la transición en Python antes de invocar sp_actualizar_estado_venta y audita el evento real."""
        venta_actual = self.obtener_por_id(venta_id)
        if not venta_actual:
            raise VentaNoEncontradaError(venta_id)

        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                estado_objetivo = str(nuevo_estado or "").strip()
                if not estado_objetivo and id_estado_comp is not None:
                    estado_objetivo = self._obtener_nombre_estado_por_id(cursor, int(id_estado_comp)) or ""

                tiene_dev = self._tiene_devoluciones(cursor, venta_id)
                destino_canonico = validar_transicion_estado(
                    venta_actual,
                    estado_objetivo,
                    origen_operacion=origen_operacion,
                    tiene_devoluciones=tiene_dev,
                    motivo=motivo,
                )
                id_estado_destino, _ = self._obtener_id_estado_por_nombre(cursor, destino_canonico)
                destino_norm = normalizar_nombre(destino_canonico)
                motivo_limpio = (
                    validar_motivo_cancelacion(motivo)
                    if (destino_norm == "cancelada" and origen_operacion == "manual")
                    else (
                        str(motivo or "").strip()
                        or ("Cancelación automática por pasarela de pagos" if destino_norm == "cancelada" else None)
                    )
                )

                try:
                    cursor.execute(
                        "SELECT sp_actualizar_estado_venta(%s, %s, %s);",
                        (venta_id, int(id_estado_destino), motivo_limpio),
                    )
                    fila_res = cursor.fetchone()
                    ok = (
                        fila_res["sp_actualizar_estado_venta"]
                        if isinstance(fila_res, dict)
                        else (fila_res[0] if fila_res else False)
                    )
                    if not ok:
                        conn.rollback()
                        raise VentaNoEncontradaError(venta_id)

                    if destino_norm == "completada":
                        cursor.execute(
                            "UPDATE tb_ventas SET fecha_entrega = %s WHERE id_venta = %s;",
                            (hoy_colombia(), venta_id),
                        )

                    if destino_norm == "cancelada" and motivo_limpio:
                        obs_actual = str(venta_actual.get("observaciones") or "").strip()
                        anotacion = f"[Motivo cancelación]: {motivo_limpio}"
                        nueva_obs = f"{obs_actual}\n{anotacion}" if obs_actual else anotacion
                        cursor.execute("SAVEPOINT sp_cancel_motivo;")
                        try:
                            cursor.execute(
                                """
                                UPDATE public.tb_ventas
                                   SET motivo_cancelacion = %s,
                                       observaciones = %s
                                 WHERE id_venta = %s;
                                """,
                                (motivo_limpio, nueva_obs, venta_id),
                            )
                            cursor.execute("RELEASE SAVEPOINT sp_cancel_motivo;")
                        except psycopg.errors.UndefinedColumn:
                            cursor.execute("ROLLBACK TO SAVEPOINT sp_cancel_motivo;")

                    if destino_norm == "cancelada":
                        accion_hist = "Venta cancelada"
                        detalle_hist = "Stock reintegrado automáticamente al inventario."
                    elif destino_norm == "completada":
                        accion_hist = "Venta completada"
                        detalle_hist = f"Entrega registrada el {hoy_colombia().isoformat()}."
                    elif origen_operacion == "webhook_mp":
                        accion_hist = "Pago confirmado (Mercado Pago)"
                        detalle_hist = "Estado actualizado automáticamente por webhook de Mercado Pago."
                    elif origen_operacion == "sync_mp":
                        accion_hist = "Pago sincronizado (Mercado Pago)"
                        detalle_hist = "Pago verificado y aprobado mediante sincronización directa con Mercado Pago."
                    else:
                        accion_hist = "Estado actualizado"
                        detalle_hist = f"Transición de {venta_actual.get('estado_venta')} a {destino_canonico}."

                    self._registrar_evento_historial(
                        cursor,
                        venta_id,
                        accion=accion_hist,
                        detalle=detalle_hist,
                        estado_anterior=venta_actual.get("estado_venta"),
                        estado_nuevo=destino_canonico,
                        motivo=motivo_limpio,
                        origen=origen_operacion,
                        usuario_actual=usuario_actual,
                        usuario_responsable_override=usuario_responsable_override,
                    )

                    conn.commit()
                except psycopg.Error as e:
                    conn.rollback()
                    if e.sqlstate is None:
                        raise
                    raise VentaConflictoError(
                        self._extraer_mensaje_pg(e, "No es posible cambiar el estado de la venta.")
                    ) from e

        return self.obtener_por_id(venta_id)

    def actualizar(
        self,
        venta_id: int,
        datos: dict[str, Any],
        *,
        usuario_actual: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Edita una venta en estado Pendiente creada en el panel administrativo (método, observaciones y/o ítems).

        - Solo usuarios con rol Empleado o Administrador/Admin (HTTP 403 en otro caso).
        - Solo ventas en estado 'Pendiente' con origen_creacion = 'panel_admin' (bloquea ventas de clientes/carrito).
        - Bloquea edición si ya tiene pago MP iniciado/aprobado o devoluciones asociadas.
        - No duplica cambios de estado (los cambios de estado se hacen por PATCH /ventas/{id}/estado).
        - Si cambian ítems/cantidades, reintegra y descuenta stock y recalcula total de forma atómica en BD.
        """
        venta_actual = self.obtener_por_id(venta_id)
        if not venta_actual:
            raise VentaNoEncontradaError(venta_id)

        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                tiene_dev = self._tiene_devoluciones(cursor, venta_id)
                validar_puede_editar_venta(
                    venta_actual,
                    usuario_actual,
                    tiene_devoluciones=tiene_dev,
                )

                # Evitar duplicar cambio de estado desde PUT /ventas/{id}
                estado_in = datos.get("estado_venta")
                id_estado_in = datos.get("id_estado_comp") or datos.get("idEstadoComp")
                if estado_in is not None and str(estado_in).strip():
                    if normalizar_nombre(estado_in) != normalizar_nombre(venta_actual.get("estado_venta")):
                        raise VentaConflictoError(
                            "El cambio de estado no se realiza desde Editar venta; usa la acción de estado correspondiente."
                        )
                elif id_estado_in is not None and int(id_estado_in) != venta_actual.get("id_estado_comp"):
                    raise VentaConflictoError(
                        "El cambio de estado no se realiza desde Editar venta; usa la acción de estado correspondiente."
                    )

                # 1. Evaluar cambio de método de pago
                envio_mp = (
                    datos.get("id_metodo_pago") is not None
                    or datos.get("idMetodoPago") is not None
                    or (datos.get("metodo_pago") is not None and str(datos.get("metodo_pago")).strip() != "")
                )
                cambio_mp = False
                mp_id_nuevo = venta_actual.get("id_metodo_pago")
                mp_nombre_nuevo = venta_actual.get("metodo_pago")

                if envio_mp:
                    id_mp_in = datos.get("id_metodo_pago") or datos.get("idMetodoPago")
                    metodo_in = datos.get("metodo_pago")

                    mismo_id = id_mp_in is not None and int(id_mp_in) == venta_actual.get("id_metodo_pago")
                    mismo_nombre = (
                        id_mp_in is None
                        and metodo_in is not None
                        and normalizar_nombre(metodo_in) == normalizar_nombre(venta_actual.get("metodo_pago"))
                    )
                    if not (mismo_id or mismo_nombre):
                        if tiene_pago_mp_iniciado_o_aprobado(venta_actual):
                            raise VentaConflictoError(
                                "No se puede cambiar el método de pago porque la venta ya tiene un pago de Mercado Pago iniciado o aprobado."
                            )
                        mp_id_nuevo, mp_nombre_nuevo = self._resolver_metodo_pago_permitido(
                            cursor,
                            id_metodo_pago=int(id_mp_in) if id_mp_in is not None else None,
                            metodo_pago=str(metodo_in) if metodo_in is not None else None,
                            como_conflicto=True,
                        )
                        cambio_mp = mp_id_nuevo != venta_actual.get("id_metodo_pago")

                # 2. Evaluar cambio de observaciones
                cambio_obs = False
                obs_nueva = venta_actual.get("observaciones")
                if "observaciones" in datos:
                    obs_candidata = str(datos.get("observaciones") or "").strip() or None
                    obs_actual_norm = str(venta_actual.get("observaciones") or "").strip() or None
                    if obs_candidata != obs_actual_norm:
                        cambio_obs = True
                        obs_nueva = obs_candidata

                # 3. Evaluar cambio de ítems/cantidades (con ajuste atómico de stock en BD)
                cambio_items = False
                detalles_json_str: str | None = None
                orig_map: dict[int, int] = {}
                for it_orig in venta_actual.get("items") or []:
                    vid_orig = it_orig.get("id_producto_vari")
                    if vid_orig is not None:
                        orig_map[int(vid_orig)] = orig_map.get(int(vid_orig), 0) + int(it_orig.get("cantidad") or 0)

                if "items" in datos and datos["items"] is not None:
                    detalles_agrupados = self._preparar_detalles_agrupados(
                        cursor,
                        datos["items"],
                        cantidades_originales=orig_map,
                    )
                    if detalles_agrupados != orig_map:
                        cambio_items = True
                        detalles_json_str = json.dumps(
                            [{"id_producto_vari": vid, "cantidad": q} for vid, q in detalles_agrupados.items()]
                        )

                if not cambio_mp and not cambio_obs and not cambio_items:
                    raise VentaConflictoError("No se detectaron cambios válidos para actualizar en la venta.")

                # 4. Aplicar cambios atómicamente en la misma transacción
                try:
                    if cambio_mp or cambio_items:
                        cursor.execute(
                            "SELECT sp_actualizar_venta(%s, %s, %s, NULL, %s::json);",
                            (
                                venta_id,
                                int(mp_id_nuevo),
                                venta_actual.get("fecha_entrega"),
                                detalles_json_str,
                            ),
                        )

                    if cambio_obs:
                        cursor.execute("SAVEPOINT sp_obs_upd;")
                        try:
                            cursor.execute(
                                "UPDATE public.tb_ventas SET observaciones = %s WHERE id_venta = %s;",
                                (obs_nueva, venta_id),
                            )
                            cursor.execute("RELEASE SAVEPOINT sp_obs_upd;")
                        except psycopg.errors.UndefinedColumn:
                            cursor.execute("ROLLBACK TO SAVEPOINT sp_obs_upd;")

                    partes_detalle = []
                    if cambio_mp:
                        partes_detalle.append(
                            f"Método de pago: {venta_actual.get('metodo_pago')} → {mp_nombre_nuevo}"
                        )
                    if cambio_items:
                        cursor.execute(
                            "SELECT costo_total FROM tb_ventas WHERE id_venta = %s;",
                            (venta_id,),
                        )
                        fila_tot = cursor.fetchone()
                        nuevo_tot = float(fila_tot["costo_total"]) if fila_tot else float(venta_actual.get("total") or 0)
                        total_ant = float(venta_actual.get("total") or 0)
                        partes_detalle.append(
                            f"Productos/cantidades actualizados (total: ${int(round(total_ant)):,} → ${int(round(nuevo_tot)):,})".replace(",", ".")
                        )
                    if cambio_obs:
                        partes_detalle.append("Observaciones actualizadas")

                    self._registrar_evento_historial(
                        cursor,
                        venta_id,
                        accion="Venta editada",
                        detalle=" · ".join(partes_detalle) + ".",
                        estado_anterior=venta_actual.get("estado_venta"),
                        estado_nuevo=venta_actual.get("estado_venta"),
                        origen=ORIGEN_PANEL_ADMIN,
                        usuario_actual=usuario_actual,
                    )

                    conn.commit()
                except psycopg.Error as e:
                    conn.rollback()
                    if e.sqlstate is None:
                        raise
                    raise VentaConflictoError(
                        self._extraer_mensaje_pg(e, "No fue posible actualizar la venta.")
                    ) from e

        return self.obtener_por_id(venta_id)

    def eliminar(
        self,
        venta_id: int,
        *,
        motivo: str | None = None,
        usuario_actual: dict[str, Any] | None = None,
    ) -> bool:
        """Cancela la venta validando reglas de transición y exigiendo motivo obligatorio."""
        try:
            self.cambiar_estado(
                venta_id,
                "Cancelada",
                origen_operacion="manual",
                motivo=motivo,
                usuario_actual=usuario_actual,
            )
            return True
        except VentaConflictoError as err:
            raise VentaCancelacionNoPermitidaError(str(err)) from err

    def obtener_auxiliares(self) -> dict[str, Any]:
        """Obtiene listas maestras para Ventas + bandera mp_sandbox real del entorno del backend."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute("SAVEPOINT sp_clientes_venta;")
                try:
                    cursor.execute(
                        """
                        SELECT
                            id,
                            nombre,
                            email,
                            documento,
                            telefono,
                            rol,
                            es_cliente_general
                        FROM public.sp_listar_clientes_venta();
                        """
                    )
                    clientes = cursor.fetchall()
                    cursor.execute("RELEASE SAVEPOINT sp_clientes_venta;")
                except psycopg.errors.UndefinedFunction:
                    cursor.execute("ROLLBACK TO SAVEPOINT sp_clientes_venta;")
                    cursor.execute(
                        """
                        SELECT
                            u.id_usuario AS id,
                            BTRIM(concat_ws(' ', u.nombres, u.apellidos)) AS nombre,
                            u.correo AS email,
                            u.numerodoc AS documento,
                            u.telefono,
                            r.nombre AS rol,
                            (LOWER(BTRIM(u.correo)) = %s) AS es_cliente_general
                        FROM public.tb_usuario u
                        JOIN public.tb_roles r ON r.id_rol = u.id_rol
                        WHERE (
                            LOWER(BTRIM(r.nombre)) = 'cliente'
                            AND r.estado = TRUE
                            AND LOWER(BTRIM(u.estado)) = 'activo'
                        )
                        OR (
                            LOWER(BTRIM(u.correo)) = %s
                            AND LOWER(BTRIM(u.estado)) <> 'inactivo'
                        )
                        ORDER BY
                            (LOWER(BTRIM(u.correo)) = %s) DESC,
                            u.nombres ASC,
                            u.apellidos ASC;
                        """,
                        (
                            CORREO_CLIENTE_GENERAL,
                            CORREO_CLIENTE_GENERAL,
                            CORREO_CLIENTE_GENERAL,
                        ),
                    )
                    clientes = cursor.fetchall()

                cursor.execute(
                    """
                    SELECT
                        id_metodo_pago AS id,
                        nombre,
                        nro_cuenta,
                        estado
                    FROM tb_metodo_pago
                    WHERE estado = 'Activo'
                    ORDER BY id_metodo_pago;
                    """
                )
                metodos_pago = [
                    mp for mp in cursor.fetchall()
                    if es_metodo_permitido_panel(mp.get("nombre"))
                ]

                cursor.execute(
                    """
                    SELECT
                        pv.id_producto_vari,
                        pv.id_producto,
                        p.nombre,
                        c.nombre AS color,
                        t.nombre AS talla,
                        pv.precio,
                        pv.stock,
                        pv.foto_producto
                    FROM tb_producto_variante pv
                    JOIN tb_productos p ON p.id_producto = pv.id_producto
                    JOIN tb_colores c ON c.id_color = pv.id_color
                    JOIN tb_tallas t ON t.id_talla = pv.id_talla
                    WHERE pv.estado = true AND p.estado = true
                    ORDER BY p.nombre, t.nombre, c.nombre;
                    """
                )
                productos = cursor.fetchall()

                for p in productos:
                    p["precio"] = float(p["precio"])

                cursor.execute(
                    """
                    SELECT
                        id_estado_comp AS id,
                        nombre
                    FROM tb_estado_comp
                    ORDER BY id_estado_comp;
                    """
                )
                estados = [
                    est for est in cursor.fetchall()
                    if resolver_estado_canonico(est.get("nombre")) is not None
                ]

                return {
                    "clientes": clientes,
                    "metodos_pago": metodos_pago,
                    "productos": productos,
                    "estados": estados,
                    "mp_sandbox": _es_mp_sandbox_servidor(),
                }


def VentaRepository() -> VentaPostgresRepository:
    """Fábrica de repositorio conectada a PostgreSQL Supabase."""
    return VentaPostgresRepository()
