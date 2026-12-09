
"""Endpoints del módulo de Compras."""

from datetime import date
from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.modules.accesos.presentation.dependencies import (
    exigir_permiso,
)

from app.modules.compras.application.service import (
    CompraService,
)

from app.modules.compras.domain.schemas import (
    CompraCreate,
    CompraUpdate,
    CompraEstadoUpdate,
    CompraResponse,
    CompraMetricasResponse,
    CompraPagina,
)

from app.modules.compras.domain.exceptions import (
    CompraInvalidaError,
    CompraNoEncontradaError,
    ProveedorNoEncontradoError,
    ProductoNoEncontradoError,
    TransaccionError,
)


router = APIRouter(
    prefix="/compras",
    tags=["Compras"],
)

permiso_compras = exigir_permiso("Compras")


def manejar_error(error: Exception):
    """Transforma errores del dominio en respuestas HTTP."""

    if isinstance(
        error,
        (
            CompraNoEncontradaError,
            ProveedorNoEncontradoError,
            ProductoNoEncontradoError,
        ),
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(error),
        ) from error

    if isinstance(
        error,
        (
            CompraInvalidaError,
            ValueError,
        ),
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(error),
        ) from error

    if isinstance(error, TransaccionError):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(error),
        ) from error

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Error interno al procesar la compra.",
    ) from error


@router.post(
    "",
    response_model=CompraResponse,
    status_code=status.HTTP_201_CREATED,
)
def registrar_compra(
    datos: CompraCreate,
    usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Registrar una compra."""

    try:
        return CompraService().registrar_compra(
            datos,
            id_empleado=usuario.get("id_empleado"),
        )
    except Exception as error:
        manejar_error(error)


@router.get(
    "",
    response_model=list[CompraResponse],
)
def listar_compras(
    buscar: str | None = None,
    proveedor_id: int | None = None,
    estado: str | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    limite: int = 500,
    offset: int = 0,
    _usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Listar las compras registradas con filtros opcionales."""

    try:
        return CompraService().listar_compras(
            buscar=buscar,
            proveedor_id=proveedor_id,
            estado=estado,
            fecha_desde=fecha_desde,
            fecha_hasta=fecha_hasta,
            limite=limite,
            offset=offset,
        )
    except Exception as error:
        manejar_error(error)


@router.get("/metricas", response_model=CompraMetricasResponse)
@router.get("/conteos", response_model=CompraMetricasResponse)
def obtener_metricas_compras(
    _usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Retorna las métricas consolidadas del módulo de compras."""
    try:
        return CompraService().obtener_metricas()
    except Exception as error:
        manejar_error(error)


@router.get("/catalogo-recursos")
def obtener_catalogo_recursos(
    _usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Retorna proveedores, métodos de pago, insumos y variantes reales."""
    try:
        return CompraService().obtener_catalogo_recursos()
    except Exception as error:
        manejar_error(error)


@router.get("/paginado", response_model=CompraPagina)
def listar_compras_paginado(
    buscar: str | None = None,
    estado: str | None = None,
    metodo_pago: str | None = None,
    fecha_desde: date | None = None,
    fecha_hasta: date | None = None,
    tipo: str | None = Query(default=None, description="Productos o Insumos"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    _usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Listar compras con buscador, filtros combinados y paginación en el backend."""
    try:
        return CompraService().listar_compras_paginado(
            buscar=buscar,
            estado=estado,
            metodo_pago=metodo_pago,
            fecha_desde=fecha_desde,
            fecha_hasta=fecha_hasta,
            tipo=tipo,
            page=page,
            page_size=page_size,
        )
    except Exception as error:
        manejar_error(error)


@router.get("/metodos-pago", response_model=list[str])
def listar_metodos_pago_compras(
    _usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Métodos de pago que aparecen en las compras registradas (para el filtro)."""
    try:
        return CompraService().listar_metodos_pago()
    except Exception as error:
        manejar_error(error)


@router.get(
    "/{compra_id}",
    response_model=CompraResponse,
)
def obtener_compra(
    compra_id: int,
    _usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Consultar una compra por ID."""

    try:
        return CompraService().obtener_compra_por_id(
            compra_id
        )
    except Exception as error:
        manejar_error(error)


@router.put(
    "/{compra_id}",
    response_model=CompraResponse,
)
def editar_compra(
    compra_id: int,
    datos: CompraUpdate,
    usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Editar una compra existente."""

    try:
        return CompraService().actualizar_compra(
            compra_id,
            datos,
            id_empleado=usuario.get("id_empleado"),
        )
    except Exception as error:
        manejar_error(error)


@router.patch(
    "/{compra_id}/estado",
    response_model=CompraResponse,
)
def cambiar_estado_compra(
    compra_id: int,
    datos: CompraEstadoUpdate,
    usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Cambiar el estado de una compra."""

    try:
        return CompraService().cambiar_estado(
            compra_id,
            datos.estado,
            id_empleado=usuario.get("id_empleado"),
        )
    except Exception as error:
        manejar_error(error)


@router.patch(
    "/{compra_id}/anular",
    response_model=CompraResponse,
)
def anular_compra(
    compra_id: int,
    usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Anular una compra sin eliminarla físicamente, dejándola en estado Anulada."""

    try:
        return CompraService().anular_compra(
            compra_id,
            id_empleado=usuario.get("id_empleado"),
        )
    except Exception as error:
        manejar_error(error)


@router.delete(
    "/{compra_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def eliminar_compra(
    compra_id: int,
    usuario: dict[str, Any] = Depends(permiso_compras),
):
    """Compatibilidad: anula una compra existente sin eliminarla físicamente."""

    try:
        CompraService().eliminar_compra(
            compra_id,
            id_empleado=usuario.get("id_empleado"),
        )
        return None
    except Exception as error:
        manejar_error(error)
