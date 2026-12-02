"""Controlador / Router de presentación para la gestión de usuarios."""
from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status # type: ignore

from app.modules.accesos.presentation.dependencies import exigir_permiso
from app.modules.usuarios.application.actualizar_usuario import ActualizarUsuario
from app.modules.usuarios.application.activar_usuario import ActivarUsuario
from app.modules.usuarios.application.asignar_rol_usuario import AsignarRolUsuario
from app.modules.usuarios.application.eliminar_usuario import EliminarUsuario
from app.modules.usuarios.application.listar_usuarios import ListarUsuarios
from app.modules.usuarios.application.obtener_usuario import ObtenerUsuario
from app.modules.usuarios.application.registrar_usuario import RegistrarUsuario
from app.modules.usuarios.application.validar_token_usuario import ValidarTokenUsuario
from app.modules.usuarios.application.schemas import (
    ActivarUsuarioRequest,
    AsignarRolRequest,
    EstadoUsuario,
    UsuarioCreate,
    UsuarioFiltros,
    UsuarioPagina,
    UsuarioResponse,
    UsuariosAuxiliaresResponse,
    UsuarioUpdate,
    ValidarTokenResponse,
)
from app.modules.usuarios.infrastructure.usuario_repository import UsuarioRepository
from app.modules.usuarios.domain.exceptions import (
    CorreoDuplicadoError,
    DocumentoDuplicadoError,
    RolInvalidoError,
    TokenInvalidoError,
    UsuarioConDependenciasError,
    UsuarioNoEncontradoError,
)

router = APIRouter(prefix="/usuarios", tags=["Usuarios"])

permiso_usuarios = exigir_permiso("Usuarios")


@router.get("", response_model=UsuarioPagina, status_code=status.HTTP_200_OK)
def listar_usuarios(
    search: str | None = Query(default=None, description="Búsqueda por nombre, correo o documento"),
    rol: str | None = Query(default=None, description="Filtrar por rol"),
    estado: EstadoUsuario | None = Query(default=None, description="Filtrar por estado"),
    fecha_desde: date | None = Query(default=None, alias="fechaDesde", description="Fecha de registro desde (YYYY-MM-DD)"),
    fecha_hasta: date | None = Query(default=None, alias="fechaHasta", description="Fecha de registro hasta (YYYY-MM-DD)"),
    page: int = Query(default=1, ge=1, description="Número de página"),
    page_size: int = Query(default=8, ge=1, le=100, alias="pageSize", description="Registros por página"),
    _usuario: dict[str, Any] = Depends(permiso_usuarios),
):
    """Obtiene la lista paginada de usuarios con soporte de filtros."""
    filtros = UsuarioFiltros(
        search=search,
        rol=rol,
        estado=estado,
        fecha_desde=fecha_desde,
        fecha_hasta=fecha_hasta,
        page=page,
        page_size=page_size,
    )
    caso_uso = ListarUsuarios()
    return caso_uso.ejecutar(filtros)


@router.post("", response_model=UsuarioResponse, status_code=status.HTTP_201_CREATED)
def registrar_usuario(
    datos: UsuarioCreate,
    _usuario: dict[str, Any] = Depends(permiso_usuarios),
):
    """Registra un nuevo usuario con hashing seguro de contraseña."""
    caso_uso = RegistrarUsuario()
    try:
        return caso_uso.ejecutar(datos)
    except CorreoDuplicadoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except DocumentoDuplicadoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except RolInvalidoError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.get("/auxiliares", response_model=UsuariosAuxiliaresResponse, status_code=status.HTTP_200_OK)
def obtener_auxiliares_usuarios(
    _usuario: dict[str, Any] = Depends(permiso_usuarios),
):
    """Obtiene los catálogos activos desde PostgreSQL (tb_roles y tb_tipodoc) para registrar y editar usuarios."""
    datos = UsuarioRepository().obtener_auxiliares()
    return UsuariosAuxiliaresResponse(**datos)


@router.get("/activar/{token}", response_model=ValidarTokenResponse, status_code=status.HTTP_200_OK)
def validar_token_activacion(token: str):
    """Valida un token de activación de cuenta."""
    caso_uso = ValidarTokenUsuario()
    try:
        return caso_uso.ejecutar(token)
    except TokenInvalidoError as err:
        return ValidarTokenResponse(
            valido=False,
            mensaje=str(err)
        )


@router.post("/activar", response_model=UsuarioResponse, status_code=status.HTTP_200_OK)
def activar_usuario(datos: ActivarUsuarioRequest):
    """Establece la contraseña y activa la cuenta del usuario mediante token."""
    caso_uso = ActivarUsuario()
    try:
        return caso_uso.ejecutar(datos)
    except TokenInvalidoError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.get("/{usuario_id}", response_model=UsuarioResponse, status_code=status.HTTP_200_OK)
def obtener_usuario(
    usuario_id: int,
    _usuario: dict[str, Any] = Depends(permiso_usuarios),
):
    """Obtiene el detalle de un usuario por su ID."""
    caso_uso = ObtenerUsuario()
    try:
        return caso_uso.ejecutar(usuario_id)
    except UsuarioNoEncontradoError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except UsuarioConDependenciasError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )


@router.put("/{usuario_id}", response_model=UsuarioResponse, status_code=status.HTTP_200_OK)
@router.patch("/{usuario_id}", response_model=UsuarioResponse, status_code=status.HTTP_200_OK)
def actualizar_usuario(
    usuario_id: int,
    datos: UsuarioUpdate,
    _usuario: dict[str, Any] = Depends(permiso_usuarios),
):
    """Actualiza la información de un usuario."""
    caso_uso = ActualizarUsuario()
    try:
        return caso_uso.ejecutar(usuario_id=usuario_id, datos=datos)
    except UsuarioNoEncontradoError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except UsuarioConDependenciasError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except CorreoDuplicadoError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except RolInvalidoError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.patch("/{usuario_id}/rol", response_model=UsuarioResponse, status_code=status.HTTP_200_OK)
def asignar_rol(
    usuario_id: int,
    datos: AsignarRolRequest,
    _usuario: dict[str, Any] = Depends(permiso_usuarios),
):
    """Asigna o reemplaza el rol de un usuario existente."""
    caso_uso = AsignarRolUsuario()
    try:
        return caso_uso.ejecutar(usuario_id=usuario_id, nuevo_rol=datos.rol)
    except UsuarioNoEncontradoError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except UsuarioConDependenciasError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
    except RolInvalidoError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )
    except ValueError as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(err)
        )


@router.delete("/{usuario_id}", status_code=status.HTTP_204_NO_CONTENT)
def eliminar_usuario(
    usuario_id: int,
    _usuario: dict[str, Any] = Depends(permiso_usuarios),
):
    """Elimina un usuario por su ID."""
    caso_uso = EliminarUsuario()
    try:
        caso_uso.ejecutar(usuario_id)
        return None
    except UsuarioNoEncontradoError as err:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(err)
        )
    except UsuarioConDependenciasError as err:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(err)
        )
