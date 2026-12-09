
"""Repositorio temporal en memoria para el módulo de Compras."""

from datetime import date
import json
from typing import Any
import copy
import psycopg

from app.core.config import settings
from app.core.database import get_connection, is_database_available
from app.modules.compras.domain.exceptions import (
    CompraInvalidaError,
    ProveedorNoEncontradoError,
    ProductoNoEncontradoError,
    CompraNoEncontradaError,
)
from app.modules.compras.domain.schemas import (
    TIPO_COMPRA_MIXTA,
    TIPOS_FILTRO,
    fecha_hoy_colombia,
)


class CompraInMemoryRepository:
    """
    Almacenamiento temporal compartido entre instancias del repositorio.

    Las compras solo afectan el inventario cuando su estado es
    Recibida o Completada.

    Las operaciones de registro, edición, cambio de estado y
    eliminación se realizan sobre copias para evitar cambios parciales.
    """

    _PROVEEDORES_CATALOGO: dict[str, dict[str, Any]] = {
        "1": {"id": 1, "nombre": "Textiles SA"},
        "2": {"id": 2, "nombre": "Moda Global"},
        "3": {"id": 3, "nombre": "FashionPro"},
        "4": {"id": 4, "nombre": "Industrias Ropa"},
        "5": {"id": 5, "nombre": "Confecciones Norte"},
        "textiles sa": {"id": 1, "nombre": "Textiles SA"},
        "moda global": {"id": 2, "nombre": "Moda Global"},
        "fashionpro": {"id": 3, "nombre": "FashionPro"},
        "industrias ropa": {"id": 4, "nombre": "Industrias Ropa"},
        "confecciones norte": {
            "id": 5,
            "nombre": "Confecciones Norte",
        },
        "materias primas sa": {
            "id": "materias-primas-sa",
            "nombre": "Materias Primas SA",
        },
        "insumos del norte": {
            "id": "insumos-del-norte",
            "nombre": "Insumos del Norte",
        },
        "textilpro": {
            "id": "textilpro",
            "nombre": "TextilPro",
        },
        "distribuidora central": {
            "id": "distribuidora-central",
            "nombre": "Distribuidora Central",
        },
    }

    _PRODUCTOS_CATALOGO: dict[str, dict[str, Any]] = {
        "101": {
            "id": 101,
            "nombre": "Camisas",
            "categoria": "Ropa",
        },
        "102": {
            "id": 102,
            "nombre": "Pulseras",
            "categoria": "Accesorios",
        },
        "103": {
            "id": 103,
            "nombre": "Collares",
            "categoria": "Accesorios",
        },
        "104": {
            "id": 104,
            "nombre": "Par de aretes",
            "categoria": "Accesorios",
        },
        "pro01": {
            "id": 101,
            "nombre": "Camisas",
            "categoria": "Ropa",
        },
        "pro02": {
            "id": 102,
            "nombre": "Pulseras",
            "categoria": "Accesorios",
        },
        "pro03": {
            "id": 103,
            "nombre": "Collares",
            "categoria": "Accesorios",
        },
        "pro04": {
            "id": 104,
            "nombre": "Par de aretes",
            "categoria": "Accesorios",
        },
        "camisas": {
            "id": 101,
            "nombre": "Camisas",
            "categoria": "Ropa",
        },
        "pulseras": {
            "id": 102,
            "nombre": "Pulseras",
            "categoria": "Accesorios",
        },
        "collares": {
            "id": 103,
            "nombre": "Collares",
            "categoria": "Accesorios",
        },
        "par de aretes": {
            "id": 104,
            "nombre": "Par de aretes",
            "categoria": "Accesorios",
        },
    }

    # Estados de una compra: Registrada o Anulada.
    _ESTADOS_VALIDOS = {
        "Registrada",
        "Anulada",
    }

    _ESTADOS_CON_INVENTARIO = {
        "Registrada",
    }

    _inventario: dict[str, int] = {
        "101": 50,
        "102": 35,
        "103": 20,
        "104": 40,
    }

    _db: list[dict[str, Any]] = [
        {
            "id": 1,
            "fecha": date(2026, 2, 1),
            "proveedor_id": 1,
            "proveedor_nombre": "Textiles SA",
            "metodo_pago": "Transferencia",
            "estado": "Registrada",
            "tipo_compra": "Productos",
            "detalles": [
                {
                    "id": 1,
                    "producto_id": 101,
                    "producto_nombre": "Camisas",
                    "cantidad": 10,
                    "precio_unitario": 25000.0,
                    "subtotal": 250000.0,
                    "color": "Blanco",
                    "talla": "M",
                    "categoria": "Ropa",
                    "material": None,
                }
            ],
            "total": 250000.0,
            "total_articulos": 10,
            "observaciones": "Primera compra de inventario del mes",
        },
        {
            "id": 2,
            "fecha": date(2026, 2, 10),
            "proveedor_id": 2,
            "proveedor_nombre": "Moda Global",
            "metodo_pago": "Tarjeta",
            "estado": "Registrada",
            "tipo_compra": "Productos",
            "detalles": [
                {
                    "id": 2,
                    "producto_id": 102,
                    "producto_nombre": "Pulseras",
                    "cantidad": 15,
                    "precio_unitario": 8000.0,
                    "subtotal": 120000.0,
                    "color": "Dorado",
                    "talla": "Única",
                    "categoria": "Accesorios",
                    "material": None,
                }
            ],
            "total": 120000.0,
            "total_articulos": 15,
            "observaciones": "Reposición de accesorios",
        },
    ]

    _secuencia_compra_id = 3
    _secuencia_detalle_id = 3

    @staticmethod
    def _clave(valor: str | int) -> str:
        return str(valor).strip().lower()

    @classmethod
    def _afecta_inventario(cls, compra: dict[str, Any]) -> bool:
        return compra["estado"] in cls._ESTADOS_CON_INVENTARIO

    def validar_proveedor(
        self,
        proveedor_ref: str | int,
    ) -> dict[str, Any]:
        clave = self._clave(proveedor_ref)

        proveedor = self._PROVEEDORES_CATALOGO.get(clave)

        if proveedor is None:
            raise ProveedorNoEncontradoError(proveedor_ref)

        return copy.deepcopy(proveedor)

    def validar_producto(
        self,
        producto_ref: str | int,
    ) -> dict[str, Any]:
        clave = self._clave(producto_ref)

        producto = self._PRODUCTOS_CATALOGO.get(clave)

        if producto is None:
            raise ProductoNoEncontradoError(producto_ref)

        return copy.deepcopy(producto)

    def consultar_stock(self, producto_id: str | int) -> int:
        producto = self.validar_producto(producto_id)
        return self._inventario.get(str(producto["id"]), 0)

    def _preparar_compra(
        self,
        cabecera: dict[str, Any],
        detalles_data: list[dict[str, Any]],
        compra_id: int,
        primer_detalle_id: int,
    ) -> tuple[dict[str, Any], int]:

        if not detalles_data:
            raise CompraInvalidaError(
                "La compra debe incluir al menos un detalle."
            )

        tipo = cabecera.get("tipo_compra", "Productos")
        estado = cabecera.get("estado") or "Registrada"

        if tipo not in {"Productos", "Insumos"}:
            raise CompraInvalidaError(
                "El tipo debe ser Productos o Insumos."
            )

        if estado not in self._ESTADOS_VALIDOS:
            raise CompraInvalidaError(
                "El estado de la compra no es válido."
            )

        proveedor = self.validar_proveedor(
            cabecera["proveedor_id"]
        )

        detalles = []
        total = 0.0
        total_articulos = 0
        siguiente_detalle_id = primer_detalle_id

        for item in detalles_data:
            referencia = item["producto_id"]

            cantidad = int(item["cantidad"])
            precio = float(item["precio_unitario"])

            if cantidad <= 0:
                raise CompraInvalidaError(
                    "La cantidad debe ser mayor que cero."
                )

            if precio < 0:
                raise CompraInvalidaError(
                    "El precio unitario no puede ser negativo."
                )

            if tipo == "Productos":
                producto = self.validar_producto(referencia)
                producto_id = producto["id"]
                nombre = producto["nombre"]
                categoria = producto.get("categoria")
            else:
                nombre = str(
                    item.get("producto_nombre") or referencia
                ).strip()

                if not nombre:
                    raise CompraInvalidaError(
                        "El insumo debe tener un nombre."
                    )

                producto_id = str(referencia).strip()

                if not producto_id:
                    raise CompraInvalidaError(
                        "El insumo debe tener un identificador."
                    )

                categoria = item.get("categoria")

            subtotal = round(cantidad * precio, 2)

            detalles.append(
                {
                    "id": siguiente_detalle_id,
                    "producto_id": producto_id,
                    "producto_nombre": nombre,
                    "cantidad": cantidad,
                    "precio_unitario": round(precio, 2),
                    "subtotal": subtotal,
                    "color": item.get("color"),
                    "talla": item.get("talla"),
                    "categoria": (
                        item.get("categoria") or categoria
                    ),
                    "material": item.get("material"),
                }
            )

            siguiente_detalle_id += 1
            total += subtotal
            total_articulos += cantidad

        compra = {
            "id": compra_id,
            "fecha": cabecera.get("fecha") or fecha_hoy_colombia(),
            "proveedor_id": proveedor["id"],
            "proveedor_nombre": proveedor["nombre"],
            "metodo_pago": cabecera.get(
                "metodo_pago", "Transferencia"
            ),
            "estado": estado,
            "tipo_compra": tipo,
            "detalles": detalles,
            "total": round(total, 2),
            "total_articulos": total_articulos,
            "observaciones": cabecera.get("observaciones"),
            "id_empleado": cabecera.get("id_empleado"),
            "empleado": cabecera.get("empleado"),
        }

        return compra, siguiente_detalle_id

    @classmethod
    def _aplicar_movimiento(
        cls,
        inventario: dict[str, int],
        compra: dict[str, Any],
        signo: int,
    ) -> None:
        """
        Aplica o revierte cantidades del inventario temporal.

        Los insumos no se mezclan con el inventario de productos.
        """

        if not cls._afecta_inventario(compra):
            return

        if compra.get("tipo_compra", "Productos") != "Productos":
            return

        for detalle in compra["detalles"]:
            clave = str(detalle["producto_id"])
            cantidad = int(detalle["cantidad"]) * signo

            existencia = inventario.get(clave, 0)
            nueva_existencia = existencia + cantidad

            if nueva_existencia < 0:
                raise CompraInvalidaError(
                    "No se puede realizar la operación porque "
                    f"el inventario del producto {clave} "
                    "quedaría negativo."
                )

            inventario[clave] = nueva_existencia

    def guardar_compra_transaccional(
        self,
        cabecera: dict[str, Any],
        detalles_data: list[dict[str, Any]],
    ) -> dict[str, Any]:

        cls = type(self)

        compra, siguiente_detalle = self._preparar_compra(
            cabecera,
            detalles_data,
            cls._secuencia_compra_id,
            cls._secuencia_detalle_id,
        )

        inventario_origen = self.__dict__.get("_inventario", cls._inventario)
        inventario_nuevo = copy.deepcopy(inventario_origen)
        compras_origen = self.__dict__.get("_db", cls._db)
        compras_nuevas = copy.deepcopy(compras_origen)

        self._aplicar_movimiento(
            inventario_nuevo,
            compra,
            1,
        )

        compras_nuevas.append(compra)

        self._db = compras_nuevas
        cls._db = compras_nuevas
        self._inventario = inventario_nuevo
        cls._inventario = inventario_nuevo
        cls._secuencia_compra_id += 1
        cls._secuencia_detalle_id = siguiente_detalle

        return copy.deepcopy(compra)

    def listar(
        self,
        buscar: str | None = None,
        proveedor_id: int | None = None,
        estado: str | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        limite: int = 500,
        offset: int = 0,
        metodo_pago: str | None = None,
        tipo: str | None = None,
    ) -> list[dict[str, Any]]:
        ordenado = self._filtrar(
            buscar, proveedor_id, estado, fecha_desde, fecha_hasta, metodo_pago, tipo
        )
        return ordenado[offset : offset + limite]

    def contar(
        self,
        buscar: str | None = None,
        proveedor_id: int | None = None,
        estado: str | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        metodo_pago: str | None = None,
        tipo: str | None = None,
    ) -> int:
        """Cuenta las compras que cumplen los filtros (para la paginación)."""
        return len(
            self._filtrar(buscar, proveedor_id, estado, fecha_desde, fecha_hasta, metodo_pago, tipo)
        )

    def listar_metodos_pago(self) -> list[str]:
        """Métodos de pago que aparecen en las compras registradas."""
        db_source = self.__dict__.get("_db", type(self)._db)
        return sorted({c.get("metodo_pago") for c in db_source if c.get("metodo_pago")})

    def _filtrar(
        self,
        buscar: str | None,
        proveedor_id: int | None,
        estado: str | None,
        fecha_desde: date | None,
        fecha_hasta: date | None,
        metodo_pago: str | None,
        tipo: str | None = None,
    ) -> list[dict[str, Any]]:
        db_source = self.__dict__.get("_db", type(self)._db)
        resultado = copy.deepcopy(db_source)
        if tipo and str(tipo).strip().lower() != "todos":
            tipo_plural = "Insumos" if "insumo" in str(tipo).lower() else "Productos"
            resultado = [
                c for c in resultado
                if c.get("tipo_compra") in (tipo_plural, TIPO_COMPRA_MIXTA)
            ]
        if proveedor_id:
            resultado = [c for c in resultado if c.get("proveedor_id") == proveedor_id]
        if estado:
            resultado = [c for c in resultado if c.get("estado", "").lower() == estado.lower()]
        if metodo_pago:
            mp = metodo_pago.strip().lower()
            resultado = [c for c in resultado if c.get("metodo_pago", "").strip().lower() == mp]
        if fecha_desde:
            resultado = [c for c in resultado if c.get("fecha") and c.get("fecha") >= fecha_desde]
        if fecha_hasta:
            resultado = [c for c in resultado if c.get("fecha") and c.get("fecha") <= fecha_hasta]
        if buscar:
            b = buscar.strip().lower()
            resultado = [
                c for c in resultado
                if b in c.get("proveedor_nombre", "").lower()
                or b in str(c.get("id", ""))
                or b in c.get("metodo_pago", "").lower()
            ]
        return sorted(resultado, key=lambda compra: compra["id"], reverse=True)

    def obtener_metricas(self) -> dict[str, Any]:
        db_source = self.__dict__.get("_db", type(self)._db)
        total_compras = len(db_source)
        compras_activas = [
            c for c in db_source
            if c.get("estado") != "Anulada"
        ]
        monto_total = sum(float(c.get("total", 0.0)) for c in compras_activas)
        promedio = (monto_total / len(compras_activas)) if compras_activas else 0.0
        por_estado = {}
        for c in db_source:
            est = c.get("estado", "Completada")
            por_estado[est] = por_estado.get(est, 0) + 1
        return {
            "total_compras": total_compras,
            "compras_mes": total_compras,
            "monto_total": monto_total,
            "promedio": promedio,
            "por_estado": por_estado,
        }

    def obtener_por_id(
        self,
        compra_id: int,
    ) -> dict[str, Any] | None:
        db_source = self.__dict__.get("_db", type(self)._db)
        for compra in db_source:
            if compra["id"] == compra_id:
                return copy.deepcopy(compra)

        return None

    def actualizar_compra(
        self,
        compra_id: int,
        cabecera: dict[str, Any],
        detalles_data: list[dict[str, Any]],
    ) -> dict[str, Any]:

        cls = type(self)

        anterior = self.obtener_por_id(compra_id)

        if anterior is None:
            raise CompraNoEncontradaError(compra_id)

        if anterior.get("estado") == "Anulada":
            raise CompraInvalidaError("No se puede editar una compra anulada.")

        actualizada, siguiente_detalle = self._preparar_compra(
            cabecera,
            detalles_data,
            compra_id,
            cls._secuencia_detalle_id,
        )

        # Conservar la fecha original si no se envía una nueva fecha.
        actualizada["fecha"] = cabecera.get("fecha") or anterior["fecha"]

        inventario_origen = self.__dict__.get("_inventario", cls._inventario)
        inventario_nuevo = copy.deepcopy(inventario_origen)
        compras_origen = self.__dict__.get("_db", cls._db)
        compras_nuevas = copy.deepcopy(compras_origen)

        # Primero revertir el efecto de la compra anterior.
        self._aplicar_movimiento(
            inventario_nuevo,
            anterior,
            -1,
        )

        # Después aplicar el efecto de la compra editada.
        self._aplicar_movimiento(
            inventario_nuevo,
            actualizada,
            1,
        )

        for indice, compra in enumerate(compras_nuevas):
            if compra["id"] == compra_id:
                compras_nuevas[indice] = actualizada
                break

        cls._db = compras_nuevas
        cls._inventario = inventario_nuevo
        cls._secuencia_detalle_id = siguiente_detalle

        return copy.deepcopy(actualizada)

    def cambiar_estado(
        self,
        compra_id: int,
        estado: str,
        id_empleado: int | None = None,
    ) -> dict[str, Any]:

        cls = type(self)

        if estado not in self._ESTADOS_VALIDOS:
            raise CompraInvalidaError(
                "El estado de la compra no es válido."
            )

        anterior = self.obtener_por_id(compra_id)

        if anterior is None:
            raise CompraNoEncontradaError(compra_id)

        if anterior.get("estado") == "Anulada":
            raise CompraInvalidaError("Esta compra ya se encuentra anulada y no puede modificarse.")

        if anterior.get("estado") == "Completada" and estado != "Anulada":
            raise CompraInvalidaError("Una compra completada únicamente puede ser anulada.")

        actualizada = copy.deepcopy(anterior)
        actualizada["estado"] = estado

        inventario_origen = self.__dict__.get("_inventario", cls._inventario)
        inventario_nuevo = copy.deepcopy(inventario_origen)
        compras_origen = self.__dict__.get("_db", cls._db)
        compras_nuevas = copy.deepcopy(compras_origen)

        self._aplicar_movimiento(
            inventario_nuevo,
            anterior,
            -1,
        )

        self._aplicar_movimiento(
            inventario_nuevo,
            actualizada,
            1,
        )

        for indice, compra in enumerate(compras_nuevas):
            if compra["id"] == compra_id:
                compras_nuevas[indice] = actualizada
                break

        self._db = compras_nuevas
        cls._db = compras_nuevas
        self._inventario = inventario_nuevo
        cls._inventario = inventario_nuevo

        return copy.deepcopy(actualizada)

    def anular_compra(
        self,
        compra_id: int,
        id_empleado: int | None = None,
    ) -> dict[str, Any]:
        anterior = self.obtener_por_id(compra_id)
        if anterior is None:
            raise CompraNoEncontradaError(compra_id)

        if anterior.get("estado") == "Anulada":
            raise CompraInvalidaError("Esta compra ya se encuentra anulada.")

        return self.cambiar_estado(compra_id, "Anulada", id_empleado=id_empleado)

    def eliminar_compra(
        self,
        compra_id: int,
        id_empleado: int | None = None,
    ) -> None:
        self.anular_compra(compra_id, id_empleado=id_empleado)

    def obtener_catalogo_recursos(self) -> dict[str, Any]:
        return {
            "proveedores": [
                {"id": 1, "nombre": "Textiles Andinos SAS"},
                {"id": 2, "nombre": "Insumos Creativos Colombia"},
                {"id": 3, "nombre": "Distribuciones El Dorado"},
                {"id": 4, "nombre": "Mercería La Estrella"},
                {"id": 5, "nombre": "Moda Mayorista Nacional"},
            ],
            "metodos_pago": [
                {"id": 2, "nombre": "Bancolombiaa"},
                {"id": 3, "nombre": "Tarjeta Débito"},
                {"id": 4, "nombre": "Tarjeta Crédito"},
                {"id": 5, "nombre": "Nequi"},
            ],
            "insumos": [
                {"id": 1, "nombre": "Balín Plateado 4mm", "stock": 500, "precio": 1200.0},
                {"id": 2, "nombre": "Chaquira Acrílica Multicolor", "stock": 800, "precio": 800.0},
                {"id": 6, "nombre": "Tela Algodón Negra", "stock": 120, "precio": 15000.0},
            ],
            "productos": [
                {"id": 1, "id_producto_vari": 1, "id_producto": 1, "nombre": "Camisa urbana de algodón", "categoria": "Ropa", "color": "Blanco", "talla": "M", "stock": 11, "precio": 89000.0},
                {"id": 2, "id_producto_vari": 2, "id_producto": 2, "nombre": "Camiseta básica negra", "categoria": "Ropa", "color": "Negro", "talla": "M", "stock": 25, "precio": 49000.0},
                {"id": 3, "id_producto_vari": 3, "id_producto": 3, "nombre": "Pulsera tejida artesanal", "categoria": "Accesorios", "color": "Rojo", "talla": "Única", "stock": 20, "precio": 28000.0},
                {"id": 4, "id_producto_vari": 4, "id_producto": 4, "nombre": "Cadena urbana de acero", "categoria": "Accesorios", "color": "Negro", "talla": "Única", "stock": 12, "precio": 45000.0},
                {"id": 5, "id_producto_vari": 5, "id_producto": 5, "nombre": "Pulsera de hilo encerado", "categoria": "Accesorios", "color": "Azul", "talla": "Única", "stock": 18, "precio": 22000.0},
                {"id": 6, "id_producto_vari": 6, "id_producto": 6, "nombre": "Pantalón cargo negro", "categoria": "Ropa", "color": "Negro", "talla": "L", "stock": 10, "precio": 115000.0},
                {"id": 7, "id_producto_vari": 7, "id_producto": 7, "nombre": "Collar minimalista plata", "categoria": "Accesorios", "color": "Blanco", "talla": "Única", "stock": 8, "precio": 65000.0},
                {"id": 8, "id_producto_vari": 8, "id_producto": 8, "nombre": "Manilla de cuero", "categoria": "Accesorios", "color": "Negro", "talla": "Única", "stock": 14, "precio": 35000.0},
                {"id": 9, "id_producto_vari": 9, "id_producto": 9, "nombre": "Camisa oversize blanca", "categoria": "Ropa", "color": "Blanco", "talla": "M", "stock": 12, "precio": 92000.0},
                {"id": 10, "id_producto_vari": 10, "id_producto": 10, "nombre": "Pantalón jogger gris", "categoria": "Ropa", "color": "Negro", "talla": "L", "stock": 16, "precio": 85000.0},
            ],
        }


