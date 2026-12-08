"""Rutas para consultar, actualizar y proteger el perfil propio."""

import logging
from typing import Any, Literal

import psycopg  # type: ignore

from fastapi import (  # type: ignore
    APIRouter,
    Depends,
    HTTPException,
    status,
)

from pydantic import (  # type: ignore
    BaseModel,
    Field,
    field_validator,
)

from psycopg.rows import dict_row  # type: ignore

from app.core.database import get_connection

from app.modules.accesos.application.schemas import (
    validar_seguridad_password,
)

from app.modules.accesos.presentation.dependencies import (
    obtener_usuario_actual,
)


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/perfil",
    tags=["Mi perfil"],
)


class PerfilUpdate(BaseModel):
    """Datos personales que una persona puede actualizar."""

    nombres: str = Field(
        min_length=1,
        max_length=50,
    )

    apellidos: str = Field(
        min_length=1,
        max_length=50,
    )

    telefono: str = Field(
        min_length=1,
        max_length=15,
    )

    direccion: str | None = Field(
        default=None,
        max_length=100,
    )

    genero: Literal[
        "Masculino",
        "Femenino",
        "Otro",
    ] | None = None

    @field_validator(
        "nombres",
        "apellidos",
        "telefono",
        "direccion",
        mode="before",
    )
    @classmethod
    def limpiar_texto(cls, valor):
        if isinstance(valor, str):
            limpio = valor.strip()
            return limpio
        return valor

    @field_validator("genero", mode="before")
    @classmethod
    def normalizar_genero(cls, valor):
        if isinstance(valor, str) and not valor.strip():
            return None
        return valor


class CambiarContrasenaSchema(BaseModel):
    """Contraseña actual y nueva del usuario autenticado."""

    contrasenaActual: str = Field(
        min_length=1,
        description="Contraseña actual de la cuenta.",
    )

    contrasenaNueva: str = Field(
        min_length=8,
        description=(
            "Nueva contraseña con mayúscula, minúscula, "
            "número y carácter especial."
        ),
    )

    @field_validator("contrasenaActual")
    @classmethod
    def validar_contrasena_actual(
        cls,
        valor: str,
    ) -> str:
        if len(valor.encode("utf-8")) > 72:
            raise ValueError(
                "La contraseña actual supera "
                "la longitud permitida."
            )

        return valor

    @field_validator("contrasenaNueva")
    @classmethod
    def validar_contrasena_nueva(
        cls,
        valor: str,
    ) -> str:
        return validar_seguridad_password(valor)


def consultar_perfil(
    usuario_id: int,
) -> dict[str, Any] | None:
    """Consulta los datos personales desde tb_empleado o tb_cliente según el rol."""

    with get_connection() as conn:
        with conn.cursor(
            row_factory=dict_row
        ) as cursor:
            cursor.execute(
                """
                SELECT
                    u.id_usuario AS id,
                    u.correo,
                    u.estado,
                    r.nombre AS rol,
                    e.id_empleado,
                    c.id_cliente,
                    CASE
                        WHEN LOWER(BTRIM(r.nombre)) = 'cliente' THEN 'cliente'
                        WHEN e.id_empleado IS NOT NULL THEN 'empleado'
                        ELSE 'cliente'
                    END AS tipo_perfil,
                    CASE
                        WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                            THEN COALESCE(c.nombres, e.nombres, '')
                        ELSE COALESCE(e.nombres, c.nombres, '')
                    END AS nombres,
                    CASE
                        WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                            THEN COALESCE(c.apellidos, e.apellidos, '')
                        ELSE COALESCE(e.apellidos, c.apellidos, '')
                    END AS apellidos,
                    CASE
                        WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                            THEN COALESCE(c.telefono, e.telefono, '')
                        ELSE COALESCE(e.telefono, c.telefono, '')
                    END AS telefono,
                    CASE
                        WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                            THEN COALESCE(c.direccion, e.direccion, '')
                        ELSE COALESCE(e.direccion, c.direccion, '')
                    END AS direccion,
                    CASE
                        WHEN LOWER(BTRIM(r.nombre)) = 'cliente'
                            THEN COALESCE(c.documento, e.documento)
                        ELSE COALESCE(e.documento, c.documento)
                    END AS documento,
                    c.genero,
                    e.cargo
                FROM public.tb_usuario AS u
                JOIN public.tb_roles AS r
                    ON r.id_rol = u.id_rol
                LEFT JOIN public.tb_empleado AS e
                    ON e.id_usuario = u.id_usuario
                LEFT JOIN public.tb_cliente AS c
                    ON c.id_usuario = u.id_usuario
                WHERE u.id_usuario = %s
                  AND u.estado = 'Activo'
                  AND r.estado = TRUE
                  AND (
                      (LOWER(BTRIM(r.nombre)) = 'cliente' AND (c.id_cliente IS NULL OR c.estado = 'Activo'))
                      OR (LOWER(BTRIM(r.nombre)) <> 'cliente' AND (e.id_empleado IS NULL OR e.estado = 'Activo'))
                  )
                """,
                (usuario_id,),
            )

            fila = cursor.fetchone()
            return dict(fila) if fila is not None else None


