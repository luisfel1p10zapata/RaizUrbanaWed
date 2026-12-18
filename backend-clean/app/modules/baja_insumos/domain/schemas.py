"""Esquemas de entrada y respuesta para bajas de insumos."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator # type: ignore


# Motivos normalizados. Deben coincidir con la restricción
# tb_bajas_insumo_tipo_motivo_check (migración 022).
TIPOS_MOTIVO_BAJA = (
    "Dañado",
    "Defectuoso",
    "Vencido",
    "Pérdida",
    "Otro",
)

TipoMotivoBaja = Literal[
    "Dañado",
    "Defectuoso",
    "Vencido",
    "Pérdida",
    "Otro",
]


class BajaInsumoCreate(BaseModel):
    """Datos que se reciben para registrar una baja."""

    model_config = ConfigDict(populate_by_name=True)

    id_insumo: int = Field(
        gt=0,
        alias="idInsumo",
        description="Identificador del insumo.",
    )

    cantidad: int = Field(
        gt=0,
        description="Cantidad de unidades que se darán de baja.",
    )

    tipo_motivo: TipoMotivoBaja = Field(
        alias="tipoMotivo",
        description=(
            "Motivo normalizado: Dañado, Defectuoso, "
            "Vencido, Pérdida u Otro."
        ),
    )

    descripcion: str | None = Field(
        default=None,
        max_length=200,
        description=(
            "Descripción adicional. Obligatoria si el motivo es Otro."
        ),
    )

    @field_validator("descripcion", mode="before")
    @classmethod
    def limpiar_descripcion(cls, valor):
        if valor is None:
            return None

        if isinstance(valor, str):
            limpio = " ".join(valor.split())
            return limpio or None

        return valor

    @field_validator("descripcion")
    @classmethod
    def validar_descripcion(cls, valor: str | None) -> str | None:
        if valor is not None and not any(
            caracter.isalpha() for caracter in valor
        ):
            raise ValueError(
                "La descripción debe contener al menos una letra."
            )

        return valor

    @model_validator(mode="after")
    def exigir_descripcion_en_otro(self):
        if self.tipo_motivo == "Otro" and not self.descripcion:
            raise ValueError(
                "La descripción es obligatoria cuando el motivo es «Otro»."
            )

        return self


class BajaInsumoRegistrada(BaseModel):
    """Resultado devuelto después de registrar una baja."""

    model_config = ConfigDict(populate_by_name=True)

    id_baja: int = Field(alias="idBaja")
    stock_resultante: int = Field(alias="stockResultante")


class BajaInsumoResponse(BaseModel):
    """Información de una baja registrada.

    Las bajas anteriores a la migración 022 tienen tipo_motivo y
    descripcion en NULL; su texto original sigue en motivo.
    """

    model_config = ConfigDict(populate_by_name=True)

    id_baja: int = Field(alias="idBaja")
    id_insumo: int = Field(alias="idInsumo")
    nombre_insumo: str = Field(alias="nombreInsumo")
    id_empleado: int = Field(alias="idEmpleado")
    nombre_empleado: str = Field(alias="nombreEmpleado")
    id_usuario: int | None = Field(default=None, alias="idUsuario")
    nombre_usuario: str = Field(alias="nombreUsuario")
    cantidad: int
    motivo: str
    tipo_motivo: str | None = Field(default=None, alias="tipoMotivo")
    descripcion: str | None = None
    fecha_baja: date = Field(alias="fechaBaja")
