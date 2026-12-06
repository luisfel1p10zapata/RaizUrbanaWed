"""Consultas de solo lectura (SELECT) para las pestañas B, C y D del Dashboard (Fase 2 - Bloque 1)."""

from datetime import date, timedelta
from math import floor
from typing import Any

from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection
from app.modules.dashboard.repository import (
    DashboardRepository,
    ESTADOS_COMPRA_EGRESO,
    ESTADOS_COMPRA_EGRESO_LABELS,
    NOTA_GANANCIA_BRUTA,
    _formato_cop,
    _formato_fecha_corta,
    _formato_pct,
    _normalizar_canal,
)

MESES_ES = ("Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic")
DIAS_SEMANA_ES = ("Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom")

NOTA_MARGEN_ACCESORIOS = (
    f"{NOTA_GANANCIA_BRUTA} El costo de producción solo incluye insumos; no incluye mano de obra."
)


def _resolver_fechas(fecha_desde: date | None, fecha_hasta: date | None) -> tuple[date, date, date]:
    hoy = date.today()
    f_hasta = fecha_hasta or hoy
    f_desde = fecha_desde or date(hoy.year, 1, 1)
    if f_desde > f_hasta:
        f_desde, f_hasta = f_hasta, f_desde
    return hoy, f_desde, f_hasta


def _nota_estados_compra() -> str:
    estados_txt = ", ".join(ESTADOS_COMPRA_EGRESO_LABELS)
    return (
        f"Costos de reventa cuentan compras en estado: {estados_txt} "
        "(excluye Pendiente, Procesando y Anulada)."
    )


def _clasificar_estado_mp(mp_status: str | None) -> str:
    s = str(mp_status or "").strip().lower()
    if s in ("approved", "aprobado", "accredited"):
        return "Aprobados"
    if s in ("rejected", "cancelled", "canceled", "rechazado", "charged_back", "refunded"):
        return "Rechazados"
    return "Pendientes"


