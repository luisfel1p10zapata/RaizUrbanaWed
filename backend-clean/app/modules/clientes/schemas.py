"""Esquemas Pydantic para el módulo de Clientes."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator  # type: ignore

from app.modules.usuarios.application.schemas import validar_documento_colombia

GeneroCliente = Literal["Masculino", "Femenino", "Otro"]
EstadoCliente = Literal["Activo", "Inactivo"]


class _ClienteBase(BaseModel):
    nombres: str = Field(min_length=1, max_length=50)
    apellidos: str = Field(default="", max_length=50)
    tipo_doc: str | None = Field(default=None, max_length=20)
    documento: str | None = Field(default=None, max_length=20)
    telefono: str | None = Field(default=None, max_length=15)
    correo_contacto: EmailStr | None = None
    direccion: str | None = Field(default=None, max_length=100)
    genero: GeneroCliente | None = None

    @field_validator(
        "nombres",
        "apellidos",
        "tipo_doc",
        "documento",
        "telefono",
        "correo_contacto",
        "direccion",
        "genero",
        mode="before",
    )
    @classmethod
    def limpiar_textos(cls, valor, info):
        if isinstance(valor, str):
            limpio = valor.strip()
            if info.field_name in ("nombres", "apellidos"):
                return limpio
            return limpio or None
        return valor

    @model_validator(mode="after")
    def validar_documento_si_existe(self) -> "_ClienteBase":
        if self.documento:
            if not self.tipo_doc:
                raise ValueError("Selecciona el tipo de documento.")
            self.documento = validar_documento_colombia(self.tipo_doc, self.documento)
        else:
            self.tipo_doc = None
        return self


class ClienteCreate(_ClienteBase):
    """Datos para registrar un cliente presencial (sin cuenta web)."""


class ClienteUpdate(_ClienteBase):
    """Datos para actualizar la ficha de un cliente."""


class CambiarEstadoClienteRequest(BaseModel):
    estado: EstadoCliente