@router.get("")
def obtener_mi_perfil(
    usuario: dict[str, Any] = Depends(
        obtener_usuario_actual
    ),
):
    """Devuelve el perfil de la persona autenticada."""

    try:
        perfil = consultar_perfil(usuario["id"])

        if perfil is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="La cuenta no está disponible.",
                headers={
                    "WWW-Authenticate": "Bearer"
                },
            )

        return perfil

    except HTTPException:
        raise

    except Exception as error:
        logger.exception(
            "Error al consultar el perfil."
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No fue posible consultar el perfil.",
        ) from error


@router.put("")
def actualizar_mi_perfil(
    datos: PerfilUpdate,
    usuario: dict[str, Any] = Depends(
        obtener_usuario_actual
    ),
):
    """Actualiza los datos personales en tb_empleado o tb_cliente según el rol."""

    try:
        with get_connection() as conn:
            with conn.cursor(
                row_factory=dict_row
            ) as cursor:
                cursor.execute(
                    """
                    SELECT
                        u.id_usuario,
                        r.nombre AS rol,
                        e.id_empleado,
                        c.id_cliente
                    FROM public.tb_usuario AS u
                    JOIN public.tb_roles AS r
                        ON r.id_rol = u.id_rol
                    LEFT JOIN public.tb_empleado AS e
                        ON e.id_usuario = u.id_usuario
                    LEFT JOIN public.tb_cliente AS c
                        ON c.id_usuario = u.id_usuario
                    WHERE u.id_usuario = %s
                      AND u.estado = 'Activo'
                      AND r.estado = TRUE
                    """,
                    (usuario["id"],),
                )
                cuenta = cursor.fetchone()

                if cuenta is None:
                    raise HTTPException(
                        status_code=status.HTTP_401_UNAUTHORIZED,
                        detail="La cuenta no está disponible.",
                        headers={
                            "WWW-Authenticate": "Bearer"
                        },
                    )

                es_cliente = (cuenta["rol"] or "").strip().lower() == "cliente"
                direccion_limpia = (datos.direccion or "").strip() or None

                if es_cliente:
                    if not direccion_limpia:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="La dirección es obligatoria.",
                        )
                    if not datos.genero:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Selecciona un género.",
                        )
                    if cuenta["id_cliente"] is None:
                        raise HTTPException(
                            status_code=status.HTTP_404_NOT_FOUND,
                            detail="No se encontró la ficha de cliente asociada a esta cuenta.",
                        )
                    cursor.execute(
                        """
                        UPDATE public.tb_cliente
                        SET
                            nombres = %s,
                            apellidos = %s,
                            telefono = %s,
                            direccion = %s,
                            genero = %s
                        WHERE id_cliente = %s
                        """,
                        (
                            datos.nombres,
                            datos.apellidos,
                            datos.telefono,
                            direccion_limpia,
                            datos.genero,
                            cuenta["id_cliente"],
                        ),
                    )
                else:
                    if cuenta["id_empleado"] is None:
                        raise HTTPException(
                            status_code=status.HTTP_404_NOT_FOUND,
                            detail="No se encontró la ficha de empleado asociada a esta cuenta.",
                        )
                    cursor.execute(
                        """
                        UPDATE public.tb_empleado
                        SET
                            nombres = %s,
                            apellidos = %s,
                            telefono = %s,
                            direccion = %s
                        WHERE id_empleado = %s
                        """,
                        (
                            datos.nombres,
                            datos.apellidos,
                            datos.telefono,
                            direccion_limpia,
                            cuenta["id_empleado"],
                        ),
                    )
                    # Si el empleado también tiene ficha de cliente, mantenerla sincronizada
                    if cuenta["id_cliente"] is not None:
                        cursor.execute(
                            """
                            UPDATE public.tb_cliente
                            SET
                                nombres = %s,
                                apellidos = %s,
                                telefono = %s,
                                direccion = COALESCE(%s, direccion),
                                genero = COALESCE(%s, genero)
                            WHERE id_cliente = %s
                            """,
                            (
                                datos.nombres,
                                datos.apellidos,
                                datos.telefono,
                                direccion_limpia,
                                datos.genero,
                                cuenta["id_cliente"],
                            ),
                        )

        actualizado = consultar_perfil(usuario["id"])
        if actualizado is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="La cuenta no está disponible.",
                headers={"WWW-Authenticate": "Bearer"},
            )
        return actualizado

    except HTTPException:
        raise

    except psycopg.Error as error:
        logger.exception(
            "Error de base de datos al actualizar perfil."
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No fue posible actualizar el perfil.",
        ) from error

    except Exception as error:
        logger.exception(
            "Error inesperado al actualizar perfil."
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No fue posible actualizar el perfil.",
        ) from error


