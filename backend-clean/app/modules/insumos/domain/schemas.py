"""Esquemas y validaciones del módulo de Insumos."""

from decimal import Decimal
from typing import Literal

from pydantic import (
    Field,
    field_validator,
    model_validator,
)  # type: ignore

from app.shared.schemas import CamelModel


# ID confirmado en la tabla tb_categorias de Supabase.
# Se conserva como referencia: el campo antiguo id_categoria lo llena
# ahora la función SQL sp_insumos_registrar_con_categoria.
ID_CATEGORIA_ACCESORIOS = 2

# Campos que se pueden cambiar al editar un insumo.
CAMPOS_EDITABLES_INSUMO = {
    "stock_minimo",
    "stockMinimo",
    "foto_insumo",
    "fotoInsumo",
}

# Campos que el formulario de edición muestra como solo lectura.
# Si llegan con un valor, se rechaza la solicitud en vez de ignorarlos.
CAMPOS_RESTRINGIDOS_INSUMO = {
    "nombre": "nombre",
    "id_categoria": "categoría",
    "idCategoria": "categoría",
    "id_categoria_insumo": "categoría de insumo",
    "idCategoriaInsumo": "categoría de insumo",
    "id_tamano": "tamaño",
    "idTamano": "tamaño",
    "id_material": "material",
    "idMaterial": "material",
    "precio_unitario": "costo",
    "precioUnitario": "costo",
    "stock": "stock actual",
    "stock_maximo": "stock máximo",
    "stockMaximo": "stock máximo",
    "estado": "estado",
}


def validar_texto_con_letra(
    valor: str,
    campo: str,
) -> str:
    """Exige al menos una letra en campos tipo nombre.

    Permite números junto a letras («Balín 10 mm»), pero rechaza
    textos compuestos solo por números, espacios o símbolos.
    """

    if not any(caracter.isalpha() for caracter in valor):
        raise ValueError(
            f"El {campo} debe contener al menos una letra."
        )

    return valor


class InsumoCreate(CamelModel):
    """Datos para registrar un insumo con stock inicial."""

    # La longitud (2 a 60) se valida a mano para responder en español.
    nombre: str = Field(
        ...,
        description="Nombre del insumo (2 a 60 caracteres).",
    )

    id_categoria_insumo: int = Field(
        ...,
        gt=0,
        description="Identificador de la categoría de insumo.",
    )

    id_tamano: int = Field(
        ...,
        gt=0,
        description="Identificador del tamaño.",
    )

    id_material: int = Field(
        ...,
        gt=0,
        description="Identificador del material.",
    )

    precio_unitario: Decimal = Field(
        ...,
        ge=0,
        allow_inf_nan=False,
        description="Costo unitario del insumo.",
    )

    stock: int = Field(
        ...,
        ge=0,
        description="Cantidad inicial disponible.",
    )

    stock_minimo: int = Field(
        ...,
        ge=0,
        description="Cantidad mínima esperada.",
    )

    stock_maximo: int | None = Field(
        default=None,
        ge=0,
        description=(
            "Cantidad máxima esperada. Es opcional."
        ),
    )

    foto_insumo: str | None = Field(
        default=None,
        max_length=255,
        description="Ruta o URL de la foto del insumo.",
    )

    @field_validator("nombre", mode="before")
    @classmethod
    def limpiar_nombre(cls, valor):
        if not isinstance(valor, str):
            return valor

        return " ".join(valor.split())

    @field_validator("nombre")
    @classmethod
    def validar_nombre(
        cls,
        valor: str,
    ) -> str:
        if not valor:
            raise ValueError(
                "El nombre del insumo es obligatorio."
            )

        if len(valor) < 2:
            raise ValueError(
                "El nombre debe tener al menos 2 caracteres."
            )

        if len(valor) > 60:
            raise ValueError(
                "El nombre no puede superar 60 caracteres."
            )

        return validar_texto_con_letra(
            valor,
            "nombre del insumo",
        )

    @field_validator("foto_insumo", mode="before")
    @classmethod
    def limpiar_foto(cls, valor):
        if valor is None:
            return None

        if not isinstance(valor, str):
            return valor

        limpio = valor.strip()
        return limpio or None

    @model_validator(mode="after")
    def validar_limites_stock(self):
        if (
            self.stock_maximo is not None
            and self.stock_maximo < self.stock_minimo
        ):
            raise ValueError(
                "El stock máximo no puede ser menor "
                "que el stock mínimo."
            )

        if (
            self.stock_maximo is not None
            and self.stock > self.stock_maximo
        ):
            raise ValueError(
                "El stock inicial no puede superar "
                "el stock máximo."
            )

        return self


