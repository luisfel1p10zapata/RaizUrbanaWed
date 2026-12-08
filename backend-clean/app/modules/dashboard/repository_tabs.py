"""Consultas de solo lectura para las pestañas B, C, D, E y Clientes del Dashboard.

Delegadas a las funciones SQL STABLE en Supabase (migración 006_dashboard_funciones.sql).
El control de roles (ocultar costos, ganancia bruta, margen y egresos a no-Administradores)
permanece aquí en el backend Python.
"""

from datetime import date
from typing import Any

from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection
from app.modules.dashboard.repository import (
    DashboardRepository,
    ESTADOS_COMPRA_EGRESO_LABELS,
    NOTA_GANANCIA_BRUTA,
    NOTA_MARGEN_BRUTO,
    _formato_cop,
    _formato_fecha_corta,
    _formato_pct,
    _hoy_colombia,
)

NOTA_GANANCIA_ACCESORIOS = (
    f"{NOTA_GANANCIA_BRUTA} El costo de producción solo incluye insumos; no incluye mano de obra."
)
NOTA_MARGEN_ACCESORIOS = (
    f"{NOTA_MARGEN_BRUTO} El costo de producción solo incluye insumos; no incluye mano de obra."
)


def _resolver_fechas(fecha_desde: date | None, fecha_hasta: date | None) -> tuple[date, date, date]:
    hoy = _hoy_colombia()
    f_hasta = fecha_hasta or hoy
    f_desde = fecha_desde or date(hoy.year, 1, 1)
    if f_desde > f_hasta:
        f_desde, f_hasta = f_hasta, f_desde
    return hoy, f_desde, f_hasta


def _nota_estados_compra() -> str:
    estados_txt = ", ".join(ESTADOS_COMPRA_EGRESO_LABELS)
    return (
        f"Los costos de reventa solo cuentan compras en estado {estados_txt} "
        "(no incluyen compras anuladas)."
    )


