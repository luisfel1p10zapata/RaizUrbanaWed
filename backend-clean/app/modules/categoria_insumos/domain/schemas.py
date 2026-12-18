"""Esquemas para el módulo de categorías de insumos."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator


class CategoriaInsumoDatos(BaseModel):
    """Información para registrar o editar una categoría."""

    # Las longitudes se validan a mano para responder en español.
    nombre: str = Field(
        description=(
            "Nombre de la categoría de insumos "
            "(2 a 80 caracteres, con al menos una letra)."
        ),
    )

    @field_validator("nombre", mode="before")
    @classmethod
    def limpiar_nombre(cls, valor):
        """Elimina espacios al inicio, al final y repetidos."""

        if isinstance(valor, str):
            return " ".join(valor.split())

        return valor

    @field_validator("nombre")
    @classmethod
    def validar_nombre(cls, valor: str) -> str:
        """Valida obligatoriedad, longitud y presencia de letras."""

        if not valor:
            raise ValueError("El nombre es obligatorio.")

        if len(valor) < 2:
            raise ValueError(
                "El nombre debe tener al menos 2 caracteres."
            )

        if len(valor) > 80:
            raise ValueError(
                "El nombre no puede superar 80 caracteres."
            )

        if not any(caracter.isalpha() for caracter in valor):
            raise ValueError(
                "El nombre debe contener al menos una letra."
            )

        return valor


class CategoriaInsumoEstado(BaseModel):
    """Estado que se puede asignar a una categoría."""

    estado: Literal["Activo", "Inactivo"]


class CategoriaInsumoRespuesta(BaseModel):
    """Información devuelta al consultar una categoría."""

    id_categoria_insumo: int
    nombre: str
    estado: Literal["Activo", "Inactivo"]
    cantidad_insumos: int = Field(
        default=0,
        description="Insumos que usan esta categoría.",
    )