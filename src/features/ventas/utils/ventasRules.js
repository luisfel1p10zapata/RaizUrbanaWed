/**
 * Reglas de dominio en frontend para el módulo de Ventas.
 * Identifica estados, roles, origen de creación y métodos de pago por nombre normalizado
 * (nunca por ID) y espeja fielmente las reglas del backend FastAPI.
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

export const esMetodoPermitidoPanel = (nombre = "") =>
  esMetodoEfectivo(nombre) || esMetodoMercadoPago(nombre);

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

const ESTADOS_MP_INICIADOS_O_APROBADOS = new Set([
  "pending",
  "in_process",
  "authorized",
  "approved",
]);

const ESTADOS_MP_EN_PROCESO_O_APROBADO = new Set([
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

export const tienePagoMPEnProcesoOAprobado = (venta) => {
  if (!venta) return false;
  const status = normalizarNombre(venta.mpStatus ?? venta.mp_status);
  return ESTADOS_MP_EN_PROCESO_O_APROBADO.has(status);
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

export const obtenerEstadoPagoDerivado = (estadoVenta = "") => {
  const norm = normalizarNombre(estadoVenta);
  if (norm === "completada" || norm === "procesando") return "Pagado";
  if (norm === "cancelada") return "Cancelado";
  return "Pendiente";
};

/**
 * Devuelve el motivo legible si una venta NO puede editarse desde el panel administrativo,
 * o cadena vacía "" si cumple todas las reglas de edición:
 * - Rol actual Empleado o Administrador/Admin
 * - Estado 'Pendiente'
 * - Creada desde el flujo administrativo interno ('panel_admin', no carrito/checkout web)
 * - Sin pago de Mercado Pago iniciado ni aprobado
 * - Sin devoluciones asociadas
 */
export const obtenerMotivoBloqueoEdicion = (venta, usuarioActual = null) => {
  if (!venta) return "No se encontró la venta seleccionada.";
  if (!usuarioActual) return "Verificando rol y permisos de edición...";
  if (!esRolEditorVentas(usuarioActual)) {
    return "Solo los usuarios con rol Empleado o Administrador pueden editar ventas.";
  }
  const estado = normalizarNombre(venta.estadoVenta ?? venta.estado_venta);
  if (estado !== "pendiente") {
    return `Solo se pueden editar ventas en estado Pendiente (estado actual: ${venta.estadoVenta}).`;
  }
  if (!esVentaCreadaEnPanelAdmin(venta)) {
    return "Las ventas creadas por clientes desde el carrito/checkout público no se pueden editar desde el panel administrativo.";
  }
  if (tienePagoMPIniciadoOAprobado(venta)) {
    return "No se puede editar porque la venta ya tiene un pago de Mercado Pago iniciado o aprobado.";
  }
  if (tieneDevolucionesAsociadas(venta)) {
    return "No se puede editar porque la venta tiene devoluciones asociadas.";
  }
  return "";
};

export const esVentaEditable = (venta, usuarioActual = null) =>
  obtenerMotivoBloqueoEdicion(venta, usuarioActual) === "";

export const esVentaDevolvible = (venta) =>
  normalizarNombre(venta?.estadoVenta ?? venta?.estado_venta) === "completada";

export const puedeCobrarConMercadoPago = (venta) => {
  if (!venta) return false;
  return (
    normalizarNombre(venta.estadoVenta ?? venta.estado_venta) === "pendiente" &&
    venta.estadoPago !== "Pagado" &&
    esMetodoMercadoPago(venta.metodoPago ?? venta.metodo_pago)
  );
};

export const puedeVerificarMercadoPago = (venta) => {
  if (!venta) return false;
  return (
    normalizarNombre(venta.estadoVenta ?? venta.estado_venta) === "pendiente" &&
    (esMetodoMercadoPago(venta.metodoPago ?? venta.metodo_pago) ||
      tienePagoMPIniciadoOAprobado(venta))
  );
};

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
  const mpEnProcesoOAprobado = tienePagoMPEnProcesoOAprobado(venta);

  if (estadoActual === "pendiente") {
    if (efectivo && !pagadaMP) {
      return ["Procesando", "Completada", "Cancelada"];
    }
    if (mpEnProcesoOAprobado) {
      return [];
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

/**
 * Devuelve la acción rápida contextual de avance de estado para la columna Acciones,
 * evitando duplicar el cambio de estado en la píldora y el modal de edición.
 */
export const obtenerAccionRapidaEstado = (venta) => {
  if (!venta) return null;
  const estadoActual = normalizarNombre(venta.estadoVenta ?? venta.estado_venta);
  const transicionesAvance = obtenerTransicionesValidas(venta).filter(
    (est) => normalizarNombre(est) !== "cancelada"
  );

  if (transicionesAvance.length === 0) return null;

  if (estadoActual === "procesando") {
    return {
      tipo: "completar",
      estadosDestino: ["Completada"],
      estadoPorDefecto: "Completada",
      titulo: "Marcar venta como Completada",
      descripcion: "Confirma la entrega de esta venta y registra la fecha de entrega de hoy.",
    };
  }

  if (estadoActual === "pendiente") {
    return {
      tipo: "avanzar",
      estadosDestino: transicionesAvance.includes("Completada")
        ? ["Completada", ...transicionesAvance.filter((e) => e !== "Completada")]
        : transicionesAvance,
      estadoPorDefecto: transicionesAvance.includes("Completada")
        ? "Completada"
        : transicionesAvance[0],
      titulo: "Avanzar / completar venta en Efectivo",
      descripcion: "Registra el cobro recibido (Procesando) o completa directamente el pago y la entrega.",
    };
  }

  return null;
};

/**
 * Devuelve el motivo/guía si la venta NO puede cancelarse directamente, o "" si puede abrirse el modal de cancelación.
 */
export const obtenerMotivoBloqueoCancelacion = (venta, puedeCancelarPermiso = true) => {
  if (!venta) return "No se encontró la venta.";
  const estadoActual = normalizarNombre(venta.estadoVenta ?? venta.estado_venta);
  if (estadoActual === "cancelada") {
    return `La venta "${venta.codigo}" ya se encuentra en estado Cancelada.`;
  }
  if (estadoActual === "completada") {
    return "No se puede cancelar una venta en estado Completada. Si el cliente devuelve productos, registra una devolución.";
  }
  if (tieneDevolucionesAsociadas(venta)) {
    return "No se puede cancelar esta venta porque tiene devoluciones asociadas.";
  }
  if (estadoActual === "procesando" && fuePagadaPorMercadoPago(venta)) {
    return "Esta venta ya fue pagada mediante Mercado Pago y no puede cancelarse directamente. Gestiona el reembolso desde el panel de Mercado Pago.";
  }
  if (estadoActual === "pendiente" && tienePagoMPEnProcesoOAprobado(venta)) {
    return "Esta venta tiene un pago en proceso o aprobado en Mercado Pago. Verifica primero el estado en Mercado Pago o gestiona un reembolso antes de cancelar.";
  }
  if (!puedeCancelarPermiso) {
    return "No tienes permiso para cancelar ventas (requiere permiso 'Ventas' o 'Acceso Total').";
  }
  const transiciones = obtenerTransicionesValidas(venta);
  if (!transiciones.includes("Cancelada")) {
    return `No es posible cancelar una venta en estado ${venta.estadoVenta} con el método de pago ${venta.metodoPago}.`;
  }
  return "";
};
