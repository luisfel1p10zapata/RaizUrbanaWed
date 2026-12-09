"""Esquemas Pydantic para el módulo de Empleados."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator  # type: ignore

from app.modules.usuarios.application.schemas import validar_documento_colombia

CARGOS_EMPLEADO = ("Administrador", "Vendedor", "Producción", "Bodega")
ROLES_EMPLEADO = ("Administrador", "Empleado")

CargoEmpleado = Literal["Administrador", "Vendedor", "Producción", "Bodega"]
RolEmpleado = Literal["Administrador", "Empleado"]
EstadoEmpleado = Literal["Activo", "Inactivo"]


class _EmpleadoBase(BaseModel):
    nombres: str = Field(min_length=1, max_length=50)
    apellidos: str = Field(min_length=1, max_length=50)
    tipo_doc: str = Field(default="CC", min_length=1, max_length=20)
    documento: str = Field(min_length=1, max_length=20)
    telefono: str = Field(min_length=7, max_length=15)
    direccion: str | None = Field(default=None, max_length=100)
    cargo: CargoEmpleado
    correo: EmailStr
    rol: RolEmpleado = "Empleado"

    @field_validator(
        "nombres",
        "apellidos",
        "tipo_doc",
        "documento",
        "telefono",
        "direccion",
        mode="before",
    )
    @classmethod
    def limpiar_textos(cls, valor):
        if isinstance(valor, str):
            return valor.strip()
        return valor

    @model_validator(mode="after")
    def validar_documento(self) -> "_EmpleadoBase":
        self.documento = validar_documento_colombia(self.tipo_doc, self.documento)
        return self


class EmpleadoCreate(_EmpleadoBase):
    """Datos para registrar un empleado y su cuenta de acceso (o vincular un cliente con cuenta)."""

    id_cliente_origen: int | None = Field(default=None, gt=0)


class EmpleadoUpdate(_EmpleadoBase):
    """Datos para actualizar la ficha de un empleado, su correo y su rol."""


class CambiarEstadoEmpleadoRequest(BaseModel):
    estado: EstadoEmpleado
