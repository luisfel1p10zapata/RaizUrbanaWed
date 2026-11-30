/**
 * Servicio frontend para pasarela de pagos Mercado Pago (Modo Prueba / Sandbox).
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
 * Solicita al backend FastAPI crear una preferencia de pago Checkout Pro en Mercado Pago
 * vinculada al ID real de la venta en PostgreSQL (external_reference).
 *
 * @param {{ ventaId: number, moneda?: string, frontendUrl?: string }} params
 * @returns {Promise<{
 *   preferenceId: string,
 *   initPoint?: string | null,
 *   sandboxInitPoint?: string | null,
 *   checkoutUrl: string,
 *   ventaId: number,
 *   codigoVenta: string,
 *   monto: number,
 *   moneda: string,
 *   sandbox: boolean
 * }>}
 */
export async function crearPreferenciaMercadoPago({
  ventaId,
  moneda = 'COP',
  frontendUrl,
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

const mercadoPagoService = {
  MP_PUBLIC_KEY,
  tieneClavePublicaMP,
  crearPreferenciaMercadoPago,
};

export default mercadoPagoService;
