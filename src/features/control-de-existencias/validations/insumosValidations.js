/**
 * Validaciones compartidas de Categorías de insumos, Insumos y Bajas.
 * Las mismas reglas se aplican en el backend (Pydantic) y en las
 * funciones SQL; aquí se usan para avisar en tiempo real.
 */

/* Letras de cualquier idioma (incluye tildes y ñ). */
const REGEX_LETRA = /\p{L}/u;

/** Quita espacios al inicio/final y deja uno solo entre palabras. */
export function limpiarEspacios(valor) {
  return String(valor ?? '').trim().replace(/\s+/g, ' ');
}

/** Texto comparable: minúsculas, sin tildes y con espacios simples. */
export function normalizarTexto(valor) {
  return limpiarEspacios(valor)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/**
 * Valida campos tipo nombre: obligatorio, longitud y al menos una letra.
 * Acepta letras con números («Balín 10 mm»); rechaza solo números,
 * solo símbolos o solo espacios.
 */
export function validarNombreConLetra(
  valor,
  { min = 2, max = 60, etiqueta = 'El nombre' } = {}
) {
  const nombre = limpiarEspacios(valor);

  if (!nombre) return `${etiqueta} es obligatorio.`;

  if (nombre.length < min) {
    return `${etiqueta} debe tener al menos ${min} caracteres.`;
  }

  if (nombre.length > max) {
    return `${etiqueta} no puede superar ${max} caracteres.`;
  }

  if (!REGEX_LETRA.test(nombre)) {
    return `${etiqueta} debe contener al menos una letra.`;
  }

  return '';
}

/** Busca un registro con el mismo nombre (sin importar mayúsculas ni tildes). */
export function buscarDuplicadoPorNombre(lista, nombre, { idIgnorado, obtenerId } = {}) {
  const buscado = normalizarTexto(nombre);

  if (!buscado) return null;

  return (
    lista.find(
      (item) =>
        normalizarTexto(item.nombre) === buscado &&
        (idIgnorado === undefined ||
          String(obtenerId ? obtenerId(item) : item.id) !== String(idIgnorado))
    ) || null
  );
}

/* =========================================================
   BAJAS DE INSUMOS
   ========================================================= */

/** Motivos normalizados (deben coincidir con el backend y la migración 022). */
export const MOTIVOS_BAJA = ['Dañado', 'Defectuoso', 'Vencido', 'Pérdida', 'Otro'];

export const MAX_DESCRIPCION_BAJA = 200;

export const ETIQUETA_MOTIVO_HISTORICO = 'Sin clasificar';

/**
 * Devuelve el motivo para mostrar. Las bajas anteriores a la
 * normalización no tienen tipoMotivo: se marcan como históricas y su
 * texto original se devuelve como descripción para mostrarlo tal cual.
 */
export function describirMotivoBaja(baja) {
  const tipo = baja?.tipoMotivo || null;

  if (!tipo) {
    return {
      historico: true,
      tipo: ETIQUETA_MOTIVO_HISTORICO,
      descripcion: baja?.motivo || '—',
    };
  }

  return {
    historico: false,
    tipo,
    descripcion: baja?.descripcion || '',
  };
}

/** Valida el formulario de baja. Devuelve un objeto con un mensaje por campo. */
export function validarFormularioBaja(formulario, insumo) {
  const errores = {
    idInsumo: '',
    cantidad: '',
    tipoMotivo: '',
    descripcion: '',
  };

  if (!insumo) {
    errores.idInsumo = 'Selecciona un insumo activo con stock disponible.';
  }

  if (formulario.cantidad === '') {
    errores.cantidad = 'La cantidad es obligatoria.';
  } else {
    const cantidad = Number(formulario.cantidad);

    if (!Number.isSafeInteger(cantidad) || cantidad <= 0) {
      errores.cantidad = 'Ingresa un número entero mayor que cero.';
    } else if (insumo && cantidad > Number(insumo.stock)) {
      errores.cantidad = `La cantidad no puede superar el stock disponible: ${insumo.stock}.`;
    }
  }

  if (!MOTIVOS_BAJA.includes(formulario.tipoMotivo)) {
    errores.tipoMotivo = 'Selecciona un motivo.';
  }

  const descripcion = limpiarEspacios(formulario.descripcion);

  if (formulario.tipoMotivo === 'Otro' && !descripcion) {
    errores.descripcion = 'La descripción es obligatoria cuando el motivo es «Otro».';
  } else if (descripcion.length > MAX_DESCRIPCION_BAJA) {
    errores.descripcion = `La descripción no puede superar ${MAX_DESCRIPCION_BAJA} caracteres.`;
  } else if (descripcion && !REGEX_LETRA.test(descripcion)) {
    errores.descripcion = 'La descripción debe contener al menos una letra.';
  }

  return errores;
}