class InsumoUpdate(CamelModel):
    """Datos editables de un insumo: solo stock mínimo e imagen.

    El resto de datos (nombre, categoría, material, tamaño, costo,
    stock y stock máximo) no se modifica desde esta operación. Si la
    solicitud los envía, se rechaza para que no pasen inadvertidos.
    """

    stock_minimo: int = Field(
        ...,
        ge=0,
        description="Cantidad mínima esperada.",
    )

    foto_insumo: str | None = Field(
        default=None,
        max_length=255,
        description="Ruta o URL de la foto del insumo.",
    )

    @model_validator(mode="before")
    @classmethod
    def rechazar_campos_restringidos(cls, datos):
        """Rechaza los campos que no se pueden editar."""

        if not isinstance(datos, dict):
            return datos

        restringidos = sorted({
            etiqueta
            for clave, etiqueta in CAMPOS_RESTRINGIDOS_INSUMO.items()
            if clave in datos
        })

        desconocidos = sorted(
            clave
            for clave in datos
            if clave not in CAMPOS_EDITABLES_INSUMO
            and clave not in CAMPOS_RESTRINGIDOS_INSUMO
        )

        if restringidos or desconocidos:
            no_permitidos = ", ".join(restringidos + desconocidos)

            raise ValueError(
                "Al editar un insumo solo se pueden cambiar "
                "la imagen y el stock mínimo. "
                f"Campos no permitidos: {no_permitidos}."
            )

        return datos

    @field_validator("foto_insumo", mode="before")
    @classmethod
    def limpiar_foto(cls, valor):
        if valor is None:
            return None

        if not isinstance(valor, str):
            return valor

        limpio = valor.strip()
        return limpio or None


class InsumoCategoriaAsignar(CamelModel):
    """Categoría de insumo para un registro antiguo sin categoría."""

    id_categoria_insumo: int = Field(
        ...,
        gt=0,
        description="Identificador de la categoría de insumo.",
    )


class InsumoResponse(CamelModel):
    """Datos de un insumo devueltos por la API."""

    id_insumo: int
    nombre: str
    estado: Literal["Activo", "Inactivo"]
    id_categoria: int
    id_categoria_insumo: int | None = None
    nombre_categoria_insumo: str | None = None
    estado_categoria_insumo: str | None = None
    id_tamano: int
    nombre_tamano: str | None = None
    id_material: int
    nombre_material: str | None = None
    precio_unitario: Decimal
    stock: int
    stock_minimo: int
    stock_maximo: int | None = None
    foto_insumo: str | None = None


class InsumoEstadoUpdate(CamelModel):
    """Estado que se desea asignar a un insumo."""

    estado: Literal["Activo", "Inactivo"]


class MaterialCreate(CamelModel):
    """Datos para crear un material desde Insumos."""

    nombre: str = Field(
        ...,
        min_length=2,
        max_length=60,
    )

    @field_validator("nombre", mode="before")
    @classmethod
    def limpiar_nombre(cls, valor):
        if not isinstance(valor, str):
            return valor

        return valor.strip()

    @field_validator("nombre")
    @classmethod
    def validar_nombre(
        cls,
        valor: str,
    ) -> str:
        return validar_texto_con_letra(
            valor,
            "nombre del material",
        )


class MaterialResponse(CamelModel):
    """Material devuelto por la API."""

    id_material: int
    nombre: str
    estado: bool


class TamanoCreate(CamelModel):
    """Datos para crear un tamaño desde Insumos."""

    nombre: str = Field(
        ...,
        min_length=1,
        max_length=60,
    )

    @field_validator("nombre", mode="before")
    @classmethod
    def limpiar_nombre(cls, valor):
        if not isinstance(valor, str):
            return valor

        return valor.strip()

    @field_validator("nombre")
    @classmethod
    def validar_nombre(
        cls,
        valor: str,
    ) -> str:
        # Los tamaños registrados incluyen unidad o descripción
        # («2cm», «16 cm», «Mediano»), por eso se exige una letra.
        if not any(caracter.isalpha() for caracter in valor):
            raise ValueError(
                "El tamaño debe incluir al menos una letra, "
                "por ejemplo «10 mm» o «Mediano»."
            )

        return valor


class TamanoResponse(CamelModel):
    """Tamaño devuelto por la API."""

    id_tamano: int
    nombre: str
    estado: bool    