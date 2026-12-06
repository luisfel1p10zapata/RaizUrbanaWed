"""Repositorio PostgreSQL de solo lectura (únicamente SELECT) para el Dashboard.

Reglas de cálculo unificadas:
- Ingreso real = ventas 'Completada' (pagadas) menos reembolsos válidos en tb_devoluciones.
- Por cobrar = ventas 'Pendiente' (no cuentan en ingreso real).
- Canceladas = excluidas de ingresos y por cobrar.
- Egresos y costos de reventa = únicamente compras cuyo estado pertenezca a ESTADOS_COMPRA_EGRESO.
- Clasificación de línea:
    1. Si la variante tiene ficha técnica en tb_detalle_ficha -> Accesorios (fabricados).
    2. Si no tiene ficha técnica, si la categoría es Accesorios -> Accesorios; de lo contrario -> Ropa (reventa).
- Costo del producto:
    · Reventa (ropa): costo unitario promedio ponderado en tb_det_compras (compras válidas).
    · Fabricado (accesorios): costo real en tb_costo_orden_insumo / unidades producidas en tb_detalle_produccion.
  Si una variante no tiene costo real registrado, NO se inventa ni estima.
"""

from datetime import date, datetime, timedelta, timezone
from math import floor
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection


# ==============================================================================
# CONSTANTE ÚNICA DE ESTADOS DE COMPRA CONTADOS EN EGRESOS Y COSTOS DE REVENTA
# Cuando se aplique la migración de Compras, basta con quitar "completada".
# ==============================================================================
ESTADOS_COMPRA_EGRESO: tuple[str, ...] = ("registrada", "completada")
ESTADOS_COMPRA_EGRESO_LABELS: tuple[str, ...] = ("Registrada", "Completada")

NOTA_GANANCIA_BRUTA = (
    "Ventas menos el costo de los productos vendidos (compras de ropa e insumos "
    "de accesorios). No incluye sueldos, servicios ni otros gastos operativos."
)

MARGEN_BAJO_UMBRAL_PCT = 25.0
DIAS_PAGO_PENDIENTE_ALERTA = 3
DIAS_SIN_VENTAS_ROPA_ALERTA = 60
STOCK_BAJO_VARIANTE_UMBRAL = 5

_MESES_CORTO = [
    "", "Ene", "Feb", "Mar", "Abr", "May", "Jun",
    "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
]

