/**
 * Reglas de dominio en frontend para el módulo de Ventas.
 * Identifica estados y métodos de pago por nombre normalizado (nunca por ID).
 */

export const normalizarNombre = (valor = "") =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

export const obtenerHoyBogotaISO = () => {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    const ahora = new Date();
    const utcMs = ahora.getTime() + ahora.getTimezoneOffset() * 60000;
    const bogota = new Date(utcMs - 5 * 60 * 60000);
    const y = bogota.getFullYear();
    const m = String(bogota.getMonth() + 1).padStart(2, "0");
    const d = String(bogota.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
};

export const esMetodoEfectivo = (nombre = "") =>
  normalizarNombre(nombre) === "efectivo";

export const esMetodoMercadoPago = (nombre = "") => {
  const norm = normalizarNombre(nombre);
  return norm === "mercado pago" || norm.replace(/\s+/g, "") === "mercadopago";
};

export const esMetodoPermitidoPanel = (nombre = "") =>
  esMetodoEfectivo(nombre) || esMetodoMercadoPago(nombre);

const ESTADOS_MP_INICIADOS_O_APROBADOS = new Set([
  "pending",
  "in_process",
  "authorized",
  "approved",
]);

export const tienePagoMPIniciadoOAprobado = (venta) => {
  if (!venta) return false;
  if (String(venta.mpPreferenceId ?? venta.mp_preference_id ?? "").trim()) {
    return true;
  }
  if (String(venta.mpPaymentId ?? venta.mp_payment_id ?? "").trim()) {
    return true;
  }
  const status = normalizarNombre(venta.mpStatus ?? venta.mp_status);
  return ESTADOS_MP_INICIADOS_O_APROBADOS.has(status);
};

export const fuePagadaPorMercadoPago = (venta, metodoPagoOverride = null) => {
  if (!venta) return false;
  const metodo = metodoPagoOverride ?? venta.metodoPago ?? venta.metodo_pago ?? "";
  if (esMetodoMercadoPago(metodo)) return true;
  if (String(venta.mpPaymentId ?? venta.mp_payment_id ?? "").trim()) return true;
  return normalizarNombre(venta.mpStatus ?? venta.mp_status) === "approved";
};

export const obtenerEstadoPagoDerivado = (estadoVenta = "") => {
  const norm = normalizarNombre(estadoVenta);
  if (norm === "completada" || norm === "procesando") return "Pagado";
  if (norm === "cancelada") return "Cancelado";
  return "Pendiente";
};

export const esVentaEditable = (venta) =>
  normalizarNombre(venta?.estadoVenta ?? venta?.estado_venta) === "pendiente";

export const esVentaDevolvible = (venta) =>
  normalizarNombre(venta?.estadoVenta ?? venta?.estado_venta) === "completada";

/**
 * Devuelve las transiciones válidas desde el estado actual de la venta,
 * según su estado y método de pago (por nombre normalizado).
 */
export const obtenerTransicionesValidas = (venta, metodoPagoOverride = null) => {
  if (!venta) return [];
  const estadoActual = normalizarNombre(venta.estadoVenta ?? venta.estado_venta);
  const metodo = metodoPagoOverride ?? venta.metodoPago ?? venta.metodo_pago ?? "";
  const efectivo = esMetodoEfectivo(metodo);
  const pagadaMP = fuePagadaPorMercadoPago(venta, metodo);

  if (estadoActual === "pendiente") {
    if (efectivo && !pagadaMP) {
      return ["Procesando", "Completada", "Cancelada"];
    }
    return ["Cancelada"];
  }

  if (estadoActual === "procesando") {
    if (efectivo && !pagadaMP) {
      return ["Completada", "Cancelada"];
    }
    return ["Completada"];
  }

  return [];
};
