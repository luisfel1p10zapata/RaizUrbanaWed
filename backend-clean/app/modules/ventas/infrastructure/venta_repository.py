"""Repositorio de infraestructura para la gestión de ventas conectado a PostgreSQL (Supabase).

Utiliza los procedimientos almacenados y funciones oficiales desplegados en Supabase:
- sp_registrar_venta: Registro transaccional de venta, verificación y descuento atómico de stock mediante fn_cargar_detalles_venta.
- sp_actualizar_estado_venta: Cambio de estado con reintegro automático de stock si se cancela la venta (fn_reintegrar_stock_venta).
- sp_actualizar_venta: Edición de método de pago, fecha de entrega y actualización transaccional de detalles con ajuste de stock.
- sp_obtener_venta: Consulta unificada en formato JSONB con cabecera y detalle completo de productos, variantes, colores y tallas.
- sp_listar_ventas: Listado y búsqueda global de ventas en base de datos.
- sp_obtener_cliente_general: Consulta de la cuenta de cliente general para ventas de mostrador.
"""
from datetime import date
from decimal import Decimal
import json
import re
from typing import Any
import unicodedata
import psycopg
from psycopg.rows import dict_row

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
    es_metodo_permitido_panel,
    hoy_colombia,
    normalizar_nombre,
    resolver_estado_canonico,
    tiene_pago_mp_iniciado_o_aprobado,
    validar_transicion_estado,
)