_MESES_LARGO = [
    "", "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]


def _hoy_colombia() -> date:
    try:
        tz = ZoneInfo("America/Bogota")
    except ZoneInfoNotFoundError:
        tz = timezone(timedelta(hours=-5))
    return datetime.now(tz).date()


def _etiqueta_mes(ym: str) -> tuple[str, str]:
    anio, mes = ym.split("-")
    idx = int(mes)
    corto = _MESES_CORTO[idx] if 1 <= idx <= 12 else mes
    return corto, f"{corto} {anio}"


def _formato_fecha_corta(fecha: date | None) -> str:
    if not isinstance(fecha, date):
        return "Sin fecha"
    return f"{fecha.day:02d}/{fecha.month:02d}/{fecha.year}"


def _formato_cop(valor: float | int | None) -> str:
    if valor is None:
        return "Dato no disponible"
    n = round(float(valor))
    signo = "-" if n < 0 else ""
    return f"{signo}${abs(n):,}".replace(",", ".")


def _formato_pct(valor: float | None) -> str:
    if valor is None:
        return "Dato no disponible"
    return f"{valor:.1f} %"


def _calcular_variacion(
    actual: float | None,
    anterior: float | None,
    *,
    es_puntos_porcentuales: bool = False,
) -> tuple[float | None, str, str]:
    if actual is None:
        return None, "Dato no disponible", "neutral"
    if anterior is None:
        return None, "Sin datos previos", "neutral"

    if es_puntos_porcentuales:
        diff = round(float(actual) - float(anterior), 1)
        if abs(diff) < 0.05:
            return 0.0, "0.0 pp vs. periodo anterior", "neutral"
        signo = "+" if diff > 0 else ""
        return diff, f"{signo}{diff:.1f} pp vs. periodo anterior", ("up" if diff > 0 else "down")

    ant = float(anterior)
    act = float(actual)
    if ant == 0:
        if act == 0:
            return 0.0, "0.0 % vs. periodo anterior", "neutral"
        return 100.0, "+100.0 % vs. periodo anterior", "up"

    pct = round(((act - ant) / abs(ant)) * 100.0, 1)
    if abs(pct) < 0.05:
        return 0.0, "0.0 % vs. periodo anterior", "neutral"
    signo = "+" if pct > 0 else ""
    return pct, f"{signo}{pct:.1f} % vs. periodo anterior", ("up" if pct > 0 else "down")


def _normalizar_canal(origen: str | None) -> str:
    val = str(origen or "").strip().lower()
    if "web" in val or "carrito" in val or "checkout" in val:
        return "web"
    return "fisico"


class DashboardRepository:
    """Consultas agregadas de solo lectura (SELECT) sobre Supabase PostgreSQL."""

    def _cargar_catalogo_variantes(self, cursor) -> dict[int, dict[str, Any]]:
        """Clasifica cada variante (ficha técnica primero, luego categoría) y calcula costos reales."""
        cursor.execute(
            """
            SELECT
                pv.id_producto_vari,
                pv.id_producto,
                p.nombre AS producto_nombre,
                p.id_categoria,
                COALESCE(c.nombre, 'Sin categoría') AS categoria_nombre,
                COALESCE(col.nombre, 'No aplica') AS color,
                COALESCE(tal.nombre, 'No aplica') AS talla,
                COALESCE(pv.precio, 0)::float8 AS precio,
                COALESCE(pv.stock, 0)::int AS stock,
                COALESCE(pv.estado, TRUE) AS var_activa,
                COALESCE(p.estado, TRUE) AS prod_activo,
                EXISTS (
                    SELECT 1
                    FROM public.tb_detalle_ficha df
                    WHERE df.id_producto_vari = pv.id_producto_vari
                ) AS tiene_ficha
            FROM public.tb_producto_variante pv
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            LEFT JOIN public.tb_categorias c ON c.id_categoria = p.id_categoria
            LEFT JOIN public.tb_colores col ON col.id_color = pv.id_color
            LEFT JOIN public.tb_tallas tal ON tal.id_talla = pv.id_talla;
            """
        )
        variantes: dict[int, dict[str, Any]] = {}
        for r in cursor.fetchall():
            tiene_ficha = bool(r["tiene_ficha"])
            cat_norm = str(r["categoria_nombre"] or "").strip().lower()
            if tiene_ficha:
                linea = "accesorios"
            elif "accesorio" in cat_norm:
                linea = "accesorios"
            else:
                linea = "ropa"

            variantes[int(r["id_producto_vari"])] = {
                "id_producto_vari": int(r["id_producto_vari"]),
                "id_producto": int(r["id_producto"]),
                "producto_nombre": str(r["producto_nombre"] or ""),
                "id_categoria": int(r["id_categoria"]) if r["id_categoria"] is not None else None,
                "categoria_nombre": str(r["categoria_nombre"] or "Sin categoría"),
                "color": str(r["color"] or "No aplica"),
                "talla": str(r["talla"] or "No aplica"),
                "precio": float(r["precio"] or 0.0),
                "stock": int(r["stock"] or 0),
                "activa": bool(r["var_activa"]) and bool(r["prod_activo"]),
                "tiene_ficha": tiene_ficha,
                "linea": linea,
                "costo_unitario": None,
            }

        # Costo real de reventa (promedio ponderado de compras en ESTADOS_COMPRA_EGRESO)
        cursor.execute(
            """
            SELECT
                dc.id_producto_vari,
                SUM(dc.cantidad * dc.precio_unitario)::float8 AS costo_total,
                SUM(dc.cantidad)::int AS total_uds
            FROM public.tb_det_compras dc
            JOIN public.tb_compras c ON c.id_compra = dc.id_compra
            JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
            WHERE dc.id_producto_vari IS NOT NULL
              AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = ANY(%s)
              AND dc.cantidad > 0
            GROUP BY dc.id_producto_vari;
            """,
            (list(ESTADOS_COMPRA_EGRESO),),
        )
        costos_compra: dict[int, float] = {}
        for r in cursor.fetchall():
            uds = int(r["total_uds"] or 0)
            if uds > 0:
                costos_compra[int(r["id_producto_vari"])] = float(r["costo_total"] or 0.0) / uds

        # Costo real de fabricación (tb_costo_orden_insumo / unidades producidas en tb_detalle_produccion)
        cursor.execute(
            """
            WITH costo_por_orden AS (
                SELECT
                    id_orden_produccion,
                    SUM((COALESCE(cantidad_base, 0) + COALESCE(cantidad_reemplazo, 0)) * COALESCE(precio_unitario, 0))::float8 AS costo_orden
                FROM public.tb_costo_orden_insumo
                GROUP BY id_orden_produccion
            ),
            uds_por_orden AS (
                SELECT
                    id_orden_produccion,
                    SUM(cantidad)::int AS uds_orden
                FROM public.tb_detalle_produccion
                GROUP BY id_orden_produccion
            )
            SELECT
                dp.id_producto_vari,
                SUM(dp.cantidad * (co.costo_orden / NULLIF(uo.uds_orden, 0)))::float8 AS costo_asignado,
                SUM(dp.cantidad)::int AS total_uds
            FROM public.tb_detalle_produccion dp
            JOIN costo_por_orden co ON co.id_orden_produccion = dp.id_orden_produccion
            JOIN uds_por_orden uo ON uo.id_orden_produccion = dp.id_orden_produccion
            WHERE uo.uds_orden > 0
            GROUP BY dp.id_producto_vari;
            """
        )
        costos_produccion: dict[int, float] = {}
        for r in cursor.fetchall():
            uds = int(r["total_uds"] or 0)
            if uds > 0:
                costos_produccion[int(r["id_producto_vari"])] = float(r["costo_asignado"] or 0.0) / uds

        for vid, info in variantes.items():
            if info["linea"] == "accesorios":
                info["costo_unitario"] = costos_produccion.get(vid)
            else:
                info["costo_unitario"] = costos_compra.get(vid)

        return variantes

    def _cargar_categorias_productos(self, cursor) -> list[dict[str, Any]]:
        cursor.execute(
            """
            SELECT DISTINCT c.id_categoria AS id, c.nombre
            FROM public.tb_categorias c
            JOIN public.tb_productos p ON p.id_categoria = c.id_categoria
            WHERE LOWER(BTRIM(COALESCE(c.estado::text, 'true'))) IN ('activo', 'true', 't', '1')
            ORDER BY c.nombre ASC;
            """
        )
        return [
            {"id": int(r["id"]), "nombre": str(r["nombre"])}
            for r in cursor.fetchall()
        ]

    def _evaluar_periodo(
        self,
        cursor,
        *,
        fecha_desde: date,
        fecha_hasta: date,
        linea: str,
        categoria_id: int | None,
        canal: str,
        variantes: dict[int, dict[str, Any]],
    ) -> dict[str, Any]:
        """Calcula métricas reales para un rango de fechas aplicando exactamente los mismos filtros."""
        # 1. Ventas en el rango con detalle
        cursor.execute(
            """
            SELECT
                v.id_venta,
                v.fecha,
                v.costo_total::float8 AS venta_total,
                LOWER(BTRIM(COALESCE(ec.nombre, ''))) AS estado_norm,
                COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                concat_ws(' ', u.nombres, u.apellidos) AS cliente_nombre,
                dv.id_det_venta,
                dv.id_producto_vari,
                COALESCE(dv.cantidad, 0)::int AS cantidad,
                COALESCE(dv.precio_unitario, 0)::float8 AS precio_unitario
            FROM public.tb_ventas v
            JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
            JOIN public.tb_usuario u ON u.id_usuario = v.id_usuario
            LEFT JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
            WHERE v.fecha >= %s
              AND v.fecha <= %s;
            """,
            (fecha_desde, fecha_hasta),
        )
        filas_ventas = cursor.fetchall()

        # 2. Devoluciones (reembolsos) asociadas a ventas completadas dentro del periodo
        cursor.execute(
            """
            SELECT
                d.id_devoluciones,
                d.id_det_venta,
                dv.id_ventas AS id_venta,
                dv.id_producto_vari,
                COALESCE(d.monto_reembolso, 0)::float8 AS monto_reembolso,
                COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion
            FROM public.tb_devoluciones d
            JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
            JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
            JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
            WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
              AND LOWER(BTRIM(COALESCE(d.estado, 'completada'))) NOT IN ('anulada', 'cancelada', 'rechazada')
              AND COALESCE(d.monto_reembolso, 0) > 0
              AND v.fecha >= %s
              AND v.fecha <= %s;
            """,
            (fecha_desde, fecha_hasta),
        )
        filas_devoluciones = cursor.fetchall()

        def _cumple_filtros_var(id_vari: int | None) -> bool:
            if id_vari is None:
                return linea == "todo" and categoria_id is None
            vinfo = variantes.get(int(id_vari))
            if not vinfo:
                return linea == "todo" and categoria_id is None
            if linea != "todo" and vinfo["linea"] != linea:
                return False
            if categoria_id is not None and vinfo["id_categoria"] != categoria_id:
                return False
            return True

        def _cumple_canal(origen: str | None) -> bool:
            if canal == "todos":
                return True
            return _normalizar_canal(origen) == canal

        reembolso_por_linea = {"ropa": 0.0, "accesorios": 0.0}
        reembolso_con_costo_por_linea = {"ropa": 0.0, "accesorios": 0.0}
        reembolso_por_variante: dict[int, float] = {}
        total_reembolsos = 0.0
        reembolso_con_costo = 0.0
        for d in filas_devoluciones:
            if not _cumple_canal(d["origen_creacion"]):
                continue
            vid = d["id_producto_vari"]
            if not _cumple_filtros_var(vid):
                continue
            monto = float(d["monto_reembolso"] or 0.0)
            total_reembolsos += monto
            if vid is not None:
                reembolso_por_variante[int(vid)] = reembolso_por_variante.get(int(vid), 0.0) + monto
            vinfo = variantes.get(int(vid)) if vid is not None else None
            if vinfo:
                reembolso_por_linea[vinfo["linea"]] += monto
                if vinfo.get("costo_unitario") is not None:
                    reembolso_con_costo += monto
                    reembolso_con_costo_por_linea[vinfo["linea"]] += monto

        ventas_completadas_ids: set[int] = set()
        ventas_pendientes_ids: set[int] = set()
        ingreso_bruto_items = 0.0
        por_cobrar_items = 0.0
        costo_vendido_total = 0.0
        ingreso_con_costo = 0.0
        variantes_sin_costo_ids: set[int] = set()

        por_linea: dict[str, dict[str, Any]] = {
            "ropa": {
                "clave_linea": "ropa",
                "linea": "Ropa (reventa)",
                "unidades": 0,
                "pedidos_ids": set(),
                "ingreso_bruto": 0.0,
                "costo_vendido": 0.0,
                "ingreso_con_costo": 0.0,
                "tiene_sin_costo": False,
            },
            "accesorios": {
                "clave_linea": "accesorios",
                "linea": "Accesorios (fabricados)",
                "unidades": 0,
                "pedidos_ids": set(),
                "ingreso_bruto": 0.0,
                "costo_vendido": 0.0,
                "ingreso_con_costo": 0.0,
                "tiene_sin_costo": False,
            },
        }

        detalle_pendientes_map: dict[int, dict[str, Any]] = {}
        detalle_pedidos_map: dict[int, dict[str, Any]] = {}
        detalle_sin_costo_map: dict[int, dict[str, Any]] = {}

        for r in filas_ventas:
            if not _cumple_canal(r["origen_creacion"]):
                continue
            est = r["estado_norm"]
            if est == "cancelada":
                continue

            vid = r["id_producto_vari"]
            if not _cumple_filtros_var(vid):
                continue

            id_venta = int(r["id_venta"])
            cant = int(r["cantidad"] or 0)
            subtotal = cant * float(r["precio_unitario"] or 0.0)
            vinfo = variantes.get(int(vid)) if vid is not None else None

            if est == "completada":
                ventas_completadas_ids.add(id_venta)
                ingreso_bruto_items += subtotal

                if id_venta not in detalle_pedidos_map:
                    detalle_pedidos_map[id_venta] = {
                        "codigo": f"{id_venta:03d}",
                        "fecha": _formato_fecha_corta(r["fecha"]),
                        "cliente": r["cliente_nombre"] or "Cliente",
                        "canal": "Web" if _normalizar_canal(r["origen_creacion"]) == "web" else "Físico / Panel",
                        "unidades": 0,
                        "total": 0.0,
                    }
                detalle_pedidos_map[id_venta]["unidades"] += cant
                detalle_pedidos_map[id_venta]["total"] += subtotal

                if vinfo:
                    lk = vinfo["linea"]
                    por_linea[lk]["unidades"] += cant
                    por_linea[lk]["pedidos_ids"].add(id_venta)
                    por_linea[lk]["ingreso_bruto"] += subtotal

                    costo_u = vinfo.get("costo_unitario")
                    if costo_u is not None:
                        c_linea = cant * float(costo_u)
                        costo_vendido_total += c_linea
                        ingreso_con_costo += subtotal
                        por_linea[lk]["costo_vendido"] += c_linea
                        por_linea[lk]["ingreso_con_costo"] += subtotal
                    else:
                        variantes_sin_costo_ids.add(int(vid))
                        por_linea[lk]["tiene_sin_costo"] = True
                        vid_int = int(vid)
                        if vid_int not in detalle_sin_costo_map:
                            var_desc = " · ".join(
                                p for p in (vinfo["talla"], vinfo["color"])
                                if p and p.lower() != "no aplica"
                            ) or "Única"
                            detalle_sin_costo_map[vid_int] = {
                                "id": vid_int,
                                "producto": vinfo["producto_nombre"],
                                "variante": var_desc,
                                "linea": por_linea[lk]["linea"],
                                "categoria": vinfo["categoria_nombre"],
                                "unidades": 0,
                                "ventas_sin_costo": 0.0,
                                "como_completar": (
                                    "Registrar costos en orden de producción"
                                    if lk == "accesorios"
                                    else "Registrar compra de reventa"
                                ),
                            }
                        detalle_sin_costo_map[vid_int]["unidades"] += cant
                        detalle_sin_costo_map[vid_int]["ventas_sin_costo"] += subtotal

            elif est == "pendiente":
                ventas_pendientes_ids.add(id_venta)
                por_cobrar_items += subtotal
                if id_venta not in detalle_pendientes_map:
                    detalle_pendientes_map[id_venta] = {
                        "codigo": f"{id_venta:03d}",
                        "fecha": _formato_fecha_corta(r["fecha"]),
                        "cliente": r["cliente_nombre"] or "Cliente",
                        "canal": "Web" if _normalizar_canal(r["origen_creacion"]) == "web" else "Físico / Panel",
                        "monto": 0.0,
                    }
                detalle_pendientes_map[id_venta]["monto"] += subtotal

        ingreso_real = max(0.0, ingreso_bruto_items - total_reembolsos)
        num_pedidos = len(ventas_completadas_ids)
        ticket_promedio = (ingreso_real / num_pedidos) if num_pedidos > 0 else 0.0

        # Solo calcular ganancia/margen sobre la porción con costo real registrado (nunca inventar costo = $0)
        ingreso_con_costo_neto = max(0.0, ingreso_con_costo - reembolso_con_costo)
        ingreso_sin_costo_neto = max(0.0, ingreso_real - ingreso_con_costo_neto)
        cobertura_costo_pct = (
            round((ingreso_con_costo_neto / ingreso_real) * 100.0, 1)
            if ingreso_real > 0
            else 0.0
        )

        # Descontar reembolsos aplicables a cada variante sin costo
        detalle_sin_costo: list[dict[str, Any]] = []
        for vid_int, item_sc in detalle_sin_costo_map.items():
            reemb_v = reembolso_por_variante.get(vid_int, 0.0)
            neto_sc = max(0.0, item_sc["ventas_sin_costo"] - reemb_v)
            if neto_sc > 0:
                detalle_sin_costo.append(
                    {
                        **item_sc,
                        "ventas_sin_costo": round(neto_sc, 2),
                    }
                )
        detalle_sin_costo.sort(key=lambda x: x["ventas_sin_costo"], reverse=True)

        tiene_datos_costo = ingreso_con_costo_neto > 0 or ingreso_real == 0
        if ingreso_real > 0 and ingreso_con_costo_neto == 0:
            ganancia_bruta: float | None = None
            margen_bruto_pct: float | None = None
        elif ingreso_real == 0:
            ganancia_bruta = 0.0
            margen_bruto_pct = 0.0
        else:
            ganancia_bruta = ingreso_con_costo_neto - costo_vendido_total
            margen_bruto_pct = round((ganancia_bruta / ingreso_con_costo_neto) * 100.0, 1)

        lineas_resumen: list[dict[str, Any]] = []
        for lk in ("ropa", "accesorios"):
            if linea != "todo" and lk != linea:
                continue
            item = por_linea[lk]
            ing_l = max(0.0, item["ingreso_bruto"] - reembolso_por_linea[lk])
            ing_con_costo_l = max(0.0, item["ingreso_con_costo"] - reembolso_con_costo_por_linea[lk])
            cob_l = (
                round((ing_con_costo_l / ing_l) * 100.0, 1)
                if ing_l > 0
                else 0.0
            )
            if ing_l > 0 and ing_con_costo_l == 0:
                costo_l = None
                gan_l = None
                mar_l = None
            elif ing_l == 0:
                costo_l = 0.0
                gan_l = 0.0
                mar_l = 0.0
            else:
                costo_l = round(item["costo_vendido"], 2)
                gan_l = round(ing_con_costo_l - item["costo_vendido"], 2)
                mar_l = round((gan_l / ing_con_costo_l) * 100.0, 1)

            lineas_resumen.append(
                {
                    "clave_linea": lk,
                    "linea": item["linea"],
                    "unidades": item["unidades"],
                    "pedidos": len(item["pedidos_ids"]),
                    "ingreso_real": round(ing_l, 2),
                    "ingreso_con_costo": round(ing_con_costo_l, 2),
                    "costo_vendido": costo_l,
                    "ganancia_bruta": gan_l,
                    "margen_bruto_pct": mar_l,
                    "cobertura_costo_pct": cob_l,
                    "tiene_costo_completo": not item["tiene_sin_costo"] and (ing_l == 0 or ing_con_costo_l > 0),
                }
            )

        return {
            "ingreso_real": round(ingreso_real, 2),
            "ingreso_con_costo": round(ingreso_con_costo_neto, 2),
            "ingreso_sin_costo": round(ingreso_sin_costo_neto, 2),
            "total_reembolsos": round(total_reembolsos, 2),
            "costo_vendido": round(costo_vendido_total, 2) if tiene_datos_costo else None,
            "ganancia_bruta": round(ganancia_bruta, 2) if ganancia_bruta is not None else None,
            "margen_bruto_pct": margen_bruto_pct,
            "ticket_promedio": round(ticket_promedio, 2),
            "num_pedidos": num_pedidos,
            "por_cobrar": round(por_cobrar_items, 2),
            "pedidos_pendientes": len(ventas_pendientes_ids),
            "cobertura_costo_pct": cobertura_costo_pct,
            "variantes_sin_costo": len(detalle_sin_costo),
            "detalle_sin_costo": detalle_sin_costo,
            "lineas": lineas_resumen,
            "detalle_pedidos": sorted(
                detalle_pedidos_map.values(), key=lambda x: x["total"], reverse=True
            ),
            "detalle_pendientes": sorted(
                detalle_pendientes_map.values(), key=lambda x: x["monto"], reverse=True
            ),
        }

    def _consultar_flujo_caja(
        self,
        cursor,
        *,
        fecha_desde: date,
        fecha_hasta: date,
        linea: str,
        categoria_id: int | None,
        canal: str,
        variantes: dict[int, dict[str, Any]],
    ) -> list[dict[str, Any]]:
        """Ingresos reales (Completadas - reembolsos) vs. Egresos (compras en ESTADOS_COMPRA_EGRESO) por mes."""
        ing_mes: dict[str, float] = {}
        egr_mes: dict[str, float] = {}

        # Ingresos reales por mes
        cursor.execute(
            """
            SELECT
                TO_CHAR(DATE_TRUNC('month', v.fecha), 'YYYY-MM') AS ym,
                COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                dv.id_producto_vari,
                (COALESCE(dv.cantidad, 0) * COALESCE(dv.precio_unitario, 0))::float8 AS subtotal
            FROM public.tb_ventas v
            JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
            JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
            WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
              AND v.fecha >= %s
              AND v.fecha <= %s;
            """,
            (fecha_desde, fecha_hasta),
        )
        for r in cursor.fetchall():
            if canal != "todos" and _normalizar_canal(r["origen_creacion"]) != canal:
                continue
            vid = r["id_producto_vari"]
            vinfo = variantes.get(int(vid)) if vid is not None else None
            if linea != "todo" and (not vinfo or vinfo["linea"] != linea):
                continue
            if categoria_id is not None and (not vinfo or vinfo["id_categoria"] != categoria_id):
                continue
            ym = str(r["ym"])
            ing_mes[ym] = ing_mes.get(ym, 0.0) + float(r["subtotal"] or 0.0)

        # Restar reembolsos del mes de la venta
        cursor.execute(
            """
            SELECT
                TO_CHAR(DATE_TRUNC('month', v.fecha), 'YYYY-MM') AS ym,
                COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                dv.id_producto_vari,
                COALESCE(d.monto_reembolso, 0)::float8 AS monto_reembolso
            FROM public.tb_devoluciones d
            JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
            JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
            JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
            WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
              AND LOWER(BTRIM(COALESCE(d.estado, 'completada'))) NOT IN ('anulada', 'cancelada', 'rechazada')
              AND COALESCE(d.monto_reembolso, 0) > 0
              AND v.fecha >= %s
              AND v.fecha <= %s;
            """,
            (fecha_desde, fecha_hasta),
        )
        for r in cursor.fetchall():
            if canal != "todos" and _normalizar_canal(r["origen_creacion"]) != canal:
                continue
            vid = r["id_producto_vari"]
            vinfo = variantes.get(int(vid)) if vid is not None else None
            if linea != "todo" and (not vinfo or vinfo["linea"] != linea):
                continue
            if categoria_id is not None and (not vinfo or vinfo["id_categoria"] != categoria_id):
                continue
            ym = str(r["ym"])
            ing_mes[ym] = max(0.0, ing_mes.get(ym, 0.0) - float(r["monto_reembolso"] or 0.0))

        # Egresos por mes: únicamente compras en ESTADOS_COMPRA_EGRESO
        cursor.execute(
            """
            SELECT
                TO_CHAR(DATE_TRUNC('month', c.fecha), 'YYYY-MM') AS ym,
                LOWER(BTRIM(COALESCE(dc.tipo_compra, ''))) AS tipo_compra,
                dc.id_producto_vari,
                (COALESCE(dc.cantidad, 0) * COALESCE(dc.precio_unitario, 0))::float8 AS subtotal
            FROM public.tb_compras c
            JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
            JOIN public.tb_det_compras dc ON dc.id_compra = c.id_compra
            WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = ANY(%s)
              AND c.fecha >= %s
              AND c.fecha <= %s;
            """,
            (list(ESTADOS_COMPRA_EGRESO), fecha_desde, fecha_hasta),
        )
        for r in cursor.fetchall():
            tipo_c = r["tipo_compra"]
            vid = r["id_producto_vari"]
            vinfo = variantes.get(int(vid)) if vid is not None else None
            if linea == "ropa":
                if tipo_c != "producto" or (vinfo and vinfo["linea"] != "ropa"):
                    continue
            elif linea == "accesorios":
                if tipo_c == "producto" and (not vinfo or vinfo["linea"] != "accesorios"):
                    continue
            if categoria_id is not None:
                if tipo_c != "producto" or not vinfo or vinfo["id_categoria"] != categoria_id:
                    continue
            ym = str(r["ym"])
            egr_mes[ym] = egr_mes.get(ym, 0.0) + float(r["subtotal"] or 0.0)

        meses = sorted(set(ing_mes.keys()) | set(egr_mes.keys()))
        resultado: list[dict[str, Any]] = []
        for ym in meses:
            mes_c, mes_l = _etiqueta_mes(ym)
            ing = round(ing_mes.get(ym, 0.0), 2)
            egr = round(egr_mes.get(ym, 0.0), 2)
            resultado.append(
                {
                    "ym": ym,
                    "mes": mes_c,
                    "mes_largo": mes_l,
                    "ingresos_reales": ing,
                    "egresos": egr,
                    "saldo": round(ing - egr, 2),
                }
            )
        return resultado

    def _consultar_alertas(
        self,
        cursor,
        *,
        hoy: date,
        variantes: dict[int, dict[str, Any]],
        puede_ver_rentabilidad: bool,
        permisos_norm: set[str],
    ) -> list[dict[str, Any]]:
        """Construye las 7 alertas accionables priorizadas (urgente -> atención)."""
        alertas: list[dict[str, Any]] = []
        acceso_total = "acceso total" in permisos_norm
        puede_inv = acceso_total or bool({"insumos", "productos", "control de existencias", "inventario"} & permisos_norm)
        puede_prod = acceso_total or bool({"orden de produccion", "produccion"} & permisos_norm)
        puede_ventas = acceso_total or ("ventas" in permisos_norm)

        # 1. Insumos bajo el mínimo + cuántas unidades de accesorios se pueden fabricar todavía
        if puede_inv:
            cursor.execute(
                """
                SELECT
                    i.id_insumo,
                    i.nombre,
                    COALESCE(i.stock, 0)::int AS stock,
                    COALESCE(i.stock_minimo, 0)::int AS stock_minimo,
                    COALESCE(i.precio_unitario, 0)::float8 AS precio_unitario
                FROM public.tb_insumos i
                WHERE LOWER(BTRIM(COALESCE(i.estado::text, 'activo'))) IN ('activo', 'true', 't', '1')
                  AND COALESCE(i.stock, 0) <= COALESCE(i.stock_minimo, 0)
                ORDER BY (COALESCE(i.stock, 0) - COALESCE(i.stock_minimo, 0)) ASC, i.nombre ASC;
                """
            )
            insumos_bajos = cursor.fetchall()
            if insumos_bajos:
                ids_ins = [int(r["id_insumo"]) for r in insumos_bajos]
                cursor.execute(
                    """
                    SELECT
                        df.id_insumo,
                        p.nombre AS accesorio,
                        COALESCE(df.cantidad_insumos, 0)::float8 AS req
                    FROM public.tb_detalle_ficha df
                    JOIN public.tb_producto_variante pv ON pv.id_producto_vari = df.id_producto_vari
                    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
                    WHERE df.id_insumo = ANY(%s)
                      AND COALESCE(df.cantidad_insumos, 0) > 0;
                    """,
                    (ids_ins,),
                )
                fichas_por_insumo: dict[int, list[tuple[str, float]]] = {}
                for f in cursor.fetchall():
                    fichas_por_insumo.setdefault(int(f["id_insumo"]), []).append(
                        (str(f["accesorio"]), float(f["req"]))
                    )

                filas_alerta = []
                hay_agotados = False
                for ins in insumos_bajos:
                    iid = int(ins["id_insumo"])
                    st = int(ins["stock"])
                    st_min = int(ins["stock_minimo"])
                    if st <= 0:
                        hay_agotados = True
                    usos = fichas_por_insumo.get(iid, [])
                    if usos:
                        max_req = max(req for _, req in usos)
                        uds_fab = floor(st / max_req) if max_req > 0 else 0
                        detalle_fab = f"Hasta {uds_fab} uds ({usos[0][0]})"
                    else:
                        detalle_fab = "Sin ficha asignada"

                    filas_alerta.append(
                        {
                            "insumo": ins["nombre"],
                            "stock": st,
                            "minimo": st_min,
                            "capacidad": detalle_fab,
                            "costo_reposicion": round(max(0, st_min - st) * float(ins["precio_unitario"]), 2),
                        }
                    )

                alertas.append(
                    {
                        "id": "insumos_bajo_minimo",
                        "prioridad": "urgente" if hay_agotados or len(insumos_bajos) >= 3 else "atencion",
                        "categoria": "Insumos",
                        "titulo": f"{len(insumos_bajos)} insumo(s) bajo el stock mínimo",
                        "descripcion": f"Insumo más crítico: {filas_alerta[0]['insumo']} (stock: {filas_alerta[0]['stock']} / mín.: {filas_alerta[0]['minimo']} · {filas_alerta[0]['capacidad']}).",
                        "accion_sugerida": "Generar orden de compra de insumos prioritarios para no frenar producción.",
                        "cantidad": len(insumos_bajos),
                        "valor_impacto": round(sum(f["costo_reposicion"] for f in filas_alerta), 2),
                        "columnas": [
                            {"key": "insumo", "label": "Insumo", "tipo": "texto"},
                            {"key": "stock", "label": "Stock actual", "tipo": "numero"},
                            {"key": "minimo", "label": "Stock mínimo", "tipo": "numero"},
                            {"key": "capacidad", "label": "Fabricación restante", "tipo": "texto"},
                            {"key": "costo_reposicion", "label": "Reposición mín. (COP)", "tipo": "moneda"},
                        ],
                        "filas": filas_alerta,
                    }
                )

            # 2. Variante con mucha venta y poco stock (stock <= 5 y ventas en últimos 60 días)
            fecha_60 = hoy - timedelta(days=60)
            cursor.execute(
                """
                SELECT
                    pv.id_producto_vari,
                    SUM(dv.cantidad)::int AS uds_60d
                FROM public.tb_det_ventas dv
                JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
                JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                JOIN public.tb_producto_variante pv ON pv.id_producto_vari = dv.id_producto_vari
                WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
                  AND v.fecha >= %s
                  AND COALESCE(pv.estado, TRUE) = TRUE
                  AND COALESCE(pv.stock, 0) <= %s
                GROUP BY pv.id_producto_vari
                ORDER BY uds_60d DESC;
                """,
                (fecha_60, STOCK_BAJO_VARIANTE_UMBRAL),
            )
            filas_alta_rot = []
            hay_cero = False
            for r in cursor.fetchall():
                vinfo = variantes.get(int(r["id_producto_vari"]))
                if not vinfo or not vinfo["activa"]:
                    continue
                if vinfo["stock"] <= 0:
                    hay_cero = True
                filas_alta_rot.append(
                    {
                        "producto": vinfo["producto_nombre"],
                        "variante": f"{vinfo['color']} / {vinfo['talla']}",
                        "linea": "Accesorios" if vinfo["linea"] == "accesorios" else "Ropa",
                        "vendidas_60d": int(r["uds_60d"]),
                        "stock": vinfo["stock"],
                    }
                )
            if filas_alta_rot:
                alertas.append(
                    {
                        "id": "variante_alta_venta_poco_stock",
                        "prioridad": "urgente" if hay_cero else "atencion",
                        "categoria": "Inventario",
                        "titulo": f"{len(filas_alta_rot)} variante(s) con alta demanda y stock bajo",
                        "descripcion": f"Mayor riesgo: {filas_alta_rot[0]['producto']} ({filas_alta_rot[0]['variante']}) vendió {filas_alta_rot[0]['vendidas_60d']} uds en 60 días y solo quedan {filas_alta_rot[0]['stock']}.",
                        "accion_sugerida": "Reponer compra (ropa) o programar orden de producción (accesorios) de inmediato.",
                        "cantidad": len(filas_alta_rot),
                        "valor_impacto": None,
                        "columnas": [
                            {"key": "producto", "label": "Producto", "tipo": "texto"},
                            {"key": "variante", "label": "Color / Talla", "tipo": "texto"},
                            {"key": "linea", "label": "Línea", "tipo": "badge"},
                            {"key": "vendidas_60d", "label": "Vendidas (60 d)", "tipo": "numero"},
                            {"key": "stock", "label": "Stock actual", "tipo": "numero"},
                        ],
                        "filas": filas_alta_rot,
                    }
                )

            # 3. Ropa sin ventas en 60 días + valor inmovilizado
            cursor.execute(
                """
                SELECT DISTINCT dv.id_producto_vari
                FROM public.tb_det_ventas dv
                JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
                JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
                  AND v.fecha >= %s;
                """,
                (hoy - timedelta(days=DIAS_SIN_VENTAS_ROPA_ALERTA),),
            )
            vars_vendidas_60d = {int(r["id_producto_vari"]) for r in cursor.fetchall()}
            filas_sin_venta = []
            valor_inmov = 0.0
            for vid, vinfo in variantes.items():
                if not vinfo["activa"] or vinfo["linea"] != "ropa" or vinfo["stock"] <= 0:
                    continue
                if vid in vars_vendidas_60d:
                    continue
                tiene_c = vinfo["costo_unitario"] is not None
                val_u = vinfo["costo_unitario"] if tiene_c else vinfo["precio"]
                val_tot = round(vinfo["stock"] * float(val_u), 2)
                valor_inmov += val_tot
                filas_sin_venta.append(
                    {
                        "producto": vinfo["producto_nombre"],
                        "variante": f"{vinfo['color']} / {vinfo['talla']}",
                        "stock": vinfo["stock"],
                        "valor_inmovilizado": val_tot,
                        "base_valor": "A costo" if tiene_c else "A precio de venta, sin costo registrado",
                    }
                )
            if filas_sin_venta:
                filas_sin_venta.sort(key=lambda x: x["valor_inmovilizado"], reverse=True)
                alertas.append(
                    {
                        "id": "ropa_sin_ventas_60d",
                        "prioridad": "atencion",
                        "categoria": "Ropa",
                        "titulo": f"{len(filas_sin_venta)} referencia(s) de ropa sin ventas en 60 días",
                        "descripcion": f"Capital inmovilizado: {_formato_cop(valor_inmov)} en inventario sin rotación reciente.",
                        "accion_sugerida": "Lanzar promoción dirigida, combo o liquidación para liberar liquidez.",
                        "cantidad": len(filas_sin_venta),
                        "valor_impacto": round(valor_inmov, 2),
                        "columnas": [
                            {"key": "producto", "label": "Producto", "tipo": "texto"},
                            {"key": "variante", "label": "Color / Talla", "tipo": "texto"},
                            {"key": "stock", "label": "Stock", "tipo": "numero"},
                            {"key": "valor_inmovilizado", "label": "Valor inmovilizado (COP)", "tipo": "moneda"},
                            {"key": "base_valor", "label": "Base de cálculo", "tipo": "badge"},
                        ],
                        "filas": filas_sin_venta,
                    }
                )

            # 7. Productos activos sin foto
            cursor.execute(
                """
                SELECT
                    p.id_producto,
                    p.nombre,
                    COALESCE(c.nombre, 'Sin categoría') AS categoria
                FROM public.tb_productos p
                LEFT JOIN public.tb_categorias c ON c.id_categoria = p.id_categoria
                WHERE COALESCE(p.estado, TRUE) = TRUE
                  AND p.id_foto_producto IS NULL
                  AND NOT EXISTS (
                      SELECT 1
                      FROM public.tb_producto_fotos f
                      WHERE f.id_producto = p.id_producto
                  )
                ORDER BY p.nombre ASC;
                """
            )
            sin_foto = cursor.fetchall()
            if sin_foto:
                alertas.append(
                    {
                        "id": "productos_sin_foto",
                        "prioridad": "atencion",
                        "categoria": "Catálogo",
                        "titulo": f"{len(sin_foto)} producto(s) activo(s) sin fotografía",
                        "descripcion": "Los productos sin imagen reducen la conversión en el catálogo online.",
                        "accion_sugerida": "Cargar al menos una foto en el módulo de Productos.",
                        "cantidad": len(sin_foto),
                        "valor_impacto": None,
                        "columnas": [
                            {"key": "id_producto", "label": "ID", "tipo": "numero"},
                            {"key": "nombre", "label": "Producto", "tipo": "texto"},
                            {"key": "categoria", "label": "Categoría", "tipo": "badge"},
                        ],
                        "filas": [
                            {
                                "id_producto": int(r["id_producto"]),
                                "nombre": r["nombre"],
                                "categoria": r["categoria"],
                            }
                            for r in sin_foto
                        ],
                    }
                )

        # 4. Accesorio con margen bruto bajo (< 25 %) — SOLO Administrador
        if puede_ver_rentabilidad:
            filas_margen_bajo = []
            for vinfo in variantes.values():
                if not vinfo["activa"] or vinfo["linea"] != "accesorios":
                    continue
                costo_u = vinfo.get("costo_unitario")
                precio = float(vinfo["precio"] or 0.0)
                if costo_u is None or precio <= 0:
                    continue
                margen_pct = round(((precio - float(costo_u)) / precio) * 100.0, 1)
                if margen_pct < MARGEN_BAJO_UMBRAL_PCT:
                    filas_margen_bajo.append(
                        {
                            "producto": vinfo["producto_nombre"],
                            "variante": f"{vinfo['color']} / {vinfo['talla']}",
                            "costo_real": round(float(costo_u), 2),
                            "precio_venta": precio,
                            "margen_pct": margen_pct,
                        }
                    )
            if filas_margen_bajo:
                filas_margen_bajo.sort(key=lambda x: x["margen_pct"])
                alertas.append(
                    {
                        "id": "accesorio_margen_bajo",
                        "prioridad": "urgente" if filas_margen_bajo[0]["margen_pct"] < 15 else "atencion",
                        "categoria": "Rentabilidad",
                        "titulo": f"{len(filas_margen_bajo)} accesorio(s) con margen bruto menor al {MARGEN_BAJO_UMBRAL_PCT:.0f} %",
                        "descripcion": f"Menor margen: {filas_margen_bajo[0]['producto']} ({filas_margen_bajo[0]['margen_pct']:.1f} %).",
                        "accion_sugerida": "Revisar precio de venta o renegociar costos de insumos de la ficha técnica.",
                        "cantidad": len(filas_margen_bajo),
                        "valor_impacto": None,
                        "columnas": [
                            {"key": "producto", "label": "Accesorio", "tipo": "texto"},
                            {"key": "variante", "label": "Variante", "tipo": "texto"},
                            {"key": "costo_real", "label": "Costo real (COP)", "tipo": "moneda"},
                            {"key": "precio_venta", "label": "Precio venta (COP)", "tipo": "moneda"},
                            {"key": "margen_pct", "label": "Margen bruto %", "tipo": "porcentaje"},
                        ],
                        "filas": filas_margen_bajo,
                    }
                )

        # 5. Orden de producción retrasada
        if puede_prod:
            cursor.execute(
                """
                SELECT
                    op.id_orden_produccion,
                    COALESCE(op.codigo_orden, '#' || op.id_orden_produccion::text) AS codigo,
                    op.fecha_estimada,
                    COALESCE(eo.nombre, 'Pendiente') AS estado,
                    concat_ws(' ', u.nombres, u.apellidos) AS responsable
                FROM public.tb_orden_produccion op
                LEFT JOIN public.tb_estado_orden_produccion eo ON eo.id_estado_orden = op.id_estado_orden
                LEFT JOIN public.tb_usuario u ON u.id_usuario = op.id_usuario
                WHERE op.fecha_estimada IS NOT NULL
                  AND op.fecha_estimada < %s
                  AND op.fecha_fin IS NULL
                  AND LOWER(BTRIM(COALESCE(eo.nombre, ''))) NOT IN ('terminado', 'completado', 'finalizado', 'cancelado', 'cancelada')
                  AND op.id_estado_orden <> 3
                ORDER BY op.fecha_estimada ASC;
                """,
                (hoy,),
            )
            retrasadas = cursor.fetchall()
            if retrasadas:
                filas_ret = [
                    {
                        "codigo": r["codigo"],
                        "responsable": r["responsable"] or "Sin asignar",
                        "estado": r["estado"],
                        "fecha_estimada": _formato_fecha_corta(r["fecha_estimada"]),
                        "dias_retraso": (hoy - r["fecha_estimada"]).days,
                    }
                    for r in retrasadas
                ]
                alertas.append(
                    {
                        "id": "ordenes_produccion_retrasadas",
                        "prioridad": "urgente",
                        "categoria": "Producción",
                        "titulo": f"{len(filas_ret)} orden(es) de producción retrasada(s)",
                        "descripcion": f"La orden {filas_ret[0]['codigo']} lleva {filas_ret[0]['dias_retraso']} día(s) de retraso (fecha estimada: {filas_ret[0]['fecha_estimada']}).",
                        "accion_sugerida": "Dar seguimiento al responsable y actualizar fecha de cierre en Producción.",
                        "cantidad": len(filas_ret),
                        "valor_impacto": None,
                        "columnas": [
                            {"key": "codigo", "label": "Orden", "tipo": "texto"},
                            {"key": "responsable", "label": "Responsable", "tipo": "texto"},
                            {"key": "estado", "label": "Estado", "tipo": "badge"},
                            {"key": "fecha_estimada", "label": "Fecha estimada", "tipo": "fecha"},
                            {"key": "dias_retraso", "label": "Días de retraso", "tipo": "numero"},
                        ],
                        "filas": filas_ret,
                    }
                )

        # 6. Pagos pendientes con muchos días (>= 3 días)
        if puede_ventas:
            limite_pend = hoy - timedelta(days=DIAS_PAGO_PENDIENTE_ALERTA)
            cursor.execute(
                """
                SELECT
                    v.id_venta,
                    v.fecha,
                    v.costo_total::float8 AS total,
                    concat_ws(' ', u.nombres, u.apellidos) AS cliente,
                    mp.nombre AS metodo_pago
                FROM public.tb_ventas v
                JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                JOIN public.tb_usuario u ON u.id_usuario = v.id_usuario
                LEFT JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
                WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'pendiente'
                  AND v.fecha <= %s
                ORDER BY v.fecha ASC;
                """,
                (limite_pend,),
            )
            pendientes = cursor.fetchall()
            if pendientes:
                monto_pend = sum(float(r["total"] or 0.0) for r in pendientes)
                filas_pend = [
                    {
                        "codigo": f"{int(r['id_venta']):03d}",
                        "cliente": r["cliente"] or "Cliente",
                        "metodo": r["metodo_pago"] or "—",
                        "fecha": _formato_fecha_corta(r["fecha"]),
                        "dias": (hoy - r["fecha"]).days,
                        "total": float(r["total"] or 0.0),
                    }
                    for r in pendientes
                ]
                alertas.append(
                    {
                        "id": "pagos_pendientes_vencidos",
                        "prioridad": "urgente" if filas_pend[0]["dias"] >= 7 else "atencion",
                        "categoria": "Ventas",
                        "titulo": f"{len(filas_pend)} pago(s) pendiente(s) con más de {DIAS_PAGO_PENDIENTE_ALERTA} días",
                        "descripcion": f"Total por cobrar rezagado: {_formato_cop(monto_pend)} (más antiguo: {filas_pend[0]['dias']} días).",
                        "accion_sugerida": "Confirmar pagos en Ventas, verificar Mercado Pago o cancelar pedidos vencidos para liberar stock.",
                        "cantidad": len(filas_pend),
                        "valor_impacto": round(monto_pend, 2),
                        "columnas": [
                            {"key": "codigo", "label": "Código", "tipo": "texto"},
                            {"key": "cliente", "label": "Cliente", "tipo": "texto"},
                            {"key": "metodo", "label": "Método", "tipo": "texto"},
                            {"key": "fecha", "label": "Fecha", "tipo": "fecha"},
                            {"key": "dias", "label": "Días pendiente", "tipo": "numero"},
                            {"key": "total", "label": "Monto (COP)", "tipo": "moneda"},
                        ],
                        "filas": filas_pend,
                    }
                )

        # Ordenar: urgente (rojo) primero, luego atencion (amarillo)
        orden_prio = {"urgente": 0, "atencion": 1}
        alertas.sort(key=lambda a: (orden_prio.get(a["prioridad"], 2), -(a["valor_impacto"] or 0), -a["cantidad"]))
        return alertas

    def obtener_resumen_ejecutivo(
        self,
        *,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
        puede_ver_rentabilidad: bool = False,
        permisos_norm: set[str] | None = None,
    ) -> dict[str, Any]:
        hoy = _hoy_colombia()
        f_hasta = fecha_hasta or hoy
        f_desde = fecha_desde or date(hoy.year, 1, 1)
        if f_desde > f_hasta:
            f_desde, f_hasta = f_hasta, f_desde

        duracion_dias = (f_hasta - f_desde).days + 1
        prev_hasta = f_desde - timedelta(days=1)
        prev_desde = prev_hasta - timedelta(days=duracion_dias - 1)

        linea_norm = str(linea or "todo").strip().lower()
        if linea_norm not in ("todo", "ropa", "accesorios"):
            linea_norm = "todo"
        canal_norm = str(canal or "todos").strip().lower()
        if canal_norm not in ("todos", "web", "fisico"):
            canal_norm = "todos"

        permisos_set = permisos_norm or set()

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                variantes = self._cargar_catalogo_variantes(cursor)
                categorias = self._cargar_categorias_productos(cursor)

                actual = self._evaluar_periodo(
                    cursor,
                    fecha_desde=f_desde,
                    fecha_hasta=f_hasta,
                    linea=linea_norm,
                    categoria_id=categoria_id,
                    canal=canal_norm,
                    variantes=variantes,
                )
                anterior = self._evaluar_periodo(
                    cursor,
                    fecha_desde=prev_desde,
                    fecha_hasta=prev_hasta,
                    linea=linea_norm,
                    categoria_id=categoria_id,
                    canal=canal_norm,
                    variantes=variantes,
                )
                flujo_caja = self._consultar_flujo_caja(
                    cursor,
                    fecha_desde=f_desde,
                    fecha_hasta=f_hasta,
                    linea=linea_norm,
                    categoria_id=categoria_id,
                    canal=canal_norm,
                    variantes=variantes,
                )
                alertas = self._consultar_alertas(
                    cursor,
                    hoy=hoy,
                    variantes=variantes,
                    puede_ver_rentabilidad=puede_ver_rentabilidad,
                    permisos_norm=permisos_set,
                )

        # Construcción de KPIs con variación vs. periodo anterior de igual duración
        kpis: list[dict[str, Any]] = []

        var_ing, lbl_ing, tend_ing = _calcular_variacion(actual["ingreso_real"], anterior["ingreso_real"])
        kpis.append(
            {
                "clave": "ingreso_real",
                "nombre": "Ingreso real",
                "valor": actual["ingreso_real"],
                "valor_formateado": _formato_cop(actual["ingreso_real"]),
                "unidad": "COP",
                "valor_anterior": anterior["ingreso_real"],
                "variacion_pct": var_ing,
                "variacion_label": lbl_ing,
                "tendencia": tend_ing,
                "disponible": True,
                "tooltip": "Ventas Completadas y Pagadas menos montos reembolsados en devoluciones.",
                "subtexto": f"Reembolsos descontados: {_formato_cop(actual['total_reembolsos'])}" if actual["total_reembolsos"] > 0 else "Completadas y pagadas",
                "detalle_clave": "pedidos_completados",
            }
        )

        if puede_ver_rentabilidad:
            subtexto_cobertura = (
                f"Calculado sobre {_formato_cop(actual['ingreso_con_costo'])} de ventas con costo registrado ({actual['cobertura_costo_pct']:.1f} % del ingreso real)"
                if actual["ingreso_real"] > 0
                else "Sin ventas completadas en el periodo"
            )

            var_gan, lbl_gan, tend_gan = _calcular_variacion(actual["ganancia_bruta"], anterior["ganancia_bruta"])
            kpis.append(
                {
                    "clave": "ganancia_bruta",
                    "nombre": "Ganancia bruta",
                    "valor": actual["ganancia_bruta"],
                    "valor_formateado": _formato_cop(actual["ganancia_bruta"]),
                    "unidad": "COP",
                    "valor_anterior": anterior["ganancia_bruta"],
                    "variacion_pct": var_gan,
                    "variacion_label": lbl_gan,
                    "tendencia": tend_gan,
                    "disponible": actual["ganancia_bruta"] is not None,
                    "tooltip": NOTA_GANANCIA_BRUTA,
                    "subtexto": subtexto_cobertura,
                    "detalle_clave": "rentabilidad_linea",
                }
            )

            var_mar, lbl_mar, tend_mar = _calcular_variacion(
                actual["margen_bruto_pct"],
                anterior["margen_bruto_pct"],
                es_puntos_porcentuales=True,
            )
            kpis.append(
                {
                    "clave": "margen_bruto",
                    "nombre": "Margen bruto %",
                    "valor": actual["margen_bruto_pct"],
                    "valor_formateado": _formato_pct(actual["margen_bruto_pct"]),
                    "unidad": "%",
                    "valor_anterior": anterior["margen_bruto_pct"],
                    "variacion_pct": var_mar,
                    "variacion_label": lbl_mar,
                    "tendencia": tend_mar,
                    "disponible": actual["margen_bruto_pct"] is not None,
                    "tooltip": NOTA_GANANCIA_BRUTA,
                    "subtexto": subtexto_cobertura,
                    "detalle_clave": "rentabilidad_linea",
                }
            )

            # Alerta amarilla si hay ventas completadas sin costo registrado en el periodo activo
            if actual["ingreso_sin_costo"] > 0 and actual["detalle_sin_costo"]:
                alertas.append(
                    {
                        "id": "ventas_sin_costo_registrado",
                        "prioridad": "atencion",
                        "categoria": "Rentabilidad",
                        "titulo": f"Hay {_formato_cop(actual['ingreso_sin_costo'])} en ventas sin costo registrado",
                        "descripcion": (
                            f"{len(actual['detalle_sin_costo'])} producto(s)/variante(s) vendido(s) en el periodo "
                            "no tienen costo de compra o producción registrado, por lo que no entran en la ganancia bruta."
                        ),
                        "accion_sugerida": (
                            "Registra la compra correspondiente (ropa) o los costos de orden de producción (accesorios) "
                            "para completar la cobertura de rentabilidad."
                        ),
                        "cantidad": len(actual["detalle_sin_costo"]),
                        "valor_impacto": actual["ingreso_sin_costo"],
                        "columnas": [
                            {"key": "producto", "label": "Producto", "tipo": "texto"},
                            {"key": "variante", "label": "Variante", "tipo": "badge"},
                            {"key": "linea", "label": "Línea", "tipo": "texto"},
                            {"key": "unidades", "label": "Unidades", "tipo": "numero"},
                            {"key": "ventas_sin_costo", "label": "Ventas sin costo (COP)", "tipo": "moneda"},
                            {"key": "como_completar", "label": "Cómo completarlo", "tipo": "texto"},
                        ],
                        "filas": actual["detalle_sin_costo"],
                    }
                )
                alertas.sort(key=lambda a: (0 if a["prioridad"] == "urgente" else 1, -float(a.get("valor_impacto") or 0)))

        var_tkt, lbl_tkt, tend_tkt = _calcular_variacion(actual["ticket_promedio"], anterior["ticket_promedio"])
        kpis.append(
            {
                "clave": "ticket_promedio",
                "nombre": "Ticket promedio",
                "valor": actual["ticket_promedio"],
                "valor_formateado": _formato_cop(actual["ticket_promedio"]),
                "unidad": "COP",
                "valor_anterior": anterior["ticket_promedio"],
                "variacion_pct": var_tkt,
                "variacion_label": lbl_tkt,
                "tendencia": tend_tkt,
                "disponible": True,
                "tooltip": "Ingreso real dividido entre el número de pedidos completados.",
                "subtexto": "Por pedido completado",
                "detalle_clave": "pedidos_completados",
            }
        )

        var_ped, lbl_ped, tend_ped = _calcular_variacion(actual["num_pedidos"], anterior["num_pedidos"])
        kpis.append(
            {
                "clave": "num_pedidos",
                "nombre": "Número de pedidos",
                "valor": actual["num_pedidos"],
                "valor_formateado": str(actual["num_pedidos"]),
                "unidad": "pedidos",
                "valor_anterior": anterior["num_pedidos"],
                "variacion_pct": var_ped,
                "variacion_label": lbl_ped,
                "tendencia": tend_ped,
                "disponible": True,
                "tooltip": "Cantidad de ventas en estado Completada dentro del periodo filtrado.",
                "subtexto": "Pedidos completados",
                "detalle_clave": "pedidos_completados",
            }
        )

        var_cob, lbl_cob, tend_cob = _calcular_variacion(actual["por_cobrar"], anterior["por_cobrar"])
        kpis.append(
            {
                "clave": "por_cobrar",
                "nombre": "Por cobrar",
                "valor": actual["por_cobrar"],
                "valor_formateado": _formato_cop(actual["por_cobrar"]),
                "unidad": "COP",
                "valor_anterior": anterior["por_cobrar"],
                "variacion_pct": var_cob,
                "variacion_label": lbl_cob,
                "tendencia": tend_cob,
                "disponible": True,
                "tooltip": "Ventas en estado Pendiente de pago (no incluidas en Ingreso real).",
                "subtexto": f"{actual['pedidos_pendientes']} pedido(s) pendiente(s)",
                "detalle_clave": "por_cobrar",
            }
        )

        # Si el usuario no es Administrador, ocultar costo, ganancia bruta y margen bruto por línea
        rentabilidad_linea = actual["lineas"]
        if not puede_ver_rentabilidad:
            rentabilidad_linea = [
                {
                    **item,
                    "costo_vendido": None,
                    "ganancia_bruta": None,
                    "margen_bruto_pct": None,
                }
                for item in rentabilidad_linea
            ]

        estados_txt = ", ".join(ESTADOS_COMPRA_EGRESO_LABELS)
        nota_compras = (
            f"Egresos y costos de reventa cuentan compras en estado: {estados_txt} "
            "(excluye Pendiente, Procesando y Anulada)."
        )

        return {
            "metadata": {
                "fecha_desde": f_desde,
                "fecha_hasta": f_hasta,
                "periodo_anterior_desde": prev_desde,
                "periodo_anterior_hasta": prev_hasta,
                "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
                "estados_compra_incluidos": list(ESTADOS_COMPRA_EGRESO_LABELS),
                "nota_estados_compra": nota_compras,
                "nota_ganancia_bruta": NOTA_GANANCIA_BRUTA,
                "cobertura_costo_pct": actual["cobertura_costo_pct"],
                "variantes_sin_costo": actual["variantes_sin_costo"],
                "ingreso_con_costo": actual["ingreso_con_costo"],
                "ingreso_sin_costo": actual["ingreso_sin_costo"],
            },
            "filtros_opciones": {
                "categorias": categorias,
            },
            "kpis": kpis,
            "rentabilidad_por_linea": rentabilidad_linea,
            "flujo_caja": flujo_caja,
            "alertas": alertas,
            "detalles_kpi": {
                "pedidos_completados": actual["detalle_pedidos"],
                "por_cobrar": actual["detalle_pendientes"],
            },
        }
