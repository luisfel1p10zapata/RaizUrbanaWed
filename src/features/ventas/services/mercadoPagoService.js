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
 * Solicita al backend FastAPI crear una preferencia de pago Checkout Pro en Mercado Pago
 * vinculada al ID real de la venta en PostgreSQL (external_reference).
 */
export async function crearPreferenciaMercadoPago({
  ventaId,
  moneda = 'COP',
  frontendUrl,
  returnPath,
}) {
  const idNumerico = Number(ventaId);
  if (!Number.isInteger(idNumerico) || idNumerico <= 0) {
    throw new Error('Se requiere un ID de venta válido para iniciar el cobro con Mercado Pago.');
  }

  const origin =
    frontendUrl ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:5173');

  const token = obtenerToken();
  const data = await apiRequest('pagos/mercadopago', '/crear', {
    method: 'POST',
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    body: JSON.stringify({
      ventaId: idNumerico,
      moneda,
      frontendUrl: origin,
      ...(returnPath ? { returnPath } : {}),
    }),
  });

  const checkoutUrl =
    data?.checkoutUrl || data?.sandboxInitPoint || data?.initPoint || '';

  if (!checkoutUrl) {
    throw new Error('El servidor no devolvió el enlace de pago de Mercado Pago.');
  }

  return {
    ...data,
    checkoutUrl,
  };
}

/**
 * Consulta y sincroniza directamente el estado del pago de una venta en Mercado Pago.
 * Si el pago ya fue aprobado, el backend actualiza la venta a Procesando (Pagado) y audita el evento.
 */
export async function verificarEstadoMercadoPago(ventaId) {
  const idNumerico = Number(ventaId);
  if (!Number.isInteger(idNumerico) || idNumerico <= 0) {
    throw new Error('Se requiere un ID de venta válido para verificar el pago en Mercado Pago.');
  }

  const token = obtenerToken();
  return apiRequest('pagos/mercadopago', `/verificar/${encodeURIComponent(idNumerico)}`, {
    method: 'POST',
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}

const mercadoPagoService = {
  MP_PUBLIC_KEY,
  tieneClavePublicaMP,
  obtenerConfigMercadoPago,
  crearPreferenciaMercadoPago,
  verificarEstadoMercadoPago,
};

export default mercadoPagoService;