class DashboardTabsRepository:
    """Consultas SQL de solo lectura para pestañas Ventas (B), Ropa (C) y Accesorios (D)."""

    def __init__(self, base_repo: DashboardRepository | None = None):
        self.base_repo = base_repo if base_repo is not None else DashboardRepository()

    def _filtrar_var(
        self,
        vid: Any,
        variantes: dict[int, dict[str, Any]],
        linea_objetivo: str,
        categoria_id: int | None,
    ) -> bool:
        if vid is None:
            return linea_objetivo == "todo" and categoria_id is None
        vinfo = variantes.get(int(vid))
        if not vinfo:
            return linea_objetivo == "todo" and categoria_id is None
        if linea_objetivo != "todo" and vinfo["linea"] != linea_objetivo:
            return False
        if categoria_id is not None and vinfo["id_categoria"] != categoria_id:
            return False
        return True

    def _cumple_canal(self, origen: str | None, canal_norm: str) -> bool:
        if canal_norm == "todos":
            return True
        return _normalizar_canal(origen) == canal_norm

    # =========================================================================
    # PESTAÑA B: VENTAS Y TIENDA ONLINE
    # =========================================================================

    def obtener_tab_ventas(
        self,
        *,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
        puede_ver_rentabilidad: bool = False,
    ) -> dict[str, Any]:
        hoy, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                variantes = self.base_repo._cargar_catalogo_variantes(cursor)

                # 1. Ventas con detalle, método de pago, Mercado Pago y motivo cancelación
                cursor.execute(
                    """
                    SELECT
                        v.id_venta,
                        v.fecha,
                        v.costo_total::float8 AS venta_total,
                        LOWER(BTRIM(COALESCE(ec.nombre, ''))) AS estado_norm,
                        COALESCE(ec.nombre, 'Sin estado') AS estado_nombre,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                        COALESCE(mp.nombre, 'Sin método') AS metodo_pago,
                        v.mp_status,
                        v.mp_payment_id,
                        v.mp_preference_id,
                        v.motivo_cancelacion,
                        concat_ws(' ', u.nombres, u.apellidos) AS cliente_nombre,
                        dv.id_det_venta,
                        dv.id_producto_vari,
                        COALESCE(dv.cantidad, 0)::int AS cantidad,
                        COALESCE(dv.precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_ventas v
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    LEFT JOIN public.tb_usuario u ON u.id_usuario = v.id_usuario
                    LEFT JOIN public.tb_metodo_pago mp ON mp.id_metodo_pago = v.id_metodo_pago
                    LEFT JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s;
                    """,
                    (f_desde, f_hasta),
                )
                filas_ventas = cursor.fetchall()

                # 2. Devoluciones asociadas a ventas en el rango
                cursor.execute(
                    """
                    SELECT
                        d.id_devoluciones,
                        d.codigo_devolucion,
                        d.fecha_devolucion,
                        COALESCE(d.cantidad, 0)::int AS cantidad,
                        COALESCE(d.monto_reembolso, 0)::float8 AS monto_reembolso,
                        LOWER(BTRIM(COALESCE(d.estado, ''))) AS estado_dev,
                        COALESCE(d.estado, 'Pendiente') AS estado_dev_nombre,
                        COALESCE(m.nombre, 'Sin motivo') AS motivo,
                        COALESCE(tr.nombre, 'Sin resolución') AS resolucion,
                        dv.id_producto_vari,
                        v.id_venta,
                        v.fecha AS fecha_venta,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion
                    FROM public.tb_devoluciones d
                    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
                    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    LEFT JOIN public.tb_motivo m ON m.id_motivo = d.id_motivo
                    LEFT JOIN public.tb_tipo_resolucion tr ON tr.id_tipo_resolucion = d.id_tipo_resolucion
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
                      AND LOWER(BTRIM(COALESCE(d.estado, ''))) NOT IN ('cancelada', 'anulada', 'rechazada');
                    """,
                    (f_desde, f_hasta),
                )
                filas_dev = cursor.fetchall()

                # 3. Snapshot actual de carritos (tb_carrito + tb_det_carrito)
                cursor.execute(
                    """
                    SELECT
                        c.id_carrito,
                        c.id_usuario,
                        c.fecha_actualizacion,
                        dc.id_producto_vari,
                        COALESCE(dc.cantidad, 0)::int AS cantidad
                    FROM public.tb_carrito c
                    LEFT JOIN public.tb_det_carrito dc ON dc.id_carrito = c.id_carrito;
                    """
                )
                filas_carrito = cursor.fetchall()

        # Reembolsos por venta, mes, día semana, canal y producto
        reemb_por_mes: dict[str, float] = {}
        reemb_por_dia: dict[int, float] = {i: 0.0 for i in range(1, 8)}
        reemb_por_canal: dict[str, float] = {"web": 0.0, "fisico": 0.0}
        reemb_por_metodo_venta: dict[int, float] = {}
        reemb_por_prod: dict[int, float] = {}
        reemb_con_costo_prod: dict[int, float] = {}
        motivos_map: dict[str, dict[str, Any]] = {}
        resoluciones_map: dict[str, dict[str, Any]] = {}
        detalle_devoluciones: list[dict[str, Any]] = []
        total_reembolsos = 0.0

        for d in filas_dev:
            if not self._cumple_canal(d["origen_creacion"], canal_norm):
                continue
            vid = d["id_producto_vari"]
            if not self._filtrar_var(vid, variantes, linea_norm, categoria_id):
                continue

            monto = float(d["monto_reembolso"] or 0.0)
            total_reembolsos += monto
            id_v = int(d["id_venta"])
            reemb_por_metodo_venta[id_v] = reemb_por_metodo_venta.get(id_v, 0.0) + monto

            fv = d["fecha_venta"]
            if fv:
                ym = f"{fv.year:04d}-{fv.month:02d}"
                reemb_por_mes[ym] = reemb_por_mes.get(ym, 0.0) + monto
                reemb_por_dia[fv.isoweekday()] += monto

            ck = _normalizar_canal(d["origen_creacion"])
            reemb_por_canal[ck] = reemb_por_canal.get(ck, 0.0) + monto

            vinfo = variantes.get(int(vid)) if vid is not None else None
            if vinfo:
                pid = vinfo["id_producto"]
                reemb_por_prod[pid] = reemb_por_prod.get(pid, 0.0) + monto
                if vinfo.get("costo_unitario") is not None:
                    reemb_con_costo_prod[pid] = reemb_con_costo_prod.get(pid, 0.0) + monto

            mot = str(d["motivo"] or "Sin motivo")
            if mot not in motivos_map:
                motivos_map[mot] = {"motivo": mot, "cantidad": 0, "monto_reembolso": 0.0}
            motivos_map[mot]["cantidad"] += 1
            motivos_map[mot]["monto_reembolso"] += monto

            res_n = str(d["resolucion"] or "Sin resolución")
            if res_n not in resoluciones_map:
                resoluciones_map[res_n] = {"resolucion": res_n, "cantidad": 0, "monto_reembolso": 0.0}
            resoluciones_map[res_n]["cantidad"] += 1
            resoluciones_map[res_n]["monto_reembolso"] += monto

            detalle_devoluciones.append(
                {
                    "codigo": d["codigo_devolucion"] or f"DEV-{d['id_devoluciones']}",
                    "venta": f"{id_v:03d}",
                    "fecha": _formato_fecha_corta(d["fecha_devolucion"]),
                    "producto": vinfo["producto_nombre"] if vinfo else "Producto",
                    "motivo": mot,
                    "resolucion": res_n,
                    "estado": d["estado_dev_nombre"],
                    "monto_reembolso": round(monto, 2),
                }
            )

        # Acumuladores
        canales_acc = {
            "web": {"clave": "web", "canal": "Web (tienda online)", "pedidos_ids": set(), "unidades": 0, "ingreso_bruto": 0.0},
            "fisico": {"clave": "fisico", "canal": "Físico / Panel", "pedidos_ids": set(), "unidades": 0, "ingreso_bruto": 0.0},
        }
        meses_acc: dict[str, dict[str, Any]] = {}
        dias_acc: dict[int, dict[str, Any]] = {
            i: {"dia_num": i, "dia": DIAS_SEMANA_ES[i - 1], "pedidos_ids": set(), "ingreso_bruto": 0.0}
            for i in range(1, 8)
        }
        metodos_acc: dict[str, dict[str, Any]] = {}
        estados_acc: dict[str, dict[str, Any]] = {}
        productos_acc: dict[int, dict[str, Any]] = {}
        venta_metodo: dict[int, str] = {}
        pedidos_completados_ids: set[int] = set()
        pedidos_totales_ids: set[int] = set()
        pedidos_web_ids: set[int] = set()

        # Mercado Pago y Cancelaciones (a nivel de venta única que cumple filtros)
        mp_ventas_map: dict[int, dict[str, Any]] = {}
        canc_ventas_map: dict[int, dict[str, Any]] = {}

        ingreso_bruto_total = 0.0
        ingreso_con_costo_total = 0.0
        reemb_con_costo_total = sum(reemb_con_costo_prod.values())

        for r in filas_ventas:
            if not self._cumple_canal(r["origen_creacion"], canal_norm):
                continue
            vid = r["id_producto_vari"]
            if not self._filtrar_var(vid, variantes, linea_norm, categoria_id):
                continue

            id_v = int(r["id_venta"])
            pedidos_totales_ids.add(id_v)
            est = r["estado_norm"]
            est_lbl = str(r["estado_nombre"] or est.capitalize())
            cant = int(r["cantidad"] or 0)
            subtotal = cant * float(r["precio_unitario"] or 0.0)
            vinfo = variantes.get(int(vid)) if vid is not None else None

            if est_lbl not in estados_acc:
                estados_acc[est_lbl] = {"estado": est_lbl, "pedidos_ids": set(), "monto": 0.0}
            estados_acc[est_lbl]["pedidos_ids"].add(id_v)
            estados_acc[est_lbl]["monto"] += subtotal

            # Mercado Pago
            if r["mp_status"] or r["mp_payment_id"] or r["mp_preference_id"]:
                if id_v not in mp_ventas_map:
                    mp_ventas_map[id_v] = {
                        "estado": _clasificar_estado_mp(r["mp_status"]),
                        "monto": 0.0,
                    }
                mp_ventas_map[id_v]["monto"] += subtotal

            # Cancelaciones
            if est == "cancelada":
                if id_v not in canc_ventas_map:
                    mot_c = str(r["motivo_cancelacion"] or "").strip() or "Sin motivo registrado"
                    canc_ventas_map[id_v] = {
                        "codigo": f"{id_v:03d}",
                        "fecha": _formato_fecha_corta(r["fecha"]),
                        "cliente": r["cliente_nombre"] or "Cliente",
                        "canal": "Web" if _normalizar_canal(r["origen_creacion"]) == "web" else "Físico / Panel",
                        "motivo": mot_c,
                        "monto": 0.0,
                    }
                canc_ventas_map[id_v]["monto"] += subtotal

            if est != "completada":
                continue

            pedidos_completados_ids.add(id_v)
            ingreso_bruto_total += subtotal

            ck = _normalizar_canal(r["origen_creacion"])
            if ck == "web":
                pedidos_web_ids.add(id_v)
            canales_acc[ck]["pedidos_ids"].add(id_v)
            canales_acc[ck]["unidades"] += cant
            canales_acc[ck]["ingreso_bruto"] += subtotal

            fv = r["fecha"]
            if fv:
                ym = f"{fv.year:04d}-{fv.month:02d}"
                if ym not in meses_acc:
                    meses_acc[ym] = {
                        "ym": ym,
                        "mes": f"{MESES_ES[fv.month - 1]} {str(fv.year)[2:]}",
                        "mes_largo": f"{MESES_ES[fv.month - 1]} {fv.year}",
                        "pedidos_ids": set(),
                        "unidades": 0,
                        "ingreso_bruto": 0.0,
                    }
                meses_acc[ym]["pedidos_ids"].add(id_v)
                meses_acc[ym]["unidades"] += cant
                meses_acc[ym]["ingreso_bruto"] += subtotal

                dow = fv.isoweekday()
                dias_acc[dow]["pedidos_ids"].add(id_v)
                dias_acc[dow]["ingreso_bruto"] += subtotal

            mp = str(r["metodo_pago"] or "Sin método")
            venta_metodo[id_v] = mp
            if mp not in metodos_acc:
                metodos_acc[mp] = {"metodo": mp, "pedidos_ids": set(), "ingreso_bruto": 0.0}
            metodos_acc[mp]["pedidos_ids"].add(id_v)
            metodos_acc[mp]["ingreso_bruto"] += subtotal

            if vinfo:
                pid = vinfo["id_producto"]
                if pid not in productos_acc:
                    productos_acc[pid] = {
                        "id": pid,
                        "producto": vinfo["producto_nombre"],
                        "linea": "Accesorios (fabricados)" if vinfo["linea"] == "accesorios" else "Ropa (reventa)",
                        "clave_linea": vinfo["linea"],
                        "categoria": vinfo["categoria_nombre"],
                        "unidades": 0,
                        "pedidos_ids": set(),
                        "ingreso_bruto": 0.0,
                        "ingreso_con_costo": 0.0,
                        "costo_vendido": 0.0,
                        "tiene_sin_costo": False,
                    }
                p_item = productos_acc[pid]
                p_item["unidades"] += cant
                p_item["pedidos_ids"].add(id_v)
                p_item["ingreso_bruto"] += subtotal
                cu = vinfo.get("costo_unitario")
                if cu is not None:
                    p_item["ingreso_con_costo"] += subtotal
                    p_item["costo_vendido"] += cant * float(cu)
                    ingreso_con_costo_total += subtotal
                else:
                    p_item["tiene_sin_costo"] = True

        ingreso_real_total = max(0.0, ingreso_bruto_total - total_reembolsos)
        ingreso_con_costo_neto = max(0.0, ingreso_con_costo_total - reemb_con_costo_total)
        cobertura_costo_pct = (
            round((ingreso_con_costo_neto / ingreso_real_total) * 100.0, 1)
            if ingreso_real_total > 0
            else 0.0
        )

        reemb_por_metodo: dict[str, float] = {}
        for id_v, m_reemb in reemb_por_metodo_venta.items():
            mp = venta_metodo.get(id_v)
            if mp:
                reemb_por_metodo[mp] = reemb_por_metodo.get(mp, 0.0) + m_reemb

        resumen_canales: list[dict[str, Any]] = []
        for ck in ("web", "fisico"):
            c = canales_acc[ck]
            ing = max(0.0, c["ingreso_bruto"] - reemb_por_canal.get(ck, 0.0))
            n_ped = len(c["pedidos_ids"])
            tkt = (ing / n_ped) if n_ped > 0 else 0.0
            part = round((ing / ingreso_real_total) * 100.0, 1) if ingreso_real_total > 0 else 0.0
            resumen_canales.append(
                {
                    "clave": ck,
                    "canal": c["canal"],
                    "pedidos": n_ped,
                    "unidades": c["unidades"],
                    "ingreso_real": round(ing, 2),
                    "ticket_promedio": round(tkt, 2),
                    "participacion_pct": part,
                }
            )

        ventas_por_mes: list[dict[str, Any]] = []
        for ym in sorted(meses_acc.keys()):
            m = meses_acc[ym]
            ing = max(0.0, m["ingreso_bruto"] - reemb_por_mes.get(ym, 0.0))
            n_ped = len(m["pedidos_ids"])
            ventas_por_mes.append(
                {
                    "ym": ym,
                    "mes": m["mes"],
                    "mes_largo": m["mes_largo"],
                    "ingreso_real": round(ing, 2),
                    "pedidos": n_ped,
                    "unidades": m["unidades"],
                    "ticket_promedio": round(ing / n_ped, 2) if n_ped > 0 else 0.0,
                }
            )

        ventas_por_dia_semana = [
            {
                "dia_num": i,
                "dia": dias_acc[i]["dia"],
                "pedidos": len(dias_acc[i]["pedidos_ids"]),
                "ingreso_real": round(max(0.0, dias_acc[i]["ingreso_bruto"] - reemb_por_dia.get(i, 0.0)), 2),
            }
            for i in range(1, 8)
        ]

        # Resumen Mercado Pago
        mp_estados_acc: dict[str, dict[str, Any]] = {
            "Aprobados": {"estado": "Aprobados", "pedidos": 0, "monto": 0.0},
            "Pendientes": {"estado": "Pendientes", "pedidos": 0, "monto": 0.0},
            "Rechazados": {"estado": "Rechazados", "pedidos": 0, "monto": 0.0},
        }
        for mv in mp_ventas_map.values():
            st = mv["estado"]
            mp_estados_acc[st]["pedidos"] += 1
            mp_estados_acc[st]["monto"] += mv["monto"]
        mp_por_estado = [
            {"estado": k, "pedidos": v["pedidos"], "monto": round(v["monto"], 2)}
            for k, v in mp_estados_acc.items()
        ]

        # Resumen Cancelaciones
        canc_motivos_map: dict[str, dict[str, Any]] = {}
        canc_detalle = sorted(canc_ventas_map.values(), key=lambda x: x["monto"], reverse=True)
        monto_cancelado = 0.0
        for cv in canc_detalle:
            cv["monto"] = round(cv["monto"], 2)
            monto_cancelado += cv["monto"]
            m = cv["motivo"]
            if m not in canc_motivos_map:
                canc_motivos_map[m] = {"motivo": m, "cantidad": 0, "monto": 0.0}
            canc_motivos_map[m]["cantidad"] += 1
            canc_motivos_map[m]["monto"] = round(canc_motivos_map[m]["monto"] + cv["monto"], 2)
        tasa_canc = (
            round((len(canc_detalle) / len(pedidos_totales_ids)) * 100.0, 1)
            if pedidos_totales_ids
            else 0.0
        )

        metodos_pago = sorted(
            [
                {
                    "metodo": mp,
                    "pedidos": len(v["pedidos_ids"]),
                    "ingreso_real": round(max(0.0, v["ingreso_bruto"] - reemb_por_metodo.get(mp, 0.0)), 2),
                }
                for mp, v in metodos_acc.items()
            ],
            key=lambda x: x["ingreso_real"],
            reverse=True,
        )

        estados_venta = sorted(
            [
                {
                    "estado": k,
                    "pedidos": len(v["pedidos_ids"]),
                    "monto": round(v["monto"], 2),
                }
                for k, v in estados_acc.items()
            ],
            key=lambda x: x["monto"],
            reverse=True,
        )

        todos_productos: list[dict[str, Any]] = []
        for pid, p in productos_acc.items():
            ing = max(0.0, p["ingreso_bruto"] - reemb_por_prod.get(pid, 0.0))
            ing_cc = max(0.0, p["ingreso_con_costo"] - reemb_con_costo_prod.get(pid, 0.0))
            cob = round((ing_cc / ing) * 100.0, 1) if ing > 0 else 0.0
            tiene_costo = ing_cc > 0
            if puede_ver_rentabilidad and tiene_costo:
                costo_v = round(p["costo_vendido"], 2)
                gan_b = round(ing_cc - p["costo_vendido"], 2)
                mar_b = round((gan_b / ing_cc) * 100.0, 1)
            else:
                costo_v = None
                gan_b = None
                mar_b = None
            todos_productos.append(
                {
                    "id": pid,
                    "producto": p["producto"],
                    "linea": p["linea"],
                    "clave_linea": p["clave_linea"],
                    "categoria": p["categoria"],
                    "pedidos": len(p["pedidos_ids"]),
                    "unidades": p["unidades"],
                    "ingreso_real": round(ing, 2),
                    "ingreso_con_costo": round(ing_cc, 2),
                    "costo_vendido": costo_v,
                    "ganancia_bruta": gan_b,
                    "margen_bruto_pct": mar_b,
                    "cobertura_costo_pct": cob,
                    "tiene_costo": tiene_costo,
                    "estado_costo": (
                        "Completo"
                        if tiene_costo and not p["tiene_sin_costo"]
                        else ("Parcial" if tiene_costo else "Sin costo registrado")
                    ),
                }
            )
        todos_productos.sort(key=lambda x: x["ingreso_real"], reverse=True)

        carritos_con_items: set[int] = set()
        carritos_activos_total: set[int] = set()
        articulos_en_carrito = 0
        valor_en_carrito = 0.0
        for fc in filas_carrito:
            cid = int(fc["id_carrito"])
            carritos_activos_total.add(cid)
            vid = fc["id_producto_vari"]
            cant = int(fc["cantidad"] or 0)
            if vid is not None and cant > 0 and self._filtrar_var(vid, variantes, linea_norm, categoria_id):
                carritos_con_items.add(cid)
                articulos_en_carrito += cant
                vinfo = variantes.get(int(vid))
                if vinfo:
                    valor_en_carrito += cant * float(vinfo["precio"] or 0.0)

        tasa_dev_pct = (
            round((len(detalle_devoluciones) / len(pedidos_completados_ids)) * 100.0, 1)
            if pedidos_completados_ids
            else 0.0
        )

        return {
            "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "cobertura_costo_pct": cobertura_costo_pct,
            "ingreso_con_costo": round(ingreso_con_costo_neto, 2),
            "ingreso_real_total": round(ingreso_real_total, 2),
            "pedidos_completados": len(pedidos_completados_ids),
            "resumen_canales": resumen_canales,
            "ventas_por_mes": ventas_por_mes,
            "ventas_por_dia_semana": ventas_por_dia_semana,
            "metodos_pago": metodos_pago,
            "estados_venta": estados_venta,
            "mercado_pago": {
                "total_pagos": len(mp_ventas_map),
                "aprobados": mp_estados_acc["Aprobados"]["pedidos"],
                "pendientes": mp_estados_acc["Pendientes"]["pedidos"],
                "rechazados": mp_estados_acc["Rechazados"]["pedidos"],
                "monto_total": round(sum(v["monto"] for v in mp_ventas_map.values()), 2),
                "por_estado": mp_por_estado,
            },
            "cancelaciones": {
                "total_canceladas": len(canc_detalle),
                "monto_cancelado": round(monto_cancelado, 2),
                "tasa_cancelacion_pct": tasa_canc,
                "por_motivo": sorted(canc_motivos_map.values(), key=lambda x: x["cantidad"], reverse=True),
                "detalle": canc_detalle,
            },
            "embudo_carritos": {
                "carritos_activos": len(carritos_activos_total),
                "carritos_con_productos": len(carritos_con_items),
                "articulos_en_carrito": articulos_en_carrito,
                "valor_en_carrito": round(valor_en_carrito, 2),
                "pedidos_web_periodo": len(pedidos_web_ids),
                "nota_limitacion": (
                    "La base de datos actual (tb_carrito) solo guarda los carritos activos en este momento. "
                    "No permite medir la tasa histórica de abandono de carrito por fecha hasta incorporar tb_carrito_historial."
                ),
            },
            "devoluciones": {
                "total_devoluciones": len(detalle_devoluciones),
                "monto_reembolsado": round(total_reembolsos, 2),
                "tasa_devolucion_pct": tasa_dev_pct,
                "por_motivo": sorted(motivos_map.values(), key=lambda x: x["cantidad"], reverse=True),
                "por_resolucion": sorted(resoluciones_map.values(), key=lambda x: x["cantidad"], reverse=True),
                "detalle": detalle_devoluciones,
            },
            "top_productos": todos_productos[:10],
            "todos_productos": todos_productos,
        }

    # =========================================================================
    # PESTAÑA C: ROPA (REVENTA)
    # =========================================================================

    def obtener_tab_ropa(
        self,
        *,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
        puede_ver_rentabilidad: bool = False,
    ) -> dict[str, Any]:
        hoy, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"
        excluida_por_filtro = linea == "accesorios"

        if excluida_por_filtro:
            return {
                "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
                "puede_ver_rentabilidad": puede_ver_rentabilidad,
                "excluida_por_filtro": True,
                "mensaje_filtro": "El filtro global está en 'Accesorios (fabricados)'. Cambia el filtro de Línea a 'Todo' o 'Ropa' para ver esta pestaña.",
                "nota_estados_compra": _nota_estados_compra(),
                "nota_ganancia_bruta": NOTA_GANANCIA_BRUTA,
                "kpis": [],
                "cobertura_costo_pct": 0.0,
                "ingreso_con_costo": 0.0,
                "ingreso_real": 0.0,
                "margen_productos": [],
                "todos_margen_productos": [],
                "sell_through": {
                    "total_vendidas": 0,
                    "total_stock": 0,
                    "total_disponible": 0,
                    "sell_through_total_pct": 0.0,
                    "nota_formula": "Porcentaje vendido del total disponible (vendido + stock actual).",
                    "productos": [],
                    "todos_productos": [],
                },
                "por_talla": [],
                "por_color": [],
                "inmovilizado_30d": [],
                "inmovilizado_60d": [],
                "inmovilizado_90d": [],
            }

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                variantes = self.base_repo._cargar_catalogo_variantes(cursor)

                # Compras por variante (para proveedor principal y sell-through)
                cursor.execute(
                    """
                    SELECT
                        dc.id_producto_vari,
                        COALESCE(pr.nombre, 'Sin proveedor') AS proveedor,
                        SUM(dc.cantidad)::int AS uds
                    FROM public.tb_det_compras dc
                    JOIN public.tb_compras c ON c.id_compra = dc.id_compra
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
                    LEFT JOIN public.tb_proveedores pr ON pr.id_proveedor = c.id_proveedor
                    WHERE dc.id_producto_vari IS NOT NULL
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = ANY(%s)
                    GROUP BY dc.id_producto_vari, pr.nombre
                    ORDER BY dc.id_producto_vari, uds DESC;
                    """,
                    (list(ESTADOS_COMPRA_EGRESO),),
                )
                proveedor_por_var: dict[int, str] = {}
                compradas_por_prod: dict[int, int] = {}
                for r in cursor.fetchall():
                    vid = int(r["id_producto_vari"])
                    if vid not in proveedor_por_var:
                        proveedor_por_var[vid] = str(r["proveedor"])
                    vinfo = variantes.get(vid)
                    if vinfo and vinfo["linea"] == "ropa":
                        if categoria_id is None or vinfo["id_categoria"] == categoria_id:
                            pid = vinfo["id_producto"]
                            compradas_por_prod[pid] = compradas_por_prod.get(pid, 0) + int(r["uds"] or 0)

                # Ventas completadas en periodo
                cursor.execute(
                    """
                    SELECT
                        v.id_venta,
                        v.fecha,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                        dv.id_producto_vari,
                        COALESCE(dv.cantidad, 0)::int AS cantidad,
                        COALESCE(dv.precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_ventas v
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada';
                    """,
                    (f_desde, f_hasta),
                )
                filas_ventas = cursor.fetchall()

                # Devoluciones en periodo
                cursor.execute(
                    """
                    SELECT
                        dv.id_producto_vari,
                        COALESCE(d.monto_reembolso, 0)::float8 AS monto_reembolso,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion
                    FROM public.tb_devoluciones d
                    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
                    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
                      AND LOWER(BTRIM(COALESCE(d.estado, ''))) NOT IN ('cancelada', 'anulada', 'rechazada');
                    """,
                    (f_desde, f_hasta),
                )
                filas_dev = cursor.fetchall()

                # Última fecha de venta por variante (para 30 / 60 / 90 días sin ventas)
                cursor.execute(
                    """
                    SELECT
                        dv.id_producto_vari,
                        MAX(v.fecha) AS ultima_venta
                    FROM public.tb_det_ventas dv
                    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
                      AND dv.id_producto_vari IS NOT NULL
                    GROUP BY dv.id_producto_vari;
                    """
                )
                ultima_venta_var = {int(r["id_producto_vari"]): r["ultima_venta"] for r in cursor.fetchall()}

        reemb_por_prod: dict[int, float] = {}
        reemb_con_costo_prod: dict[int, float] = {}
        reemb_talla: dict[str, float] = {}
        reemb_color: dict[str, float] = {}
        total_reemb = 0.0
        total_reemb_cc = 0.0

        for d in filas_dev:
            if not self._cumple_canal(d["origen_creacion"], canal_norm):
                continue
            vid = d["id_producto_vari"]
            if not self._filtrar_var(vid, variantes, "ropa", categoria_id):
                continue
            vinfo = variantes[int(vid)]
            monto = float(d["monto_reembolso"] or 0.0)
            total_reemb += monto
            pid = vinfo["id_producto"]
            reemb_por_prod[pid] = reemb_por_prod.get(pid, 0.0) + monto
            if vinfo.get("costo_unitario") is not None:
                total_reemb_cc += monto
                reemb_con_costo_prod[pid] = reemb_con_costo_prod.get(pid, 0.0) + monto
            reemb_talla[vinfo["talla"]] = reemb_talla.get(vinfo["talla"], 0.0) + monto
            reemb_color[vinfo["color"]] = reemb_color.get(vinfo["color"], 0.0) + monto

        prod_acc: dict[int, dict[str, Any]] = {}
        talla_acc: dict[str, dict[str, Any]] = {}
        color_acc: dict[str, dict[str, Any]] = {}
        ingreso_bruto = 0.0
        ingreso_con_costo = 0.0
        costo_vendido = 0.0
        unidades_vendidas = 0
        pedidos_ids: set[int] = set()

        for r in filas_ventas:
            if not self._cumple_canal(r["origen_creacion"], canal_norm):
                continue
            vid = r["id_producto_vari"]
            if not self._filtrar_var(vid, variantes, "ropa", categoria_id):
                continue
            vinfo = variantes[int(vid)]
            cant = int(r["cantidad"] or 0)
            sub = cant * float(r["precio_unitario"] or 0.0)
            pedidos_ids.add(int(r["id_venta"]))
            unidades_vendidas += cant
            ingreso_bruto += sub

            pid = vinfo["id_producto"]
            if pid not in prod_acc:
                prod_acc[pid] = {
                    "id": pid,
                    "producto": vinfo["producto_nombre"],
                    "categoria": vinfo["categoria_nombre"],
                    "proveedor": proveedor_por_var.get(int(vid), "Sin compra registrada"),
                    "unidades": 0,
                    "ingreso_bruto": 0.0,
                    "ingreso_con_costo": 0.0,
                    "costo_vendido": 0.0,
                    "tiene_sin_costo": False,
                }
            elif prod_acc[pid]["proveedor"] == "Sin compra registrada" and int(vid) in proveedor_por_var:
                prod_acc[pid]["proveedor"] = proveedor_por_var[int(vid)]

            prod_acc[pid]["unidades"] += cant
            prod_acc[pid]["ingreso_bruto"] += sub

            cu = vinfo.get("costo_unitario")
            if cu is not None:
                c_sub = cant * float(cu)
                costo_vendido += c_sub
                ingreso_con_costo += sub
                prod_acc[pid]["ingreso_con_costo"] += sub
                prod_acc[pid]["costo_vendido"] += c_sub
            else:
                prod_acc[pid]["tiene_sin_costo"] = True

            talla = vinfo["talla"]
            if talla not in talla_acc:
                talla_acc[talla] = {"talla": talla, "unidades": 0, "ingreso_bruto": 0.0}
            talla_acc[talla]["unidades"] += cant
            talla_acc[talla]["ingreso_bruto"] += sub

            color = vinfo["color"]
            if color not in color_acc:
                color_acc[color] = {"color": color, "unidades": 0, "ingreso_bruto": 0.0}
            color_acc[color]["unidades"] += cant
            color_acc[color]["ingreso_bruto"] += sub

        ingreso_real = max(0.0, ingreso_bruto - total_reemb)
        ingreso_cc_neto = max(0.0, ingreso_con_costo - total_reemb_cc)
        cobertura = round((ingreso_cc_neto / ingreso_real) * 100.0, 1) if ingreso_real > 0 else 0.0

        if ingreso_real > 0 and ingreso_cc_neto == 0:
            ganancia_bruta = None
            margen_bruto = None
        elif ingreso_real == 0:
            ganancia_bruta = 0.0
            margen_bruto = 0.0
        else:
            ganancia_bruta = round(ingreso_cc_neto - costo_vendido, 2)
            margen_bruto = round((ganancia_bruta / ingreso_cc_neto) * 100.0, 1)

        # Inventario actual de ropa y sin ventas en 30 / 60 / 90 días (valorado A COSTO si existe)
        stock_total = 0
        valor_inv_costo_o_venta = 0.0
        inmov_30: list[dict[str, Any]] = []
        inmov_60: list[dict[str, Any]] = []
        inmov_90: list[dict[str, Any]] = []
        hace_30 = hoy - timedelta(days=30)
        hace_60 = hoy - timedelta(days=60)
        hace_90 = hoy - timedelta(days=90)

        # Catálogo de productos de ropa para sell-through (vendidas / (vendidas + stock actual))
        prods_ropa_info: dict[int, dict[str, Any]] = {}

        for vid, vinfo in variantes.items():
            if vinfo["linea"] != "ropa" or not vinfo["activa"]:
                continue
            if categoria_id is not None and vinfo["id_categoria"] != categoria_id:
                continue
            pid_r = vinfo["id_producto"]
            if pid_r not in prods_ropa_info:
                prods_ropa_info[pid_r] = {
                    "producto": vinfo["producto_nombre"],
                    "categoria": vinfo["categoria_nombre"],
                    "stock_actual": 0,
                }
            stk = int(vinfo["stock"] or 0)
            prods_ropa_info[pid_r]["stock_actual"] += stk
            stock_total += stk
            cu = vinfo.get("costo_unitario")
            tiene_c = cu is not None
            val_u = float(cu) if tiene_c else float(vinfo["precio"] or 0.0)
            val_tot = round(stk * val_u, 2)
            valor_inv_costo_o_venta += val_tot

            if stk > 0:
                ult = ultima_venta_var.get(vid)
                dias = (hoy - ult).days if ult else 999
                registro = {
                    "id": vid,
                    "producto": vinfo["producto_nombre"],
                    "variante": f"{vinfo['talla']} · {vinfo['color']}",
                    "categoria": vinfo["categoria_nombre"],
                    "stock": stk,
                    "valor_unitario": round(val_u, 2),
                    "valor_inmovilizado": val_tot,
                    "base_valor": "A costo" if tiene_c else "A precio de venta, sin costo registrado",
                    "tiene_costo": tiene_c,
                    "ultima_venta": _formato_fecha_corta(ult) if ult else "Nunca vendido",
                    "dias_sin_venta": dias,
                }
                if ult is None or ult < hace_30:
                    inmov_30.append(registro)
                if ult is None or ult < hace_60:
                    inmov_60.append(registro)
                if ult is None or ult < hace_90:
                    inmov_90.append(registro)

        inmov_30.sort(key=lambda x: x["valor_inmovilizado"], reverse=True)
        inmov_60.sort(key=lambda x: x["valor_inmovilizado"], reverse=True)
        inmov_90.sort(key=lambda x: x["valor_inmovilizado"], reverse=True)

        # Sell-through = unidades vendidas en el periodo / (unidades vendidas en el periodo + stock actual)
        # Aplicado a TODAS las prendas de Ropa, ordenado de menor a mayor (las que más cuesta vender primero)
        sell_through_all: list[dict[str, Any]] = []
        pids_st = set(prods_ropa_info.keys()) | set(prod_acc.keys())
        total_vend_st = 0
        total_stock_st = 0
        for pid in pids_st:
            info_p = prods_ropa_info.get(pid)
            uds_vend = prod_acc[pid]["unidades"] if pid in prod_acc else 0
            stk_act = int(info_p["stock_actual"]) if info_p else 0
            total_disp = uds_vend + stk_act
            st_pct = min(100.0, round((uds_vend / total_disp) * 100.0, 1)) if total_disp > 0 else 0.0
            total_vend_st += uds_vend
            total_stock_st += stk_act
            sell_through_all.append(
                {
                    "id": pid,
                    "producto": info_p["producto"] if info_p else prod_acc[pid]["producto"],
                    "categoria": info_p["categoria"] if info_p else prod_acc[pid]["categoria"],
                    "unidades_vendidas": uds_vend,
                    "stock_actual": stk_act,
                    "total_disponible": total_disp,
                    "sell_through_pct": st_pct,
                }
            )
        sell_through_all.sort(key=lambda x: (x["sell_through_pct"], -x["stock_actual"], x["producto"]))
        total_disp_st = total_vend_st + total_stock_st
        st_total_pct = min(100.0, round((total_vend_st / total_disp_st) * 100.0, 1)) if total_disp_st > 0 else 0.0

        sub_cob = (
            f"Calculado sobre {_formato_cop(ingreso_cc_neto)} de ventas con costo registrado ({cobertura:.1f} % del ingreso real)"
            if ingreso_real > 0
            else "Sin ventas de ropa en el periodo"
        )
        kpis = [
            {
                "clave": "ropa_ingreso",
                "nombre": "Ingreso real (Ropa)",
                "valor": round(ingreso_real, 2),
                "valor_formateado": _formato_cop(ingreso_real),
                "unidad": "COP",
                "subtexto": f"{len(pedidos_ids)} pedido(s) · {unidades_vendidas} unidad(es)",
            },
            {
                "clave": "ropa_stock",
                "nombre": "Inventario actual (Ropa)",
                "valor": stock_total,
                "valor_formateado": f"{stock_total:,}".replace(",", "."),
                "unidad": "uds",
                "subtexto": f"Valor inventario: {_formato_cop(valor_inv_costo_o_venta)} (a costo si existe)",
            },
        ]
        if puede_ver_rentabilidad:
            kpis.extend(
                [
                    {
                        "clave": "ropa_ganancia",
                        "nombre": "Ganancia bruta (Ropa)",
                        "valor": ganancia_bruta,
                        "valor_formateado": _formato_cop(ganancia_bruta),
                        "unidad": "COP",
                        "tooltip": NOTA_GANANCIA_BRUTA,
                        "subtexto": sub_cob,
                    },
                    {
                        "clave": "ropa_margen",
                        "nombre": "Margen bruto % (Ropa)",
                        "valor": margen_bruto,
                        "valor_formateado": _formato_pct(margen_bruto),
                        "unidad": "%",
                        "tooltip": NOTA_GANANCIA_BRUTA,
                        "subtexto": sub_cob,
                    },
                ]
            )

        todos_margen_productos: list[dict[str, Any]] = []
        for pid, p in prod_acc.items():
            ing = max(0.0, p["ingreso_bruto"] - reemb_por_prod.get(pid, 0.0))
            ing_cc = max(0.0, p["ingreso_con_costo"] - reemb_con_costo_prod.get(pid, 0.0))
            cob_p = round((ing_cc / ing) * 100.0, 1) if ing > 0 else 0.0
            tiene_costo = ing_cc > 0
            if puede_ver_rentabilidad and tiene_costo:
                costo_p = round(p["costo_vendido"], 2)
                gan_p = round(ing_cc - p["costo_vendido"], 2)
                mar_p = round((gan_p / ing_cc) * 100.0, 1)
            else:
                costo_p = None
                gan_p = None
                mar_p = None

            todos_margen_productos.append(
                {
                    "id": pid,
                    "producto": p["producto"],
                    "categoria": p["categoria"],
                    "proveedor": p["proveedor"],
                    "unidades": p["unidades"],
                    "ingreso_real": round(ing, 2),
                    "ingreso_con_costo": round(ing_cc, 2),
                    "costo_vendido": costo_p,
                    "ganancia_bruta": gan_p,
                    "margen_bruto_pct": mar_p,
                    "cobertura_costo_pct": cob_p,
                    "tiene_costo": tiene_costo,
                    "estado_costo": (
                        "Completo"
                        if tiene_costo and not p["tiene_sin_costo"]
                        else ("Parcial" if tiene_costo else "Sin costo registrado")
                    ),
                }
            )
        todos_margen_productos.sort(key=lambda x: x["ingreso_real"], reverse=True)

        por_talla = sorted(
            [
                {
                    "talla": t,
                    "unidades": v["unidades"],
                    "ingreso_real": round(max(0.0, v["ingreso_bruto"] - reemb_talla.get(t, 0.0)), 2),
                }
                for t, v in talla_acc.items()
            ],
            key=lambda x: x["unidades"],
            reverse=True,
        )

        por_color = sorted(
            [
                {
                    "color": c,
                    "unidades": v["unidades"],
                    "ingreso_real": round(max(0.0, v["ingreso_bruto"] - reemb_color.get(c, 0.0)), 2),
                }
                for c, v in color_acc.items()
            ],
            key=lambda x: x["unidades"],
            reverse=True,
        )

        return {
            "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "excluida_por_filtro": False,
            "mensaje_filtro": None,
            "nota_estados_compra": _nota_estados_compra(),
            "nota_ganancia_bruta": NOTA_GANANCIA_BRUTA,
            "kpis": kpis,
            "cobertura_costo_pct": cobertura,
            "ingreso_con_costo": round(ingreso_cc_neto, 2),
            "ingreso_real": round(ingreso_real, 2),
            "margen_productos": todos_margen_productos[:10],
            "todos_margen_productos": todos_margen_productos,
            "sell_through": {
                "total_vendidas": total_vend_st,
                "total_stock": total_stock_st,
                "total_disponible": total_disp_st,
                "sell_through_total_pct": st_total_pct,
                "nota_formula": "Porcentaje vendido del total disponible (vendido + stock actual).",
                "productos": sell_through_all[:10],
                "todos_productos": sell_through_all,
            },
            "por_talla": por_talla,
            "por_color": por_color,
            "inmovilizado_30d": inmov_30,
            "inmovilizado_60d": inmov_60,
            "inmovilizado_90d": inmov_90,
        }

    # =========================================================================
    # PESTAÑA D: ACCESORIOS (FABRICACIÓN)
    # =========================================================================

    def obtener_tab_accesorios(
        self,
        *,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
        puede_ver_rentabilidad: bool = False,
    ) -> dict[str, Any]:
        hoy, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"
        excluida_por_filtro = linea == "ropa"

        if excluida_por_filtro:
            return {
                "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
                "puede_ver_rentabilidad": puede_ver_rentabilidad,
                "excluida_por_filtro": True,
                "mensaje_filtro": "El filtro global está en 'Ropa (reventa)'. Cambia el filtro de Línea a 'Todo' o 'Accesorios' para ver esta pestaña.",
                "nota_ganancia_bruta": NOTA_MARGEN_ACCESORIOS,
                "kpis": [],
                "cobertura_costo_pct": 0.0,
                "ingreso_con_costo": 0.0,
                "ingreso_real": 0.0,
                "costo_vs_precio": [],
                "todos_costo_vs_precio": [],
                "produccion_vs_ventas": [],
                "todos_produccion_vs_ventas": [],
                "capacidad_fabricacion": [],
                "toda_capacidad_fabricacion": [],
                "no_conformes": {
                    "total_unidades_no_conformes": 0,
                    "total_unidades_producidas": 0,
                    "tasa_no_conforme_pct": 0.0,
                    "por_motivo": [],
                    "detalle": [],
                },
                "bajas_insumos": {
                    "total_registros": 0,
                    "total_unidades": 0,
                    "perdida_total_cop": 0.0,
                    "por_motivo": [],
                    "detalle": [],
                },
                "ordenes_resumen": {
                    "total": 0,
                    "finalizadas": 0,
                    "retrasadas": 0,
                    "en_proceso": 0,
                    "por_estado": [],
                    "detalle": [],
                },
                "insumos_criticos": [],
                "todos_insumos": [],
            }

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                variantes = self.base_repo._cargar_catalogo_variantes(cursor)

                # Ventas completadas de accesorios en el periodo
                cursor.execute(
                    """
                    SELECT
                        v.id_venta,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                        dv.id_producto_vari,
                        COALESCE(dv.cantidad, 0)::int AS cantidad,
                        COALESCE(dv.precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_ventas v
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada';
                    """,
                    (f_desde, f_hasta),
                )
                filas_ventas = cursor.fetchall()

                # Devoluciones de accesorios en el periodo
                cursor.execute(
                    """
                    SELECT
                        dv.id_producto_vari,
                        COALESCE(d.monto_reembolso, 0)::float8 AS monto_reembolso,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion
                    FROM public.tb_devoluciones d
                    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
                    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
                      AND LOWER(BTRIM(COALESCE(d.estado, ''))) NOT IN ('cancelada', 'anulada', 'rechazada');
                    """,
                    (f_desde, f_hasta),
                )
                filas_dev = cursor.fetchall()

                # Órdenes de producción en el periodo
                cursor.execute(
                    """
                    SELECT
                        op.id_orden_produccion,
                        op.codigo_orden,
                        op.fecha,
                        op.fecha_estimada,
                        op.fecha_inicio,
                        op.fecha_fin,
                        COALESCE(eo.nombre, 'Sin estado') AS estado,
                        LOWER(BTRIM(COALESCE(eo.nombre, ''))) AS estado_norm,
                        COALESCE(SUM(dp.cantidad), 0)::int AS unidades_orden
                    FROM public.tb_orden_produccion op
                    LEFT JOIN public.tb_estado_orden_produccion eo ON eo.id_estado_orden = op.id_estado_orden
                    LEFT JOIN public.tb_detalle_produccion dp ON dp.id_orden_produccion = op.id_orden_produccion
                    WHERE op.fecha >= %s
                      AND op.fecha <= %s
                    GROUP BY op.id_orden_produccion, op.codigo_orden, op.fecha, op.fecha_estimada,
                             op.fecha_inicio, op.fecha_fin, eo.nombre
                    ORDER BY op.fecha DESC;
                    """,
                    (f_desde, f_hasta),
                )
                filas_ordenes = cursor.fetchall()

                # Producción por variante en órdenes del periodo (excluyendo canceladas)
                cursor.execute(
                    """
                    SELECT
                        dp.id_producto_vari,
                        SUM(dp.cantidad)::int AS uds_producidas
                    FROM public.tb_detalle_produccion dp
                    JOIN public.tb_orden_produccion op ON op.id_orden_produccion = dp.id_orden_produccion
                    LEFT JOIN public.tb_estado_orden_produccion eo ON eo.id_estado_orden = op.id_estado_orden
                    WHERE op.fecha >= %s
                      AND op.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(eo.nombre, ''))) NOT IN ('cancelada', 'anulada')
                    GROUP BY dp.id_producto_vari;
                    """,
                    (f_desde, f_hasta),
                )
                producidas_por_var = {int(r["id_producto_vari"]): int(r["uds_producidas"] or 0) for r in cursor.fetchall()}

                # Productos no conformes en el periodo
                cursor.execute(
                    """
                    SELECT
                        nc.id_producto_no_conforme,
                        COALESCE(nc.cantidad, 0)::int AS cantidad,
                        COALESCE(NULLIF(BTRIM(nc.motivo), ''), 'Sin motivo') AS motivo,
                        COALESCE(nc.estado, 'Abierto') AS estado,
                        COALESCE(anc.nombre, 'Sin acción') AS accion,
                        nc.fecha_registro::date AS fecha_registro,
                        dp.id_producto_vari,
                        op.codigo_orden
                    FROM public.tb_producto_no_conforme nc
                    JOIN public.tb_detalle_produccion dp ON dp.id_detalle_produccion = nc.id_detalle_produccion
                    JOIN public.tb_orden_produccion op ON op.id_orden_produccion = dp.id_orden_produccion
                    LEFT JOIN public.tb_accion_no_conforme anc ON anc.id_accion = nc.id_accion
                    WHERE COALESCE(nc.fecha_registro::date, op.fecha) >= %s
                      AND COALESCE(nc.fecha_registro::date, op.fecha) <= %s
                    ORDER BY nc.fecha_registro DESC;
                    """,
                    (f_desde, f_hasta),
                )
                filas_nc = cursor.fetchall()

                # Fichas técnicas + stock actual de insumos (para capacidad de fabricación)
                cursor.execute(
                    """
                    SELECT
                        df.id_producto_vari,
                        df.cantidad_insumos::int AS cantidad_requerida,
                        i.id_insumo,
                        i.nombre AS insumo_nombre,
                        COALESCE(i.stock, 0)::int AS stock_insumo
                    FROM public.tb_detalle_ficha df
                    JOIN public.tb_insumos i ON i.id_insumo = df.id_insumo
                    WHERE df.cantidad_insumos > 0;
                    """
                )
                filas_ficha = cursor.fetchall()

                # Bajas de insumos en el periodo
                cursor.execute(
                    """
                    SELECT
                        b.id_bajas_insumos,
                        b.fecha_baja,
                        COALESCE(b.cantidad, 0)::int AS cantidad,
                        COALESCE(NULLIF(BTRIM(b.motivo), ''), 'Sin motivo') AS motivo,
                        i.nombre AS insumo_nombre,
                        COALESCE(i.precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_bajas_insumo b
                    JOIN public.tb_insumos i ON i.id_insumo = b.id_insumo
                    WHERE b.fecha_baja >= %s
                      AND b.fecha_baja <= %s
                    ORDER BY b.fecha_baja DESC;
                    """,
                    (f_desde, f_hasta),
                )
                filas_bajas = cursor.fetchall()

                # Insumos y su consumo en órdenes del periodo
                cursor.execute(
                    """
                    SELECT
                        i.id_insumo,
                        i.nombre,
                        COALESCE(i.stock, 0)::int AS stock,
                        COALESCE(i.stock_minimo, 0)::int AS stock_minimo,
                        COALESCE(i.precio_unitario, 0)::float8 AS precio_unitario,
                        COALESCE(cons.uds_consumidas, 0)::int AS consumo_periodo,
                        COALESCE(cons.costo_consumo, 0)::float8 AS costo_consumo_periodo
                    FROM public.tb_insumos i
                    LEFT JOIN (
                        SELECT
                            coi.id_insumo,
                            SUM(COALESCE(coi.cantidad_base, 0) + COALESCE(coi.cantidad_reemplazo, 0))::int AS uds_consumidas,
                            SUM((COALESCE(coi.cantidad_base, 0) + COALESCE(coi.cantidad_reemplazo, 0)) * COALESCE(coi.precio_unitario, 0))::float8 AS costo_consumo
                        FROM public.tb_costo_orden_insumo coi
                        JOIN public.tb_orden_produccion op ON op.id_orden_produccion = coi.id_orden_produccion
                        WHERE op.fecha >= %s
                          AND op.fecha <= %s
                        GROUP BY coi.id_insumo
                    ) cons ON cons.id_insumo = i.id_insumo
                    WHERE LOWER(BTRIM(COALESCE(i.estado::text, 'activo'))) IN ('activo', 'true', 't', '1');
                    """,
                    (f_desde, f_hasta),
                )
                filas_insumos = cursor.fetchall()

        total_reemb = 0.0
        total_reemb_cc = 0.0
        for d in filas_dev:
            if not self._cumple_canal(d["origen_creacion"], canal_norm):
                continue
            vid = d["id_producto_vari"]
            if not self._filtrar_var(vid, variantes, "accesorios", categoria_id):
                continue
            vinfo = variantes[int(vid)]
            monto = float(d["monto_reembolso"] or 0.0)
            total_reemb += monto
            if vinfo.get("costo_unitario") is not None:
                total_reemb_cc += monto

        ingreso_bruto = 0.0
        ingreso_con_costo = 0.0
        costo_vendido = 0.0
        unidades_vendidas = 0
        pedidos_ids: set[int] = set()
        ventas_por_var: dict[int, int] = {}

        for r in filas_ventas:
            if not self._cumple_canal(r["origen_creacion"], canal_norm):
                continue
            vid = r["id_producto_vari"]
            if not self._filtrar_var(vid, variantes, "accesorios", categoria_id):
                continue
            vinfo = variantes[int(vid)]
            cant = int(r["cantidad"] or 0)
            sub = cant * float(r["precio_unitario"] or 0.0)
            pedidos_ids.add(int(r["id_venta"]))
            unidades_vendidas += cant
            ingreso_bruto += sub
            ventas_por_var[int(vid)] = ventas_por_var.get(int(vid), 0) + cant

            cu = vinfo.get("costo_unitario")
            if cu is not None:
                costo_vendido += cant * float(cu)
                ingreso_con_costo += sub

        ingreso_real = max(0.0, ingreso_bruto - total_reemb)
        ingreso_cc_neto = max(0.0, ingreso_con_costo - total_reemb_cc)
        cobertura = round((ingreso_cc_neto / ingreso_real) * 100.0, 1) if ingreso_real > 0 else 0.0

        if ingreso_real > 0 and ingreso_cc_neto == 0:
            ganancia_bruta = None
            margen_bruto = None
        elif ingreso_real == 0:
            ganancia_bruta = 0.0
            margen_bruto = 0.0
        else:
            ganancia_bruta = round(ingreso_cc_neto - costo_vendido, 2)
            margen_bruto = round((ganancia_bruta / ingreso_cc_neto) * 100.0, 1)

        # Ficha técnica agrupada por variante -> capacidad de fabricación
        ficha_por_var: dict[int, list[dict[str, Any]]] = {}
        for f in filas_ficha:
            ficha_por_var.setdefault(int(f["id_producto_vari"]), []).append(f)

        todos_costo_vs_precio: list[dict[str, Any]] = []
        todos_prod_vs_ventas: list[dict[str, Any]] = []
        toda_capacidad: list[dict[str, Any]] = []
        total_uds_producidas_periodo = 0

        for vid, vinfo in variantes.items():
            if vinfo["linea"] != "accesorios" or not vinfo["activa"]:
                continue
            if categoria_id is not None and vinfo["id_categoria"] != categoria_id:
                continue
            precio_v = float(vinfo["precio"] or 0.0)
            cu = vinfo.get("costo_unitario")
            tiene_costo = cu is not None
            var_txt = " · ".join(
                p for p in (vinfo["talla"], vinfo["color"])
                if p and p.lower() != "no aplica"
            ) or "Única"
            if puede_ver_rentabilidad and tiene_costo and precio_v > 0:
                costo_u = round(float(cu), 2)
                gan_u = round(precio_v - float(cu), 2)
                mar_u = round((gan_u / precio_v) * 100.0, 1)
            else:
                costo_u = None
                gan_u = None
                mar_u = None

            uds_v = ventas_por_var.get(vid, 0)
            uds_p = producidas_por_var.get(vid, 0)
            total_uds_producidas_periodo += uds_p

            todos_costo_vs_precio.append(
                {
                    "id": vid,
                    "accesorio": f"{vinfo['producto_nombre']} ({var_txt})",
                    "producto": vinfo["producto_nombre"],
                    "variante": var_txt,
                    "stock": vinfo["stock"],
                    "unidades_vendidas": uds_v,
                    "precio_venta": round(precio_v, 2),
                    "costo_produccion": costo_u,
                    "ganancia_unitaria": gan_u,
                    "margen_bruto_pct": mar_u,
                    "tiene_costo": tiene_costo,
                    "estado_costo": "Costo registrado" if tiene_costo else "Sin costo registrado",
                }
            )

            if uds_p > 0 or uds_v > 0:
                todos_prod_vs_ventas.append(
                    {
                        "id": vid,
                        "accesorio": f"{vinfo['producto_nombre']} ({var_txt})",
                        "producto": vinfo["producto_nombre"],
                        "unidades_producidas": uds_p,
                        "unidades_vendidas": uds_v,
                        "diferencia": uds_p - uds_v,
                    }
                )

            ficha_items = ficha_por_var.get(vid, [])
            if ficha_items:
                min_cap = None
                lim_nombre = ""
                lim_stock = 0
                for fi in ficha_items:
                    cap = floor(int(fi["stock_insumo"]) / int(fi["cantidad_requerida"]))
                    if min_cap is None or cap < min_cap:
                        min_cap = cap
                        lim_nombre = str(fi["insumo_nombre"])
                        lim_stock = int(fi["stock_insumo"])
                toda_capacidad.append(
                    {
                        "id": vid,
                        "accesorio": f"{vinfo['producto_nombre']} ({var_txt})",
                        "producto": vinfo["producto_nombre"],
                        "variante": var_txt,
                        "stock_actual": vinfo["stock"],
                        "unidades_fabricables": int(min_cap or 0),
                        "insumo_limitante": lim_nombre,
                        "stock_insumo_limitante": lim_stock,
                    }
                )

        todos_costo_vs_precio.sort(key=lambda x: (x["unidades_vendidas"], x["precio_venta"]), reverse=True)
        todos_prod_vs_ventas.sort(key=lambda x: (x["unidades_producidas"] + x["unidades_vendidas"]), reverse=True)
        toda_capacidad.sort(key=lambda x: (x["unidades_fabricables"], x["stock_actual"]))

        # Productos no conformes
        nc_motivos_map: dict[str, int] = {}
        nc_detalle: list[dict[str, Any]] = []
        total_nc_uds = 0
        for nc in filas_nc:
            vid = nc["id_producto_vari"]
            if categoria_id is not None and not self._filtrar_var(vid, variantes, "accesorios", categoria_id):
                continue
            vinfo = variantes.get(int(vid)) if vid is not None else None
            cant_nc = int(nc["cantidad"] or 0)
            total_nc_uds += cant_nc
            mot = str(nc["motivo"])
            nc_motivos_map[mot] = nc_motivos_map.get(mot, 0) + cant_nc
            nc_detalle.append(
                {
                    "orden": nc["codigo_orden"] or "OP",
                    "fecha": _formato_fecha_corta(nc["fecha_registro"]),
                    "producto": vinfo["producto_nombre"] if vinfo else "Accesorio",
                    "cantidad": cant_nc,
                    "motivo": mot,
                    "accion": nc["accion"],
                    "estado": nc["estado"],
                }
            )
        tasa_nc_pct = (
            round((total_nc_uds / total_uds_producidas_periodo) * 100.0, 1)
            if total_uds_producidas_periodo > 0
            else 0.0
        )

        # Bajas de insumos
        bajas_motivos_map: dict[str, dict[str, Any]] = {}
        bajas_detalle: list[dict[str, Any]] = []
        bajas_total_uds = 0
        bajas_perdida_cop = 0.0
        for b in filas_bajas:
            cant_b = int(b["cantidad"] or 0)
            perd = round(cant_b * float(b["precio_unitario"] or 0.0), 2)
            bajas_total_uds += cant_b
            bajas_perdida_cop += perd
            mot = str(b["motivo"])
            if mot not in bajas_motivos_map:
                bajas_motivos_map[mot] = {"motivo": mot, "unidades": 0, "perdida_cop": 0.0}
            bajas_motivos_map[mot]["unidades"] += cant_b
            bajas_motivos_map[mot]["perdida_cop"] = round(bajas_motivos_map[mot]["perdida_cop"] + perd, 2)
            bajas_detalle.append(
                {
                    "fecha": _formato_fecha_corta(b["fecha_baja"]),
                    "insumo": b["insumo_nombre"],
                    "cantidad": cant_b,
                    "motivo": mot,
                    "perdida_cop": perd,
                }
            )

        # Órdenes de producción
        por_estado_map: dict[str, int] = {}
        finalizadas = 0
        retrasadas = 0
        en_proceso = 0
        detalle_ordenes: list[dict[str, Any]] = []
        for o in filas_ordenes:
            est_lbl = str(o["estado"])
            est_n = str(o["estado_norm"])
            por_estado_map[est_lbl] = por_estado_map.get(est_lbl, 0) + 1
            es_fin = est_n in ("finalizada", "completada", "terminada")
            es_canc = est_n in ("cancelada", "anulada")
            es_ret = (not es_fin and not es_canc and o["fecha_estimada"] is not None and o["fecha_estimada"] < hoy)
            if es_fin:
                finalizadas += 1
            elif not es_canc:
                en_proceso += 1
            if es_ret:
                retrasadas += 1

            detalle_ordenes.append(
                {
                    "codigo": o["codigo_orden"] or f"OP-{o['id_orden_produccion']}",
                    "fecha": _formato_fecha_corta(o["fecha"]),
                    "fecha_estimada": _formato_fecha_corta(o["fecha_estimada"]) if o["fecha_estimada"] else "Sin fecha",
                    "unidades": int(o["unidades_orden"] or 0),
                    "estado": "Retrasada" if es_ret else est_lbl,
                }
            )

        # Insumos críticos / más consumidos
        todos_insumos: list[dict[str, Any]] = []
        for ins in filas_insumos:
            stk = int(ins["stock"] or 0)
            smin = int(ins["stock_minimo"] or 0)
            bajo = stk <= smin and smin > 0
            todos_insumos.append(
                {
                    "id": int(ins["id_insumo"]),
                    "insumo": str(ins["nombre"]),
                    "stock": stk,
                    "stock_minimo": smin,
                    "consumo_periodo": int(ins["consumo_periodo"] or 0),
                    "costo_consumo": round(float(ins["costo_consumo_periodo"] or 0.0), 2),
                    "precio_unitario": round(float(ins["precio_unitario"] or 0.0), 2),
                    "estado_stock": "Bajo mínimo" if bajo else "Óptimo",
                }
            )
        todos_insumos.sort(
            key=lambda x: (0 if x["estado_stock"] == "Bajo mínimo" else 1, -x["consumo_periodo"], x["stock"])
        )

        sub_cob = (
            f"Calculado sobre {_formato_cop(ingreso_cc_neto)} de ventas con costo registrado ({cobertura:.1f} % del ingreso real)"
            if ingreso_real > 0
            else "Sin ventas de accesorios en el periodo"
        )
        kpis = [
            {
                "clave": "acc_ingreso",
                "nombre": "Ingreso real (Accesorios)",
                "valor": round(ingreso_real, 2),
                "valor_formateado": _formato_cop(ingreso_real),
                "unidad": "COP",
                "subtexto": f"{len(pedidos_ids)} pedido(s) · {unidades_vendidas} unidad(es)",
            },
            {
                "clave": "acc_ordenes",
                "nombre": "Órdenes de producción",
                "valor": len(filas_ordenes),
                "valor_formateado": str(len(filas_ordenes)),
                "unidad": "órdenes",
                "subtexto": f"{finalizadas} finalizada(s) · {retrasadas} retrasada(s)",
            },
        ]
        if puede_ver_rentabilidad:
            kpis.extend(
                [
                    {
                        "clave": "acc_ganancia",
                        "nombre": "Ganancia bruta (Accesorios)",
                        "valor": ganancia_bruta,
                        "valor_formateado": _formato_cop(ganancia_bruta),
                        "unidad": "COP",
                        "tooltip": NOTA_MARGEN_ACCESORIOS,
                        "subtexto": sub_cob,
                    },
                    {
                        "clave": "acc_margen",
                        "nombre": "Margen bruto % (Accesorios)",
                        "valor": margen_bruto,
                        "valor_formateado": _formato_pct(margen_bruto),
                        "unidad": "%",
                        "tooltip": NOTA_MARGEN_ACCESORIOS,
                        "subtexto": sub_cob,
                    },
                ]
            )

        return {
            "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "excluida_por_filtro": False,
            "mensaje_filtro": None,
            "nota_ganancia_bruta": NOTA_MARGEN_ACCESORIOS,
            "kpis": kpis,
            "cobertura_costo_pct": cobertura,
            "ingreso_con_costo": round(ingreso_cc_neto, 2),
            "ingreso_real": round(ingreso_real, 2),
            "costo_vs_precio": todos_costo_vs_precio[:10],
            "todos_costo_vs_precio": todos_costo_vs_precio,
            "produccion_vs_ventas": todos_prod_vs_ventas[:10],
            "todos_produccion_vs_ventas": todos_prod_vs_ventas,
            "capacidad_fabricacion": toda_capacidad[:10],
            "toda_capacidad_fabricacion": toda_capacidad,
            "no_conformes": {
                "total_unidades_no_conformes": total_nc_uds,
                "total_unidades_producidas": total_uds_producidas_periodo,
                "tasa_no_conforme_pct": tasa_nc_pct,
                "por_motivo": [
                    {"motivo": k, "unidades": v}
                    for k, v in sorted(nc_motivos_map.items(), key=lambda x: x[1], reverse=True)
                ],
                "detalle": nc_detalle,
            },
            "bajas_insumos": {
                "total_registros": len(bajas_detalle),
                "total_unidades": bajas_total_uds,
                "perdida_total_cop": round(bajas_perdida_cop, 2),
                "por_motivo": sorted(bajas_motivos_map.values(), key=lambda x: x["perdida_cop"], reverse=True),
                "detalle": bajas_detalle,
            },
            "ordenes_resumen": {
                "total": len(filas_ordenes),
                "finalizadas": finalizadas,
                "retrasadas": retrasadas,
                "en_proceso": en_proceso,
                "por_estado": [
                    {"estado": k, "cantidad": v}
                    for k, v in sorted(por_estado_map.items(), key=lambda x: x[1], reverse=True)
                ],
                "detalle": detalle_ordenes,
            },
            "insumos_criticos": todos_insumos[:10],
            "todos_insumos": todos_insumos,
        }

    # =========================================================================
    # PESTAÑA E: COMPRAS Y PROVEEDORES
    # =========================================================================

    def obtener_tab_compras(
        self,
        *,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        puede_ver_rentabilidad: bool = False,
    ) -> dict[str, Any]:
        hoy, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                variantes = self.base_repo._cargar_catalogo_variantes(cursor)

                # 1. Compras en ESTADOS_COMPRA_EGRESO dentro del periodo con detalle
                cursor.execute(
                    """
                    SELECT
                        c.id_compra,
                        c.fecha,
                        c.id_proveedor,
                        COALESCE(pr.nombre, 'Sin proveedor') AS proveedor,
                        dc.id_producto_vari,
                        dc.id_insumo,
                        COALESCE(dc.cantidad, 0)::int AS cantidad,
                        COALESCE(dc.precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_compras c
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
                    LEFT JOIN public.tb_proveedores pr ON pr.id_proveedor = c.id_proveedor
                    LEFT JOIN public.tb_det_compras dc ON dc.id_compra = c.id_compra
                    WHERE c.fecha >= %s
                      AND c.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = ANY(%s);
                    """,
                    (f_desde, f_hasta, list(ESTADOS_COMPRA_EGRESO)),
                )
                filas_compras = cursor.fetchall()

                # 2. Histórico de precios de compra de insumos (en ESTADOS_COMPRA_EGRESO)
                cursor.execute(
                    """
                    SELECT
                        dc.id_insumo,
                        i.nombre AS insumo,
                        c.fecha,
                        c.id_compra,
                        COALESCE(dc.cantidad, 0)::int AS cantidad,
                        COALESCE(dc.precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_det_compras dc
                    JOIN public.tb_compras c ON c.id_compra = dc.id_compra
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
                    JOIN public.tb_insumos i ON i.id_insumo = dc.id_insumo
                    WHERE dc.id_insumo IS NOT NULL
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = ANY(%s)
                      AND c.fecha >= %s
                      AND c.fecha <= %s
                    ORDER BY dc.id_insumo, c.fecha ASC, c.id_compra ASC;
                    """,
                    (list(ESTADOS_COMPRA_EGRESO), f_desde, f_hasta),
                )
                filas_precios_insumo = cursor.fetchall()

                # 3. Insumos bajo el stock mínimo con costo estimado de reposición
                cursor.execute(
                    """
                    SELECT
                        id_insumo,
                        nombre,
                        COALESCE(stock, 0)::int AS stock,
                        COALESCE(stock_minimo, 0)::int AS stock_minimo,
                        COALESCE(precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_insumos
                    WHERE LOWER(BTRIM(COALESCE(estado::text, 'activo'))) IN ('activo', 'true', 't', '1')
                      AND COALESCE(stock_minimo, 0) > 0
                      AND COALESCE(stock, 0) <= COALESCE(stock_minimo, 0)
                    ORDER BY (COALESCE(stock_minimo, 0) - COALESCE(stock, 0)) * COALESCE(precio_unitario, 0) DESC;
                    """
                )
                filas_reposicion = cursor.fetchall()

        meses_acc: dict[str, dict[str, Any]] = {}
        prov_acc: dict[str, dict[str, Any]] = {}
        compras_ids: set[int] = set()
        total_egresos = 0.0
        total_ropa = 0.0
        total_insumos = 0.0

        for r in filas_compras:
            es_insumo = r["id_insumo"] is not None
            vid = r["id_producto_vari"]
            # Aplicar filtros globales de línea y categoría
            if linea_norm == "ropa" and es_insumo:
                continue
            if linea_norm == "accesorios" and not es_insumo:
                vinfo = variantes.get(int(vid)) if vid is not None else None
                if not vinfo or vinfo["linea"] != "accesorios":
                    continue
            if categoria_id is not None and not es_insumo:
                vinfo = variantes.get(int(vid)) if vid is not None else None
                if not vinfo or vinfo["id_categoria"] != categoria_id:
                    continue

            id_c = int(r["id_compra"])
            sub = int(r["cantidad"] or 0) * float(r["precio_unitario"] or 0.0)
            compras_ids.add(id_c)
            total_egresos += sub
            if es_insumo:
                total_insumos += sub
            else:
                total_ropa += sub

            fc = r["fecha"]
            if fc:
                ym = f"{fc.year:04d}-{fc.month:02d}"
                if ym not in meses_acc:
                    meses_acc[ym] = {
                        "ym": ym,
                        "mes": f"{MESES_ES[fc.month - 1]} {str(fc.year)[2:]}",
                        "mes_largo": f"{MESES_ES[fc.month - 1]} {fc.year}",
                        "egresos_ropa": 0.0,
                        "egresos_insumos": 0.0,
                        "compras_ids": set(),
                    }
                meses_acc[ym]["compras_ids"].add(id_c)
                if es_insumo:
                    meses_acc[ym]["egresos_insumos"] += sub
                else:
                    meses_acc[ym]["egresos_ropa"] += sub

            p_nom = str(r["proveedor"])
            if p_nom not in prov_acc:
                prov_acc[p_nom] = {
                    "id": int(r["id_proveedor"]) if r["id_proveedor"] is not None else None,
                    "proveedor": p_nom,
                    "compras_ids": set(),
                    "monto": 0.0,
                }
            prov_acc[p_nom]["compras_ids"].add(id_c)
            prov_acc[p_nom]["monto"] += sub

        egresos_por_mes = [
            {
                "ym": ym,
                "mes": meses_acc[ym]["mes"],
                "mes_largo": meses_acc[ym]["mes_largo"],
                "egresos_ropa": round(meses_acc[ym]["egresos_ropa"], 2) if puede_ver_rentabilidad else 0.0,
                "egresos_insumos": round(meses_acc[ym]["egresos_insumos"], 2) if puede_ver_rentabilidad else 0.0,
                "total_egresos": round(meses_acc[ym]["egresos_ropa"] + meses_acc[ym]["egresos_insumos"], 2) if puede_ver_rentabilidad else 0.0,
                "compras": len(meses_acc[ym]["compras_ids"]),
            }
            for ym in sorted(meses_acc.keys())
        ]

        todos_proveedores = sorted(
            [
                {
                    "id": v["id"],
                    "proveedor": v["proveedor"],
                    "compras": len(v["compras_ids"]),
                    "monto": round(v["monto"], 2) if puede_ver_rentabilidad else None,
                    "participacion_pct": round((v["monto"] / total_egresos) * 100.0, 1) if total_egresos > 0 else 0.0,
                }
                for v in prov_acc.values()
            ],
            key=lambda x: x["participacion_pct"],
            reverse=True,
        )

        # Variación de precios de insumos
        ins_hist: dict[int, list[dict[str, Any]]] = {}
        for r in filas_precios_insumo:
            ins_hist.setdefault(int(r["id_insumo"]), []).append(r)

        variacion_precios: list[dict[str, Any]] = []
        for iid, hist in ins_hist.items():
            p_ini = float(hist[0]["precio_unitario"] or 0.0)
            p_fin = float(hist[-1]["precio_unitario"] or 0.0)
            var_pct = round(((p_fin - p_ini) / p_ini) * 100.0, 1) if len(hist) >= 2 and p_ini > 0 else None
            variacion_precios.append(
                {
                    "id": iid,
                    "insumo": str(hist[0]["insumo"]),
                    "compras_count": len(hist),
                    "unidades_compradas": sum(int(h["cantidad"] or 0) for h in hist),
                    "precio_inicial": round(p_ini, 2) if puede_ver_rentabilidad else None,
                    "precio_reciente": round(p_fin, 2) if puede_ver_rentabilidad else None,
                    "variacion_pct": var_pct if puede_ver_rentabilidad else None,
                    "fecha_inicial": _formato_fecha_corta(hist[0]["fecha"]),
                    "fecha_reciente": _formato_fecha_corta(hist[-1]["fecha"]),
                }
            )
        variacion_precios.sort(key=lambda x: (-x["compras_count"], -x["unidades_compradas"]))

        # Insumos bajo mínimo con costo de reposición
        todos_reposicion: list[dict[str, Any]] = []
        costo_total_reposicion = 0.0
        for r in filas_reposicion:
            stk = int(r["stock"] or 0)
            smin = int(r["stock_minimo"] or 0)
            falt = max(0, smin - stk)
            pu = float(r["precio_unitario"] or 0.0)
            c_rep = round(falt * pu, 2)
            costo_total_reposicion += c_rep
            todos_reposicion.append(
                {
                    "id": int(r["id_insumo"]),
                    "insumo": str(r["nombre"]),
                    "stock": stk,
                    "stock_minimo": smin,
                    "faltante": falt,
                    "precio_unitario": round(pu, 2) if puede_ver_rentabilidad else None,
                    "costo_reposicion": c_rep if puede_ver_rentabilidad else None,
                }
            )

        kpis: list[dict[str, Any]] = []
        if puede_ver_rentabilidad:
            kpis.append(
                {
                    "clave": "comp_egresos",
                    "nombre": "Egresos totales (compras)",
                    "valor": round(total_egresos, 2),
                    "valor_formateado": _formato_cop(total_egresos),
                    "unidad": "COP",
                    "subtexto": f"Productos terminados: {_formato_cop(total_ropa)} · Insumos: {_formato_cop(total_insumos)}",
                }
            )
        kpis.extend(
            [
                {
                    "clave": "comp_cantidad",
                    "nombre": "Compras contabilizadas",
                    "valor": len(compras_ids),
                    "valor_formateado": str(len(compras_ids)),
                    "unidad": "compras",
                    "subtexto": f"{len(todos_proveedores)} proveedor(es) activo(s) en el periodo",
                },
                {
                    "clave": "comp_concentracion",
                    "nombre": "Mayor concentración proveedor",
                    "valor": todos_proveedores[0]["participacion_pct"] if todos_proveedores else 0.0,
                    "valor_formateado": f"{todos_proveedores[0]['participacion_pct']:.1f} %" if todos_proveedores else "0.0 %",
                    "unidad": "%",
                    "subtexto": todos_proveedores[0]["proveedor"] if todos_proveedores else "Sin compras en el periodo",
                },
                {
                    "clave": "comp_reposicion",
                    "nombre": "Insumos bajo mínimo",
                    "valor": len(todos_reposicion),
                    "valor_formateado": str(len(todos_reposicion)),
                    "unidad": "insumos",
                    "subtexto": (
                        f"Reposición estimada: {_formato_cop(costo_total_reposicion)}"
                        if puede_ver_rentabilidad
                        else "Revisar reposición de inventario"
                    ),
                },
            ]
        )

        return {
            "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "nota_estados_compra": _nota_estados_compra().replace("Costos de reventa", "Egresos y compras"),
            "kpis": kpis,
            "egresos_por_mes": egresos_por_mes,
            "concentracion_proveedores": todos_proveedores[:10],
            "todos_proveedores": todos_proveedores,
            "variacion_precios_insumos": variacion_precios[:10],
            "insumos_reposicion": todos_reposicion[:10],
            "todos_insumos_reposicion": todos_reposicion,
        }

    # =========================================================================
    # PESTAÑA F: CLIENTES
    # =========================================================================

    def obtener_tab_clientes(
        self,
        *,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        linea: str = "todo",
        categoria_id: int | None = None,
        canal: str = "todos",
    ) -> dict[str, Any]:
        hoy, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                variantes = self.base_repo._cargar_catalogo_variantes(cursor)

                # 1. Histórico completo de compras completadas por usuario (para nuevo vs recurrente e inactivos >60d)
                cursor.execute(
                    """
                    SELECT
                        v.id_usuario,
                        MIN(v.fecha) AS primera_compra,
                        MAX(v.fecha) AS ultima_compra,
                        COUNT(DISTINCT v.id_venta)::int AS pedidos_historicos,
                        COALESCE(SUM(v.costo_total), 0)::float8 AS total_historico
                    FROM public.tb_ventas v
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
                    GROUP BY v.id_usuario;
                    """
                )
                hist_por_usuario = {int(r["id_usuario"]): r for r in cursor.fetchall()}

                # 2. Usuarios con rol Cliente (para inactivos y registrados que nunca han comprado)
                cursor.execute(
                    """
                    SELECT
                        u.id_usuario,
                        concat_ws(' ', u.nombres, u.apellidos) AS nombre,
                        COALESCE(u.correo, '') AS correo,
                        COALESCE(u.telefono, '') AS telefono,
                        LOWER(BTRIM(COALESCE(r.nombre, ''))) AS rol_norm,
                        LOWER(BTRIM(COALESCE(u.estado::text, 'activo'))) AS estado_norm
                    FROM public.tb_usuario u
                    LEFT JOIN public.tb_roles r ON r.id_rol = u.id_rol;
                    """
                )
                usuarios_map = {int(r["id_usuario"]): r for r in cursor.fetchall()}

                # 3. Ventas completadas en el periodo con detalle (para filtros globales)
                cursor.execute(
                    """
                    SELECT
                        v.id_venta,
                        v.id_usuario,
                        v.fecha,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                        dv.id_producto_vari,
                        COALESCE(dv.cantidad, 0)::int AS cantidad,
                        COALESCE(dv.precio_unitario, 0)::float8 AS precio_unitario
                    FROM public.tb_ventas v
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    JOIN public.tb_det_ventas dv ON dv.id_ventas = v.id_venta
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada';
                    """,
                    (f_desde, f_hasta),
                )
                filas_ventas = cursor.fetchall()

                # 4. Devoluciones en periodo por usuario
                cursor.execute(
                    """
                    SELECT
                        v.id_usuario,
                        dv.id_producto_vari,
                        COALESCE(v.origen_creacion, 'panel_admin') AS origen_creacion,
                        COALESCE(d.monto_reembolso, 0)::float8 AS monto_reembolso
                    FROM public.tb_devoluciones d
                    JOIN public.tb_det_ventas dv ON dv.id_det_venta = d.id_det_venta
                    JOIN public.tb_ventas v ON v.id_venta = dv.id_ventas
                    JOIN public.tb_estado_comp ec ON ec.id_estado_comp = v.id_estado_comp
                    WHERE v.fecha >= %s
                      AND v.fecha <= %s
                      AND LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'completada'
                      AND LOWER(BTRIM(COALESCE(d.estado, ''))) NOT IN ('cancelada', 'anulada', 'rechazada');
                    """,
                    (f_desde, f_hasta),
                )
                filas_dev = cursor.fetchall()

        def _es_cliente_real(uid: int) -> bool:
            u = usuarios_map.get(uid)
            if not u or u["rol_norm"] != "cliente":
                return False
            if "cliente general" in u["nombre"].strip().lower():
                return False
            return True

        reemb_por_usr: dict[int, float] = {}
        for d in filas_dev:
            if not self._cumple_canal(d["origen_creacion"], canal_norm):
                continue
            if not self._filtrar_var(d["id_producto_vari"], variantes, linea_norm, categoria_id):
                continue
            uid = int(d["id_usuario"])
            if not _es_cliente_real(uid):
                continue
            reemb_por_usr[uid] = reemb_por_usr.get(uid, 0.0) + float(d["monto_reembolso"] or 0.0)

        clientes_periodo: dict[int, dict[str, Any]] = {}
        ventas_internas_ids: set[int] = set()
        for r in filas_ventas:
            if not self._cumple_canal(r["origen_creacion"], canal_norm):
                continue
            if not self._filtrar_var(r["id_producto_vari"], variantes, linea_norm, categoria_id):
                continue
            uid = int(r["id_usuario"])
            uinfo = usuarios_map.get(uid)
            if not uinfo or uinfo["rol_norm"] != "cliente":
                ventas_internas_ids.add(int(r["id_venta"]))
                continue
            nombre = uinfo["nombre"].strip() or f"Cliente #{uid}"
            if "cliente general" in nombre.lower():
                continue
            if uid not in clientes_periodo:
                clientes_periodo[uid] = {
                    "id": uid,
                    "cliente": nombre,
                    "correo": uinfo["correo"],
                    "pedidos_ids": set(),
                    "unidades": 0,
                    "ingreso_bruto": 0.0,
                    "ultima_fecha": r["fecha"],
                }
            c_acc = clientes_periodo[uid]
            c_acc["pedidos_ids"].add(int(r["id_venta"]))
            c_acc["unidades"] += int(r["cantidad"] or 0)
            c_acc["ingreso_bruto"] += int(r["cantidad"] or 0) * float(r["precio_unitario"] or 0.0)
            if r["fecha"] and (c_acc["ultima_fecha"] is None or r["fecha"] > c_acc["ultima_fecha"]):
                c_acc["ultima_fecha"] = r["fecha"]

        clientes_nuevos = 0
        clientes_recurrentes = 0
        todos_clientes: list[dict[str, Any]] = []
        for uid, c in clientes_periodo.items():
            ing = max(0.0, c["ingreso_bruto"] - reemb_por_usr.get(uid, 0.0))
            n_ped = len(c["pedidos_ids"])
            hist = hist_por_usuario.get(uid)
            es_recurrente = bool(hist and int(hist["pedidos_historicos"]) >= 2)
            if es_recurrente:
                clientes_recurrentes += 1
            else:
                clientes_nuevos += 1
            todos_clientes.append(
                {
                    "id": uid,
                    "cliente": c["cliente"],
                    "correo": c["correo"],
                    "pedidos": n_ped,
                    "unidades": c["unidades"],
                    "ingreso_real": round(ing, 2),
                    "ticket_promedio": round(ing / n_ped, 2) if n_ped > 0 else 0.0,
                    "ultima_compra": _formato_fecha_corta(c["ultima_fecha"]),
                    "tipo": "Recurrente" if es_recurrente else "Nuevo",
                }
            )
        todos_clientes.sort(key=lambda x: x["ingreso_real"], reverse=True)

        total_compradores = len(todos_clientes)
        tasa_recompra = round((clientes_recurrentes / total_compradores) * 100.0, 1) if total_compradores > 0 else 0.0

        # Clientes inactivos (> 60 días sin comprar) — solo rol Cliente
        hace_60 = hoy - timedelta(days=60)
        todos_inactivos: list[dict[str, Any]] = []
        for uid, h in hist_por_usuario.items():
            if not _es_cliente_real(uid):
                continue
            uinfo = usuarios_map[uid]
            nom = uinfo["nombre"].strip()
            ult = h["ultima_compra"]
            if ult and ult < hace_60:
                todos_inactivos.append(
                    {
                        "id": uid,
                        "cliente": nom,
                        "correo": uinfo["correo"],
                        "telefono": uinfo["telefono"],
                        "pedidos_historicos": int(h["pedidos_historicos"] or 0),
                        "total_historico": round(float(h["total_historico"] or 0.0), 2),
                        "ultima_compra": _formato_fecha_corta(ult),
                        "dias_sin_comprar": (hoy - ult).days,
                    }
                )
        todos_inactivos.sort(key=lambda x: x["total_historico"], reverse=True)

        # Clientes registrados que nunca han comprado (rol Cliente, activos, excluye Cliente General)
        total_clientes_registrados = 0
        todos_sin_compras: list[dict[str, Any]] = []
        for uid, u in usuarios_map.items():
            if u["rol_norm"] != "cliente":
                continue
            if u["estado_norm"] not in ("activo", "true", "t", "1"):
                continue
            nom = u["nombre"].strip()
            if "cliente general" in nom.lower():
                continue
            total_clientes_registrados += 1
            if uid not in hist_por_usuario:
                todos_sin_compras.append(
                    {
                        "id": uid,
                        "cliente": nom or f"Cliente #{uid}",
                        "correo": u["correo"],
                        "telefono": u["telefono"],
                    }
                )
        todos_sin_compras.sort(key=lambda x: x["cliente"])

        kpis = [
            {
                "clave": "cli_compradores",
                "nombre": "Clientes que compraron",
                "valor": total_compradores,
                "valor_formateado": str(total_compradores),
                "unidad": "clientes",
                "subtexto": f"{clientes_nuevos} nuevo(s) · {clientes_recurrentes} recurrente(s) (de {total_clientes_registrados} registrados)",
            },
            {
                "clave": "cli_recompra",
                "nombre": "Tasa de recompra",
                "valor": tasa_recompra,
                "valor_formateado": f"{tasa_recompra:.1f} %",
                "unidad": "%",
                "subtexto": "Clientes con 2 o más pedidos completados",
            },
            {
                "clave": "cli_inactivos",
                "nombre": "Clientes inactivos (+60 días)",
                "valor": len(todos_inactivos),
                "valor_formateado": str(len(todos_inactivos)),
                "unidad": "clientes",
                "subtexto": "Compraron antes y llevan más de 60 días sin volver",
            },
            {
                "clave": "cli_sin_compras",
                "nombre": "Registrados sin compras",
                "valor": len(todos_sin_compras),
                "valor_formateado": str(len(todos_sin_compras)),
                "unidad": "clientes",
                "subtexto": f"De {total_clientes_registrados} clientes registrados activos",
            },
        ]

        return {
            "periodo_label": f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "nota_clientes_nuevos": (
                "Solo incluye usuarios con rol Cliente (excluye usuarios internos y Cliente General). "
                "Como tb_usuario no guarda fecha_registro, un cliente es 'Recurrente' si tiene 2 o más pedidos completados y 'Nuevo' si tiene 1."
            ),
            "ventas_usuarios_internos": len(ventas_internas_ids),
            "total_clientes_registrados": total_clientes_registrados,
            "kpis": kpis,
            "clientes_nuevos": clientes_nuevos,
            "clientes_recurrentes": clientes_recurrentes,
            "tasa_recompra_pct": tasa_recompra,
            "top_clientes": todos_clientes[:10],
            "todos_clientes": todos_clientes,
            "clientes_inactivos": todos_inactivos[:10],
            "todos_inactivos": todos_inactivos,
            "clientes_sin_compras": todos_sin_compras[:10],
            "todos_sin_compras": todos_sin_compras,
        }
