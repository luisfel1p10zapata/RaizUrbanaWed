import { apiRequest } from '../../../utils/apiClient';
import { obtenerToken } from '../../usuarios/services/authService';

function authHeaders() {
  const token = obtenerToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function obtenerAuxiliaresEmpleados() {
  return apiRequest('empleados', '/auxiliares', {
    headers: authHeaders(),
  });
}

export async function obtenerClientesConCuentaParaEmpleado(search = '') {
  const params = new URLSearchParams();
  if (search && search.trim()) params.append('search', search.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiRequest('empleados', `/clientes-con-cuenta${qs}`, {
    headers: authHeaders(),
  });
}

export async function obtenerEmpleados({ search = '', estado = '', page = 1, pageSize = 10 } = {}) {
  const params = new URLSearchParams();
  if (search && search.trim()) params.append('search', search.trim());
  if (estado && estado !== 'Todos') params.append('estado', estado);
  params.append('page', String(page));
  params.append('pageSize', String(pageSize));
  return apiRequest('empleados', `?${params.toString()}`, {
    headers: authHeaders(),
  });
}

export async function obtenerEmpleadoPorId(idEmpleado) {
  return apiRequest('empleados', `/${encodeURIComponent(idEmpleado)}`, {
    headers: authHeaders(),
  });
}

export async function crearEmpleado(datos) {
  return apiRequest('empleados', '', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(datos),
  });
}

export async function actualizarEmpleado(idEmpleado, datos) {
  return apiRequest('empleados', `/${encodeURIComponent(idEmpleado)}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(datos),
  });
}

export async function cambiarEstadoEmpleado(idEmpleado, estado) {
  return apiRequest('empleados', `/${encodeURIComponent(idEmpleado)}/estado`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ estado }),
  });
}

export async function reenviarActivacionEmpleado(idEmpleado) {
  return apiRequest('empleados', `/${encodeURIComponent(idEmpleado)}/reenviar-activacion`, {
    method: 'POST',
    headers: authHeaders(),
  });
}
