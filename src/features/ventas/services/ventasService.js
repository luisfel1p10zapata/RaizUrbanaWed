/**
 * Servicio de conexión con la API de Ventas (FastAPI)
 * Raíz Urbana Design System & Backend Clean Architecture
 */

import { apiRequest } from '../../../utils/apiClient';
import { obtenerToken } from '../../usuarios/services/authService';

/**
 * Función común para solicitar datos al backend vía apiClient con token Bearer de sesión.
 */
async function solicitar(ruta = '', opciones = {}) {
  const token = obtenerToken();
  const headers = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...opciones.headers,
  };

  return apiRequest('ventas', ruta, {
    ...opciones,
    headers,
  });
}

function construirParamsFiltros({
  search = '',
  estadoVenta = '',
  metodoPago = '',
  fechaDesde = '',
  fechaHasta = '',
} = {}) {
  const params = new URLSearchParams();

  if (search && search.trim()) {
    params.append('search', search.trim());
  }

  if (estadoVenta && estadoVenta !== 'Todos los estados' && estadoVenta !== 'Todos') {
    params.append('estadoVenta', estadoVenta);
  }

  if (metodoPago && metodoPago !== 'Todos los métodos' && metodoPago !== 'Todos') {
    params.append('metodoPago', metodoPago);
  }

  if (fechaDesde && fechaDesde.trim()) {
    params.append('fechaDesde', fechaDesde.trim());
  }

  if (fechaHasta && fechaHasta.trim()) {
    params.append('fechaHasta', fechaHasta.trim());
  }

  return params;
}

/**
 * Obtener lista de ventas con filtros de búsqueda, estado, método de pago, rango de fechas y paginación.
 */
export async function obtenerVentas({
  search = '',
  estadoVenta = '',
  metodoPago = '',
  fechaDesde = '',
  fechaHasta = '',
  page = 1,
  pageSize = 8,
} = {}) {
  const params = construirParamsFiltros({
    search,
    estadoVenta,
    metodoPago,
    fechaDesde,
    fechaHasta,
  });

  params.append('page', String(page));
  params.append('pageSize', String(pageSize));

  const query = params.toString() ? `?${params.toString()}` : '';
  return solicitar(query);
}

/**
 * Obtener las 4 métricas KPI del módulo de ventas (contextualizadas a los filtros activos cuando aplique).
 */
export async function obtenerMetricasVentas(filtros = {}) {
  const params = construirParamsFiltros(filtros);
  const query = params.toString() ? `?${params.toString()}` : '';
  return solicitar(`/metricas${query}`);
}

/**
 * Obtener datos auxiliares maestros (clientes, métodos de pago, productos con stock real y flag mpSandbox).
 */
export async function obtenerAuxiliaresVenta() {
  return solicitar('/auxiliares');
}

/**
 * Registrar un cliente rápido sin cuenta (tienda física) sin salir del modal de venta.
 */
export async function crearClienteRapido({ nombres, apellidos = '', documento = '', telefono = '' }) {
  return solicitar('/clientes-rapido', {
    method: 'POST',
    body: JSON.stringify({
      nombres: String(nombres || '').trim(),
      apellidos: String(apellidos || '').trim(),
      ...(String(documento || '').trim() ? { documento: String(documento).trim() } : {}),
      ...(String(telefono || '').trim() ? { telefono: String(telefono).trim() } : {}),
    }),
  });
}

/**
 * Obtener los pedidos del cliente autenticado (filtrados por su id_cliente).
 */
export async function obtenerMisPedidos({ page = 1, pageSize = 10, estadoVenta = '' } = {}) {
  const params = new URLSearchParams();
  params.append('page', String(page));
  params.append('pageSize', String(pageSize));
  if (estadoVenta && estadoVenta !== 'Todos') {
    params.append('estadoVenta', estadoVenta);
  }
  return solicitar(`/mis-pedidos?${params.toString()}`);
}

/**
 * Obtener el detalle completo de una venta por su ID (con historial real de auditoría).
 */
export async function obtenerVentaPorId(id) {
  return solicitar(`/${encodeURIComponent(id)}`);
}

