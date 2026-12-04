/*
 * Búsqueda de texto para las tablas del panel administrativo.
 * - No distingue mayúsculas de minúsculas.
 * - Ignora tildes ("produccion" encuentra "Producción").
 * - Ignora espacios al inicio y al final, y colapsa los espacios repetidos.
 * - Encuentra coincidencias parciales.
 * - Los números se comparan con y sin separadores de miles
 *   ("115000" encuentra "115.000" y al revés).
 */

// Texto en minúsculas, sin tildes y con espacios simples
export const normalizarBusqueda = (valor) =>
  String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// Quita los puntos y comas que separan dígitos (115.000 → 115000)
const sinSeparadores = (texto) => texto.replace(/(\d)[.,](?=\d)/g, '$1');

/**
 * Indica si el término aparece en alguno de los valores (tal como se muestran en la tabla).
 * Con el término vacío siempre devuelve true.
 *
 * @param {string} termino  Texto escrito en la barra de búsqueda.
 * @param {Array}  valores  Valores de la fila (los vacíos o nulos se ignoran).
 */
export const coincideBusqueda = (termino, valores) => {
  const q = normalizarBusqueda(termino);
  if (!q) return true;

  const texto = valores
    .filter((valor) => valor !== null && valor !== undefined && valor !== '')
    .map(normalizarBusqueda)
    .join(' | ');

  return texto.includes(q) || sinSeparadores(texto).includes(sinSeparadores(q));
};
