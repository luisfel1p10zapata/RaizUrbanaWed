
"""Servicio de aplicación para el módulo de Compras."""

from datetime import date

from app.modules.compras.domain.schemas import (
    CompraCreate,
    CompraUpdate,
    CompraResponse,
    CompraMetricasResponse,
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
    ) -> CompraResponse:
        """Registra una compra y sus detalles."""

        if datos.estado == "Anulada":
            raise CompraInvalidaError(
                "No se permite registrar directamente una compra en estado Anulada."
            )

        cabecera, detalles = self._preparar_datos(datos, es_creacion=True)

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

    def actualizar_compra(
        self,
        compra_id: int,
        datos: CompraUpdate,
    ) -> CompraResponse:
        """Actualiza una compra y sus detalles."""

        cabecera, detalles = self._preparar_datos(datos, es_creacion=False)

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
    ) -> CompraResponse:
        """Cambia únicamente el estado de una compra."""

        compra = self.repositorio.cambiar_estado(
            compra_id=compra_id,
            estado=estado,
        )

        return CompraResponse.model_validate(compra)

    def anular_compra(
        self,
        compra_id: int,
    ) -> CompraResponse:
        """Anula una compra cambiando su estado a Anulada y revirtiendo stock solo si aplica."""

        compra = self.repositorio.anular_compra(compra_id)

        return CompraResponse.model_validate(compra)

    def eliminar_compra(self, compra_id: int) -> None:
        """Compatibilidad: anula la compra sin eliminarla físicamente."""

        self.repositorio.anular_compra(compra_id)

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
