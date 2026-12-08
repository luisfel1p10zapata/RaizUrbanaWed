/**
 * Servicio frontend para pasarela de pagos Mercado Pago.
 * Lee únicamente la clave pública desde import.meta.env.VITE_MP_PUBLIC_KEY.
 * MP_ACCESS_TOKEN jamás se maneja en el cliente; reside exclusivamente en backend-clean.
 */

import { apiRequest } from '../../../utils/apiClient';
import { obtenerToken } from '../../usuarios/services/authService';

export const MP_PUBLIC_KEY =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_MP_PUBLIC_KEY) || '';

/**
 * Indica si existe una clave pública configurada en Vite.
 */
export function tieneClavePublicaMP() {
  return Boolean(String(MP_PUBLIC_KEY || '').trim());
}

/**
 * Consulta la configuración pública del entorno de Mercado Pago (sandbox vs producción).
 * @returns {Promise<{ sandbox: boolean, configurado: boolean }>}
 */
export async function obtenerConfigMercadoPago() {
  const token = obtenerToken();
  return apiRequest('pagos/mercadopago', '/config', {
    method: 'GET',
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}

/**
 * Inicia el pago del carrito con Mercado Pago.
 * El backend valida el stock, guarda un pedido (no una venta) y crea la preferencia Checkout Pro.
 * La venta se registra solo cuando Mercado Pago aprueba el pago.
 */
export async function iniciarPagoCarritoMercadoPago({ moneda = 'COP', frontendUrl, returnPath } = {}) {
  const origin =
    frontendUrl ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:5173');

  const token = obtenerToken();
  const data = await apiRequest('pagos/mercadopago', '/checkout', {
    method: 'POST',
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    body: JSON.stringify({
      moneda,
      frontendUrl: origin,
      ...(returnPath ? { returnPath } : {}),
    }),
  });

  const checkoutUrl = data?.checkoutUrl || data?.sandboxInitPoint || data?.initPoint || '';
  if (!checkoutUrl) {
    throw new Error('El servidor no devolvió el enlace de pago de Mercado Pago.');
  }
  return { ...data, checkoutUrl };
}

/**
 * Consulta en Mercado Pago el pago de un pedido. Si fue aprobado, el backend crea la venta
 * (una sola vez) y devuelve su código.
 */
export async function verificarPagoPedido(pedidoId) {
  const idNumerico = Number(pedidoId);
  if (!Number.isInteger(idNumerico) || idNumerico <= 0) {
    throw new Error('Se requiere un número de pedido válido para verificar el pago.');
  }

  const token = obtenerToken();
  return apiRequest('pagos/mercadopago', `/pedidos/${encodeURIComponent(idNumerico)}/verificar`, {
    method: 'POST',
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}

const mercadoPagoService = {
  MP_PUBLIC_KEY,
  tieneClavePublicaMP,
  obtenerConfigMercadoPago,
  iniciarPagoCarritoMercadoPago,
  verificarPagoPedido,
};

export default mercadoPagoService;