class CompraPostgresRepository:
    """Implementación conectada a PostgreSQL mediante procedimientos almacenados de Supabase."""

    _tiene_sp_actualizar_cache: bool | None = None
    _tiene_sp_anular_cache: bool | None = None

    def __init__(self):
        self._get_connection = get_connection

    def _mapear_error(self, error: Exception, id_compra: int | None = None):
        raw_limpio = str(error).split("CONTEXT:")[0].replace("ERROR:", "").strip()
        msg = raw_limpio.lower()
        sqlstate = getattr(error, "sqlstate", None)

        if "ya se encuentra anulada" in msg or "anulada no puede" in msg or "compra anulada" in msg:
            raise CompraInvalidaError(raw_limpio or "Esta compra ya se encuentra anulada.") from error

        if "no se puede anular" in msg:
            raise CompraInvalidaError(raw_limpio) from error

        if "volver a registrada" in msg or "no puede reabrirse" in msg:
            raise CompraInvalidaError(raw_limpio or "Una compra anulada no puede volver a Registrada.") from error

        if (
            "compra registrada:" in msg
            or "estado registrada" in msg
            or "completada solo puede" in msg
            or "completada: sólo se permite" in msg
            or "completada únicamente puede" in msg
        ):
            raise CompraInvalidaError(raw_limpio or "Una compra registrada únicamente puede ser anulada.") from error

        if "fecha futura" in msg or "fechas futuras" in msg:
            raise CompraInvalidaError("No se permiten fechas futuras para la compra.") from error

        if "stock insuficiente" in msg or ("insuficiente" in msg and "stock" in msg):
            raise CompraInvalidaError(raw_limpio or "No se puede anular la compra: stock insuficiente para revertir el inventario.") from error

        if "stock máximo excedido" in msg or "maximo excedido" in msg:
            raise CompraInvalidaError("No se puede completar la compra: excede el stock máximo permitido en inventario.") from error

        if "proveedor" in msg and ("no existe" in msg or "inactiv" in msg or "no encontrad" in msg):
            raise ProveedorNoEncontradoError(str(error)) from error

        if ("variante" in msg or "insumo" in msg or "producto" in msg) and ("no existe" in msg or "inactiv" in msg or "no encontrad" in msg):
            raise ProductoNoEncontradoError(str(error)) from error

        if sqlstate == "P0002" or "no encontrad" in msg or "no se encontró" in msg:
            raise CompraNoEncontradaError(id_compra or 0) from error

        if sqlstate in ("22023", "22003") or "inválid" in msg or "debe ser" in msg or "excede" in msg:
            raise CompraInvalidaError(raw_limpio or "Parámetro o transición de compra inválida.") from error

    def _resolver_id_proveedor(self, cursor, prov_val) -> int:
        if isinstance(prov_val, int):
            return prov_val
        s = str(prov_val).strip()
        if s.isdigit():
            return int(s)

        alias_map = {
            "textiles sa": 1,
            "textiles andinos": 1,
            "textiles andinos sas": 1,
            "moda global": 2,
            "insumos creativos": 2,
            "insumos creativos colombia": 2,
            "fashionpro": 3,
            "distribuciones el dorado": 3,
            "industrias ropa": 4,
            "mercería la estrella": 4,
            "merceria la estrella": 4,
            "confecciones norte": 5,
            "moda mayorista nacional": 5,
            "materias primas sa": 1,
            "insumos del norte": 2,
            "textilpro": 3,
            "distribuidora central": 4,
        }
        s_lower = s.lower()
        if s_lower in alias_map:
            return alias_map[s_lower]

        cursor.execute("SELECT id_proveedor FROM tb_proveedores WHERE LOWER(nombre) = LOWER(%s) LIMIT 1;", (s,))
        row = cursor.fetchone()
        if row:
            return row[0]
        cursor.execute("SELECT id_proveedor FROM tb_proveedores WHERE LOWER(nombre) LIKE LOWER(%s) LIMIT 1;", (f"%{s}%",))
        row = cursor.fetchone()
        if row:
            return row[0]
        raise ProveedorNoEncontradoError(f"No se encontró el proveedor '{s}'.")

    def _resolver_id_metodo_pago(self, cursor, mp_val) -> int:
        if isinstance(mp_val, int):
            return mp_val
        s = str(mp_val or "").strip()
        if s.isdigit():
            return int(s)
        cursor.execute("SELECT id_metodo_pago FROM tb_metodo_pago WHERE LOWER(nombre) = LOWER(%s) AND estado = 'Activo' LIMIT 1;", (s,))
        row = cursor.fetchone()
        if row:
            return row[0]
        cursor.execute("SELECT id_metodo_pago FROM tb_metodo_pago WHERE LOWER(nombre) LIKE LOWER(%s) AND estado = 'Activo' LIMIT 1;", (f"%{s}%",))
        row = cursor.fetchone()
        if row:
            return row[0]
        cursor.execute("SELECT id_metodo_pago FROM tb_metodo_pago WHERE LOWER(nombre) = LOWER(%s) LIMIT 1;", (s,))
        row = cursor.fetchone()
        if row:
            return row[0]
        cursor.execute("SELECT id_metodo_pago FROM tb_metodo_pago WHERE estado = 'Activo' ORDER BY id_metodo_pago LIMIT 1;")
        row = cursor.fetchone()
        if row:
            return row[0]
        return 1

    ESTADOS_ID_MAP = {
        "registrada": 1,
        "anulada": 6,
    }

    # Estados vigentes de una compra: Registrada (1) o Anulada (6).
    _ESTADOS_PERMITIDOS_COMPRAS = {
        "registrada": "Registrada",
        "anulada": "Anulada",
    }

    def _resolver_id_estado(self, estado_str: str, cursor=None, *, opcional: bool = False) -> int | None:
        s = str(estado_str or "").strip().lower()
        if not s:
            return None if opcional else self._resolver_id_estado("Registrada", cursor=cursor)

        if s == "cancelada":
            if opcional:
                return None
            raise CompraInvalidaError(
                "El estado 'Cancelada' no aplica en compras. Utiliza el estado 'Anulada'."
            )

        if s.isdigit():
            val = int(s)
            if cursor is not None:
                cursor.execute(
                    """
                    SELECT id_estado_comp
                    FROM tb_estado_comp
                    WHERE id_estado_comp = %s
                      AND LOWER(BTRIM(nombre)) IN ('registrada', 'anulada')
                    LIMIT 1;
                    """,
                    (val,),
                )
                row = cursor.fetchone()
                if row:
                    return int(row[0])
                if opcional:
                    return None
                raise CompraInvalidaError("Estado de compra inválido. Estados permitidos: Registrada y Anulada.")
            if val in (1, 6):
                return val
            return None if opcional else 1

        nombre_bd = self._ESTADOS_PERMITIDOS_COMPRAS.get(s)
        if nombre_bd is None:
            if opcional:
                return None
            raise CompraInvalidaError(
                f"El estado '{estado_str}' no es válido. Los estados permitidos son Registrada y Anulada."
            )

        if cursor is not None:
            cursor.execute(
                "SELECT id_estado_comp FROM tb_estado_comp WHERE LOWER(BTRIM(nombre)) = LOWER(%s) LIMIT 1;",
                (nombre_bd,),
            )
            row = cursor.fetchone()
            if row:
                return int(row[0])
            if opcional:
                return None
            raise CompraInvalidaError(
                f"El estado '{nombre_bd}' no existe en la tabla tb_estado_comp de Supabase."
            )

        return self.ESTADOS_ID_MAP.get(s)

    def _resolver_id_item(self, cursor, tipo_compra: str, prod_id, prod_nombre=None) -> int:
        if tipo_compra == "Insumo":
            alias_insumos = {
                "balin": 1,
                "chaquira": 2,
                "dije": 3,
                "argolla": 4,
                "broche": 5,
                "tela algodon negra": 6,
                "tela algodon blanca": 7,
                "hilo nylon": 8,
                "cierre metalico": 9,
                "remache": 10,
            }

            cand_insumo = None
            if isinstance(prod_id, int):
                cand_insumo = prod_id
            elif isinstance(prod_id, str) and prod_id.strip().isdigit():
                cand_insumo = int(prod_id.strip())

            if cand_insumo is not None:
                cursor.execute(
                    "SELECT id_insumo FROM tb_insumos WHERE id_insumo = %s AND (estado = 'Activo' OR estado IS NULL) LIMIT 1;",
                    (cand_insumo,),
                )
                row = cursor.fetchone()
                if row:
                    return row[0]

            s = str(prod_id or "").strip()
            s_lower = s.lower()
            for k, v in alias_insumos.items():
                if k in s_lower:
                    return v

            nombre_busca = prod_nombre or s
            if nombre_busca:
                cursor.execute(
                    "SELECT id_insumo FROM tb_insumos WHERE LOWER(nombre) = LOWER(%s) AND (estado = 'Activo' OR estado IS NULL) LIMIT 1;",
                    (nombre_busca.strip(),),
                )
                row = cursor.fetchone()
                if row:
                    return row[0]
                cursor.execute(
                    "SELECT id_insumo FROM tb_insumos WHERE LOWER(nombre) LIKE LOWER(%s) AND (estado = 'Activo' OR estado IS NULL) LIMIT 1;",
                    (f"%{nombre_busca.strip()}%",),
                )
                row = cursor.fetchone()
                if row:
                    return row[0]
            raise ProductoNoEncontradoError(f"No se encontró el insumo '{nombre_busca or prod_id}'.")
        else:
            alias_productos = {
                "101": 1,
                "102": 3,
                "103": 7,
                "104": 4,
                "camisas": 1,
                "pro01": 1,
                "pulseras": 3,
                "pro02": 3,
                "collares": 7,
                "pro03": 7,
                "par de aretes": 4,
                "pro04": 4,
            }

            cand_id = None
            if isinstance(prod_id, int):
                cand_id = prod_id
            elif isinstance(prod_id, str) and prod_id.strip().isdigit():
                cand_id = int(prod_id.strip())

            # 1. Si se pasó un ID numérico, validar si existe como variante activa en Supabase
            if cand_id is not None:
                cursor.execute("""
                    SELECT pv.id_producto_vari 
                    FROM tb_producto_variante pv
                    JOIN tb_productos p ON p.id_producto = pv.id_producto
                    WHERE pv.id_producto_vari = %s AND pv.estado = true AND p.estado = true
                    LIMIT 1;
                """, (cand_id,))
                row = cursor.fetchone()
                if row:
                    return row[0]

                # 2. Si no es variante directa, verificar si es id_producto (confusión entre id_producto e id_producto_vari)
                cursor.execute("""
                    SELECT pv.id_producto_vari 
                    FROM tb_producto_variante pv
                    JOIN tb_productos p ON p.id_producto = pv.id_producto
                    WHERE pv.id_producto = %s AND pv.estado = true AND p.estado = true
                    ORDER BY pv.id_producto_vari ASC
                    LIMIT 1;
                """, (cand_id,))
                row = cursor.fetchone()
                if row:
                    return row[0]

            s = str(prod_id or "").strip()
            if s.lower() in alias_productos:
                return alias_productos[s.lower()]

            nombre_busca = prod_nombre or s
            if nombre_busca and nombre_busca.lower() in alias_productos:
                return alias_productos[nombre_busca.lower()]

            # 3. Búsqueda por nombre exacto en tb_productos hacia variante activa
            if nombre_busca:
                cursor.execute("""
                    SELECT pv.id_producto_vari 
                    FROM tb_producto_variante pv
                    JOIN tb_productos p ON p.id_producto = pv.id_producto
                    WHERE LOWER(p.nombre) = LOWER(%s) AND pv.estado = true AND p.estado = true
                    ORDER BY pv.id_producto_vari ASC
                    LIMIT 1;
                """, (nombre_busca.strip(),))
                row = cursor.fetchone()
                if row:
                    return row[0]

                # 4. Búsqueda por coincidencia parcial de nombre
                cursor.execute("""
                    SELECT pv.id_producto_vari 
                    FROM tb_producto_variante pv
                    JOIN tb_productos p ON p.id_producto = pv.id_producto
                    WHERE LOWER(p.nombre) LIKE LOWER(%s) AND pv.estado = true AND p.estado = true
                    ORDER BY pv.id_producto_vari ASC
                    LIMIT 1;
                """, (f"%{nombre_busca.strip()}%",))
                row = cursor.fetchone()
                if row:
                    return row[0]

            raise ProductoNoEncontradoError(f"No se encontró el producto o variante '{nombre_busca or prod_id}'.")

    def _formatear_compra(self, raw: dict[str, Any]) -> dict[str, Any]:
        detalles = raw.get("detalles") or []
        # El tipo se deduce de los detalles: Productos, Insumos o Mixta si tiene ambos
        tipos_detalle = {
            "Insumo" if d.get("tipo_compra") == "Insumo" else "Producto"
            for d in detalles
        }
        if len(tipos_detalle) > 1:
            tipo_compra = TIPO_COMPRA_MIXTA
        elif tipos_detalle == {"Insumo"}:
            tipo_compra = "Insumos"
        else:
            tipo_compra = "Productos"

        detalles_resp = [
            {
                "id": d["id_det_compra"],
                "producto_id": d.get("id_insumo") or d.get("id_producto_vari") or 0,
                "producto_nombre": d.get("nombre_item") or "",
                "cantidad": int(d["cantidad"]),
                "precio_unitario": float(d["precio_unitario"]),
                "subtotal": float(d.get("subtotal") or (d["cantidad"] * d["precio_unitario"])),
                "color": d.get("color"),
                "talla": d.get("talla"),
                "categoria": d.get("categoria"),
                "material": d.get("material"),
                "tipo_item": "Insumo" if d.get("tipo_compra") == "Insumo" else "Producto",
            }
            for d in detalles
        ]

        fecha_val = raw.get("fecha")
        if isinstance(fecha_val, str):
            fecha_val = date.fromisoformat(fecha_val)
        elif not fecha_val:
            fecha_val = fecha_hoy_colombia()

        return {
            "id": raw["id_compra"],
            "fecha": fecha_val,
            "proveedor_id": raw.get("id_proveedor") or 0,
            "proveedor_nombre": raw.get("proveedor") or "",
            "metodo_pago": raw.get("metodo_pago") or "",
            "estado": raw.get("estado_compra") or "Registrada",
            "detalles": detalles_resp,
            "total": float(raw.get("total") or 0.0),
            "total_articulos": sum(d["cantidad"] for d in detalles_resp),
            "observaciones": None,
            "tipo_compra": tipo_compra,
            "id_empleado": raw.get("id_empleado"),
            "empleado": raw.get("empleado"),
        }

    def consultar_stock(self, producto_id: str | int, tipo: str | None = None) -> int:
        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    s = str(producto_id).strip()
                    if s.isdigit():
                        val = int(s)
                        if tipo and "insumo" in tipo.lower():
                            cursor.execute("SELECT stock FROM tb_insumos WHERE id_insumo = %s;", (val,))
                            row = cursor.fetchone()
                            if row is not None:
                                return row[0]
                        elif tipo and "prod" in tipo.lower():
                            cursor.execute("SELECT stock FROM tb_producto_variante WHERE id_producto_vari = %s;", (val,))
                            row = cursor.fetchone()
                            if row is not None:
                                return row[0]
                        else:
                            cursor.execute("SELECT stock FROM tb_insumos WHERE id_insumo = %s;", (val,))
                            row = cursor.fetchone()
                            if row is not None:
                                return row[0]
                            cursor.execute("SELECT stock FROM tb_producto_variante WHERE id_producto_vari = %s;", (val,))
                            row = cursor.fetchone()
                            if row is not None:
                                return row[0]
                    cursor.execute("SELECT stock FROM tb_insumos WHERE LOWER(nombre) = LOWER(%s);", (s,))
                    row = cursor.fetchone()
                    if row is not None:
                        return row[0]
                    return 0
        except Exception:
            return 0

    @staticmethod
    def _normalizar_tipo_compra(tipo):
        """Acepta singular/plural; nunca convierte un valor desconocido en Producto."""
        valor = str(tipo or "").strip().lower()
        if valor in ("insumo", "insumos"):
            return "Insumo"
        if valor in ("producto", "productos"):
            return "Producto"
        raise CompraInvalidaError(
            "El tipo de compra debe ser Insumo(s) o Producto(s)."
        )

    def _obtener_por_id_en_cursor(self, cursor, compra_id: int) -> dict[str, Any] | None:
        cursor.execute("SELECT sp_obtener_compra(%s);", (compra_id,))
        row = cursor.fetchone()
        if not row or not row[0]:
            return None
        return self._formatear_compra(row[0])

    def guardar_compra_transaccional(
        self,
        cabecera: dict[str, Any],
        detalles_data: list[dict[str, Any]],
    ) -> dict[str, Any]:
        tipo_normalizado = self._normalizar_tipo_compra(cabecera.get("tipo_compra"))
        fecha_compra = cabecera.get("fecha") or fecha_hoy_colombia()
        if fecha_compra > fecha_hoy_colombia():
            raise CompraInvalidaError("No se permiten fechas futuras para la compra.")
        if str(cabecera.get("estado") or "").strip().lower() == "anulada":
            raise CompraInvalidaError(
                "No se permite registrar directamente una compra en estado Anulada."
            )

        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    id_prov = self._resolver_id_proveedor(cursor, cabecera["proveedor_id"])
                    id_mp = self._resolver_id_metodo_pago(cursor, cabecera.get("metodo_pago"))
                    id_estado = self._resolver_id_estado(cabecera.get("estado"), cursor=cursor)

                    detalles_payload = []
                    for item in detalles_data:
                        item_id = self._resolver_id_item(cursor, tipo_normalizado, item["producto_id"], item.get("producto_nombre"))
                        d_dict: dict[str, Any] = {
                            "tipo_compra": tipo_normalizado,
                            "cantidad": int(item["cantidad"]),
                            "precio_unitario": float(item["precio_unitario"]),
                        }
                        if tipo_normalizado == "Insumo":
                            d_dict["id_insumo"] = item_id
                        else:
                            d_dict["id_producto_vari"] = item_id
                        detalles_payload.append(d_dict)

                    cursor.execute(
                        """
                        SELECT sp_registrar_compra(
                            p_id_proveedor   => %s,
                            p_id_metodo_pago => %s,
                            p_detalles       => %s::jsonb,
                            p_id_estado_comp => %s,
                            p_fecha          => %s,
                            p_id_empleado    => %s
                        );
                        """,
                        (
                            id_prov,
                            id_mp,
                            json.dumps(detalles_payload),
                            id_estado,
                            fecha_compra,
                            cabecera.get("id_empleado"),
                        ),
                    )
                    id_compra = cursor.fetchone()[0]
                    compra = self._obtener_por_id_en_cursor(cursor, id_compra)
                    conn.commit()

                    if not compra:
                        raise CompraNoEncontradaError(id_compra)
                    return compra
        except psycopg.Error as error:
            self._mapear_error(error)
            raise

    # Filtros compartidos por el listado y el conteo de compras.
    # Se usan parámetros con nombre para no repetir valores en la consulta.
    _SQL_FROM_FILTROS = """
        FROM tb_compras c
        JOIN tb_proveedores prov ON c.id_proveedor = prov.id_proveedor
        JOIN tb_metodo_pago mp ON c.id_metodo_pago = mp.id_metodo_pago
        JOIN tb_estado_comp ec ON c.id_estado_comp = ec.id_estado_comp
        LEFT JOIN tb_empleado emp ON c.id_empleado = emp.id_empleado
        WHERE
            (%(proveedor_id)s::int IS NULL OR c.id_proveedor = %(proveedor_id)s::int)
            AND (%(id_estado)s::int IS NULL OR c.id_estado_comp = %(id_estado)s::int)
            AND (
                %(metodo_pago)s::text IS NULL
                OR LOWER(BTRIM(mp.nombre)) = LOWER(BTRIM(%(metodo_pago)s::text))
            )
            AND (%(fecha_desde)s::date IS NULL OR c.fecha >= %(fecha_desde)s::date)
            AND (%(fecha_hasta)s::date IS NULL OR c.fecha <= %(fecha_hasta)s::date)
            AND (
                %(tipo)s::text IS NULL
                OR EXISTS (
                    SELECT 1
                    FROM tb_det_compras dct
                    WHERE dct.id_compra = c.id_compra
                      AND dct.tipo_compra = %(tipo)s::text
                )
            )
            AND (
                %(buscar)s::text IS NULL
                OR c.id_compra::text ILIKE '%%' || %(buscar)s::text || '%%'
                OR prov.nombre ILIKE '%%' || %(buscar)s::text || '%%'
                OR ec.nombre ILIKE '%%' || %(buscar)s::text || '%%'
                OR mp.nombre ILIKE '%%' || %(buscar)s::text || '%%'
                OR COALESCE(concat_ws(' ', emp.nombres, emp.apellidos), '') ILIKE '%%' || %(buscar)s::text || '%%'
                OR c.fecha::text ILIKE '%%' || %(buscar)s::text || '%%'
                OR c.total::text ILIKE '%%' || %(buscar)s::text || '%%'
                OR EXISTS (
                    SELECT 1
                    FROM tb_det_compras dcb
                    LEFT JOIN tb_insumos insb ON dcb.id_insumo = insb.id_insumo
                    LEFT JOIN tb_producto_variante pvb ON dcb.id_producto_vari = pvb.id_producto_vari
                    LEFT JOIN tb_productos prodb ON pvb.id_producto = prodb.id_producto
                    WHERE dcb.id_compra = c.id_compra
                      AND COALESCE(insb.nombre, prodb.nombre, '') ILIKE '%%' || %(buscar)s::text || '%%'
                )
            )
    """

    @staticmethod
    def _normalizar_tipo_filtro(tipo: str | None) -> str | None:
        """Convierte el filtro Productos/Insumos al valor de tb_det_compras.tipo_compra."""
        valor = str(tipo or "").strip().lower()
        if not valor or valor == "todos":
            return None
        if valor not in TIPOS_FILTRO:
            raise CompraInvalidaError(
                "El tipo de compra para filtrar debe ser Productos o Insumos."
            )
        return TIPOS_FILTRO[valor]

    def _parametros_filtro(
        self,
        cursor,
        buscar: str | None,
        proveedor_id: int | None,
        estado: str | None,
        fecha_desde: date | None,
        fecha_hasta: date | None,
        metodo_pago: str | None,
        tipo: str | None = None,
    ) -> dict[str, Any] | None:
        """Prepara los parámetros de filtro. Retorna None si el estado pedido no existe."""
        id_estado = None
        if estado:
            id_estado = self._resolver_id_estado(estado, cursor=cursor, opcional=True)
            if id_estado is None:
                return None
        return {
            "tipo": self._normalizar_tipo_filtro(tipo),
            "buscar": buscar.strip() if buscar and buscar.strip() else None,
            "proveedor_id": proveedor_id,
            "id_estado": id_estado,
            "metodo_pago": metodo_pago.strip() if metodo_pago and metodo_pago.strip() else None,
            "fecha_desde": fecha_desde,
            "fecha_hasta": fecha_hasta,
        }

    def listar(
        self,
        buscar: str | None = None,
        proveedor_id: int | None = None,
        estado: str | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        limite: int = 500,
        offset: int = 0,
        metodo_pago: str | None = None,
        tipo: str | None = None,
    ) -> list[dict[str, Any]]:
        """Lista compras en una sola consulta plana con JOINs y agrupación JSON (sin N+1)."""
        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    params = self._parametros_filtro(
                        cursor, buscar, proveedor_id, estado, fecha_desde, fecha_hasta, metodo_pago, tipo
                    )
                    if params is None:
                        return []
                    try:
                        cursor.execute(
                            f"""
                            WITH compras_filtradas AS (
                                SELECT
                                    c.id_compra,
                                    c.fecha,
                                    c.id_proveedor,
                                    prov.nombre AS proveedor,
                                    mp.nombre AS metodo_pago,
                                    ec.nombre AS estado_compra,
                                    c.id_empleado,
                                    CASE
                                        WHEN emp.id_empleado IS NULL THEN NULL
                                        ELSE BTRIM(concat_ws(' ', emp.nombres, emp.apellidos))
                                    END AS empleado,
                                    c.total
                                {self._SQL_FROM_FILTROS}
                                ORDER BY c.id_compra DESC
                                LIMIT %(limite)s OFFSET %(offset)s
                            ),
                            detalles_agrupados AS (
                                SELECT
                                    dc.id_compra,
                                    json_agg(
                                        json_build_object(
                                            'id_det_compra', dc.id_det_compra,
                                            'tipo_compra', dc.tipo_compra,
                                            'id_insumo', dc.id_insumo,
                                            'id_producto_vari', dc.id_producto_vari,
                                            'nombre_item', COALESCE(ins.nombre, prod.nombre, ''),
                                            'cantidad', dc.cantidad,
                                            'precio_unitario', dc.precio_unitario,
                                            'subtotal', dc.cantidad * dc.precio_unitario,
                                            'color', col.nombre,
                                            'talla', tal.nombre,
                                            'categoria', COALESCE(cat_prod.nombre, cat_ins.nombre)
                                        ) ORDER BY dc.id_det_compra ASC
                                    ) AS detalles
                                FROM tb_det_compras dc
                                JOIN compras_filtradas cf_ids ON cf_ids.id_compra = dc.id_compra
                                LEFT JOIN tb_insumos ins ON dc.id_insumo = ins.id_insumo
                                LEFT JOIN tb_categorias cat_ins ON ins.id_categoria = cat_ins.id_categoria
                                LEFT JOIN tb_producto_variante pv ON dc.id_producto_vari = pv.id_producto_vari
                                LEFT JOIN tb_productos prod ON pv.id_producto = prod.id_producto
                                LEFT JOIN tb_categorias cat_prod ON prod.id_categoria = cat_prod.id_categoria
                                LEFT JOIN tb_colores col ON pv.id_color = col.id_color
                                LEFT JOIN tb_tallas tal ON pv.id_talla = tal.id_talla
                                GROUP BY dc.id_compra
                            )
                            SELECT json_build_object(
                                'id_compra', cf.id_compra,
                                'fecha', cf.fecha,
                                'id_proveedor', cf.id_proveedor,
                                'proveedor', cf.proveedor,
                                'metodo_pago', cf.metodo_pago,
                                'estado_compra', cf.estado_compra,
                                'id_empleado', cf.id_empleado,
                                'empleado', cf.empleado,
                                'total', cf.total,
                                'detalles', COALESCE(da.detalles, '[]'::json)
                            )
                            FROM compras_filtradas cf
                            LEFT JOIN detalles_agrupados da ON da.id_compra = cf.id_compra
                            ORDER BY cf.id_compra DESC;
                            """,
                            {**params, "limite": limite, "offset": offset},
                        )
                        filas = cursor.fetchall()
                        return [self._formatear_compra(f[0]) for f in filas if f and f[0]]
                    except psycopg.Error:
                        conn.rollback()
                        if metodo_pago or params["tipo"]:
                            # El procedimiento antiguo no filtra por método de pago ni por tipo.
                            raise
                        p_buscar = params["buscar"]
                        id_estado = params["id_estado"]
                        cursor.execute(
                            """
                            SELECT sp_obtener_compra(c.id_compra)
                            FROM sp_listar_compras(
                                p_id_proveedor => %s,
                                p_id_estado_comp => %s,
                                p_fecha_desde => %s,
                                p_fecha_hasta => %s,
                                p_buscar => %s,
                                p_limite => %s,
                                p_offset => %s
                            ) c
                            ORDER BY c.id_compra DESC;
                            """,
                            (
                                proveedor_id,
                                id_estado,
                                fecha_desde,
                                fecha_hasta,
                                p_buscar,
                                limite,
                                offset,
                            ),
                        )
                        filas = cursor.fetchall()
                        return [self._formatear_compra(f[0]) for f in filas if f and f[0]]
        except psycopg.Error as error:
            self._mapear_error(error)
            raise

    def contar(
        self,
        buscar: str | None = None,
        proveedor_id: int | None = None,
        estado: str | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        metodo_pago: str | None = None,
        tipo: str | None = None,
    ) -> int:
        """Cuenta las compras que cumplen los filtros (para la paginación)."""
        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    params = self._parametros_filtro(
                        cursor, buscar, proveedor_id, estado, fecha_desde, fecha_hasta, metodo_pago, tipo
                    )
                    if params is None:
                        return 0
                    cursor.execute(f"SELECT COUNT(*) {self._SQL_FROM_FILTROS};", params)
                    fila = cursor.fetchone()
                    return int(fila[0]) if fila else 0
        except psycopg.Error as error:
            self._mapear_error(error)
            raise

    def listar_metodos_pago(self) -> list[str]:
        """Métodos de pago que aparecen en las compras registradas (no depende del módulo eliminado)."""
        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT DISTINCT BTRIM(mp.nombre) AS nombre
                        FROM tb_compras c
                        JOIN tb_metodo_pago mp ON mp.id_metodo_pago = c.id_metodo_pago
                        WHERE mp.nombre IS NOT NULL AND BTRIM(mp.nombre) <> ''
                        ORDER BY 1;
                        """
                    )
                    return [str(f[0]) for f in cursor.fetchall() if f and f[0]]
        except psycopg.Error as error:
            self._mapear_error(error)
            raise

    def obtener_metricas(self) -> dict[str, Any]:
        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    metricas = {
                        "total_compras": 0,
                        "compras_mes": 0,
                        "monto_total": 0.0,
                        "promedio": 0.0,
                        "por_estado": {},
                    }
                    cursor.execute("SELECT sp_metricas_compras();")
                    row = cursor.fetchone()
                    if row and row[0]:
                        m = row[0]
                        metricas = {
                            "total_compras": int(m.get("total_compras", 0)),
                            "compras_mes": int(m.get("compras_mes", 0)),
                            "monto_total": float(m.get("monto_total", 0.0)),
                            "promedio": float(m.get("promedio", 0.0)),
                            "por_estado": m.get("por_estado") or {},
                        }
                    metricas.update(self._metricas_por_tipo(cursor))
                    return metricas
        except Exception:
            return {
                "total_compras": 0,
                "compras_mes": 0,
                "monto_total": 0.0,
                "promedio": 0.0,
                "por_estado": {},
            }

    @staticmethod
    def _metricas_por_tipo(cursor) -> dict[str, Any]:
        """Cantidad y monto de compras Registradas por tipo (según sus detalles).

        Una compra mixta cuenta en ambos tipos, y su monto se reparte según
        el subtotal de los detalles de cada tipo.
        """
        cursor.execute(
            """
            SELECT
                COUNT(DISTINCT c.id_compra) FILTER (WHERE dc.tipo_compra = 'Producto'),
                COALESCE(SUM(dc.cantidad * dc.precio_unitario) FILTER (WHERE dc.tipo_compra = 'Producto'), 0),
                COUNT(DISTINCT c.id_compra) FILTER (WHERE dc.tipo_compra = 'Insumo'),
                COALESCE(SUM(dc.cantidad * dc.precio_unitario) FILTER (WHERE dc.tipo_compra = 'Insumo'), 0)
            FROM tb_compras c
            JOIN tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
            JOIN tb_det_compras dc ON dc.id_compra = c.id_compra
            WHERE LOWER(BTRIM(ec.nombre)) = 'registrada';
            """
        )
        fila = cursor.fetchone() or (0, 0, 0, 0)
        return {
            "compras_productos": int(fila[0] or 0),
            "monto_productos": float(fila[1] or 0),
            "compras_insumos": int(fila[2] or 0),
            "monto_insumos": float(fila[3] or 0),
        }

    def obtener_por_id(self, compra_id: int) -> dict[str, Any] | None:
        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    cursor.execute("SELECT sp_obtener_compra(%s);", (compra_id,))
                    row = cursor.fetchone()
                    if not row or not row[0]:
                        return None
                    return self._formatear_compra(row[0])
        except psycopg.Error as error:
            sqlstate = getattr(error, "sqlstate", None)
            if sqlstate == "P0002" or "no encontrad" in str(error).lower():
                return None
            self._mapear_error(error, id_compra=compra_id)
            raise

    def actualizar_compra(
        self,
        compra_id: int,
        cabecera: dict[str, Any],
        detalles_data: list[dict[str, Any]],
    ) -> dict[str, Any]:
        tipo_normalizado = self._normalizar_tipo_compra(cabecera.get("tipo_compra"))

        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    compra_actual = self._obtener_por_id_en_cursor(cursor, compra_id)
                    if not compra_actual:
                        raise CompraNoEncontradaError(compra_id)

                    estado_actual = compra_actual.get("estado")
                    if estado_actual in {"Anulada", "Cancelada"}:
                        raise CompraInvalidaError("Compra anulada, no se puede modificar.")

                    if cabecera.get("fecha") is not None and cabecera["fecha"] > fecha_hoy_colombia():
                        raise CompraInvalidaError("No se permiten fechas futuras para la compra.")

                    if estado_actual in {"Registrada", "Completada"} and cabecera.get("estado") == "Anulada":
                        return self.anular_compra(
                            compra_id,
                            id_empleado=cabecera.get("id_empleado"),
                        )

                    # 1. Comprobar (con caché en memoria) si sp_actualizar_compra está disponible en Supabase
                    if CompraPostgresRepository._tiene_sp_actualizar_cache is None:
                        cursor.execute(
                            "SELECT 1 FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid "
                            "WHERE n.nspname = 'public' AND p.proname = 'sp_actualizar_compra' LIMIT 1;"
                        )
                        CompraPostgresRepository._tiene_sp_actualizar_cache = cursor.fetchone() is not None
                    tiene_sp_actualizar = CompraPostgresRepository._tiene_sp_actualizar_cache

                    # Una compra Registrada ya impactó el inventario: solo se edita con el
                    # procedimiento (script 020), que ajusta stock y movimientos por la diferencia.
                    if estado_actual in {"Registrada", "Completada"} and not tiene_sp_actualizar:
                        raise CompraInvalidaError(
                            "No se puede editar la compra: falta instalar el procedimiento sp_actualizar_compra en la base de datos."
                        )

                    # 2. Resolver llaves foráneas opcionales
                    id_prov = (
                        self._resolver_id_proveedor(cursor, cabecera["proveedor_id"])
                        if "proveedor_id" in cabecera and cabecera["proveedor_id"]
                        else None
                    )
                    id_mp = (
                        self._resolver_id_metodo_pago(cursor, cabecera.get("metodo_pago"))
                        if cabecera.get("metodo_pago")
                        else None
                    )
                    nuevo_estado = cabecera.get("estado")
                    id_nuevo_estado = (
                        self._resolver_id_estado(nuevo_estado, cursor=cursor)
                        if nuevo_estado
                        else None
                    )

                    # Si el procedimiento sp_actualizar_compra ya fue instalado en Supabase, delegar en él:
                    if tiene_sp_actualizar:
                        detalles_json = None
                        if detalles_data:
                            detalles_json = []
                            for item in detalles_data:
                                item_id = self._resolver_id_item(
                                    cursor,
                                    tipo_normalizado,
                                    item["producto_id"],
                                    item.get("producto_nombre"),
                                )
                                cant = int(item["cantidad"])
                                pu = float(item["precio_unitario"])
                                if cant <= 0:
                                    raise CompraInvalidaError("La cantidad debe ser mayor a cero.")
                                if pu <= 0:
                                    raise CompraInvalidaError("El precio unitario debe ser mayor a cero.")
                                detalles_json.append({
                                    "tipo_compra": tipo_normalizado,
                                    "id_insumo": item_id if tipo_normalizado == "Insumo" else None,
                                    "id_producto_vari": item_id if tipo_normalizado != "Insumo" else None,
                                    "cantidad": cant,
                                    "precio_unitario": pu,
                                })

                        cursor.execute(
                            """
                            SELECT sp_actualizar_compra(
                                p_id_compra => %s,
                                p_id_proveedor => %s,
                                p_id_metodo_pago => %s,
                                p_fecha => %s,
                                p_detalles => %s::jsonb,
                                p_nuevo_estado_comp => %s,
                                p_id_empleado => %s
                            );
                            """,
                            (
                                compra_id,
                                id_prov,
                                id_mp,
                                cabecera.get("fecha"),
                                json.dumps(detalles_json) if detalles_json is not None else None,
                                id_nuevo_estado if (nuevo_estado and nuevo_estado != estado_actual) else None,
                                cabecera.get("id_empleado"),
                            ),
                        )
                        actualizado = self._obtener_por_id_en_cursor(cursor, compra_id)
                        conn.commit()
                        if not actualizado:
                            raise CompraNoEncontradaError(compra_id)
                        return actualizado

                    # 3. Mantenimiento del mecanismo transaccional actual con psycopg (Fallback probado y activo)
                    if detalles_data:
                        total_calculado = 0.0
                        items_a_insertar = []
                        for item in detalles_data:
                            item_id = self._resolver_id_item(
                                cursor,
                                tipo_normalizado,
                                item["producto_id"],
                                item.get("producto_nombre"),
                            )
                            cant = int(item["cantidad"])
                            pu = float(item["precio_unitario"])
                            if cant <= 0:
                                raise CompraInvalidaError("La cantidad debe ser mayor a cero.")
                            if pu <= 0:
                                raise CompraInvalidaError("El precio unitario debe ser mayor a cero.")
                            total_calculado += cant * pu
                            id_insumo = item_id if tipo_normalizado == "Insumo" else None
                            id_prod = item_id if tipo_normalizado != "Insumo" else None
                            items_a_insertar.append(
                                (compra_id, tipo_normalizado, id_insumo, id_prod, cant, pu)
                            )

                        cursor.execute(
                            """
                            UPDATE tb_compras
                            SET id_proveedor = COALESCE(%s, id_proveedor),
                                id_metodo_pago = COALESCE(%s, id_metodo_pago),
                                fecha = COALESCE(%s, fecha),
                                total = %s
                            WHERE id_compra = %s;
                            """,
                            (id_prov, id_mp, cabecera.get("fecha"), total_calculado, compra_id),
                        )

                        cursor.execute("DELETE FROM tb_det_compras WHERE id_compra = %s;", (compra_id,))
                        for row in items_a_insertar:
                            cursor.execute(
                                """
                                INSERT INTO tb_det_compras (id_compra, tipo_compra, id_insumo, id_producto_vari, cantidad, precio_unitario)
                                VALUES (%s, %s, %s, %s, %s, %s);
                                """,
                                row,
                            )
                    else:
                        cursor.execute(
                            """
                            UPDATE tb_compras
                            SET id_proveedor = COALESCE(%s, id_proveedor),
                                id_metodo_pago = COALESCE(%s, id_metodo_pago),
                                fecha = COALESCE(%s, fecha)
                            WHERE id_compra = %s;
                            """,
                            (id_prov, id_mp, cabecera.get("fecha"), compra_id),
                        )

                    if nuevo_estado and nuevo_estado != estado_actual:
                        cursor.execute(
                            "SELECT sp_actualizar_estado_compra(p_id_compra => %s, p_nuevo_estado_comp => %s, p_id_empleado => %s);",
                            (compra_id, id_nuevo_estado, cabecera.get("id_empleado")),
                        )

                    compra_actualizada = self._obtener_por_id_en_cursor(cursor, compra_id)
                    conn.commit()
                    if not compra_actualizada:
                        raise CompraNoEncontradaError(compra_id)
                    return compra_actualizada
        except psycopg.Error as error:
            self._mapear_error(error, id_compra=compra_id)
            raise

    def cambiar_estado(
        self,
        compra_id: int,
        estado: str,
        id_empleado: int | None = None,
    ) -> dict[str, Any]:
        estado_norm = str(estado or "").strip().lower()
        if estado_norm == "anulada":
            return self.anular_compra(compra_id, id_empleado=id_empleado)
        if estado_norm == "registrada":
            raise CompraInvalidaError(
                "Una compra ya registrada o anulada no puede cambiar a estado Registrada."
            )
        raise CompraInvalidaError(
            f"El estado '{estado}' no es válido. Los estados permitidos son Registrada y Anulada."
        )

    def anular_compra(
        self,
        compra_id: int,
        id_empleado: int | None = None,
    ) -> dict[str, Any]:
        """Anula una compra cambiando su estado a 'Anulada' de forma transaccional y segura."""
        try:
            with get_connection() as conn:
                with conn.cursor() as cursor:
                    if CompraPostgresRepository._tiene_sp_anular_cache is not True:
                        cursor.execute(
                            "SELECT 1 FROM pg_proc p JOIN pg_namespace n ON p.pronamespace = n.oid "
                            "WHERE n.nspname = 'public' AND p.proname = 'sp_anular_compra' LIMIT 1;"
                        )
                        if cursor.fetchone() is not None:
                            CompraPostgresRepository._tiene_sp_anular_cache = True

                    if CompraPostgresRepository._tiene_sp_anular_cache is True:
                        cursor.execute(
                            "SELECT sp_anular_compra(p_id_compra => %s, p_id_empleado => %s);",
                            (compra_id, id_empleado),
                        )
                    else:
                        id_anulada = self._resolver_id_estado("Anulada", cursor=cursor)

                        cursor.execute(
                            """
                            SELECT c.id_estado_comp, ec.nombre
                            FROM tb_compras c
                            JOIN tb_estado_comp ec ON ec.id_estado_comp = c.id_estado_comp
                            WHERE c.id_compra = %s
                            FOR UPDATE OF c;
                            """,
                            (compra_id,),
                        )
                        fila_actual = cursor.fetchone()
                        if not fila_actual:
                            raise CompraNoEncontradaError(compra_id)

                        estado_actual_id = int(fila_actual[0])
                        estado_actual_nombre = str(fila_actual[1] or "").strip().lower()

                        if estado_actual_id == id_anulada or estado_actual_nombre == "anulada":
                            raise CompraInvalidaError("Esta compra ya se encuentra anulada.")

                        if estado_actual_nombre == "cancelada":
                            raise CompraInvalidaError(
                                "Esta compra ya se encuentra invalidada (estado histórico pendiente de migración a Anulada)."
                            )

                        # Revertir inventario si la compra estaba Registrada
                        if estado_actual_nombre == "registrada":
                            cursor.execute(
                                """
                                SELECT id_insumo, SUM(cantidad)::integer
                                FROM tb_det_compras
                                WHERE id_compra = %s AND tipo_compra = 'Insumo' AND id_insumo IS NOT NULL
                                GROUP BY id_insumo
                                ORDER BY id_insumo;
                                """,
                                (compra_id,),
                            )
                            for id_insumo, cantidad in cursor.fetchall():
                                cursor.execute(
                                    "SELECT stock FROM tb_insumos WHERE id_insumo = %s FOR UPDATE;",
                                    (id_insumo,),
                                )
                                fila_stock = cursor.fetchone()
                                stock_actual = int(fila_stock[0]) if fila_stock else 0
                                if stock_actual < cantidad:
                                    raise CompraInvalidaError(
                                        f"No se puede anular la compra: stock insuficiente del insumo {id_insumo} para revertir el inventario."
                                    )
                                nuevo_stock = stock_actual - cantidad
                                cursor.execute(
                                    "UPDATE tb_insumos SET stock = %s WHERE id_insumo = %s;",
                                    (nuevo_stock, id_insumo),
                                )
                                cursor.execute(
                                    """
                                    INSERT INTO tb_movimiento_insumo(
                                        id_insumo, tipo, cantidad, stock_resultante,
                                        origen, id_origen, id_empleado, observaciones
                                    )
                                    VALUES (%s, 'Salida', %s, %s, 'Compra', %s, %s, 'Reversión por anulación de compra');
                                    """,
                                    (id_insumo, -cantidad, nuevo_stock, compra_id, id_empleado),
                                )

                            cursor.execute(
                                """
                                SELECT id_producto_vari, SUM(cantidad)::integer
                                FROM tb_det_compras
                                WHERE id_compra = %s AND tipo_compra = 'Producto' AND id_producto_vari IS NOT NULL
                                GROUP BY id_producto_vari
                                ORDER BY id_producto_vari;
                                """,
                                (compra_id,),
                            )
                            for id_vari, cantidad in cursor.fetchall():
                                cursor.execute(
                                    """
                                    UPDATE tb_producto_variante
                                    SET stock = stock - %s
                                    WHERE id_producto_vari = %s AND stock >= %s
                                    RETURNING stock;
                                    """,
                                    (cantidad, id_vari, cantidad),
                                )
                                if cursor.fetchone() is None:
                                    raise CompraInvalidaError(
                                        f"No se puede anular la compra: stock insuficiente de la variante {id_vari} para revertir el inventario."
                                    )

                        cursor.execute(
                            "UPDATE tb_compras SET id_estado_comp = %s WHERE id_compra = %s;",
                            (id_anulada, compra_id),
                        )

                    compra = self._obtener_por_id_en_cursor(cursor, compra_id)
                    conn.commit()
                    if not compra:
                        raise CompraNoEncontradaError(compra_id)
                    return compra
        except psycopg.Error as error:
            self._mapear_error(error, id_compra=compra_id)
            raise

    def eliminar_compra(
        self,
        compra_id: int,
        id_empleado: int | None = None,
    ) -> None:
        """Compatibilidad: delega a anular_compra para mantener estado Anulada sin borrado físico."""
        self.anular_compra(compra_id, id_empleado=id_empleado)

    def obtener_catalogo_recursos(self) -> dict[str, Any]:
        """Obtiene proveedores, métodos de pago, categorías activas, insumos y productos activos en un solo viaje SQL."""
        try:
            with get_connection() as conn:
                with conn.cursor() as cur:
                    try:
                        cur.execute(
                            """
                            SELECT json_build_object(
                                'proveedores', COALESCE((
                                    SELECT json_agg(
                                        json_build_object('id', p.id_proveedor, 'nombre', p.nombre)
                                        ORDER BY p.nombre
                                    )
                                    FROM tb_proveedores p
                                    WHERE p.estado = 'Activo'
                                ), '[]'::json),
                                'metodos_pago', COALESCE((
                                    SELECT json_agg(
                                        json_build_object('id', m.id_metodo_pago, 'nombre', m.nombre)
                                        ORDER BY m.id_metodo_pago
                                    )
                                    FROM tb_metodo_pago m
                                    WHERE m.estado = 'Activo' AND m.aplica_compras = TRUE
                                ), '[]'::json),
                                'categorias', COALESCE((
                                    SELECT json_agg(
                                        json_build_object(
                                            'id', c.id_categoria,
                                            'id_categoria', c.id_categoria,
                                            'nombre', c.nombre,
                                            'tipo_categoria', COALESCE(c.tipo_categoria, 'Producto'),
                                            'estado', true
                                        )
                                        ORDER BY c.nombre
                                    )
                                    FROM tb_categorias c
                                    WHERE LOWER(c.estado::text) IN ('activo', 'true', '1')
                                ), '[]'::json),
                                'insumos', COALESCE((
                                    SELECT json_agg(
                                        json_build_object(
                                            'id', i.id_insumo,
                                            'nombre', i.nombre,
                                            'id_categoria', cat.id_categoria,
                                            'categoria', COALESCE(cat.nombre, ''),
                                            'material', COALESCE(mat.nombre, 'No aplica'),
                                            'tamano', COALESCE(tam.nombre, 'No aplica'),
                                            'stock', i.stock,
                                            'precio', COALESCE(i.precio_unitario, 0)::float8
                                        )
                                        ORDER BY i.nombre
                                    )
                                    FROM tb_insumos i
                                    JOIN tb_categorias cat
                                        ON cat.id_categoria = i.id_categoria
                                       AND LOWER(cat.estado::text) IN ('activo', 'true', '1')
                                    LEFT JOIN public.sp_insumos_listar_materiales() mat
                                        ON mat.id_material = i.id_material
                                    LEFT JOIN public.sp_insumos_listar_tamanos() tam
                                        ON tam.id_tamano = i.id_tamano
                                    WHERE i.estado = 'Activo'
                                ), '[]'::json),
                                'productos', COALESCE((
                                    SELECT json_agg(
                                        json_build_object(
                                            'id', pv.id_producto_vari,
                                            'id_producto_vari', pv.id_producto_vari,
                                            'id_producto', p.id_producto,
                                            'nombre', p.nombre,
                                            'id_categoria', cat.id_categoria,
                                            'categoria', COALESCE(cat.nombre, 'Sin categoría'),
                                            'color', COALESCE(col.nombre, 'No aplica'),
                                            'talla', COALESCE(tal.nombre, 'No aplica'),
                                            'stock', pv.stock,
                                            'precio', COALESCE(pv.precio, 0)::float8
                                        )
                                        ORDER BY p.nombre, col.nombre, tal.nombre
                                    )
                                    FROM tb_producto_variante pv
                                    JOIN tb_productos p ON pv.id_producto = p.id_producto
                                    JOIN tb_categorias cat
                                        ON p.id_categoria = cat.id_categoria
                                       AND LOWER(cat.estado::text) IN ('activo', 'true', '1')
                                    LEFT JOIN tb_colores col ON pv.id_color = col.id_color
                                    LEFT JOIN tb_tallas tal ON pv.id_talla = tal.id_talla
                                    WHERE pv.estado = true AND p.estado = true
                                ), '[]'::json)
                            );
                            """
                        )
                        row = cur.fetchone()
                        if row and isinstance(row[0], dict):
                            return row[0]
                    except psycopg.Error:
                        conn.rollback()
                        cur.execute(
                            """
                            SELECT json_build_object(
                                'proveedores', COALESCE((
                                    SELECT json_agg(json_build_object('id', p.id_proveedor, 'nombre', p.nombre) ORDER BY p.nombre)
                                    FROM tb_proveedores p WHERE p.estado = 'Activo'
                                ), '[]'::json),
                                'metodos_pago', COALESCE((
                                    SELECT json_agg(json_build_object('id', m.id_metodo_pago, 'nombre', m.nombre) ORDER BY m.id_metodo_pago)
                                    FROM tb_metodo_pago m WHERE m.estado = 'Activo' AND m.aplica_compras = TRUE
                                ), '[]'::json),
                                'categorias', COALESCE((
                                    SELECT json_agg(
                                        json_build_object(
                                            'id', c.id_categoria,
                                            'id_categoria', c.id_categoria,
                                            'nombre', c.nombre,
                                            'tipo_categoria', COALESCE(c.tipo_categoria, 'Producto'),
                                            'estado', true
                                        ) ORDER BY c.nombre
                                    )
                                    FROM tb_categorias c
                                    WHERE LOWER(c.estado::text) IN ('activo', 'true', '1')
                                ), '[]'::json),
                                'insumos', COALESCE((
                                    SELECT json_agg(
                                        json_build_object(
                                            'id', i.id_insumo,
                                            'nombre', i.nombre,
                                            'id_categoria', cat.id_categoria,
                                            'categoria', COALESCE(cat.nombre, ''),
                                            'material', 'No aplica',
                                            'tamano', 'No aplica',
                                            'stock', i.stock,
                                            'precio', COALESCE(i.precio_unitario, 0)::float8
                                        ) ORDER BY i.nombre
                                    )
                                    FROM tb_insumos i
                                    JOIN tb_categorias cat
                                        ON cat.id_categoria = i.id_categoria
                                       AND LOWER(cat.estado::text) IN ('activo', 'true', '1')
                                    WHERE i.estado = 'Activo'
                                ), '[]'::json),
                                'productos', COALESCE((
                                    SELECT json_agg(
                                        json_build_object(
                                            'id', pv.id_producto_vari,
                                            'id_producto_vari', pv.id_producto_vari,
                                            'id_producto', p.id_producto,
                                            'nombre', p.nombre,
                                            'id_categoria', cat.id_categoria,
                                            'categoria', COALESCE(cat.nombre, 'Sin categoría'),
                                            'color', COALESCE(col.nombre, 'No aplica'),
                                            'talla', COALESCE(tal.nombre, 'No aplica'),
                                            'stock', pv.stock,
                                            'precio', COALESCE(pv.precio, 0)::float8
                                        ) ORDER BY p.nombre, col.nombre, tal.nombre
                                    )
                                    FROM tb_producto_variante pv
                                    JOIN tb_productos p ON pv.id_producto = p.id_producto
                                    JOIN tb_categorias cat
                                        ON p.id_categoria = cat.id_categoria
                                       AND LOWER(cat.estado::text) IN ('activo', 'true', '1')
                                    LEFT JOIN tb_colores col ON pv.id_color = col.id_color
                                    LEFT JOIN tb_tallas tal ON pv.id_talla = tal.id_talla
                                    WHERE pv.estado = true AND p.estado = true
                                ), '[]'::json)
                            );
                            """
                        )
                        row = cur.fetchone()
                        if row and isinstance(row[0], dict):
                            return row[0]

                    return {
                        "proveedores": [],
                        "metodos_pago": [],
                        "categorias": [],
                        "insumos": [],
                        "productos": [],
                    }
        except Exception:
            return {
                "proveedores": [],
                "metodos_pago": [],
                "categorias": [],
                "insumos": [],
                "productos": [],
            }


def CompraRepository():
    """Fábrica de repositorio: selecciona PostgreSQL si la base de datos está configurada, o Memoria en caso contrario."""
    if settings.DATABASE_URL or (settings.DB_NAME and settings.DB_USER):
        return CompraPostgresRepository()
    if is_database_available():
        return CompraPostgresRepository()
    return CompraInMemoryRepository()
