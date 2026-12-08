/**
 * Reglas de dominio en frontend para el módulo de Ventas.
 * Identifica estados, roles, origen de creación y métodos de pago por nombre normalizado
 * (nunca por ID) y espeja fielmente las reglas del backend FastAPI.
 *
 * Una venta solo existe si ya está pagada:
 * - Tienda física (Efectivo): se registra Completada.
 * - Mercado Pago: se crea en Procesando cuando el pago es aprobado.
 * - Procesando → Completada (entrega) o Cancelada con motivo (devuelve el stock).
 * - Completada → solo un Administrador puede anular una venta en Efectivo del mismo día;
 *   en los demás casos se registra una devolución.
 */

export const ORIGEN_PANEL_ADMIN = "panel_admin";
export const ORIGEN_CARRITO_WEB = "carrito_web";
export const MIN_LONGITUD_MOTIVO_CANCELACION = 5;

const ROLES_EDITORES_VENTAS = new Set(["administrador", "admin", "empleado"]);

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

export const formatearFechaHoraBogota = (fechaHora, fechaFallback = "") => {
  if (!fechaHora) return fechaFallback || "—";
  try {
    const dt = new Date(fechaHora);
    if (Number.isNaN(dt.getTime())) return fechaFallback || String(fechaHora);
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dt);
  } catch {
    return fechaFallback || String(fechaHora);
  }
};

export const esMetodoEfectivo = (nombre = "") =>
  normalizarNombre(nombre) === "efectivo";

export const esMetodoMercadoPago = (nombre = "") => {
  const norm = normalizarNombre(nombre);
  return norm === "mercado pago" || norm.replace(/\s+/g, "") === "mercadopago";
};

/** Desde el panel solo se registran ventas pagadas en tienda física (Efectivo). */
export const esMetodoPermitidoPanel = (nombre = "") => esMetodoEfectivo(nombre);

export const esRolEditorVentas = (usuarioORol) => {
  const rol =
    typeof usuarioORol === "string"
      ? usuarioORol
      : usuarioORol?.rol || usuarioORol?.nombreRol || "";
  return ROLES_EDITORES_VENTAS.has(normalizarNombre(rol));
};

export const esVentaCreadaEnPanelAdmin = (venta) => {
  if (!venta) return false;
  const origen = normalizarNombre(venta.origenCreacion ?? venta.origen_creacion ?? "");
  return origen === ORIGEN_PANEL_ADMIN;
};

export const esVentaDeClienteWeb = (venta) => {
  if (!venta) return false;
  const origen = normalizarNombre(venta.origenCreacion ?? venta.origen_creacion ?? "");
  return origen === ORIGEN_CARRITO_WEB;
};

export const obtenerEtiquetaOrigenVenta = (venta) => {
  if (esVentaDeClienteWeb(venta)) return "Carrito / Checkout web";
  return "Ventas administrativo";
};

export const esAdministrador = (usuarioORol) => {
  const rol =
    typeof usuarioORol === "string"
      ? usuarioORol
      : usuarioORol?.rol || usuarioORol?.nombreRol || "";
  return ["administrador", "admin"].includes(normalizarNombre(rol));
};

export const tienePagoMPIniciadoOAprobado = (venta) => {
  if (!venta) return false;
  return Boolean(
    String(venta.mpPaymentId ?? venta.mp_payment_id ?? "").trim() ||
      String(venta.mpPreferenceId ?? venta.mp_preference_id ?? "").trim()
  );
};

export const fuePagadaPorMercadoPago = (venta, metodoPagoOverride = null) => {
  if (!venta) return false;
  const metodo = metodoPagoOverride ?? venta.metodoPago ?? venta.metodo_pago ?? "";
  if (esMetodoMercadoPago(metodo)) return true;
  if (String(venta.mpPaymentId ?? venta.mp_payment_id ?? "").trim()) return true;
  return normalizarNombre(venta.mpStatus ?? venta.mp_status) === "approved";
};

export const tieneDevolucionesAsociadas = (venta) => {
  if (!venta) return false;
  if (venta.tieneDevoluciones ?? venta.tiene_devoluciones) return true;
  return (venta.items || []).some(
    (it) => Number(it?.cantidadDevuelta ?? it?.cantidad_devuelta ?? 0) > 0
  );
};

