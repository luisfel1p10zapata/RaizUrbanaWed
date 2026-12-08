import { useMemo, useState } from "react";
import { Globe, Mail, MapPin, Phone, Store } from "lucide-react";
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

const CAMPOS = ["nombres", "apellidos", "tipo_doc", "documento", "correo_contacto", "telefono", "genero", "direccion"];

/**
 * Modal de registro / edición de clientes.
 * Mismo diseño que "Registrar Usuario", adaptado a tb_cliente: el cliente que
 * registra el administrador es de tienda física y no tiene cuenta web, por eso
 * documento, teléfono, correo y dirección son opcionales.
 */
export default function ModalFormularioCliente({
  modo = "crear",
  cliente = null,
  auxiliares,
  onClose,
  onGuardar,
}) {
  const esEdicion = modo === "editar";
  const tiposDoc = auxiliares?.tipos_documento || [];
  const generos = auxiliares?.generos || [];
  const conCuenta = esEdicion && Boolean(cliente?.tiene_cuenta);

  const [form, setForm] = useState(() => ({
    nombres: cliente?.nombres || "",
    apellidos: cliente?.apellidos || "",
    tipo_doc: cliente?.tipo_doc || "",
    documento: cliente?.documento || "",
    correo_contacto: cliente?.correo_contacto || "",
    telefono: cliente?.telefono || "",
    genero: cliente?.genero || "",
    direccion: cliente?.direccion || "",
  }));
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const docConfig = form.tipo_doc ? getDocumentoConfig(form.tipo_doc) : null;

  const errors = useMemo(() => {
    const res = {};
    const reglas = {
      nombres: () => validarNombre(form.nombres, "El nombre"),
      apellidos: () => validarNombre(form.apellidos, "El apellido", { requerido: false }),
      tipo_doc: () =>
        form.documento.trim() && !form.tipo_doc ? "Selecciona el tipo de documento." : null,
      documento: () => {
        if (form.tipo_doc && !form.documento.trim()) return "Ingresa el número de documento o elige 'Sin documento'.";
        if (!form.documento.trim()) return null;
        return form.tipo_doc ? validarNumeroDocumento(form.tipo_doc, form.documento) : null;
      },
      correo_contacto: () => (conCuenta ? null : validarCorreo(form.correo_contacto, { requerido: false })),
      telefono: () => validarTelefono(form.telefono, { requerido: false }),
      genero: () => null,
      direccion: () => validarDireccion(form.direccion),
    };
    CAMPOS.forEach((c) => {
      const err = reglas[c]();
      if (err) res[c] = err;
    });
    return res;
  }, [form, conCuenta]);

  const isFormValid = Object.keys(errors).length === 0;
  const errorDe = (campo) => (touched[campo] ? errors[campo] : null);

  const handleChange = (campo, valor) => {
    setForm((prev) => {
      if (campo === "tipo_doc") {
        return {
          ...prev,
          tipo_doc: valor,
          documento: valor ? formatearEntradaDocumento(valor, prev.documento) : "",
        };
      }
      if (campo === "documento") {
        return {
          ...prev,
          documento: prev.tipo_doc ? formatearEntradaDocumento(prev.tipo_doc, valor) : valor,
        };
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
        tipo_doc: form.documento.trim() ? form.tipo_doc : null,
        documento: form.documento.trim() || null,
        telefono: form.telefono.trim() || null,
        correo_contacto: form.correo_contacto.trim().toLowerCase() || null,
        direccion: form.direccion.trim() || null,
        genero: form.genero || null,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      eyebrow={esEdicion ? `CLIENTE #${cliente?.id_cliente ?? ""} · ACTUALIZAR` : "NUEVO CLIENTE · TIENDA FÍSICA"}
      title={esEdicion ? "Editar Cliente" : "Registrar Cliente"}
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
              : esEdicion ? "Guardar cambios" : "Registrar cliente"}
          </button>
        </>
      }
    >
      {!esEdicion && (
        <BannerInfo icon={<Store size={18} style={{ color: "var(--warn-amber)", marginTop: 2, flexShrink: 0 }} />}>
          <strong>Cliente de tienda física:</strong> queda registrado <strong>sin cuenta web</strong>.
          Si más adelante se registra en la tienda online con el mismo documento y correo,
          su cuenta se vinculará automáticamente a esta ficha.
        </BannerInfo>
      )}

      {conCuenta && (
        <BannerInfo icon={<Globe size={18} style={{ color: "var(--positive, #2E9E5B)", marginTop: 2, flexShrink: 0 }} />}>
          <strong>Cliente con cuenta online:</strong> el correo está vinculado a su cuenta de la tienda
          y se sincroniza automáticamente, por eso no se puede editar aquí.
        </BannerInfo>
      )}

      <div className="ru-form-grid">
        <Field label="NOMBRES" required error={errorDe("nombres")}>
          <TextInput
            placeholder="Ej: Juliana"
            maxLength={50}
            value={form.nombres}
            error={errorDe("nombres")}
            onChange={(e) => handleChange("nombres", e.target.value)}
            onBlur={() => handleBlur("nombres")}
          />
        </Field>

        <Field label="APELLIDOS" error={errorDe("apellidos")}>
          <TextInput
            placeholder="Ej: Mejía Pérez"
            maxLength={50}
            value={form.apellidos}
            error={errorDe("apellidos")}
            onChange={(e) => handleChange("apellidos", e.target.value)}
            onBlur={() => handleBlur("apellidos")}
          />
        </Field>

        <Field label="TIPO DE DOCUMENTO" error={errorDe("tipo_doc")}>
          <select
            className={`ru-form-input ru-select ${errorDe("tipo_doc") ? "is-invalid" : ""}`}
            style={{ cursor: "pointer" }}
            value={form.tipo_doc}
            onChange={(e) => handleChange("tipo_doc", e.target.value)}
            onBlur={() => handleBlur("tipo_doc")}
          >
            <option value="">Sin documento</option>
            {tiposDoc.map((td) => (
              <option key={td.id_tipodoc || td.sigla} value={td.sigla}>
                {td.nombre} ({td.sigla})
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="NÚMERO DE DOCUMENTO"
          error={errorDe("documento")}
          hint={docConfig?.hint || "Opcional para clientes de mostrador"}
        >
          <TextInput
            placeholder={docConfig?.placeholder || "Selecciona primero el tipo"}
            maxLength={docConfig?.maxLength || 20}
            inputMode={docConfig?.inputMode}
            disabled={!form.tipo_doc}
            value={form.documento}
            error={errorDe("documento")}
            onChange={(e) => handleChange("documento", e.target.value)}
            onBlur={() => handleBlur("documento")}
          />
        </Field>

        <Field label="CORREO DE CONTACTO" full error={errorDe("correo_contacto")} hint={conCuenta ? undefined : "Opcional"}>
          <TextInput
            icon={<Mail size={15} />}
            type="email"
            maxLength={100}
            placeholder="cliente@correo.com"
            disabled={conCuenta}
            value={form.correo_contacto}
            error={errorDe("correo_contacto")}
            onChange={(e) => handleChange("correo_contacto", e.target.value)}
            onBlur={() => handleBlur("correo_contacto")}
          />
        </Field>

        <Field label="TELÉFONO" error={errorDe("telefono")} hint="Opcional">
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

        <Field label="GÉNERO" error={errorDe("genero")}>
          <select
            className="ru-form-input ru-select"
            style={{ cursor: "pointer" }}
            value={form.genero}
            onChange={(e) => handleChange("genero", e.target.value)}
            onBlur={() => handleBlur("genero")}
          >
            <option value="">Sin especificar</option>
            {generos.map((g) => (
              <option key={g} value={g}>{g}</option>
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
      </div>
    </ModalShell>
  );
}
