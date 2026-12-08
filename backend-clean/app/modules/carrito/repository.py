"""Repositorio PostgreSQL del módulo de Carrito de Compras.

Opera directamente sobre public.tb_carrito, public.tb_det_carrito,
public.tb_producto_variante, public.tb_productos, public.tb_metodo_pago,
public.tb_usuario y registra la venta final mediante sp_registrar_venta.
"""

from datetime import date
from typing import Any

import psycopg  # type: ignore
from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection


class CarritoItemNoEncontradoError(Exception):
    """Se lanza cuando un ítem del carrito no existe o no pertenece al usuario."""

    def __init__(self, id_det_carrito: int):
        super().__init__(f"No se encontró el ítem #{id_det_carrito} en el carrito.")
        self.id_det_carrito = id_det_carrito


class CarritoRepository:
    """Persistencia del carrito de compras y checkout en Supabase PostgreSQL."""

    @staticmethod
    def _buscar_id_cliente(cursor, id_usuario: int) -> int | None:
        cursor.execute(
            """
            SELECT id_cliente
            FROM public.tb_cliente
            WHERE id_usuario = %s::INT
            LIMIT 1;
            """,
            (int(id_usuario),),
        )
        fila = cursor.fetchone()
        if not fila:
            return None
        return int(fila["id_cliente"] if isinstance(fila, dict) else fila[0])

    @staticmethod
    def _asegurar_cliente(cursor, id_usuario: int) -> int:
        """Devuelve el id_cliente de la cuenta; si es un empleado sin ficha de cliente, crea su ficha espejo."""
        try:
            cursor.execute(
                "SELECT public.sp_asegurar_cliente_usuario(%s::INT) AS id_cliente;",
                (int(id_usuario),),
            )
            fila = cursor.fetchone()
            return int(fila["id_cliente"] if isinstance(fila, dict) else fila[0])
        except psycopg.Error as exc:
            diag = getattr(exc, "diag", None)
            msg = (diag.message_primary if diag and diag.message_primary else str(exc).split("\n")[0]).strip()
            raise ValueError(msg or "No fue posible obtener la ficha de cliente del usuario.") from exc

    @staticmethod
    def _asegurar_carrito(cursor, id_cliente: int) -> int:
        cursor.execute(
            """
            INSERT INTO public.tb_carrito (id_cliente)
            VALUES (%s::INT)
            ON CONFLICT (id_cliente)
            DO UPDATE SET fecha_actualizacion = NOW()
            RETURNING id_carrito;
            """,
            (int(id_cliente),),
        )
        fila = cursor.fetchone()
        return int(fila["id_carrito"] if isinstance(fila, dict) else fila[0])

    @classmethod
    def _leer_carrito_en_cursor(cls, cursor, id_usuario: int) -> dict[str, Any]:
        id_cliente = cls._buscar_id_cliente(cursor, id_usuario)
        if id_cliente is None:
            return {
                "id_carrito": None,
                "id_usuario": int(id_usuario),
                "id_cliente": None,
                "items": [],
                "total_items": 0,
                "subtotal": 0.0,
                "total": 0.0,
            }

        cursor.execute(
            """
            SELECT id_carrito
            FROM public.tb_carrito
            WHERE id_cliente = %s::INT;
            """,
            (id_cliente,),
        )
        cab = cursor.fetchone()
        if not cab:
            return {
                "id_carrito": None,
                "id_usuario": int(id_usuario),
                "id_cliente": id_cliente,
                "items": [],
                "total_items": 0,
                "subtotal": 0.0,
                "total": 0.0,
            }

        id_carrito = int(cab["id_carrito"])
        cursor.execute(
            """
            SELECT
                dc.id_det_carrito,
                dc.id_producto_vari,
                pv.id_producto,
                p.nombre,
                c.nombre AS color,
                t.nombre AS talla,
                pv.precio::float8 AS precio,
                dc.cantidad,
                pv.stock,
                COALESCE(
                    NULLIF(
                        CASE
                            WHEN pv.foto_producto ~* '^(https?://|data:image/|/images/)'
                            THEN BTRIM(pv.foto_producto)
                        END,
                        ''
                    ),
                    (
                        SELECT pf.url
                        FROM public.tb_producto_fotos pf
                        WHERE pf.id_producto = pv.id_producto
                          AND pf.url ~* '^(https?://|data:image/|/images/)'
                        ORDER BY pf.orden ASC
                        LIMIT 1
                    ),
                    NULLIF(
                        CASE
                            WHEN p.id_foto_producto ~* '^(https?://|data:image/|/images/)'
                            THEN BTRIM(p.id_foto_producto)
                        END,
                        ''
                    )
                ) AS foto_producto
            FROM public.tb_det_carrito dc
            JOIN public.tb_producto_variante pv ON pv.id_producto_vari = dc.id_producto_vari
            JOIN public.tb_productos p ON p.id_producto = pv.id_producto
            JOIN public.tb_colores c ON c.id_color = pv.id_color
            JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
            WHERE dc.id_carrito = %s::INT
              AND pv.estado = TRUE
              AND p.estado = TRUE
            ORDER BY dc.fecha_agregado ASC, dc.id_det_carrito ASC;
            """,
            (id_carrito,),
        )
        filas = cursor.fetchall()

        items = []
        total_items = 0
        subtotal = 0.0
        for f in filas:
            cant = int(f["cantidad"])
            precio = float(f["precio"])
            sub = precio * cant
            total_items += cant
            subtotal += sub
            items.append(
                {
                    "id_det_carrito": int(f["id_det_carrito"]),
                    "id_producto_vari": int(f["id_producto_vari"]),
                    "id_producto": int(f["id_producto"]),
                    "nombre": f["nombre"],
                    "color": f["color"],
                    "talla": f["talla"],
                    "precio": precio,
                    "cantidad": cant,
                    "stock": int(f["stock"] or 0),
                    "subtotal": sub,
                    "foto_producto": f["foto_producto"],
                }
            )

        return {
            "id_carrito": id_carrito,
            "id_usuario": int(id_usuario),
            "id_cliente": id_cliente,
            "items": items,
            "total_items": total_items,
            "subtotal": subtotal,
            "total": subtotal,
        }

    def obtener_carrito(self, id_usuario: int) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                return self._leer_carrito_en_cursor(cursor, id_usuario)

    def agregar_item(
        self,
        id_usuario: int,
        id_producto_vari: int,
        cantidad: int,
    ) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    SELECT pv.id_producto_vari, pv.stock, p.nombre
                    FROM public.tb_producto_variante pv
                    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
                    WHERE pv.id_producto_vari = %s::INT
                      AND pv.estado = TRUE
                      AND p.estado = TRUE;
                    """,
                    (int(id_producto_vari),),
                )
                vari = cursor.fetchone()
                if not vari:
                    raise ValueError("La variante de producto seleccionada no existe o está inactiva.")

                stock_real = int(vari["stock"] or 0)
                if stock_real <= 0:
                    raise ValueError(f'El producto "{vari["nombre"]}" está agotado en inventario.')

                id_cliente = self._asegurar_cliente(cursor, id_usuario)
                id_carrito = self._asegurar_carrito(cursor, id_cliente)
                cursor.execute(
                    """
                    SELECT id_det_carrito, cantidad
                    FROM public.tb_det_carrito
                    WHERE id_carrito = %s::INT
                      AND id_producto_vari = %s::INT;
                    """,
                    (id_carrito, int(id_producto_vari)),
                )
                existente = cursor.fetchone()
                cant_actual = int(existente["cantidad"]) if existente else 0
                nueva_cant = cant_actual + int(cantidad)

                if nueva_cant > stock_real:
                    raise ValueError(
                        f'Stock insuficiente para "{vari["nombre"]}". '
                        f"Disponible: {stock_real} unidad(es) (ya tienes {cant_actual} en el carrito)."
                    )

                cursor.execute(
                    """
                    INSERT INTO public.tb_det_carrito (id_carrito, id_producto_vari, cantidad)
                    VALUES (%s::INT, %s::INT, %s::INT)
                    ON CONFLICT (id_carrito, id_producto_vari)
                    DO UPDATE SET cantidad = %s::INT;
                    """,
                    (id_carrito, int(id_producto_vari), nueva_cant, nueva_cant),
                )
                cursor.execute(
                    "UPDATE public.tb_carrito SET fecha_actualizacion = NOW() WHERE id_carrito = %s::INT;",
                    (id_carrito,),
                )
                conn.commit()
                return self._leer_carrito_en_cursor(cursor, id_usuario)

    def actualizar_item(
        self,
        id_usuario: int,
        id_det_carrito: int,
        cantidad: int | None = None,
        nuevo_id_producto_vari: int | None = None,
    ) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_cliente = self._buscar_id_cliente(cursor, id_usuario)
                if id_cliente is None:
                    raise CarritoItemNoEncontradoError(id_det_carrito)

                cursor.execute(
                    """
                    SELECT dc.id_det_carrito, dc.id_carrito, dc.id_producto_vari, dc.cantidad
                    FROM public.tb_det_carrito dc
                    JOIN public.tb_carrito c ON c.id_carrito = dc.id_carrito
                    WHERE dc.id_det_carrito = %s::INT
                      AND c.id_cliente = %s::INT;
                    """,
                    (int(id_det_carrito), id_cliente),
                )
                actual = cursor.fetchone()
                if not actual:
                    raise CarritoItemNoEncontradoError(id_det_carrito)

                id_carrito = int(actual["id_carrito"])
                vari_objetivo = int(nuevo_id_producto_vari or actual["id_producto_vari"])
                cant_objetivo = int(cantidad if cantidad is not None else actual["cantidad"])

                cursor.execute(
                    """
                    SELECT pv.id_producto_vari, pv.stock, p.nombre
                    FROM public.tb_producto_variante pv
                    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
                    WHERE pv.id_producto_vari = %s::INT
                      AND pv.estado = TRUE
                      AND p.estado = TRUE;
                    """,
                    (vari_objetivo,),
                )
                vari = cursor.fetchone()
                if not vari:
                    raise ValueError("La variante de producto seleccionada no existe o está inactiva.")

                stock_real = int(vari["stock"] or 0)
                if stock_real <= 0:
                    raise ValueError(f'La variante seleccionada de "{vari["nombre"]}" está agotada.')

                if vari_objetivo != int(actual["id_producto_vari"]):
                    # Si ya existía otra línea con la variante destino, fusionar validando stock
                    cursor.execute(
                        """
                        SELECT id_det_carrito, cantidad
                        FROM public.tb_det_carrito
                        WHERE id_carrito = %s::INT
                          AND id_producto_vari = %s::INT
                          AND id_det_carrito <> %s::INT;
                        """,
                        (id_carrito, vari_objetivo, int(id_det_carrito)),
                    )
                    duplicado = cursor.fetchone()
                    if duplicado:
                        cant_combinada = int(duplicado["cantidad"]) + cant_objetivo
                        if cant_combinada > stock_real:
                            raise ValueError(
                                f'Stock insuficiente para "{vari["nombre"]}". Máximo disponible: {stock_real}.'
                            )
                        cursor.execute(
                            "UPDATE public.tb_det_carrito SET cantidad = %s::INT WHERE id_det_carrito = %s::INT;",
                            (cant_combinada, int(duplicado["id_det_carrito"])),
                        )
                        cursor.execute(
                            "DELETE FROM public.tb_det_carrito WHERE id_det_carrito = %s::INT;",
                            (int(id_det_carrito),),
                        )
                    else:
                        if cant_objetivo > stock_real:
                            cant_objetivo = stock_real
                        cursor.execute(
                            """
                            UPDATE public.tb_det_carrito
                            SET id_producto_vari = %s::INT, cantidad = %s::INT
                            WHERE id_det_carrito = %s::INT;
                            """,
                            (vari_objetivo, cant_objetivo, int(id_det_carrito)),
                        )
                else:
                    if cant_objetivo > stock_real:
                        raise ValueError(
                            f'Stock insuficiente para "{vari["nombre"]}". Máximo disponible: {stock_real} unidad(es).'
                        )
                    cursor.execute(
                        "UPDATE public.tb_det_carrito SET cantidad = %s::INT WHERE id_det_carrito = %s::INT;",
                        (cant_objetivo, int(id_det_carrito)),
                    )

                cursor.execute(
                    "UPDATE public.tb_carrito SET fecha_actualizacion = NOW() WHERE id_carrito = %s::INT;",
                    (id_carrito,),
                )
                conn.commit()
                return self._leer_carrito_en_cursor(cursor, id_usuario)

    def eliminar_item(self, id_usuario: int, id_det_carrito: int) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_cliente = self._buscar_id_cliente(cursor, id_usuario)
                if id_cliente is None:
                    raise CarritoItemNoEncontradoError(id_det_carrito)
                cursor.execute(
                    """
                    DELETE FROM public.tb_det_carrito dc
                    USING public.tb_carrito c
                    WHERE dc.id_carrito = c.id_carrito
                      AND dc.id_det_carrito = %s::INT
                      AND c.id_cliente = %s::INT
                    RETURNING dc.id_det_carrito;
                    """,
                    (int(id_det_carrito), id_cliente),
                )
                if not cursor.fetchone():
                    raise CarritoItemNoEncontradoError(id_det_carrito)
                conn.commit()
                return self._leer_carrito_en_cursor(cursor, id_usuario)

    def vaciar_carrito(self, id_usuario: int) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                id_cliente = self._buscar_id_cliente(cursor, id_usuario)
                if id_cliente is not None:
                    cursor.execute(
                        """
                        DELETE FROM public.tb_det_carrito dc
                        USING public.tb_carrito c
                        WHERE dc.id_carrito = c.id_carrito
                          AND c.id_cliente = %s::INT;
                        """,
                        (id_cliente,),
                    )
                    conn.commit()
                return self._leer_carrito_en_cursor(cursor, id_usuario)

    def obtener_auxiliares(
        self,
        id_usuario: int,
        es_personal_ventas: bool,
    ) -> dict[str, Any]:
        with get_connection() as conn:
            with conn.cursor(row_factory=dict_row) as cursor:
                cursor.execute(
                    """
                    SELECT
                        u.id_usuario AS id,
                        c.id_cliente,
                        COALESCE(
                            NULLIF(BTRIM(concat_ws(' ', c.nombres, c.apellidos)), ''),
                            NULLIF(BTRIM(concat_ws(' ', e.nombres, e.apellidos)), ''),
                            split_part(u.correo, '@', 1)
                        ) AS nombre,
                        u.correo AS email,
                        COALESCE(c.documento, e.documento) AS documento,
                        r.nombre AS rol
                    FROM public.tb_usuario u
                    JOIN public.tb_roles r ON r.id_rol = u.id_rol
                    LEFT JOIN public.tb_cliente c ON c.id_usuario = u.id_usuario
                    LEFT JOIN public.tb_empleado e ON e.id_usuario = u.id_usuario
                    WHERE u.id_usuario = %s::INT;
                    """,
                    (int(id_usuario),),
                )
                yo = cursor.fetchone()
                if not yo:
                    raise ValueError("No se encontró el perfil del usuario autenticado.")

                if es_personal_ventas:
                    cursor.execute(
                        """
                        SELECT
                            c.id_cliente AS id,
                            c.id_cliente,
                            BTRIM(concat_ws(' ', c.nombres, c.apellidos)) AS nombre,
                            COALESCE(u.correo, c.correo_contacto, '') AS email,
                            c.documento,
                            c.origen AS rol
                        FROM public.tb_cliente c
                        LEFT JOIN public.tb_usuario u ON u.id_usuario = c.id_usuario
                        WHERE LOWER(BTRIM(c.estado)) = 'activo'
                        ORDER BY c.es_cliente_general DESC, c.nombres, c.apellidos;
                        """
                    )
                    clientes = cursor.fetchall()
                else:
                    clientes = [yo]

                cursor.execute(
                    """
                    -- La tienda online solo cobra con Mercado Pago (habilitado para ventas)
                    SELECT
                        id_metodo_pago AS id,
                        nombre,
                        nro_cuenta,
                        estado
                    FROM public.tb_metodo_pago
                    WHERE estado = 'Activo'
                      AND aplica_ventas = TRUE
                      AND LOWER(BTRIM(nombre)) LIKE 'mercado%%pago'
                    ORDER BY id_metodo_pago;
                    """
                )
                metodos_pago = cursor.fetchall()

                cursor.execute(
                    """
                    SELECT
                        pv.id_producto_vari,
                        pv.id_producto,
                        p.nombre,
                        c.nombre AS color,
                        t.nombre AS talla,
                        pv.precio::float8 AS precio,
                        pv.stock,
                        COALESCE(
                            NULLIF(
                                CASE
                                    WHEN pv.foto_producto ~* '^(https?://|data:image/|/images/)'
                                    THEN BTRIM(pv.foto_producto)
                                END,
                                ''
                            ),
                            (
                                SELECT pf.url
                                FROM public.tb_producto_fotos pf
                                WHERE pf.id_producto = pv.id_producto
                                  AND pf.url ~* '^(https?://|data:image/|/images/)'
                                ORDER BY pf.orden ASC
                                LIMIT 1
                            ),
                            NULLIF(
                                CASE
                                    WHEN p.id_foto_producto ~* '^(https?://|data:image/|/images/)'
                                    THEN BTRIM(p.id_foto_producto)
                                END,
                                ''
                            )
                        ) AS foto_producto
                    FROM public.tb_producto_variante pv
                    JOIN public.tb_productos p ON p.id_producto = pv.id_producto
                    JOIN public.tb_colores c ON c.id_color = pv.id_color
                    JOIN public.tb_tallas t ON t.id_talla = pv.id_talla
                    WHERE pv.estado = TRUE
                      AND p.estado = TRUE
                    ORDER BY p.nombre, t.nombre, c.nombre;
                    """
                )
                productos = cursor.fetchall()

                return {
                    "es_personal_ventas": es_personal_ventas,
                    "usuario_actual": yo,
                    "clientes": clientes,
                    "metodos_pago": metodos_pago,
                    "productos": productos,
                }

    def confirmar_compra(
        self,
        id_usuario_sesion: int,
        es_personal_ventas: bool,
        id_metodo_pago: int,
        cliente_id: int | None = None,
        items_override: list[dict[str, Any]] | None = None,
        foto_comprobante: str | None = None,
        fecha_entrega: date | None = None,
        usuario_actual: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Ya no registra ventas: una venta solo existe cuando el pago está aprobado.

        La compra en línea se paga con Mercado Pago (POST /api/pagos/mercadopago/checkout),
        que guarda un pedido en tb_pedido_pago y crea la venta al aprobarse el pago.
        """
        raise ValueError(
            "Las compras en la tienda online se pagan con Mercado Pago. "
            "Usa el botón \"Pagar con Mercado Pago\": tu pedido se registra cuando el pago sea aprobado."
        )