class VentaPostgresRepository:
    """Implementación de persistencia conectada a los procedimientos almacenados oficiales de Supabase."""

    def __init__(self):
        self._get_connection = get_connection

    @staticmethod
    def _extraer_mensaje_pg(error: psycopg.Error, fallback: str) -> str:
        diag = getattr(error, "diag", None)
        msg = (diag.message_primary if diag and diag.message_primary else str(error).split("\n")[0]).strip()
        return msg or fallback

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

    def _mapear_json_a_venta(self, v: dict[str, Any]) -> dict[str, Any]:
        """Mapea el objeto JSONB retornado por sp_obtener_venta al esquema de VentaResponse."""
        id_venta = v["id_venta"]
        id_usuario = v.get("id_usuario") or 1
        nombre_cliente = (v.get("cliente") or "").strip() or "Cliente"
        correo = v.get("correo") or "cliente@empresa.com"
        rol_usuario = (v.get("rol_usuario") or "Cliente").strip()
        es_admin = rol_usuario.lower() == "administrador"

        estado_nom = (v.get("estado") or "Pendiente").strip()
        estado_venta = estado_nom
        estado_pago = self._mapear_estado_pago(estado_nom)
        metodo_pago = (v.get("metodo_pago") or "Efectivo").strip()

        costo_total = float(v.get("costo_total") or 0.0)

        fecha_raw = v.get("fecha")
        if isinstance(fecha_raw, str):
            fecha_val = date.fromisoformat(fecha_raw)
        elif isinstance(fecha_raw, date):
            fecha_val = fecha_raw
        else:
            fecha_val = date.today()

        fecha_entrega_raw = v.get("fecha_entrega")
        if isinstance(fecha_entrega_raw, str) and fecha_entrega_raw.strip():
            fecha_entrega_val = date.fromisoformat(fecha_entrega_raw[:10])
        elif isinstance(fecha_entrega_raw, date):
            fecha_entrega_val = fecha_entrega_raw
        else:
            fecha_entrega_val = None

        items = []
        for d in v.get("detalles", []):
            items.append({
                "id_det_venta": d.get("id_det_venta"),
                "id_producto_vari": d.get("id_producto_vari"),
                "producto": {
                    "id": d["id_producto"],
                    "nombre": d["producto"],
                    "precio": float(d["precio_unitario"]),
                },
                "cantidad": d["cantidad"],
                "talla": d.get("talla") or "Única",
                "color": d.get("color") or "Único",
                "subtotal": float(d["subtotal"]),
            })

        return {
            "id": id_venta,
            "codigo": f"{id_venta:03d}",
            "cliente": {
                "id": id_usuario,
                "nombre": nombre_cliente,
                "email": correo,
                "rol": rol_usuario,
            },
            "rol_usuario": rol_usuario,
            "creado_por_admin": es_admin,
            "fecha": fecha_val,
            "fecha_entrega": fecha_entrega_val,
            "foto_comprobante": v.get("foto_comprobante"),
            "id_estado_comp": v.get("id_estado_comp"),
            "estado_venta": estado_venta,
            "estado_pago": estado_pago,
            "id_metodo_pago": v.get("id_metodo_pago"),
            "metodo_pago": metodo_pago,
            "items": items,
            "total": costo_total,
            "historial": [
                {"accion": "Registrada", "fecha": fecha_val}
            ],
        }

    def obtener_por_id(self, venta_id: int) -> dict[str, Any] | None:
        """Obtiene el detalle completo de una venta utilizando la función oficial sp_obtener_venta de Supabase."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute("SELECT sp_obtener_venta(%s) AS venta_json;", (venta_id,))
                fila = cursor.fetchone()
                if not fila or not fila.get("venta_json"):
                    return None

                v_json = fila["venta_json"]
                if isinstance(v_json, str):
                    v_json = json.loads(v_json)

                venta_map = self._mapear_json_a_venta(v_json)

                # Leer trazabilidad opcional de pasarela (Mercado Pago) si las columnas existen en tb_ventas
                try:
                    cursor.execute(
                        """
                        SELECT mp_preference_id, mp_payment_id, mp_status, mp_fecha_pago
                        FROM tb_ventas
                        WHERE id_venta = %s;
                        """,
                        (venta_id,),
                    )
                    fila_mp = cursor.fetchone()
                    if fila_mp:
                        venta_map["mp_preference_id"] = fila_mp.get("mp_preference_id")
                        venta_map["mp_payment_id"] = fila_mp.get("mp_payment_id")
                        venta_map["mp_status"] = fila_mp.get("mp_status")
                        venta_map["mp_fecha_pago"] = fila_mp.get("mp_fecha_pago")
                except psycopg.errors.UndefinedColumn:
                    conn.rollback()

                # Consultar cantidades ya devueltas (activas / no anuladas) por detalle de venta
                try:
                    cursor.execute(
                        """
                        SELECT
                            dv.id_det_venta,
                            COALESCE(SUM(d.cantidad), 0) AS cantidad_devuelta
                        FROM tb_det_ventas dv
                        LEFT JOIN tb_devoluciones d
                            ON d.id_det_venta = dv.id_det_venta
                           AND LOWER(BTRIM(COALESCE(d.estado, ''))) <> 'anulada'
                           AND UPPER(BTRIM(COALESCE(d.observaciones, ''))) NOT LIKE '[ANULADA]%%'
                        WHERE dv.id_ventas = %s
                        GROUP BY dv.id_det_venta;
                        """,
                        (venta_id,),
                    )
                    dev_map = {
                        int(r["id_det_venta"]): int(r["cantidad_devuelta"] or 0)
                        for r in cursor.fetchall()
                    }
                    for it in venta_map.get("items") or []:
                        det_id = it.get("id_det_venta")
                        it["cantidad_devuelta"] = dev_map.get(int(det_id), 0) if det_id else 0
                except psycopg.Error:
                    conn.rollback()

                return venta_map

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

    def listar(self, filtros: VentaFiltros) -> tuple[list[dict[str, Any]], int]:
        """Obtiene la lista de ventas en orden ascendente (1..N) invocando sp_listar_ventas y sp_obtener_venta.
        La búsqueda global compara absolutamente todos los datos visibles y relacionados de la tabla
        (código, cliente, correo, documento, teléfono, rol, fecha, fecha de entrega, total,
        estado venta, estado pago, método de pago, cuenta, comprobante, productos, tallas y colores).
        """
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_estado_comp = None
                if filtros.estado_venta:
                    try:
                        id_estado_comp, _ = self._obtener_id_estado_por_nombre(
                            cursor, str(filtros.estado_venta)
                        )
                    except VentaConflictoError:
                        return [], 0

                buscar_param = filtros.search.strip() if filtros.search else None

                # Invocar función oficial de Supabase
                cursor.execute(
                    "SELECT * FROM sp_listar_ventas(NULL, %s, NULL, NULL, NULL, NULL);",
                    (id_estado_comp,)
                )
                todas_filas = cursor.fetchall()
                # Orden ascendente de 1 hasta N por ID de venta
                todas_filas.sort(key=lambda r: r["id_venta"])

                if buscar_param:
                    # Enriquecer en una sola consulta con datos completos del cliente, método de pago y productos/variantes
                    cursor.execute("""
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
                        GROUP BY v.id_venta, u.correo, u.numerodoc, u.telefono, u.direccion, r.nombre, mp.nro_cuenta;
                    """)
                    extras = {row["id_venta"]: row for row in cursor.fetchall()}

                    q_norm = self._normalizar_texto(buscar_param)
                    # Separar por espacios (incl. NBSP) o separadores de celdas copiadas (·, |, ;)
                    raw_tokens = re.split(r"[\s\u00a0·|;]+", q_norm)
                    tokens = [t for t in raw_tokens if t and re.search(r"[a-z0-9#]", t)]
                    if not tokens and q_norm:
                        tokens = [q_norm]

                    filtradas = []
                    for row in todas_filas:
                        vid = row["id_venta"]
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
                        comprobante_txt = "comprobante con comprobante" if row.get("foto_comprobante") else "sin comprobante"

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
                            str(row.get("total_items") or ""),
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

                            # Montos con decimales .00 o separadores de miles (ej: $1.534.000, 1,534,000, 135000.00)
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

                total = len(todas_filas)

                # Paginación
                offset = (filtros.page - 1) * filtros.page_size
                paginadas = todas_filas[offset:offset + filtros.page_size]

                # Cargar cada venta detallada mediante sp_obtener_venta
                items = []
                for p in paginadas:
                    v_detallada = self.obtener_por_id(p["id_venta"])
                    if v_detallada:
                        items.append(v_detallada)
                    else:
                        # Respaldo con los datos devueltos por sp_listar_ventas
                        items.append({
                            "id": p["id_venta"],
                            "codigo": f"{p['id_venta']:03d}",
                            "cliente": {
                                "id": p["id_usuario"],
                                "nombre": p["cliente"],
                                "email": "cliente@empresa.com",
                            },
                            "fecha": p["fecha"] if isinstance(p["fecha"], date) else date.today(),
                            "estado_venta": self._mapear_estado_venta(p["estado"]),
                            "estado_pago": self._mapear_estado_pago(p["estado"]),
                            "metodo_pago": self._mapear_metodo_pago(p["metodo_pago"]),
                            "items": [],
                            "total": float(p["costo_total"] or 0.0),
                            "historial": [
                                {"accion": "Registrada", "fecha": p["fecha"]}
                            ],
                        })

                return items, total

    def obtener_metricas(self) -> VentasMetricas:
        """Calcula los indicadores KPI de ventas en Supabase."""
        sql = """
            SELECT
                COUNT(*) AS ventas_totales,
                COALESCE(
                    SUM(v.costo_total) FILTER (
                        WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) <> 'cancelada'
                    ),
                    0
                ) AS monto_total,
                COUNT(*) FILTER (WHERE LOWER(BTRIM(COALESCE(ec.nombre, ''))) = 'pendiente') AS ventas_pendientes,
                COUNT(*) FILTER (WHERE EXTRACT(MONTH FROM v.fecha) = EXTRACT(MONTH FROM CURRENT_DATE) AND EXTRACT(YEAR FROM v.fecha) = EXTRACT(YEAR FROM CURRENT_DATE)) AS ventas_del_mes
            FROM tb_ventas v
            LEFT JOIN tb_estado_comp ec ON v.id_estado_comp = ec.id_estado_comp;
        """
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(sql)
                fila = cursor.fetchone()
                return VentasMetricas(
                    ventas_totales=fila["ventas_totales"] or 0,
                    ventas_del_mes=fila["ventas_del_mes"] or 0,
                    monto_total=float(fila["monto_total"] or 0.0),
                    ventas_pendientes=fila["ventas_pendientes"] or 0,
                )

    def guardar(self, datos: dict[str, Any]) -> dict[str, Any]:
        """Registra una venta desde el panel utilizando sp_registrar_venta de Supabase."""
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
                        "SELECT id_usuario, estado FROM tb_usuario WHERE id_usuario = %s;",
                        (int(id_usuario),),
                    )
                    fila_usr = cursor.fetchone()
                    if not fila_usr:
                        raise ValueError("El cliente seleccionado no existe en la base de datos.")
                    if normalizar_nombre(fila_usr.get("estado")) != "activo":
                        raise ValueError("El cliente seleccionado debe estar en estado Activo para registrar una venta.")
                    id_usuario = int(fila_usr["id_usuario"])
                else:
                    cursor.execute(
                        "SELECT id_usuario, estado FROM tb_usuario WHERE LOWER(correo) = 'cliente.general@raizurbana.local' LIMIT 1;"
                    )
                    fila_gen = cursor.fetchone()
                    if not fila_gen or normalizar_nombre(fila_gen.get("estado")) != "activo":
                        raise ValueError("Debes seleccionar un cliente en estado Activo para registrar la venta.")
                    id_usuario = int(fila_gen["id_usuario"])

                # 2. Resolver método de pago (solo Efectivo o Mercado Pago activos, por nombre normalizado)
                id_mp_in = datos.get("id_metodo_pago") or datos.get("idMetodoPago")
                metodo_in = datos.get("metodo_pago")
                id_metodo_pago, _ = self._resolver_metodo_pago_permitido(
                    cursor,
                    id_metodo_pago=int(id_mp_in) if id_mp_in else None,
                    metodo_pago=str(metodo_in) if metodo_in else None,
                    como_conflicto=False,
                )

                # 3. Estado inicial obligatorio: Pendiente (por nombre normalizado)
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

                # 4. Preparar y validar ítems (al menos 1 producto, cantidades enteras > 0, variantes/productos activos y stock)
                items_in = datos.get("items") or []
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

                        cursor.execute("""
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
                        """, (prod_id or 0, talla_val, talla_val, color_val, color_val))
                        f_vari = cursor.fetchone()
                        if not f_vari and prod_id:
                            cursor.execute("""
                                SELECT pv.id_producto_vari
                                FROM tb_producto_variante pv
                                JOIN tb_productos p ON p.id_producto = pv.id_producto
                                WHERE (pv.id_producto_vari = %s OR pv.id_producto = %s)
                                  AND pv.estado = true
                                  AND p.estado = true
                                ORDER BY pv.id_producto_vari ASC
                                LIMIT 1;
                            """, (prod_id, prod_id))
                            f_vari = cursor.fetchone()

                        if not f_vari:
                            raise ValueError("La variante o el producto seleccionado no existe o está inactivo.")

                        id_vari = f_vari["id_producto_vari"]

                    id_vari_int = int(id_vari)
                    detalles_agrupados[id_vari_int] = detalles_agrupados.get(id_vari_int, 0) + cant

                # Validar explícitamente cada variante acumulada (producto y variante activos + stock)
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
                    stock_disp = int(fila_var["stock"] or 0)
                    if cant_total > stock_disp:
                        raise ValueError(
                            f'Stock insuficiente para "{fila_var["nombre"]}". Disponible: {stock_disp}, solicitado: {cant_total}.'
                        )

                detalles_json_list = [
                    {"id_producto_vari": vid, "cantidad": q}
                    for vid, q in detalles_agrupados.items()
                ]
                detalles_json_str = json.dumps(detalles_json_list)

                # 5. Invocar sp_registrar_venta de Supabase (sin comprobante ni fecha_entrega al registrar)
                try:
                    cursor.execute("""
                        SELECT sp_registrar_venta(
                            %s, %s, %s, %s, %s, %s::json
                        );
                    """, (
                        id_usuario,
                        int(id_metodo_pago),
                        None,
                        None,
                        int(id_estado_comp),
                        detalles_json_str,
                    ))
                    nuevo_id_venta = cursor.fetchone()["sp_registrar_venta"]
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
    ) -> dict[str, Any]:
        """Valida la transición en Python antes de invocar sp_actualizar_estado_venta.

        Si pasa a Completada, actualiza tb_ventas.fecha_entrega con la fecha de America/Bogota
        en la misma transacción. Rechaza con VentaConflictoError (409) toda transición inválida.
        """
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
                )
                id_estado_destino, _ = self._obtener_id_estado_por_nombre(cursor, destino_canonico)

                try:
                    cursor.execute(
                        "SELECT sp_actualizar_estado_venta(%s, %s);",
                        (venta_id, int(id_estado_destino)),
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

                    if normalizar_nombre(destino_canonico) == "completada":
                        cursor.execute(
                            "UPDATE tb_ventas SET fecha_entrega = %s WHERE id_venta = %s;",
                            (hoy_colombia(), venta_id),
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

    def actualizar(self, venta_id: int, datos: dict[str, Any]) -> dict[str, Any]:
        """Edita una venta en estado Pendiente (método de pago y/o transición de estado válida).

        - Solo se editan ventas en estado Pendiente.
        - No permite editar estado_pago, fecha_entrega ni foto_comprobante.
        - No permite cambiar el método de pago si ya existe un pago MP iniciado o aprobado.
        - Rechaza con 409 si no hubo ningún cambio efectivo.
        """
        venta_actual = self.obtener_por_id(venta_id)
        if not venta_actual:
            raise VentaNoEncontradaError(venta_id)

        if normalizar_nombre(venta_actual.get("estado_venta")) != "pendiente":
            raise VentaConflictoError(
                f"Solo se pueden editar ventas en estado 'Pendiente' (estado actual: '{venta_actual.get('estado_venta')}')."
            )

        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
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

                    # Detectar si realmente pretende cambiar respecto al método actual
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

                # 2. Evaluar cambio de estado (si viene y difiere del actual)
                estado_in = datos.get("estado_venta")
                id_estado_in = datos.get("id_estado_comp") or datos.get("idEstadoComp")
                estado_objetivo = str(estado_in or "").strip()
                if not estado_objetivo and id_estado_in is not None:
                    estado_objetivo = self._obtener_nombre_estado_por_id(cursor, int(id_estado_in)) or ""

                cambio_estado = False
                id_estado_destino: int | None = None
                destino_canonico: str | None = None

                if estado_objetivo:
                    if normalizar_nombre(estado_objetivo) != normalizar_nombre(venta_actual.get("estado_venta")):
                        venta_efectiva = {
                            **venta_actual,
                            "id_metodo_pago": mp_id_nuevo,
                            "metodo_pago": mp_nombre_nuevo,
                        }
                        tiene_dev = self._tiene_devoluciones(cursor, venta_id)
                        destino_canonico = validar_transicion_estado(
                            venta_efectiva,
                            estado_objetivo,
                            origen_operacion="manual",
                            tiene_devoluciones=tiene_dev,
                        )
                        id_estado_destino, _ = self._obtener_id_estado_por_nombre(cursor, destino_canonico)
                        cambio_estado = True

                # 3. Ningún endpoint responde éxito si no cambió nada
                if not cambio_mp and not cambio_estado:
                    raise VentaConflictoError("No se detectaron cambios válidos para actualizar en la venta.")

                # 4. Aplicar cambios en la misma transacción
                try:
                    if cambio_mp:
                        cursor.execute(
                            "SELECT sp_actualizar_venta(%s, %s, %s, NULL, NULL);",
                            (venta_id, int(mp_id_nuevo), venta_actual.get("fecha_entrega")),
                        )

                    if cambio_estado and id_estado_destino is not None:
                        cursor.execute(
                            "SELECT sp_actualizar_estado_venta(%s, %s);",
                            (venta_id, int(id_estado_destino)),
                        )
                        if destino_canonico and normalizar_nombre(destino_canonico) == "completada":
                            cursor.execute(
                                "UPDATE tb_ventas SET fecha_entrega = %s WHERE id_venta = %s;",
                                (hoy_colombia(), venta_id),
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

    def eliminar(self, venta_id: int) -> bool:
        """Cancela la venta validando reglas de transición (sin DELETE físico de respaldo)."""
        try:
            self.cambiar_estado(venta_id, "Cancelada", origen_operacion="manual")
            return True
        except VentaConflictoError as err:
            raise VentaCancelacionNoPermitidaError(str(err)) from err

    def obtener_auxiliares(self) -> dict[str, Any]:
        """Obtiene listas maestras para Ventas (clientes Activos, Efectivo/Mercado Pago activos, variantes activas y los 4 estados válidos)."""
        with self._get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                # 1. Solo clientes en estado Activo
                cursor.execute("""
                    SELECT 
                        u.id_usuario AS id,
                        concat_ws(' ', u.nombres, u.apellidos) AS nombre,
                        u.correo AS email,
                        u.numerodoc AS documento,
                        u.telefono,
                        r.nombre AS rol
                    FROM tb_usuario u
                    JOIN tb_roles r ON r.id_rol = u.id_rol
                    WHERE u.estado = 'Activo'
                    ORDER BY u.nombres, u.apellidos;
                """)
                clientes = cursor.fetchall()

                # 2. Solo métodos de pago activos permitidos (Efectivo y Mercado Pago por nombre normalizado)
                cursor.execute("""
                    SELECT 
                        id_metodo_pago AS id,
                        nombre,
                        nro_cuenta,
                        estado
                    FROM tb_metodo_pago
                    WHERE estado = 'Activo'
                    ORDER BY id_metodo_pago;
                """)
                metodos_pago = [
                    mp for mp in cursor.fetchall()
                    if es_metodo_permitido_panel(mp.get("nombre"))
                ]

                # 3. Variantes de producto activas de productos activos con stock real y precios
                cursor.execute("""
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
                """)
                productos = cursor.fetchall()

                for p in productos:
                    p["precio"] = float(p["precio"])

                # 4. Solo los 4 estados válidos del módulo de Ventas (sin Registrada ni Anulada)
                cursor.execute("""
                    SELECT
                        id_estado_comp AS id,
                        nombre
                    FROM tb_estado_comp
                    ORDER BY id_estado_comp;
                """)
                estados = [
                    est for est in cursor.fetchall()
                    if resolver_estado_canonico(est.get("nombre")) is not None
                ]

                return {
                    "clientes": clientes,
                    "metodos_pago": metodos_pago,
                    "productos": productos,
                    "estados": estados,
                }


def VentaRepository() -> VentaPostgresRepository:
    """Fábrica de repositorio conectada a PostgreSQL Supabase."""
    return VentaPostgresRepository()
