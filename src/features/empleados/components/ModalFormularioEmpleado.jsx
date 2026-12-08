import { useMemo, useState } from "react";
import { Lock, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import {
  formatearEntradaDocumento,
  getDocumentoConfig,
  validarNumeroDocumento,
} from "../../usuarios/utils/documentoValidation";
import {
  BannerInfo,
  Field,
  ModalShell,
  TextInput,
} from "../../usuarios/components/FormularioPersonaUI";
import {
  validarCorreo,
  validarDireccion,
  validarNombre,
  validarTelefono,
} from "../../usuarios/utils/personaValidation";

const CAMPOS = ["nombres", "apellidos", "tipo_doc", "documento", "correo", "telefono", "cargo", "direccion", "rol"];

/**
 * Modal de registro / edición de empleados.
 * Mismo diseño y validaciones que "Registrar Usuario", adaptado a tb_empleado:
 * cargo del negocio, rol de acceso (Administrador o Empleado) y dirección opcional.
 */
export default function ModalFormularioEmpleado({
  modo = "crear",
  empleado = null,
  auxiliares,
  onClose,
  onGuardar,
}) {
  const esEdicion = modo === "editar";
  const tiposDoc = auxiliares?.tipos_documento || [];
  const cargos = auxiliares?.cargos || [];
  const roles = auxiliares?.roles || [];
  const bloqueaCambioRol = esEdicion && Boolean(empleado?.es_ultimo_administrador);

  const [form, setForm] = useState(() => ({
    nombres: empleado?.nombres || "",
    apellidos: empleado?.apellidos || "",
    tipo_doc: empleado?.tipo_doc || tiposDoc[0]?.sigla || "CC",
    documento: empleado?.documento || "",
    correo: empleado?.correo || "",
    telefono: empleado?.telefono || "",
    cargo: empleado?.cargo || (cargos.includes("Vendedor") ? "Vendedor" : cargos[0] || ""),
    direccion: empleado?.direccion || "",
    rol: empleado?.rol || (roles.some((r) => r.nombre === "Empleado") ? "Empleado" : roles[0]?.nombre || ""),
  }));
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const docConfig = getDocumentoConfig(form.tipo_doc);

  const validarCampo = (campo, f) => {
    switch (campo) {
      case "nombres":
        return validarNombre(f.nombres, "El nombre");
      case "apellidos":
        return validarNombre(f.apellidos, "El apellido");
      case "tipo_doc":
        return f.tipo_doc ? null : "Selecciona un tipo de documento.";
      case "documento":
        return validarNumeroDocumento(f.tipo_doc, f.documento);
      case "correo":
        return validarCorreo(f.correo);
      case "telefono":
        return validarTelefono(f.telefono);
      case "cargo":
        return cargos.includes(f.cargo) ? null : "Selecciona un cargo válido.";
      case "direccion":
        return validarDireccion(f.direccion);
      case "rol":
        return ["Administrador", "Empleado"].includes(f.rol) ? null : "Selecciona un rol activo.";
      default:
        return null;
    }
  };

  const errors = useMemo(() => {
    const res = {};
    CAMPOS.forEach((c) => {
      const err = validarCampo(c, form);
      if (err) res[c] = err;
    });
    return res;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, cargos]);

  const isFormValid = Object.keys(errors).length === 0;
  const errorDe = (campo) => (touched[campo] ? errors[campo] : null);

  const handleChange = (campo, valor) => {
    setForm((prev) => {
      if (campo === "tipo_doc") {
        return { ...prev, tipo_doc: valor, documento: formatearEntradaDocumento(valor, prev.documento) };
      }
      if (campo === "documento") {
        return { ...prev, documento: formatearEntradaDocumento(prev.tipo_doc, valor) };
      }
      return { ...prev, [campo]: valor };
    });
    setTouched((prev) => ({ ...prev, [campo]: true }));
  };

  const handleBlur = (campo) => setTouched((prev) => ({ ...prev, [campo]: true }));

  const handleSubmit = async () => {
    setTouched(CAMPOS.reduce((acc, c) => ({ ...acc, [c]: true }), {}));
    if (!isFormValid || submitting) return;
    setSubmitting(true);
    try {
      await onGuardar({
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
        tipo_doc: form.tipo_doc,
        documento: form.documento.trim(),
        telefono: form.telefono.trim(),
        direccion: form.direccion.trim() || null,
        cargo: form.cargo,
        correo: form.correo.trim().toLowerCase(),
        rol: form.rol,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      eyebrow={esEdicion ? `EMPLEADO #${empleado?.id_empleado ?? ""} · ACTUALIZAR` : "NUEVO EMPLEADO"}
      title={esEdicion ? "Editar Empleado" : "Registrar Empleado"}
      onClose={submitting ? undefined : onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!isFormValid || submitting}
            onClick={handleSubmit}
          >
            {submitting
              ? esEdicion ? "Guardando..." : "Registrando..."
              : esEdicion ? "Guardar cambios" : "Registrar empleado"}
          </button>
        </>
      }
    >
      {!esEdicion && (
        <BannerInfo icon={<Lock size={18} style={{ color: "var(--warn-amber)", marginTop: 2, flexShrink: 0 }} />}>
          <strong>Política de seguridad:</strong> El administrador no define contraseñas.
          Al guardar, la cuenta del empleado quedará en estado <strong>Pendiente</strong> y se enviará
          a su correo un enlace único de activación con validez de 48 horas para que configure su propia contraseña.
        </BannerInfo>
      )}

      <div className="ru-form-grid">
        <Field label="NOMBRES" required error={errorDe("nombres")}>
          <TextInput
            placeholder="Ej: Carlos Andrés"
            maxLength={50}
            value={form.nombres}
            error={errorDe("nombres")}
            onChange={(e) => handleChange("nombres", e.target.value)}
            onBlur={() => handleBlur("nombres")}
          />
        </Field>

        <Field label="APELLIDOS" required error={errorDe("apellidos")}>
          <TextInput
            placeholder="Ej: Mendoza Gómez"
            maxLength={50}
            value={form.apellidos}
            error={errorDe("apellidos")}
            onChange={(e) => handleChange("apellidos", e.target.value)}
            onBlur={() => handleBlur("apellidos")}
          />
        </Field>

        <Field label="TIPO DE DOCUMENTO" required error={errorDe("tipo_doc")}>
          <select
            className={`ru-form-input ru-select ${errorDe("tipo_doc") ? "is-invalid" : ""}`}
            style={{ cursor: "pointer" }}
            value={form.tipo_doc}
            onChange={(e) => handleChange("tipo_doc", e.target.value)}
            onBlur={() => handleBlur("tipo_doc")}
          >
            {tiposDoc.map((td) => (
              <option key={td.id_tipodoc || td.sigla} value={td.sigla}>
                {td.nombre} ({td.sigla})
              </option>
            ))}
          </select>
        </Field>

        <Field label="NÚMERO DE DOCUMENTO" required error={errorDe("documento")} hint={docConfig?.hint}>
          <TextInput
            placeholder={docConfig?.placeholder || "Número de documento"}
            maxLength={docConfig?.maxLength || 20}
            inputMode={docConfig?.inputMode}
            value={form.documento}
            error={errorDe("documento")}
            onChange={(e) => handleChange("documento", e.target.value)}
            onBlur={() => handleBlur("documento")}
          />
        </Field>

        <Field label="CORREO ELECTRÓNICO" required full error={errorDe("correo")}>
          <TextInput
            icon={<Mail size={15} />}
            type="email"
            maxLength={100}
            placeholder="empleado@raizurbana.com"
            value={form.correo}
            error={errorDe("correo")}
            onChange={(e) => handleChange("correo", e.target.value)}
            onBlur={() => handleBlur("correo")}
          />
        </Field>

        <Field label="TELÉFONO" required error={errorDe("telefono")}>
          <TextInput
            icon={<Phone size={15} />}
            maxLength={15}
            placeholder="Ej: 3001234567"
            value={form.telefono}
            error={errorDe("telefono")}
            onChange={(e) => handleChange("telefono", e.target.value)}
            onBlur={() => handleBlur("telefono")}
          />
        </Field>

        <Field label="CARGO" required error={errorDe("cargo")}>
          <select
            className={`ru-form-input ru-select ${errorDe("cargo") ? "is-invalid" : ""}`}
            style={{ cursor: "pointer" }}
            value={form.cargo}
            onChange={(e) => handleChange("cargo", e.target.value)}
            onBlur={() => handleBlur("cargo")}
          >
            {cargos.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </Field>

        <Field label="DIRECCIÓN" full error={errorDe("direccion")} hint="Opcional">
          <TextInput
            icon={<MapPin size={15} />}
            maxLength={100}
            placeholder="Calle 80 # 45-12, Medellín"
            value={form.direccion}
            error={errorDe("direccion")}
            onChange={(e) => handleChange("direccion", e.target.value)}
            onBlur={() => handleBlur("direccion")}
          />
        </Field>

        <Field
          label="ROL EN EL SISTEMA"
          required
          full
          error={errorDe("rol")}
          hint={bloqueaCambioRol ? "Es el último administrador activo; no se puede cambiar su rol." : undefined}
        >
          <select
            className={`ru-form-input ru-select ${errorDe("rol") ? "is-invalid" : ""}`}
            style={{ cursor: bloqueaCambioRol ? "not-allowed" : "pointer" }}
            value={form.rol}
            disabled={bloqueaCambioRol}
            onChange={(e) => handleChange("rol", e.target.value)}
            onBlur={() => handleBlur("rol")}
          >
            {roles.map((r) => (
              <option key={r.id_rol || r.nombre} value={r.nombre}>{r.nombre}</option>
            ))}
          </select>
        </Field>
      </div>

      {esEdicion && (
        <p className="ru-field-hint" style={{ marginTop: 12, display: "flex", gap: 6, alignItems: "center" }}>
          <ShieldCheck size={13} /> El cargo describe el puesto en el negocio; el rol define los permisos de acceso al sistema.
        </p>
      )}
    </ModalShell>
  );
}
