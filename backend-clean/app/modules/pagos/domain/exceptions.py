"""Excepciones de dominio para la pasarela de pagos (Mercado Pago)."""


class PagoError(Exception):
    """Error base del módulo de pagos."""


class PagoConfiguracionError(PagoError):
    """Faltan credenciales o configuración de Mercado Pago en el servidor."""


class PagoInvalidoError(PagoError):
    """La venta o solicitud no cumple reglas válidas para iniciar el cobro."""


class PagoConflictoError(PagoError):
    """La venta ya se encuentra pagada o en un estado incompatible."""


class PagoVentaNoEncontradaError(PagoError):
    """No existe la venta asociada en PostgreSQL."""


class PagoPasarelaError(PagoError):
    """Error al comunicarse con la API de Mercado Pago."""


class PagoNoAutorizadoError(PagoError):
    """El usuario autenticado no tiene permiso para iniciar el cobro de esta venta."""