class DashboardTabsRepository:
    """Invoca funciones SQL de solo lectura en Supabase para las pestañas B, C, D, E y Clientes."""

    def __init__(self, base_repo: DashboardRepository | None = None):
        self.base_repo = base_repo if base_repo is not None else DashboardRepository()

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
        _, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT public.fn_dashboard_ventas(%s, %s, %s, %s, %s) AS data;",
                    (f_desde, f_hasta, linea_norm, categoria_id, canal_norm),
                )
                row = cursor.fetchone()
                raw = (row or {}).get("data") or {}

        todos_productos = raw.get("todos_productos") or []
        if not puede_ver_rentabilidad:
            todos_productos = [
                {
                    **p,
                    "costo_vendido": None,
                    "ganancia_bruta": None,
                    "margen_bruto_pct": None,
                }
                for p in todos_productos
            ]

        return {
            "periodo_label": raw.get("periodo_label") or f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "linea_filtro": linea_norm,
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "cobertura_costo_pct": raw.get("cobertura_costo_pct", 0.0),
            "ingreso_con_costo": raw.get("ingreso_con_costo", 0.0),
            "ingreso_real_total": raw.get("ingreso_real_total", 0.0),
            "pedidos_completados": raw.get("pedidos_completados", 0),
            "resumen_canales": raw.get("resumen_canales") or [],
            "ventas_por_mes": raw.get("ventas_por_mes") or [],
            "ventas_por_dia_semana": raw.get("ventas_por_dia_semana") or [],
            "metodos_pago": raw.get("metodos_pago") or [],
            "estados_venta": raw.get("estados_venta") or [],
            "mercado_pago": raw.get("mercado_pago") or {},
            "cancelaciones": raw.get("cancelaciones") or {},
            "embudo_carritos": raw.get("embudo_carritos") or {},
            "devoluciones": raw.get("devoluciones") or {},
            "top_productos": todos_productos[:10],
            "todos_productos": todos_productos,
            "ropa_rendimiento_variantes": raw.get("ropa_rendimiento_variantes") or [],
            "accesorios_rendimiento_variantes": raw.get("accesorios_rendimiento_variantes") or [],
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
        _, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT public.fn_dashboard_ropa(%s, %s, %s, %s, %s) AS data;",
                    (f_desde, f_hasta, linea_norm, categoria_id, canal_norm),
                )
                row = cursor.fetchone()
                raw = (row or {}).get("data") or {}

        periodo_label = raw.get("periodo_label") or f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}"

        if raw.get("excluida_por_filtro"):
            return {
                "periodo_label": periodo_label,
                "puede_ver_rentabilidad": puede_ver_rentabilidad,
                "excluida_por_filtro": True,
                "mensaje_filtro": raw.get("mensaje_filtro"),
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
                    "nota_formula": "Porcentaje vendido del total disponible (vendido + inventario actual).",
                    "productos": [],
                    "todos_productos": [],
                },
                "por_talla": [],
                "por_color": [],
                "inmovilizado_30d": [],
                "inmovilizado_60d": [],
                "inmovilizado_90d": [],
            }

        ingreso_real = float(raw.get("ingreso_real") or 0.0)
        ingreso_cc = float(raw.get("ingreso_con_costo") or 0.0)
        cobertura = float(raw.get("cobertura_costo_pct") or 0.0)
        stock_total = int(raw.get("stock_total") or 0)
        valor_inv = float(raw.get("valor_inventario") or 0.0)
        pedidos = int(raw.get("pedidos") or 0)
        unidades_vendidas = int(raw.get("unidades_vendidas") or 0)
        ganancia_bruta = raw.get("ganancia_bruta")
        margen_bruto = raw.get("margen_bruto_pct")

        sub_cob = (
            f"Calculado con {_formato_cop(ingreso_cc)} de ventas con costo registrado ({_formato_pct(cobertura)} del ingreso real)"
            if ingreso_real > 0
            else "Sin ventas de ropa en el periodo"
        )
        kpis: list[dict[str, Any]] = [
            {
                "clave": "ropa_ingreso",
                "nombre": "Ingreso real (Ropa)",
                "valor": round(ingreso_real, 2),
                "valor_formateado": _formato_cop(ingreso_real),
                "unidad": "COP",
                "subtexto": f"{pedidos} pedido(s) · {unidades_vendidas} unidad(es)",
            },
            {
                "clave": "ropa_stock",
                "nombre": "Inventario actual (Ropa)",
                "valor": stock_total,
                "valor_formateado": f"{stock_total:,}".replace(",", "."),
                "unidad": "uds",
                "subtexto": (
                    f"Valor estimado del inventario: {_formato_cop(valor_inv)}"
                    if puede_ver_rentabilidad
                    else "Unidades disponibles para la venta"
                ),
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
                        "tooltip": NOTA_MARGEN_BRUTO,
                        "subtexto": sub_cob,
                    },
                ]
            )

        todos_margen = raw.get("todos_margen_productos") or []
        if not puede_ver_rentabilidad:
            todos_margen = [
                {
                    **m,
                    "costo_vendido": None,
                    "ganancia_bruta": None,
                    "margen_bruto_pct": None,
                }
                for m in todos_margen
            ]

        st_raw = raw.get("sell_through") or {}
        st_todos = st_raw.get("todos_productos") or []

        return {
            "periodo_label": periodo_label,
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "excluida_por_filtro": False,
            "mensaje_filtro": None,
            "nota_estados_compra": _nota_estados_compra(),
            "nota_ganancia_bruta": NOTA_GANANCIA_BRUTA,
            "kpis": kpis,
            "cobertura_costo_pct": cobertura,
            "ingreso_con_costo": round(ingreso_cc, 2),
            "ingreso_real": round(ingreso_real, 2),
            "margen_productos": todos_margen[:10],
            "todos_margen_productos": todos_margen,
            "sell_through": {
                "total_vendidas": st_raw.get("total_vendidas", 0),
                "total_stock": st_raw.get("total_stock", 0),
                "total_disponible": st_raw.get("total_disponible", 0),
                "sell_through_total_pct": st_raw.get("sell_through_total_pct", 0.0),
                "nota_formula": (
                    st_raw.get("nota_formula") or "Porcentaje vendido del total disponible (vendido + inventario actual)."
                ).replace("stock actual", "inventario actual"),
                "productos": st_todos[:10],
                "todos_productos": st_todos,
            },
            "por_talla": raw.get("por_talla") or [],
            "por_color": raw.get("por_color") or [],
            "inmovilizado_30d": raw.get("inmovilizado_30d") or [],
            "inmovilizado_60d": raw.get("inmovilizado_60d") or [],
            "inmovilizado_90d": raw.get("inmovilizado_90d") or [],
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
        _, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT public.fn_dashboard_accesorios(%s, %s, %s, %s, %s) AS data;",
                    (f_desde, f_hasta, linea_norm, categoria_id, canal_norm),
                )
                row = cursor.fetchone()
                raw = (row or {}).get("data") or {}

        periodo_label = raw.get("periodo_label") or f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}"

        if raw.get("excluida_por_filtro"):
            return {
                "periodo_label": periodo_label,
                "puede_ver_rentabilidad": puede_ver_rentabilidad,
                "excluida_por_filtro": True,
                "mensaje_filtro": raw.get("mensaje_filtro"),
                "nota_ganancia_bruta": NOTA_GANANCIA_ACCESORIOS,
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

        ingreso_real = float(raw.get("ingreso_real") or 0.0)
        ingreso_cc = float(raw.get("ingreso_con_costo") or 0.0)
        cobertura = float(raw.get("cobertura_costo_pct") or 0.0)
        pedidos = int(raw.get("pedidos") or 0)
        unidades_vendidas = int(raw.get("unidades_vendidas") or 0)
        ganancia_bruta = raw.get("ganancia_bruta")
        margen_bruto = raw.get("margen_bruto_pct")
        ordenes = raw.get("ordenes_resumen") or {}

        sub_cob = (
            f"Calculado con {_formato_cop(ingreso_cc)} de ventas con costo registrado ({_formato_pct(cobertura)} del ingreso real)"
            if ingreso_real > 0
            else "Sin ventas de accesorios en el periodo"
        )
        kpis: list[dict[str, Any]] = [
            {
                "clave": "acc_ingreso",
                "nombre": "Ingreso real (Accesorios)",
                "valor": round(ingreso_real, 2),
                "valor_formateado": _formato_cop(ingreso_real),
                "unidad": "COP",
                "subtexto": f"{pedidos} pedido(s) · {unidades_vendidas} unidad(es)",
            },
            {
                "clave": "acc_ordenes",
                "nombre": "Órdenes de producción",
                "valor": int(ordenes.get("total") or 0),
                "valor_formateado": str(int(ordenes.get("total") or 0)),
                "unidad": "órdenes",
                "subtexto": f"{int(ordenes.get('finalizadas') or 0)} finalizada(s) · {int(ordenes.get('retrasadas') or 0)} retrasada(s)",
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
                        "tooltip": NOTA_GANANCIA_ACCESORIOS,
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

        todos_cp = raw.get("todos_costo_vs_precio") or []
        if not puede_ver_rentabilidad:
            todos_cp = [
                {
                    **item,
                    "costo_produccion": None,
                    "ganancia_unitaria": None,
                    "margen_bruto_pct": None,
                }
                for item in todos_cp
            ]

        todos_pv = raw.get("todos_produccion_vs_ventas") or []
        toda_cap = raw.get("toda_capacidad_fabricacion") or []
        todos_ins = raw.get("todos_insumos") or []

        return {
            "periodo_label": periodo_label,
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "excluida_por_filtro": False,
            "mensaje_filtro": None,
            "nota_ganancia_bruta": NOTA_GANANCIA_ACCESORIOS,
            "kpis": kpis,
            "cobertura_costo_pct": cobertura,
            "ingreso_con_costo": round(ingreso_cc, 2),
            "ingreso_real": round(ingreso_real, 2),
            "costo_vs_precio": todos_cp[:10],
            "todos_costo_vs_precio": todos_cp,
            "produccion_vs_ventas": todos_pv[:10],
            "todos_produccion_vs_ventas": todos_pv,
            "capacidad_fabricacion": toda_cap[:10],
            "toda_capacidad_fabricacion": toda_cap,
            "no_conformes": raw.get("no_conformes") or {},
            "bajas_insumos": raw.get("bajas_insumos") or {},
            "ordenes_resumen": ordenes,
            "insumos_criticos": todos_ins[:10],
            "todos_insumos": todos_ins,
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
        _, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT public.fn_dashboard_compras(%s, %s, %s, %s) AS data;",
                    (f_desde, f_hasta, linea_norm, categoria_id),
                )
                row = cursor.fetchone()
                raw = (row or {}).get("data") or {}

        total_egresos = float(raw.get("total_egresos") or 0.0)
        total_terminados = float(raw.get("total_terminados") or 0.0)
        total_insumos = float(raw.get("total_insumos") or 0.0)
        total_compras = int(raw.get("total_compras") or 0)
        costo_total_reposicion = float(raw.get("costo_total_reposicion") or 0.0)

        egresos_por_mes = raw.get("egresos_por_mes") or []
        todos_proveedores = raw.get("todos_proveedores") or []
        variacion_precios = raw.get("variacion_precios_insumos") or []
        todos_reposicion = raw.get("todos_insumos_reposicion") or []

        if not puede_ver_rentabilidad:
            egresos_por_mes = [
                {
                    **m,
                    "egresos_ropa": 0.0,
                    "egresos_insumos": 0.0,
                    "total_egresos": 0.0,
                }
                for m in egresos_por_mes
            ]
            todos_proveedores = [{**p, "monto": None} for p in todos_proveedores]
            variacion_precios = [
                {
                    **vp,
                    "precio_inicial": None,
                    "precio_reciente": None,
                    "variacion_pct": None,
                }
                for vp in variacion_precios
            ]
            todos_reposicion = [
                {
                    **r,
                    "precio_unitario": None,
                    "costo_reposicion": None,
                }
                for r in todos_reposicion
            ]

        kpis: list[dict[str, Any]] = []
        if puede_ver_rentabilidad:
            kpis.append(
                {
                    "clave": "comp_egresos",
                    "nombre": "Gastos en compras",
                    "valor": round(total_egresos, 2),
                    "valor_formateado": _formato_cop(total_egresos),
                    "unidad": "COP",
                    "subtexto": f"Productos terminados: {_formato_cop(total_terminados)} · Insumos: {_formato_cop(total_insumos)}",
                }
            )
        kpis.extend(
            [
                {
                    "clave": "comp_cantidad",
                    "nombre": "Compras registradas",
                    "valor": total_compras,
                    "valor_formateado": str(total_compras),
                    "unidad": "compras",
                    "subtexto": f"{len(todos_proveedores)} proveedor(es) activo(s) en el periodo",
                },
                {
                    "clave": "comp_concentracion",
                    "nombre": "Proveedor principal",
                    "valor": todos_proveedores[0]["participacion_pct"] if todos_proveedores else 0.0,
                    "valor_formateado": _formato_pct(float(todos_proveedores[0]["participacion_pct"])) if todos_proveedores else "0,0 %",
                    "unidad": "%",
                    "subtexto": todos_proveedores[0]["proveedor"] if todos_proveedores else "Sin compras en el periodo",
                },
                {
                    "clave": "comp_reposicion",
                    "nombre": "Insumos por debajo del mínimo",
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
            "periodo_label": raw.get("periodo_label") or f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "puede_ver_rentabilidad": puede_ver_rentabilidad,
            "nota_estados_compra": _nota_estados_compra().replace("Los costos de reventa", "Los gastos en compras"),
            "kpis": kpis,
            "egresos_por_mes": egresos_por_mes,
            "concentracion_proveedores": todos_proveedores[:10],
            "todos_proveedores": todos_proveedores,
            "variacion_precios_insumos": variacion_precios[:10],
            "insumos_reposicion": todos_reposicion[:10],
            "todos_insumos_reposicion": todos_reposicion,
        }

    # =========================================================================
    # CLIENTES (usado en Resumen ejecutivo: Top clientes por valor)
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
        _, f_desde, f_hasta = _resolver_fechas(fecha_desde, fecha_hasta)
        linea_norm = linea if linea in ("todo", "ropa", "accesorios") else "todo"
        canal_norm = canal if canal in ("todos", "web", "fisico") else "todos"

        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    "SELECT public.fn_dashboard_clientes(%s, %s, %s, %s, %s) AS data;",
                    (f_desde, f_hasta, linea_norm, categoria_id, canal_norm),
                )
                row = cursor.fetchone()
                raw = (row or {}).get("data") or {}

        todos_clientes = raw.get("todos_clientes") or []
        todos_inactivos = raw.get("todos_inactivos") or []
        todos_sin_compras = raw.get("todos_sin_compras") or []
        total_compradores = len(todos_clientes)
        clientes_nuevos = int(raw.get("clientes_nuevos") or 0)
        clientes_recurrentes = int(raw.get("clientes_recurrentes") or 0)
        tasa_recompra = float(raw.get("tasa_recompra_pct") or 0.0)
        total_clientes_registrados = int(raw.get("total_clientes_registrados") or 0)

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
                "nombre": "Clientes que volvieron a comprar",
                "valor": tasa_recompra,
                "valor_formateado": _formato_pct(tasa_recompra),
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
            "periodo_label": raw.get("periodo_label") or f"{_formato_fecha_corta(f_desde)} – {_formato_fecha_corta(f_hasta)}",
            "nota_clientes_nuevos": (
                "Solo incluye usuarios con rol Cliente (excluye usuarios internos y Cliente General). "
                "Un cliente es 'Recurrente' si tiene 2 o más pedidos completados y 'Nuevo' si tiene 1."
            ),
            "ventas_usuarios_internos": int(raw.get("ventas_usuarios_internos") or 0),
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
