import { apiRequest } from '../../../utils/apiClient';
import { obtenerToken } from '../../usuarios/services/authService';

function authHeaders() {
  const token = obtenerToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function obtenerAuxiliaresClientes() {
  return apiRequest('clientes', '/auxiliares', {
    headers: authHeaders(),
  });
}

export async function obtenerClientes({
  search = '',
  estado = '',
  origen = '',
  page = 1,
  pageSize = 10,
} = {}) {
  const params = new URLSearchParams();
  if (search && search.trim()) params.append('search', search.trim());
  if (estado && estado !== 'Todos') params.append('estado', estado);
  if (origen && origen !== 'Todos') params.append('origen', origen);
  params.append('page', String(page));
  params.append('pageSize', String(pageSize));
  return apiRequest('clientes', `?${params.toString()}`, {
    headers: authHeaders(),
  });
}

export async function obtenerClientePorId(idCliente) {
  return apiRequest('clientes', `/${encodeURIComponent(idCliente)}`, {
    headers: authHeaders(),
  });
}

export async function crearCliente(datos) {
  return apiRequest('clientes', '', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(datos),
  });
}

export async function actualizarCliente(idCliente, datos) {
  return apiRequest('clientes', `/${encodeURIComponent(idCliente)}`, {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(datos),
  });
}

export async function cambiarEstadoCliente(idCliente, estado) {
  return apiRequest('clientes', `/${encodeURIComponent(idCliente)}/estado`, {
    method: 'PATCH',
    headers: authHeaders(),
    body: JSON.stringify({ estado }),
  });
}
