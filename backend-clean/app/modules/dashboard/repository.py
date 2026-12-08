"""Repositorio PostgreSQL de solo lectura (funciones SQL en Supabase) para el Dashboard.

Toda la agregación pesada se ejecuta en Supabase mediante funciones STABLE de solo lectura
(migración 006_dashboard_funciones.sql):
- Ingreso real = ventas 'Completada' menos reembolsos válidos en tb_devoluciones.
- Costos de venta = tb_det_ventas.costo_unitario congelado al registrar la venta.
- Clasificación de línea = tb_productos.tipo_abastecimiento ('reventa' | 'fabricado').
- Egresos y costos de reventa = únicamente compras en estado 'Registrada'.
- El control de roles (ocultar costos, ganancia y margen a no-Administradores) permanece aquí en el backend.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection


# ==============================================================================
# CONSTANTE ÚNICA DE ESTADOS DE COMPRA CONTADOS EN EGRESOS Y COSTOS DE REVENTA
# Tras migración 001, las compras vigentes tienen únicamente el estado Registrada.
# ==============================================================================
ESTADOS_COMPRA_EGRESO: tuple[str, ...] = ("registrada",)
ESTADOS_COMPRA_EGRESO_LABELS: tuple[str, ...] = ("Registrada",)

NOTA_GANANCIA_BRUTA = (
    "Ventas menos el costo de los productos vendidos (compras de ropa e insumos "
    "de accesorios). No incluye sueldos, servicios ni otros gastos operativos."
)

MARGEN_BAJO_UMBRAL_PCT = 25.0
DIAS_PAGO_PENDIENTE_ALERTA = 3
DIAS_SIN_VENTAS_ROPA_ALERTA = 60
STOCK_BAJO_VARIANTE_UMBRAL = 5


def _hoy_colombia() -> date:
    try:
        tz = ZoneInfo("America/Bogota")
    except ZoneInfoNotFoundError:
        tz = timezone(timedelta(hours=-5))
    return datetime.now(tz).date()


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
    return f"{float(valor):.1f} %"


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
    """Invoca las funciones SQL de solo lectura de Supabase y aplica control de roles en Python."""

    def _construir_alertas(
        self,
        *,
        alertas_raw: dict[str, Any],
        actual: dict[str, Any],
        puede_ver_rentabilidad: bool,
        permisos_norm: set[str],
    ) -> list[dict[str, Any]]:
        alertas: list[dict[str, Any]] = []
        acceso_total = "acceso total" in permisos_norm
        puede_inv = acceso_total or bool({"insumos", "productos", "control de existencias", "inventario"} & permisos_norm)
        puede_prod = acceso_total or bool({"orden de produccion", "produccion"} & permisos_norm)
        puede_ventas = acceso_total or ("ventas" in permisos_norm)

        if puede_inv:
            insumos_bajos = alertas_raw.get("insumos_bajo_minimo") or []
            if insumos_bajos:
                hay_agotados = any(int(r.get("stock") or 0) <= 0 for r in insumos_bajos)
                filas_ins = [
                    {
                        "insumo": r["insumo"],
                        "stock": int(r.get("stock") or 0),
                        "minimo": int(r.get("minimo") or 0),
                        "capacidad": r.get("capacidad") or "Sin ficha asignada",
                        "costo_reposicion": round(float(r.get("costo_reposicion") or 0.0), 2),
                    }
                    for r in insumos_bajos
                ]
                alertas.append(
                    {
                        "id": "insumos_bajo_minimo",
                        "prioridad": "urgente" if hay_agotados or len(filas_ins) >= 3 else "atencion",
                        "categoria": "Insumos",
                        "titulo": f"{len(filas_ins)} insumo(s) bajo el stock mínimo",
                        "descripcion": f"Insumo más crítico: {filas_ins[0]['insumo']} (stock: {filas_ins[0]['stock']} / mín.: {filas_ins[0]['minimo']} · {filas_ins[0]['capacidad']}).",
                        "accion_sugerida": "Generar orden de compra de insumos prioritarios para no frenar producción.",
                        "cantidad": len(filas_ins),
                        "valor_impacto": round(sum(f["costo_reposicion"] for f in filas_ins), 2),
                        "columnas": [
                            {"key": "insumo", "label": "Insumo", "tipo": "texto"},
                            {"key": "stock", "label": "Stock actual", "tipo": "numero"},
                            {"key": "minimo", "label": "Stock mínimo", "tipo": "numero"},
                            {"key": "capacidad", "label": "Fabricación restante", "tipo": "texto"},
                            {"key": "costo_reposicion", "label": "Reposición mín. (COP)", "tipo": "moneda"},
                        ],
                        "filas": filas_ins,
                    }
                )

            filas_alta_rot = alertas_raw.get("alta_venta_poco_stock") or []
            if filas_alta_rot:
                hay_cero = any(int(r.get("stock") or 0) <= 0 for r in filas_alta_rot)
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

            filas_sin_venta = alertas_raw.get("ropa_sin_ventas_60d") or []
            if filas_sin_venta:
                valor_inmov = round(sum(float(f.get("valor_inmovilizado") or 0.0) for f in filas_sin_venta), 2)
                alertas.append(
                    {
                        "id": "ropa_sin_ventas_60d",
                        "prioridad": "atencion",
                        "categoria": "Ropa",
                        "titulo": f"{len(filas_sin_venta)} referencia(s) de ropa sin ventas en 60 días",
                        "descripcion": f"Capital inmovilizado: {_formato_cop(valor_inmov)} en inventario sin rotación reciente.",
                        "accion_sugerida": "Lanzar promoción dirigida, combo o liquidación para liberar liquidez.",
                        "cantidad": len(filas_sin_venta),
                        "valor_impacto": valor_inmov,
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

            sin_foto = alertas_raw.get("productos_sin_foto") or []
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
                        "filas": sin_foto,
                    }
                )

        # SOLO Administrador: alertas de rentabilidad (margen bajo y ventas sin costo)
        if puede_ver_rentabilidad:
            filas_margen_bajo = alertas_raw.get("accesorios_margen_bajo") or []
            if filas_margen_bajo:
                alertas.append(
                    {
                        "id": "accesorio_margen_bajo",
                        "prioridad": "urgente" if float(filas_margen_bajo[0]["margen_pct"]) < 15 else "atencion",
                        "categoria": "Rentabilidad",
                        "titulo": f"{len(filas_margen_bajo)} accesorio(s) con margen bruto menor al {MARGEN_BAJO_UMBRAL_PCT:.0f} %",
                        "descripcion": f"Menor margen: {filas_margen_bajo[0]['producto']} ({float(filas_margen_bajo[0]['margen_pct']):.1f} %).",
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

            detalle_sin_costo = actual.get("detalle_sin_costo") or []
            ingreso_sin_costo = float(actual.get("ingreso_sin_costo") or 0.0)
            if ingreso_sin_costo > 0 and detalle_sin_costo:
                alertas.append(
                    {
                        "id": "ventas_sin_costo_registrado",
                        "prioridad": "atencion",
                        "categoria": "Rentabilidad",
                        "titulo": f"Hay {_formato_cop(ingreso_sin_costo)} en ventas sin costo registrado",
                        "descripcion": (
                            f"{len(detalle_sin_costo)} producto(s)/variante(s) vendido(s) en el periodo "
                            "no tienen costo de compra o producción registrado, por lo que no entran en la ganancia bruta."
                        ),
                        "accion_sugerida": (
                            "Registra la compra correspondiente (ropa) o los costos de orden de producción (accesorios) "
                            "para completar la cobertura de rentabilidad."
                        ),
                        "cantidad": len(detalle_sin_costo),
                        "valor_impacto": ingreso_sin_costo,
                        "columnas": [
                            {"key": "producto", "label": "Producto", "tipo": "texto"},
                            {"key": "variante", "label": "Variante", "tipo": "badge"},
                            {"key": "linea", "label": "Línea", "tipo": "texto"},
                            {"key": "unidades", "label": "Unidades", "tipo": "numero"},
                            {"key": "ventas_sin_costo", "label": "Ventas sin costo (COP)", "tipo": "moneda"},
                            {"key": "como_completar", "label": "Cómo completarlo", "tipo": "texto"},
                        ],
                        "filas": detalle_sin_costo,
                    }
                )

        if puede_prod:
            filas_ret = alertas_raw.get("ordenes_retrasadas") or []
            if filas_ret:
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

        if puede_ventas:
            filas_pend = alertas_raw.get("pagos_pendientes") or []
            if filas_pend:
                monto_pend = round(sum(float(r.get("total") or 0.0) for r in filas_pend), 2)
                alertas.append(
                    {
                        "id": "pagos_pendientes_vencidos",
                        "prioridad": "urgente" if int(filas_pend[0]["dias"]) >= 7 else "atencion",
                        "categoria": "Ventas",
                        "titulo": f"{len(filas_pend)} pago(s) pendiente(s) con más de {DIAS_PAGO_PENDIENTE_ALERTA} días",
                        "descripcion": f"Total por cobrar rezagado: {_formato_cop(monto_pend)} (más antiguo: {filas_pend[0]['dias']} días).",
                        "accion_sugerida": "Confirmar pagos en Ventas, verificar Mercado Pago o cancelar pedidos vencidos para liberar stock.",
                        "cantidad": len(filas_pend),
                        "valor_impacto": monto_pend,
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

        orden_prio = {"urgente": 0, "atencion": 1}
        alertas.sort(key=lambda a: (orden_prio.get(a["prioridad"], 2), -float(a.get("valor_impacto") or 0), -int(a.get("cantidad") or 0)))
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
                cursor.execute(
                    "SELECT public.fn_dashboard_resumen(%s, %s, %s, %s, %s) AS data;",
                    (f_desde, f_hasta, linea_norm, categoria_id, canal_norm),
                )
                row = cursor.fetchone()
                raw = (row or {}).get("data") or {}

        actual = raw.get("actual") or {}
        anterior = raw.get("anterior") or {}
        categorias = raw.get("categorias") or []
        flujo_caja = raw.get("flujo_caja") or []
        alertas_raw = raw.get("alertas_raw") or {}

        alertas = self._construir_alertas(
            alertas_raw=alertas_raw,
            actual=actual,
            puede_ver_rentabilidad=puede_ver_rentabilidad,
            permisos_norm=permisos_set,
        )

        # Construcción de KPIs con variación vs. periodo anterior de igual duración
        kpis: list[dict[str, Any]] = []

        var_ing, lbl_ing, tend_ing = _calcular_variacion(actual.get("ingreso_real"), anterior.get("ingreso_real"))
        kpis.append(
            {
                "clave": "ingreso_real",
                "nombre": "Ingreso real",
                "valor": actual.get("ingreso_real", 0.0),
                "valor_formateado": _formato_cop(actual.get("ingreso_real", 0.0)),
                "unidad": "COP",
                "valor_anterior": anterior.get("ingreso_real", 0.0),
                "variacion_pct": var_ing,
                "variacion_label": lbl_ing,
                "tendencia": tend_ing,
                "disponible": True,
                "tooltip": "Ventas Completadas y Pagadas menos montos reembolsados en devoluciones.",
                "subtexto": (
                    f"Reembolsos descontados: {_formato_cop(actual.get('total_reembolsos', 0.0))}"
                    if float(actual.get("total_reembolsos") or 0.0) > 0
                    else "Completadas y pagadas"
                ),
                "detalle_clave": "pedidos_completados",
            }
        )

        if puede_ver_rentabilidad:
            ing_real = float(actual.get("ingreso_real") or 0.0)
            ing_cc = float(actual.get("ingreso_con_costo") or 0.0)
            cob_pct = float(actual.get("cobertura_costo_pct") or 0.0)
            subtexto_cobertura = (
                f"Calculado sobre {_formato_cop(ing_cc)} de ventas con costo registrado ({cob_pct:.1f} % del ingreso real)"
                if ing_real > 0
                else "Sin ventas completadas en el periodo"
            )

            var_gan, lbl_gan, tend_gan = _calcular_variacion(actual.get("ganancia_bruta"), anterior.get("ganancia_bruta"))
            kpis.append(
                {
                    "clave": "ganancia_bruta",
                    "nombre": "Ganancia bruta",
                    "valor": actual.get("ganancia_bruta"),
                    "valor_formateado": _formato_cop(actual.get("ganancia_bruta")),
                    "unidad": "COP",
                    "valor_anterior": anterior.get("ganancia_bruta"),
                    "variacion_pct": var_gan,
                    "variacion_label": lbl_gan,
                    "tendencia": tend_gan,
                    "disponible": actual.get("ganancia_bruta") is not None,
                    "tooltip": NOTA_GANANCIA_BRUTA,
                    "subtexto": subtexto_cobertura,
                    "detalle_clave": "rentabilidad_linea",
                }
            )

            var_mar, lbl_mar, tend_mar = _calcular_variacion(
                actual.get("margen_bruto_pct"),
                anterior.get("margen_bruto_pct"),
                es_puntos_porcentuales=True,
            )
            kpis.append(
                {
                    "clave": "margen_bruto",
                    "nombre": "Margen bruto %",
                    "valor": actual.get("margen_bruto_pct"),
                    "valor_formateado": _formato_pct(actual.get("margen_bruto_pct")),
                    "unidad": "%",
                    "valor_anterior": anterior.get("margen_bruto_pct"),
                    "variacion_pct": var_mar,
                    "variacion_label": lbl_mar,
                    "tendencia": tend_mar,
                    "disponible": actual.get("margen_bruto_pct") is not None,
                    "tooltip": NOTA_GANANCIA_BRUTA,
                    "subtexto": subtexto_cobertura,
                    "detalle_clave": "rentabilidad_linea",
                }
            )

        var_tkt, lbl_tkt, tend_tkt = _calcular_variacion(actual.get("ticket_promedio"), anterior.get("ticket_promedio"))
        kpis.append(
            {
                "clave": "ticket_promedio",
                "nombre": "Ticket promedio",
                "valor": actual.get("ticket_promedio", 0.0),
                "valor_formateado": _formato_cop(actual.get("ticket_promedio", 0.0)),
                "unidad": "COP",
                "valor_anterior": anterior.get("ticket_promedio", 0.0),
                "variacion_pct": var_tkt,
                "variacion_label": lbl_tkt,
                "tendencia": tend_tkt,
                "disponible": True,
                "tooltip": "Ingreso real dividido entre el número de pedidos completados.",
                "subtexto": "Por pedido completado",
                "detalle_clave": "pedidos_completados",
            }
        )

        var_ped, lbl_ped, tend_ped = _calcular_variacion(actual.get("num_pedidos"), anterior.get("num_pedidos"))
        kpis.append(
            {
                "clave": "num_pedidos",
                "nombre": "Número de pedidos",
                "valor": actual.get("num_pedidos", 0),
                "valor_formateado": str(actual.get("num_pedidos", 0)),
                "unidad": "pedidos",
                "valor_anterior": anterior.get("num_pedidos", 0),
                "variacion_pct": var_ped,
                "variacion_label": lbl_ped,
                "tendencia": tend_ped,
                "disponible": True,
                "tooltip": "Cantidad de ventas en estado Completada dentro del periodo filtrado.",
                "subtexto": "Pedidos completados",
                "detalle_clave": "pedidos_completados",
            }
        )

        var_cob, lbl_cob, tend_cob = _calcular_variacion(actual.get("por_cobrar"), anterior.get("por_cobrar"))
        kpis.append(
            {
                "clave": "por_cobrar",
                "nombre": "Por cobrar",
                "valor": actual.get("por_cobrar", 0.0),
                "valor_formateado": _formato_cop(actual.get("por_cobrar", 0.0)),
                "unidad": "COP",
                "valor_anterior": anterior.get("por_cobrar", 0.0),
                "variacion_pct": var_cob,
                "variacion_label": lbl_cob,
                "tendencia": tend_cob,
                "disponible": True,
                "tooltip": "Ventas en estado Pendiente de pago (no incluidas en Ingreso real).",
                "subtexto": f"{actual.get('pedidos_pendientes', 0)} pedido(s) pendiente(s)",
                "detalle_clave": "por_cobrar",
            }
        )

        # Control de roles: ocultar costo, ganancia bruta y margen bruto por línea a no-Administradores
        rentabilidad_linea = actual.get("lineas") or []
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
            "(excluye Anulada)."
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
                "cobertura_costo_pct": actual.get("cobertura_costo_pct", 0.0),
                "variantes_sin_costo": actual.get("variantes_sin_costo", 0),
                "ingreso_con_costo": actual.get("ingreso_con_costo", 0.0),
                "ingreso_sin_costo": actual.get("ingreso_sin_costo", 0.0),
            },
            "filtros_opciones": {
                "categorias": categorias,
            },
            "kpis": kpis,
            "rentabilidad_por_linea": rentabilidad_linea,
            "flujo_caja": flujo_caja,
            "alertas": alertas,
            "detalles_kpi": {
                "pedidos_completados": actual.get("detalle_pedidos") or [],
                "por_cobrar": actual.get("detalle_pendientes") or [],
            },
        }
