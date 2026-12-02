/**
 * Reglas de validación unificadas para el módulo de Devoluciones y devolución rápida desde Ventas.
 * Basadas en los esquemas del backend (FastAPI) con zona horaria America/Bogota
 * y validación estricta de id_det_venta.
 */

import { obtenerHoyBogotaISO } from '../utils/ventasRules';

export const validateDetalleVenta = (valor) => {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    return 'Debes seleccionar un producto válido de la venta.';
  }
  const num = Number(valor);
  if (!Number.isInteger(num) || num <= 0) {
    return 'El identificador del detalle de venta (id_det_venta) no es válido.';
  }
  return '';
};

export const validateCantidad = (valor, cantidadDisponible = null) => {
  if (valor === undefined || valor === null || String(valor).trim() === '') {
    return 'Este campo es obligatorio';
  }
  const num = Number(valor);
  if (Number.isNaN(num) || !Number.isInteger(num) || num <= 0) {
    return 'La cantidad debe ser un número entero mayor que cero';
  }
  if (cantidadDisponible !== null && cantidadDisponible !== undefined && num > Number(cantidadDisponible)) {
    return `Solo hay ${cantidadDisponible} unidad(es) disponible(s) para devolver`;
  }
  return '';
};

export const validateFechaDevolucion = (
  valor,
  fechaOriginal = null,
  isEdit = false,
  fechaVenta = null
) => {
  if (!valor || String(valor).trim() === '') {
    return 'Este campo es obligatorio';
  }
  const str = String(valor).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return 'Ingresa una fecha válida (YYYY-MM-DD)';
  }

  const hoyBogota = obtenerHoyBogotaISO();
  if (str > hoyBogota) {
    return 'La fecha no puede ser futura (zona horaria America/Bogota).';
  }

  if (fechaVenta) {
    const fVenta = String(fechaVenta).trim().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(fVenta) && str < fVenta) {
      return 'La fecha de devolución no puede ser anterior a la fecha de la venta.';
    }
  }

  // Al editar, si conserva su fecha original válida, se permite mantenerla
  if (isEdit && fechaOriginal) {
    const origStr = String(fechaOriginal).trim().slice(0, 10);
    if (str === origStr) {
      return '';
    }
  }

  const year = parseInt(str.slice(0, 4), 10);
  if (year < 2000 || year > 2100) {
    return 'Ingresa una fecha válida.';
  }

  return '';
};

export const validateMotivo = (valor) => {
  if (valor === undefined || valor === null || String(valor).trim() === '' || Number(valor) <= 0) {
    return 'Este campo es obligatorio';
  }
  return '';
};

export const validateObservaciones = (valor) => {
  if (valor && String(valor).trim().length > 255) {
    return 'Las observaciones no pueden exceder los 255 caracteres';
  }
  return '';
};

export const validateDevolucionesForm = (
  values = {},
  maxCantidad = null,
  isEdit = false,
  fechaOriginal = null,
  fechaVenta = null
) => {
  const errors = {};

  if (!isEdit) {
    const errorDetalle = validateDetalleVenta(values.id_det_venta);
    if (errorDetalle) errors.id_det_venta = errorDetalle;
  }

  const errorCantidad = validateCantidad(values.cantidad, maxCantidad);
  if (errorCantidad) errors.cantidad = errorCantidad;

  const errorFecha = validateFechaDevolucion(
    values.fecha_devolucion,
    fechaOriginal,
    isEdit,
    fechaVenta
  );
  if (errorFecha) errors.fecha_devolucion = errorFecha;

  const errorMotivo = validateMotivo(values.id_motivo);
  if (errorMotivo) errors.id_motivo = errorMotivo;

  const errorObs = validateObservaciones(values.observaciones);
  if (errorObs) errors.observaciones = errorObs;

  return errors;
};
