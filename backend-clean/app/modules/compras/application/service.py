
"""Servicio de aplicación para el módulo de Compras."""

from datetime import date
import math

from app.modules.compras.domain.schemas import (
    CompraCreate,
    CompraUpdate,
    CompraResponse,
    CompraMetricasResponse,
    CompraPagina,
    ESTADO_POR_DEFECTO,
    ESTADOS_FINALES,
    fecha_hoy_colombia,
)

from app.modules.compras.domain.exceptions import (
    CompraNoEncontradaError,
    CompraInvalidaError,
)

from app.modules.compras.infrastructure.repository import (
    CompraRepository,
)


class CompraService:
    """Lógica de registro, consulta y administración de compras."""

    def __init__(self, repositorio=None):
        self.repositorio = (
            repositorio
            if repositorio is not None
            else CompraRepository()
        )

    @staticmethod
    def _preparar_datos(datos, *, es_creacion: bool = True):
        """Convierte los esquemas en datos para el repositorio."""

        if not datos.detalles:
            raise CompraInvalidaError(
                "La compra debe incluir al menos un producto o insumo."
            )

        fecha_valor = datos.fecha if datos.fecha is not None else (
            fecha_hoy_colombia() if es_creacion else None
        )
        if fecha_valor is not None and fecha_valor > fecha_hoy_colombia():
            raise CompraInvalidaError(
                "No se permiten fechas futuras para la compra."
            )

        cabecera = {
            "proveedor_id": datos.proveedor_id,
            "metodo_pago": datos.metodo_pago,
            "estado": datos.estado,
            "tipo_compra": datos.tipo_compra,
            "fecha": fecha_valor,
            "observaciones": datos.observaciones,
        }

        detalles = [
            {
                "producto_id": item.producto_id,
                "producto_nombre": item.producto_nombre,
                "cantidad": item.cantidad,
                "precio_unitario": item.precio_unitario,
                "color": item.color,
                "talla": item.talla,
                "categoria": item.categoria,
                "material": item.material,
            }
            for item in datos.detalles
        ]

        return cabecera, detalles

    def registrar_compra(
        self,
        datos: CompraCreate,
        id_empleado: int | None = None,
    ) -> CompraResponse:
        """Registra una compra y sus detalles. Siempre queda en estado Registrada y suma stock."""

        if datos.estado == "Anulada":
            raise CompraInvalidaError(
                "No se permite registrar directamente una compra en estado Anulada."
            )

        cabecera, detalles = self._preparar_datos(datos, es_creacion=True)
        # Regla de negocio: toda compra nueva queda Registrada y suma stock al inventario.
        cabecera["estado"] = ESTADO_POR_DEFECTO
        cabecera["id_empleado"] = id_empleado

        compra = self.repositorio.guardar_compra_transaccional(
            cabecera=cabecera,
            detalles_data=detalles,
        )

        return CompraResponse.model_validate(compra)

    def listar_compras(
        self,
        buscar: str | None = None,
        proveedor_id: int | None = None,
        estado: str | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        limite: int = 500,
        offset: int = 0,
    ) -> list[CompraResponse]:
        """Lista todas las compras con filtros opcionales."""

        if "buscar" in self.repositorio.listar.__code__.co_varnames:
            registros = self.repositorio.listar(
                buscar=buscar,
                proveedor_id=proveedor_id,
                estado=estado,
                fecha_desde=fecha_desde,
                fecha_hasta=fecha_hasta,
                limite=limite,
                offset=offset,
            )
        else:
            registros = self.repositorio.listar()

        return [
            CompraResponse.model_validate(registro)
            for registro in registros
        ]

    def listar_compras_paginado(
        self,
        buscar: str | None = None,
        estado: str | None = None,
        metodo_pago: str | None = None,
        fecha_desde: date | None = None,
        fecha_hasta: date | None = None,
        page: int = 1,
        page_size: int = 10,
    ) -> CompraPagina:
        """Lista compras con filtros combinados y paginación en el backend."""

        if fecha_desde and fecha_hasta and fecha_desde > fecha_hasta:
            raise CompraInvalidaError(
                "La fecha \"Desde\" no puede ser posterior a la fecha \"Hasta\"."
            )

        page = max(1, int(page or 1))
        page_size = max(1, min(int(page_size or 10), 100))

        filtros = {
            "buscar": buscar,
            "estado": estado,
            "metodo_pago": metodo_pago,
            "fecha_desde": fecha_desde,
            "fecha_hasta": fecha_hasta,
        }

        total = self.repositorio.contar(**filtros)
        total_pages = max(1, math.ceil(total / page_size))
        page = min(page, total_pages)

        registros = self.repositorio.listar(
            **filtros,
            limite=page_size,
            offset=(page - 1) * page_size,
        )

        return CompraPagina(
            items=[CompraResponse.model_validate(r) for r in registros],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    def listar_metodos_pago(self) -> list[str]:
        """Métodos de pago usados en las compras registradas (para los filtros)."""
        return self.repositorio.listar_metodos_pago()

    def obtener_metricas(self) -> CompraMetricasResponse:
        """Obtiene métricas y estadísticas del módulo de compras."""
        datos = self.repositorio.obtener_metricas()
        return CompraMetricasResponse.model_validate(datos)

    def obtener_compra_por_id(
        self,
        compra_id: int,
    ) -> CompraResponse:
        """Consulta una compra por su identificador."""

        registro = self.repositorio.obtener_por_id(compra_id)

        if registro is None:
            raise CompraNoEncontradaError(compra_id)

        return CompraResponse.model_validate(registro)

    def _validar_compra_modificable(self, compra_id: int) -> dict:
        """Solo se puede editar o cambiar de estado una compra que no esté en un estado final."""

        compra = self.repositorio.obtener_por_id(compra_id)
        if compra is None:
            raise CompraNoEncontradaError(compra_id)

        estado = compra.get("estado")
        if estado in ESTADOS_FINALES:
            raise CompraInvalidaError(
                f"La compra #{compra_id} está {estado} y ya no se puede editar ni cambiar de estado."
            )
        return compra

    def actualizar_compra(
        self,
        compra_id: int,
        datos: CompraUpdate,
        id_empleado: int | None = None,
    ) -> CompraResponse:
        """Las compras registradas no editan ítems; si hubo un error, deben anularse."""

        compra_actual = self._validar_compra_modificable(compra_id)
        if compra_actual.get("estado") == "Registrada":
            raise CompraInvalidaError(
                f"La compra #{compra_id} está Registrada y ya impactó el inventario. "
                "No se puede editar; si hubo un error, anúlala."
            )

        cabecera, detalles = self._preparar_datos(datos, es_creacion=False)
        cabecera["id_empleado"] = id_empleado

        compra = self.repositorio.actualizar_compra(
            compra_id=compra_id,
            cabecera=cabecera,
            detalles_data=detalles,
        )

        return CompraResponse.model_validate(compra)

    def cambiar_estado(
        self,
        compra_id: int,
        estado: str,
        id_empleado: int | None = None,
    ) -> CompraResponse:
        """Cambia únicamente el estado de una compra Registrada hacia Anulada."""

        self._validar_compra_modificable(compra_id)
        if str(estado or "").strip().lower() != "anulada":
            raise CompraInvalidaError(
                "Una compra Registrada únicamente puede pasar a estado Anulada."
            )

        compra = self.repositorio.cambiar_estado(
            compra_id=compra_id,
            estado=estado,
            id_empleado=id_empleado,
        )

        return CompraResponse.model_validate(compra)

    def anular_compra(
        self,
        compra_id: int,
        id_empleado: int | None = None,
    ) -> CompraResponse:
        """Anula una compra Registrada y revierte sus cantidades del inventario."""

        self._validar_compra_modificable(compra_id)

        compra = self.repositorio.anular_compra(
            compra_id,
            id_empleado=id_empleado,
        )

        return CompraResponse.model_validate(compra)

    def eliminar_compra(
        self,
        compra_id: int,
        id_empleado: int | None = None,
    ) -> None:
        """Compatibilidad: anula la compra sin eliminarla físicamente."""

        self._validar_compra_modificable(compra_id)
        self.repositorio.anular_compra(
            compra_id,
            id_empleado=id_empleado,
        )

    def obtener_catalogo_recursos(self) -> dict:
        """Obtiene proveedores, métodos de pago, insumos y variantes disponibles."""
        if hasattr(self.repositorio, "obtener_catalogo_recursos"):
            return self.repositorio.obtener_catalogo_recursos()
        return {
            "proveedores": [],
            "metodos_pago": [],
            "insumos": [],
            "productos": [],
        }
