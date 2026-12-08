/**
 * Piezas visuales compartidas por los formularios y fichas de personas
 * (Empleados y Clientes). Replican el diseño del modal de Usuarios
 * y usan los estilos de Usuarios.css y ModalsUsuarios.css.
 */
import { AlertCircle, X } from "lucide-react";

const AVATAR_COLORS = [
  "#2E9E5B", "#D6558A", "#4A76A8", "#E0973F", "#4A76D8",
  "#3E9BC9", "#D1495B", "#5B6FD8", "#8A6FD6", "#3EB08A",
];

const iniciales = (nombre = "", respaldo = "?") =>
  String(nombre)
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || respaldo;

export function Avatar({ nombre, id, size }) {
  const color = AVATAR_COLORS[Math.abs((id || 1) - 1) % AVATAR_COLORS.length];
  const style = size
    ? {
        background: color,
        width: size,
        height: size,
        fontSize: size * 0.33,
        borderRadius: size * 0.4,
      }
    : { background: color };

  return (
    <span className="ru-u-avatar" style={style}>
      {iniciales(nombre)}
    </span>
  );
}

export function EstadoPill({ estado, texto }) {
  const norm = String(estado || "").toLowerCase();
  const cls = norm === "activo" ? "active" : norm === "pendiente" ? "pending" : "inactive";
  return (
    <span className={`ru-status ${cls}`}>
      <span className="dot" /> {texto || estado || "—"}
    </span>
  );
}

export function ModalShell({ eyebrow, title, onClose, children, footer, maxWidth = 620 }) {
  return (
    <div className="ru-modal-overlay" onClick={onClose}>
      <div className="ru-modal" style={{ maxWidth }} onClick={(e) => e.stopPropagation()}>
        <div className="ru-modal-header">
          <div className="ru-modal-eyebrow">{eyebrow}</div>
          <h2 className="ru-modal-title">{title}</h2>
          <button type="button" className="ru-modal-close" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="ru-modal-body">{children}</div>
        {footer && <div className="ru-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, required, full, children, error, hint }) {
  return (
    <div className={`ru-form-field${full ? " full" : ""}`}>
      <label className="ru-form-label">
        {label}
        {required && <span className="req"> *</span>}
      </label>
      {children}
      {error && (
        <span className="ru-field-error">
          <AlertCircle size={13} /> {error}
        </span>
      )}
      {!error && hint && <span className="ru-field-hint">{hint}</span>}
    </div>
  );
}

export function TextInput({ icon, error, ...props }) {
  return (
    <div className="ru-form-input-wrap">
      {icon && (
        <span className="leading" style={{ position: "absolute", left: 14, color: "var(--muted-text)" }}>
          {icon}
        </span>
      )}
      <input
        className={`ru-form-input${icon ? " with-icon" : ""}${error ? " is-invalid" : ""}`}
        {...props}
      />
    </div>
  );
}

/** Banner informativo con el mismo estilo del aviso de seguridad de Usuarios. */
export function BannerInfo({ icon, children }) {
  return (
    <div
      style={{
        background: "rgba(154, 140, 152, 0.12)",
        border: "1px solid var(--accent)",
        borderRadius: "10px",
        padding: "12px 14px",
        marginBottom: "18px",
        fontSize: "12.5px",
        color: "var(--primary)",
        display: "flex",
        gap: "10px",
        alignItems: "flex-start",
      }}
    >
      {icon}
      <div>{children}</div>
    </div>
  );
}

export function InfoItem({ icon, label, children }) {
  return (
    <div className="ru-info-item">
      {icon}
      <div>
        <div className="ru-info-label">{label}</div>
        <div className="ru-info-value">{children}</div>
      </div>
    </div>
  );
}
