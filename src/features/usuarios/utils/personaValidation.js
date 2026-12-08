/**
 * Validaciones compartidas por los formularios de Empleados y Clientes
 * (mismas reglas que el registro de Usuarios).
 */
const SOLO_LETRAS = /^[a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s]+$/;

export function validarNombre(valor, etiqueta, { requerido = true } = {}) {
  const val = String(valor || "").trim();
  if (!val) return requerido ? `${etiqueta} es obligatorio.` : null;
  if (val.length < 2) return "Mínimo 2 caracteres.";
  if (val.length > 50) return "Máximo 50 caracteres.";
  if (!SOLO_LETRAS.test(val)) return "Solo se permiten letras y espacios.";
  return null;
}

export function validarCorreo(valor, { requerido = true } = {}) {
  const val = String(valor || "").trim();
  if (!val) return requerido ? "El correo electrónico es obligatorio." : null;
  if (val.length > 100) return "Máximo 100 caracteres.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return "Ingresa un correo válido (ej: usuario@empresa.com).";
  return null;
}

export function validarTelefono(valor, { requerido = true } = {}) {
  const val = String(valor || "").trim();
  if (!val) return requerido ? "El teléfono es obligatorio." : null;
  if (val.length > 15) return "Máximo 15 caracteres.";
  if (!/^\+?[\d\s-]{7,15}$/.test(val)) return "Teléfono inválido (entre 7 y 15 caracteres).";
  return null;
}

export function validarDireccion(valor, { requerido = false } = {}) {
  const val = String(valor || "").trim();
  if (!val) return requerido ? "La dirección es obligatoria." : null;
  if (val.length < 3) return "Mínimo 3 caracteres.";
  if (val.length > 100) return "Máximo 100 caracteres.";
  return null;
}
