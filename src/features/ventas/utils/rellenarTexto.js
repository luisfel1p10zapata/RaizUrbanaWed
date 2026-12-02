/**
 * Reemplaza los marcadores {clave} de un texto traducido por sus valores.
 * Ej.: rellenarTexto('Producto {actual} de {total}', { actual: 1, total: 4 })
 */
export const rellenarTexto = (texto, valores = {}) =>
  String(texto).replace(/\{(\w+)\}/g, (_, clave) => String(valores[clave] ?? ''));