const mapearItemsPayload = (items = []) =>
  (items || []).map((it) => ({
    idProductoVari: it.idProductoVari || it.id_producto_vari || undefined,
    productoId: it.productoId || it.producto?.id || undefined,
    producto: it.producto
      ? {
          id: it.producto.id,
          nombre: it.producto.nombre,
          precio: Number(it.producto.precio || 0),
        }
      : undefined,
    cantidad: Number(it.cantidad || 1),
    talla: it.talla || 'Única',
    color: it.color || 'Único',
    subtotal: Number(it.subtotal || 0),
  }));

/**
 * Registrar una nueva venta en el backend desde el módulo administrativo.
 */
export async function crearVenta(datos) {
  const payload = {
    clienteId: datos.clienteId || datos.cliente?.id || undefined,
    cliente: datos.cliente
      ? {
          id: datos.cliente.id,
          nombre: datos.cliente.nombre || 'Cliente',
          email: datos.cliente.email || '',
          rol: datos.cliente.rol || undefined,
        }
      : undefined,
    idMetodoPago: datos.idMetodoPago || (datos.metodoPago?.id ? datos.metodoPago.id : undefined),
    metodoPago: typeof datos.metodoPago === 'string' ? datos.metodoPago : datos.metodoPago?.nombre || 'Efectivo',
    ...(datos.idEstadoComp ? { idEstadoComp: Number(datos.idEstadoComp) } : {}),
    estadoVenta: 'Pendiente',
    ...(datos.observaciones !== undefined && String(datos.observaciones || '').trim()
      ? { observaciones: String(datos.observaciones).trim() }
      : {}),
    items: mapearItemsPayload(datos.items),
    total: datos.total ? Number(datos.total) : undefined,
  };

  return solicitar('', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * Actualizar una venta en estado Pendiente creada en el panel administrativo
 * (método de pago, observaciones y/o ítems/cantidades con ajuste atómico de stock).
 */
export async function actualizarVenta(id, datos) {
  const payload = {
    ...(datos.idMetodoPago ? { idMetodoPago: Number(datos.idMetodoPago) } : {}),
    ...(datos.metodoPago ? { metodoPago: datos.metodoPago } : {}),
    ...(datos.observaciones !== undefined ? { observaciones: String(datos.observaciones || '').trim() } : {}),
    ...(Array.isArray(datos.items) && datos.items.length > 0
      ? { items: mapearItemsPayload(datos.items) }
      : {}),
  };

  return solicitar(`/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * Cambiar el estado de una venta (acepta motivo obligatorio cuando nuevoEstado === 'Cancelada').
 */
export async function cambiarEstadoVenta(id, nuevoEstado, opciones = undefined) {
  const idEstadoComp =
    typeof opciones === 'object' && opciones !== null ? opciones.idEstadoComp : opciones;
  const motivo =
    typeof opciones === 'object' && opciones !== null ? opciones.motivo : undefined;

  return solicitar(`/${encodeURIComponent(id)}/estado`, {
    method: 'PATCH',
    body: JSON.stringify({
      estadoVenta: nuevoEstado,
      ...(idEstadoComp ? { idEstadoComp: Number(idEstadoComp) } : {}),
      ...(motivo !== undefined && String(motivo || '').trim()
        ? { motivo: String(motivo).trim() }
        : {}),
    }),
  });
}

/**
 * Cancelar una venta exigiendo motivo obligatorio (auditado en observaciones e historial).
 */
export async function cancelarVenta(id, motivo) {
  return cambiarEstadoVenta(id, 'Cancelada', { motivo });
}

/**
 * Cancelar una venta mediante DELETE (enviando motivo obligatorio).
 */
export async function eliminarVenta(id, motivo = '') {
  const motivoLimpio = String(motivo || '').trim();
  const query = motivoLimpio ? `?motivo=${encodeURIComponent(motivoLimpio)}` : '';
  return solicitar(`/${encodeURIComponent(id)}${query}`, {
    method: 'DELETE',
    ...(motivoLimpio ? { body: JSON.stringify({ motivo: motivoLimpio }) } : {}),
  });
}
