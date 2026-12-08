/**
 * Servicio frontend para el módulo de Dashboard - Raíz Urbana.
 * Consume las métricas y series de solo lectura desde PostgreSQL vía FastAPI.
 */

import { apiRequest } from '../../../utils/apiClient';
import { obtenerToken } from '../../usuarios/services/authService';

function construirEndpoint(rutaBase, filtros = {}) {
  const params = new URLSearchParams();
  if (filtros.fechaDesde) params.set('fechaDesde', filtros.fechaDesde);
  if (filtros.fechaHasta) params.set('fechaHasta', filtros.fechaHasta);
  if (filtros.linea && filtros.linea !== 'todo') params.set('linea', filtros.linea);
  if (filtros.categoriaId !== undefined && filtros.categoriaId !== null && filtros.categoriaId !== '') {
    params.set('categoriaId', String(filtros.categoriaId));
  }
  if (filtros.canal && filtros.canal !== 'todos') params.set('canal', filtros.canal);

  const query = params.toString();
  return query ? `${rutaBase}?${query}` : rutaBase;
}

function getAuthHeaders() {
  const token = obtenerToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function obtenerResumenDashboard(filtros = {}) {
  return apiRequest('dashboard', construirEndpoint('/resumen', filtros), {
    method: 'GET',
    headers: getAuthHeaders(),
  });
}

export async function obtenerVentasDashboard(filtros = {}) {
  return apiRequest('dashboard', construirEndpoint('/ventas', filtros), {
    method: 'GET',
    headers: getAuthHeaders(),
  });
}

export async function obtenerRopaDashboard(filtros = {}) {
  return apiRequest('dashboard', construirEndpoint('/ropa', filtros), {
    method: 'GET',
    headers: getAuthHeaders(),
  });
}

export async function obtenerAccesoriosDashboard(filtros = {}) {
  return apiRequest('dashboard', construirEndpoint('/accesorios', filtros), {
    method: 'GET',
    headers: getAuthHeaders(),
  });
}

export async function obtenerComprasDashboard(filtros = {}) {
  return apiRequest('dashboard', construirEndpoint('/compras', filtros), {
    method: 'GET',
    headers: getAuthHeaders(),
  });
}

export async function obtenerClientesDashboard(filtros = {}) {
  return apiRequest('dashboard', construirEndpoint('/clientes', filtros), {
    method: 'GET',
    headers: getAuthHeaders(),
  });
}

const dashboardService = {
  obtenerResumenDashboard,
  obtenerVentasDashboard,
  obtenerRopaDashboard,
  obtenerAccesoriosDashboard,
  obtenerComprasDashboard,
  obtenerClientesDashboard,
};

export default dashboardService;