@router.post("/cambiar-contrasena")
def cambiar_mi_contrasena(
    datos: CambiarContrasenaSchema,
    usuario: dict[str, Any] = Depends(
        obtener_usuario_actual
    ),
):
    """Cambia la contraseña de la persona autenticada.

    Al cambiarla, se cierran todas las sesiones de la
    cuenta, incluida la sesión que hizo la solicitud.
    """

    try:
        with get_connection() as conn:
            with conn.cursor(
                row_factory=dict_row
            ) as cursor:
                # Las funciones crypt y gen_salt están
                # disponibles en public o extensions.
                cursor.execute(
                    """
                    SET LOCAL search_path TO public, extensions
                    """
                )

                cursor.execute(
                    """
                    UPDATE public.tb_usuario AS u
                    SET contrasena = crypt(
                        %s,
                        gen_salt('bf', 12)
                    )
                    WHERE u.id_usuario = %s
                      AND u.estado = 'Activo'
                      AND u.contrasena IS NOT NULL
                      AND u.contrasena = crypt(
                          %s,
                          u.contrasena
                      )
                      AND EXISTS (
                          SELECT 1
                          FROM public.tb_roles AS r
                          WHERE r.id_rol = u.id_rol
                            AND r.estado = TRUE
                      )
                    RETURNING u.id_usuario
                    """,
                    (
                        datos.contrasenaNueva,
                        usuario["id"],
                        datos.contrasenaActual,
                    ),
                )

                actualizado = cursor.fetchone()

                if actualizado is None:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=(
                            "La contraseña actual es incorrecta "
                            "o la cuenta no está disponible."
                        ),
                    )

                cursor.execute(
                    """
                    UPDATE public.tb_sesiones_acceso
                    SET fecha_cierre = now()
                    WHERE id_usuario = %s
                      AND fecha_cierre IS NULL
                    """,
                    (usuario["id"],),
                )

        return {
            "message": (
                "Contraseña actualizada correctamente. "
                "Inicia sesión nuevamente."
            )
        }

    except HTTPException:
        raise

    except psycopg.Error as error:
        logger.exception(
            "Error de base de datos al cambiar contraseña."
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No fue posible cambiar la contraseña.",
        ) from error

    except Exception as error:
        logger.exception(
            "Error inesperado al cambiar contraseña."
        )

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="No fue posible cambiar la contraseña.",
        ) from error