/**
 * Devuelve el motivo legible si una venta NO puede editarse, o "" si se puede.
 * Solo se editan notas y fecha de entrega de ventas en Procesando (ya pagadas).
 */
export const obtenerMotivoBloqueoEdicion = (venta, usuarioActual = null) => {
  if (!venta) return "No se encontró la venta seleccionada.";
  if (!usuarioActual) return "Verificando rol y permisos de edición...";
  if (!esRolEditorVentas(usuarioActual)) {
    return "Solo los usuarios con rol Empleado o Administrador pueden editar ventas.";
  }
  const estado = normalizarNombre(venta.estadoVenta ?? venta.estado_venta);
  if (estado !== "procesando") {
    return `Solo se pueden editar las notas y la fecha de entrega de ventas en Procesando (estado actual: ${venta.estadoVenta}).`;
  }
  return "";
};

export const esVentaEditable = (venta, usuarioActual = null) =>
  obtenerMotivoBloqueoEdicion(venta, usuarioActual) === "";

export const esVentaDevolvible = (venta) =>
  normalizarNombre(venta?.estadoVenta ?? venta?.estado_venta) === "completada";

/**
 * Anulación administrativa: un Administrador puede anular una venta Completada
 * en Efectivo el mismo día de su registro (devuelve el stock y queda en el historial).
 */
export const esAnulacionAdministrativaPosible = (venta, usuarioActual = null) => {
  if (!venta || !esAdministrador(usuarioActual)) return false;
  return (
    normalizarNombre(venta.estadoVenta ?? venta.estado_venta) === "completada" &&
    esMetodoEfectivo(venta.metodoPago ?? venta.metodo_pago) &&
    String(venta.fecha || "").slice(0, 10) === obtenerHoyBogotaISO() &&
    !tieneDevolucionesAsociadas(venta)
  );
};

/** Transiciones válidas desde el estado actual (sin contar la anulación administrativa). */
export const obtenerTransicionesValidas = (venta) => {
  if (!venta) return [];
  const estadoActual = normalizarNombre(venta.estadoVenta ?? venta.estado_venta);
  if (estadoActual === "procesando") return ["Completada", "Cancelada"];
  // Ventas antiguas que quedaron en Pendiente: solo se pueden cancelar
  if (estadoActual === "pendiente") return ["Cancelada"];
  return [];
};

/** Acción rápida de la columna Acciones: marcar como entregada una venta en Procesando. */
export const obtenerAccionRapidaEstado = (venta) => {
  if (!venta) return null;
  if (normalizarNombre(venta.estadoVenta ?? venta.estado_venta) !== "procesando") return null;
  return {
    tipo: "completar",
    estadosDestino: ["Completada"],
    estadoPorDefecto: "Completada",
    titulo: "Marcar venta como Completada",
    descripcion: "Confirma la entrega de este pedido ya pagado.",
  };
};

/**
 * Devuelve el motivo si la venta NO puede cancelarse/anularse, o "" si puede abrirse el modal.
 */
export const obtenerMotivoBloqueoCancelacion = (
  venta,
  puedeCancelarPermiso = true,
  usuarioActual = null
) => {
  if (!venta) return "No se encontró la venta.";
  const estadoActual = normalizarNombre(venta.estadoVenta ?? venta.estado_venta);
  if (estadoActual === "cancelada") {
    return `La venta "${venta.codigo}" ya se encuentra en estado Cancelada.`;
  }
  if (!puedeCancelarPermiso) {
    return "No tienes permiso para cancelar ventas (requiere permiso 'Ventas' o 'Acceso Total').";
  }
  if (tieneDevolucionesAsociadas(venta)) {
    return "No se puede cancelar esta venta porque tiene devoluciones asociadas.";
  }
  if (estadoActual === "completada") {
    if (esAnulacionAdministrativaPosible(venta, usuarioActual)) return "";
    if (esAdministrador(usuarioActual) && esMetodoEfectivo(venta.metodoPago)) {
      return "Solo se puede anular una venta en efectivo el mismo día de su registro. Para esta venta registra una devolución.";
    }
    return "Una venta Completada no se puede cancelar. Si el cliente devuelve productos, registra una devolución.";
  }
  if (!obtenerTransicionesValidas(venta).includes("Cancelada")) {
    return `No es posible cancelar una venta en estado ${venta.estadoVenta}.`;
  }
  return "";
};
