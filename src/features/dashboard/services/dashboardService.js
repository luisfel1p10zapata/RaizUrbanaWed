/**
 * Servicio frontend para el módulo de Dashboard - Raíz Urbana.
 * Consume las métricas y series de solo lectura desde PostgreSQL vía FastAPI.
 */

import { apiRequest } from '../../../utils/apiClient';
import { obtenerToken } from '../../usuarios/services/authService';

/**
 * Obtiene el resumen ejecutivo del Dashboard aplicando los filtros globales.
 * @param {Object} filtros
 * @param {string} [filtros.fechaDesde] - YYYY-MM-DD
 * @param {string} [filtros.fechaHasta] - YYYY-MM-DD
 * @param {'todo'|'ropa'|'accesorios'} [filtros.linea]
 * @param {number|string|null} [filtros.categoriaId]
 * @param {'todos'|'web'|'fisico'} [filtros.canal]
 */
export async function obtenerResumenDashboard(filtros = {}) {
  const token = obtenerToken();
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  const params = new URLSearchParams();
  if (filtros.fechaDesde) params.set('fechaDesde', filtros.fechaDesde);
  if (filtros.fechaHasta) params.set('fechaHasta', filtros.fechaHasta);
  if (filtros.linea && filtros.linea !== 'todo') params.set('linea', filtros.linea);
  if (filtros.categoriaId !== undefined && filtros.categoriaId !== null && filtros.categoriaId !== '') {
    params.set('categoriaId', String(filtros.categoriaId));
  }
  if (filtros.canal && filtros.canal !== 'todos') params.set('canal', filtros.canal);

  const query = params.toString();
  const endpoint = query ? `/resumen?${query}` : '/resumen';

  return apiRequest('dashboard', endpoint, {
    method: 'GET',
    headers,
  });
}

const dashboardService = {
  obtenerResumenDashboard,
};

export default dashboardService;
