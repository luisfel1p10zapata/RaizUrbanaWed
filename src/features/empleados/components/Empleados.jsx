import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  Calendar,
  Eye,
  IdCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Send,
  ShieldCheck,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import FiltrarBuscarGlobal from "../../../components/ui/FiltrarBuscarGlobal";
import TableGlobal from "../../../components/ui/TableGlobal";
import AppAlert from "../../../components/ui/AppAlert";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import {
  formatearEntradaDocumento,
  getDocumentoConfig,
  validarNumeroDocumento,
} from "../../usuarios/utils/documentoValidation";
import {
  actualizarEmpleado,
  cambiarEstadoEmpleado,
  crearEmpleado,
  obtenerAuxiliaresEmpleados,
  obtenerEmpleados,
  reenviarActivacionEmpleado,
} from "../services/empleadosService";
import "../../usuarios/styles/Usuarios.css";
import "../../usuarios/styles/ModalsUsuarios.css";

const CARGOS_DEFAULT = ["Administrador", "Vendedor", "Producción", "Bodega"];
const ROLES_DEFAULT = [
  { id_rol: 2, nombre: "Empleado" },
  { id_rol: 1, nombre: "Administrador" },
];
const TIPOS_DOC_DEFAULT = [
  { id_tipodoc: 1, sigla: "CC", nombre: "Cédula de Ciudadanía" },
  { id_tipodoc: 2, sigla: "CE", nombre: "Cédula de Extranjería" },
  { id_tipodoc: 3, sigla: "TI", nombre: "Tarjeta de Identidad" },
];
const AVATAR_COLORS = [
  "#2E9E5B", "#D6558A", "#4A76A8", "#E0973F", "#4A76D8",
  "#3E9BC9", "#D1495B", "#5B6FD8", "#8A6FD6", "#3EB08A",
];

const FORM_INICIAL = {
  nombres: "",
  apellidos: "",
  tipo_doc: "CC",
  documento: "",
  telefono: "",
  direccion: "",
  cargo: "Vendedor",
  correo: "",
  rol: "Empleado",
};

const iniciales = (nombre = "") =>
  nombre
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "E";

function EstadoPill({ estado }) {
  const norm = String(estado || "").toLowerCase();
  const cls = norm === "activo" ? "active" : norm === "pendiente" ? "pending" : "inactive";
  return (
    <span className={`ru-status ${cls}`}>
      <span className="dot" /> {estado || "—"}
    </span>
  );
}

function ModalShell({ eyebrow, title, onClose, children, footer, maxWidth = 640 }) {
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

function validarEmpleado(form) {
  const errores = {};
  if (!form.nombres.trim()) errores.nombres = "Los nombres son obligatorios.";
  if (!form.apellidos.trim()) errores.apellidos = "Los apellidos son obligatorios.";
  if (!form.tipo_doc) errores.tipo_doc = "Selecciona un tipo de documento.";
  if (!form.documento.trim()) {
    errores.documento = "El número de documento es obligatorio.";
  } else {
    const errDoc = validarNumeroDocumento(form.tipo_doc, form.documento);
    if (errDoc) errores.documento = errDoc;
  }
  const tel = form.telefono.trim();
  if (!tel) {
    errores.telefono = "El teléfono es obligatorio.";
  } else if (tel.length < 7 || tel.length > 15) {
    errores.telefono = "El teléfono debe tener entre 7 y 15 caracteres.";
  }
  const correo = form.correo.trim();
  if (!correo) {
    errores.correo = "El correo electrónico es obligatorio.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    errores.correo = "Ingresa un correo electrónico válido.";
  }
  if (!CARGOS_DEFAULT.includes(form.cargo)) {
    errores.cargo = "Selecciona un cargo válido.";
  }
  if (!["Administrador", "Empleado"].includes(form.rol)) {
    errores.rol = "Selecciona un rol válido.";
  }
  return errores;
}

export default function Empleados() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [search, setSearch] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("Todos");
  const [loading, setLoading] = useState(true);

  const [auxiliares, setAuxiliares] = useState({
    tipos_documento: TIPOS_DOC_DEFAULT,
    roles: ROLES_DEFAULT,
    cargos: CARGOS_DEFAULT,
  });

  const [alerta, setAlerta] = useState({ type: "", message: "" });
  const [modalForm, setModalForm] = useState({ abierto: false, modo: "crear", empleado: null });
  const [form, setForm] = useState(FORM_INICIAL);
  const [tocados, setTocados] = useState({});
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [detalle, setDetalle] = useState(null);
  const [confirmEstado, setConfirmEstado] = useState(null);
  const [procesandoEstado, setProcesandoEstado] = useState(false);

  const cargarEmpleados = useCallback(async () => {
    setLoading(true);
    try {
      const data = await obtenerEmpleados({
        search,
        estado: estadoFiltro,
        page,
        pageSize,
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number(data?.total || 0));
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No fue posible cargar los empleados." });
    } finally {
      setLoading(false);
    }
  }, [search, estadoFiltro, page]);

  useEffect(() => {
    obtenerAuxiliaresEmpleados()
      .then((res) => {
        if (res) {
          setAuxiliares({
            tipos_documento: res.tipos_documento?.length ? res.tipos_documento : TIPOS_DOC_DEFAULT,
            roles: res.roles?.length ? res.roles : ROLES_DEFAULT,
            cargos: res.cargos?.length ? res.cargos : CARGOS_DEFAULT,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      cargarEmpleados();
    }, 180);
    return () => clearTimeout(timer);
  }, [cargarEmpleados]);

  const abrirCrear = () => {
    setForm(FORM_INICIAL);
    setTocados({});
    setIntentoGuardar(false);
    setModalForm({ abierto: true, modo: "crear", empleado: null });
  };

  const abrirEditar = (emp) => {
    setForm({
      nombres: emp.nombres || "",
      apellidos: emp.apellidos || "",
      tipo_doc: emp.tipo_doc || "CC",
      documento: emp.documento || "",
      telefono: emp.telefono || "",
      direccion: emp.direccion || "",
      cargo: emp.cargo || "Vendedor",
      correo: emp.correo || "",
      rol: emp.rol || "Empleado",
    });
    setTocados({});
    setIntentoGuardar(false);
    setModalForm({ abierto: true, modo: "editar", empleado: emp });
  };

  const cerrarForm = () => {
    if (guardando) return;
    setModalForm({ abierto: false, modo: "crear", empleado: null });
  };

  const errores = useMemo(() => validarEmpleado(form), [form]);
  const errorDe = (campo) => (tocados[campo] || intentoGuardar ? errores[campo] : "");

  const cambiarCampo = (campo, valor) => {
    setForm((prev) => {
      if (campo === "tipo_doc") {
        return { ...prev, tipo_doc: valor, documento: formatearEntradaDocumento(valor, prev.documento) };
      }
      if (campo === "documento") {
        return { ...prev, documento: formatearEntradaDocumento(prev.tipo_doc, valor) };
      }
      return { ...prev, [campo]: valor };
    });
    setTocados((prev) => ({ ...prev, [campo]: true }));
  };

  const handleGuardar = async (e) => {
    e.preventDefault();
    if (guardando) return;
    setIntentoGuardar(true);
    if (Object.keys(errores).length > 0) return;

    setGuardando(true);
    try {
      const payload = {
        nombres: form.nombres.trim(),
        apellidos: form.apellidos.trim(),
        tipo_doc: form.tipo_doc,
        documento: form.documento.trim(),
        telefono: form.telefono.trim(),
        direccion: form.direccion.trim() || null,
        cargo: form.cargo,
        correo: form.correo.trim().toLowerCase(),
        rol: form.rol,
      };

      if (modalForm.modo === "crear") {
        const creado = await crearEmpleado(payload);
        setAlerta({
          type: "success",
          message: creado?.correo_activacion_enviado
            ? "Empleado registrado y correo de activación enviado correctamente."
            : "Empleado registrado con cuenta pendiente de activación.",
        });
      } else {
        await actualizarEmpleado(modalForm.empleado.id_empleado, payload);
        setAlerta({ type: "success", message: "Datos del empleado actualizados correctamente." });
      }
      setModalForm({ abierto: false, modo: "crear", empleado: null });
      cargarEmpleados();
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No fue posible guardar el empleado." });
    } finally {
      setGuardando(false);
    }
  };

  const handleConfirmarEstado = async () => {
    if (!confirmEstado || procesandoEstado) return;
    setProcesandoEstado(true);
    try {
      const nuevoEstado = confirmEstado.estado === "Activo" ? "Inactivo" : "Activo";
      await cambiarEstadoEmpleado(confirmEstado.id_empleado, nuevoEstado);
      setAlerta({
        type: "success",
        message:
          nuevoEstado === "Inactivo"
            ? "Empleado desactivado, cuenta inhabilitada y sesiones cerradas."
            : "Empleado reactivado correctamente.",
      });
      setConfirmEstado(null);
      cargarEmpleados();
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No se pudo cambiar el estado del empleado." });
    } finally {
      setProcesandoEstado(false);
    }
  };

  const handleReenviarActivacion = async (emp) => {
    try {
      const res = await reenviarActivacionEmpleado(emp.id_empleado);
      setAlerta({
        type: "success",
        message: res?.correo_activacion_enviado
          ? `Correo de activación reenviado a ${emp.correo}.`
          : `Nuevo enlace de activación generado para ${emp.correo}.`,
      });
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No fue posible reenviar la activación." });
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const inicio = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const fin = Math.min(total, page * pageSize);

  const docConfig = getDocumentoConfig(form.tipo_doc);
  const bloqueaCambioRol =
    modalForm.modo === "editar" && Boolean(modalForm.empleado?.es_ultimo_administrador);

  const columns = [
    {
      header: "Empleado",
      render: (emp) => (
        <div className="ru-u-cell">
          <span
            className="ru-u-avatar"
            style={{ background: AVATAR_COLORS[Math.abs((emp.id_empleado || 1) - 1) % AVATAR_COLORS.length] }}
          >
            {iniciales(emp.nombre_completo)}
          </span>
          <div className="ru-u-info">
            <div className="ru-u-name">{emp.nombre_completo}</div>
            <div className="ru-u-email">{emp.correo}</div>
          </div>
        </div>
      ),
    },
    {
      header: "Documento",
      render: (emp) => (
        <span>
          <strong>{emp.tipo_doc}</strong> {emp.documento}
        </span>
      ),
    },
    {
      header: "Cargo",
      render: (emp) => <span>{emp.cargo}</span>,
    },
    {
      header: "Rol",
      render: (emp) => (
        <span className="ru-role-badge">
          <ShieldCheck size={13} /> {emp.rol}
        </span>
      ),
    },
    {
      header: "Cuenta",
      render: (emp) => <EstadoPill estado={emp.estado_cuenta} />,
    },
    {
      header: "Estado",
      render: (emp) => <EstadoPill estado={emp.estado} />,
    },
    {
      header: "Acciones",
      render: (emp) => {
        const esActivo = emp.estado === "Activo";
        const bloquearDesactivar = esActivo && emp.es_ultimo_administrador;
        return (
          <div className="ru-actions-group">
            <button
              type="button"
              className="ru-icon-btn"
              title="Ver detalle"
              onClick={() => setDetalle(emp)}
            >
              <Eye size={16} />
            </button>
            <button
              type="button"
              className="ru-icon-btn"
              title="Editar empleado"
              onClick={() => abrirEditar(emp)}
            >
              <Pencil size={16} />
            </button>
            {esActivo && emp.estado_cuenta === "Pendiente" && (
              <button
                type="button"
                className="ru-icon-btn"
                title="Reenviar enlace de activación"
                onClick={() => handleReenviarActivacion(emp)}
              >
                <Send size={15} />
              </button>
            )}
            <button
              type="button"
              className={`ru-icon-btn ${esActivo ? "danger" : "success"}`}
              disabled={bloquearDesactivar}
              title={
                bloquearDesactivar
                  ? "No se puede desactivar al último administrador activo"
                  : esActivo
                  ? "Desactivar empleado"
                  : "Reactivar empleado"
              }
              onClick={() => !bloquearDesactivar && setConfirmEstado(emp)}
            >
              {esActivo ? <UserX size={16} /> : <UserCheck size={16} />}
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="ru-root">
      {alerta.message && (
        <AppAlert
          type={alerta.type}
          message={alerta.message}
          duration={3800}
          onClose={() => setAlerta({ type: "", message: "" })}
        />
      )}

      <div className="ru-page-head">
        <div>
          <h1 className="ru-page-title">
            <UserCog size={24} /> Empleados
          </h1>
          <p className="ru-page-sub">
            Administra el personal interno, sus cargos, roles de acceso y estado de cuenta.
          </p>
        </div>
      </div>

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por nombre, correo, documento, cargo o rol..."
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        filters={
          <select
            className="ru-select"
            aria-label="Filtrar por estado"
            value={estadoFiltro}
            onChange={(e) => {
              setEstadoFiltro(e.target.value);
              setPage(1);
            }}
          >
            <option value="Todos">Todos los estados</option>
            <option value="Activo">Activos</option>
            <option value="Inactivo">Inactivos</option>
          </select>
        }
        action={
          <button type="button" className="btn btn-primary" onClick={abrirCrear}>
            <UserPlus size={16} /> Nuevo empleado
          </button>
        }
      />

      <TableGlobal
        title="Personal registrado"
        totalCount={total}
        pageInfoTop={`Página ${page} de ${totalPages}`}
        columns={columns}
        data={items}
        currentPage={page}
        totalPages={totalPages}
        onPageChange={setPage}
        paginationText={`Mostrando ${inicio}-${fin} de ${total} empleados`}
        emptyMessage={loading ? "Cargando empleados..." : "No se encontraron empleados con esos filtros."}
      />

      {/* MODAL CREAR / EDITAR EMPLEADO */}
      {modalForm.abierto && (
        <ModalShell
          eyebrow={modalForm.modo === "crear" ? "REGISTRO DE PERSONAL" : "ACTUALIZAR EMPLEADO"}
          title={modalForm.modo === "crear" ? "Registrar nuevo empleado" : "Editar empleado"}
          onClose={cerrarForm}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={cerrarForm} disabled={guardando}>
                Cancelar
              </button>
              <button type="submit" form="form-empleado" className="btn btn-primary" disabled={guardando}>
                {guardando
                  ? "Guardando..."
                  : modalForm.modo === "crear"
                  ? "Registrar y enviar activación"
                  : "Guardar cambios"}
              </button>
            </>
          }
        >
          <form id="form-empleado" onSubmit={handleGuardar} noValidate>
            <div className="ru-form-grid">
              <div className="ru-form-field">
                <label className="ru-form-label">Nombres <span className="req">*</span></label>
                <input
                  className={`ru-form-input ${errorDe("nombres") ? "is-invalid" : ""}`}
                  value={form.nombres}
                  maxLength={50}
                  onChange={(e) => cambiarCampo("nombres", e.target.value)}
                  placeholder="Ej. Andrea"
                />
                {errorDe("nombres") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("nombres")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Apellidos <span className="req">*</span></label>
                <input
                  className={`ru-form-input ${errorDe("apellidos") ? "is-invalid" : ""}`}
                  value={form.apellidos}
                  maxLength={50}
                  onChange={(e) => cambiarCampo("apellidos", e.target.value)}
                  placeholder="Ej. Ríos Gómez"
                />
                {errorDe("apellidos") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("apellidos")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Tipo de documento <span className="req">*</span></label>
                <select
                  className={`ru-form-input ${errorDe("tipo_doc") ? "is-invalid" : ""}`}
                  value={form.tipo_doc}
                  onChange={(e) => cambiarCampo("tipo_doc", e.target.value)}
                >
                  {auxiliares.tipos_documento.map((td) => (
                    <option key={td.id_tipodoc} value={td.sigla}>
                      {td.sigla} - {td.nombre}
                    </option>
                  ))}
                </select>
                {errorDe("tipo_doc") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("tipo_doc")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Número de documento <span className="req">*</span></label>
                <input
                  className={`ru-form-input ${errorDe("documento") ? "is-invalid" : ""}`}
                  value={form.documento}
                  maxLength={docConfig?.maxLength || 20}
                  onChange={(e) => cambiarCampo("documento", e.target.value)}
                  placeholder={docConfig?.placeholder || "Número de documento"}
                />
                {errorDe("documento") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("documento")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Teléfono <span className="req">*</span></label>
                <input
                  className={`ru-form-input ${errorDe("telefono") ? "is-invalid" : ""}`}
                  value={form.telefono}
                  maxLength={15}
                  onChange={(e) => cambiarCampo("telefono", e.target.value)}
                  placeholder="Ej. 3104567890"
                />
                {errorDe("telefono") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("telefono")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Correo electrónico <span className="req">*</span></label>
                <input
                  type="email"
                  className={`ru-form-input ${errorDe("correo") ? "is-invalid" : ""}`}
                  value={form.correo}
                  maxLength={100}
                  onChange={(e) => cambiarCampo("correo", e.target.value)}
                  placeholder="empleado@raizurbana.com"
                />
                {errorDe("correo") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("correo")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Cargo <span className="req">*</span></label>
                <select
                  className={`ru-form-input ${errorDe("cargo") ? "is-invalid" : ""}`}
                  value={form.cargo}
                  onChange={(e) => cambiarCampo("cargo", e.target.value)}
                >
                  {auxiliares.cargos.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                {errorDe("cargo") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("cargo")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Rol de acceso <span className="req">*</span></label>
                <select
                  className={`ru-form-input ${errorDe("rol") ? "is-invalid" : ""}`}
                  value={form.rol}
                  disabled={bloqueaCambioRol}
                  onChange={(e) => cambiarCampo("rol", e.target.value)}
                >
                  {auxiliares.roles.map((r) => (
                    <option key={r.id_rol} value={r.nombre}>{r.nombre}</option>
                  ))}
                </select>
                {bloqueaCambioRol && (
                  <span className="ru-field-hint">
                    Es el último administrador activo; no se puede cambiar su rol.
                  </span>
                )}
                {errorDe("rol") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("rol")}</span>}
              </div>

              <div className="ru-form-field full">
                <label className="ru-form-label">Dirección</label>
                <input
                  className="ru-form-input"
                  value={form.direccion}
                  maxLength={100}
                  onChange={(e) => cambiarCampo("direccion", e.target.value)}
                  placeholder="Opcional"
                />
              </div>
            </div>

            {modalForm.modo === "crear" && (
              <p className="ru-field-hint" style={{ marginTop: 12 }}>
                Se creará su cuenta en estado Pendiente y se enviará un correo electrónico para que configure su contraseña.
              </p>
            )}
          </form>
        </ModalShell>
      )}

      {/* MODAL DETALLE */}
      {detalle && (
        <ModalShell
          eyebrow="FICHA DEL EMPLEADO"
          title={detalle.nombre_completo}
          onClose={() => setDetalle(null)}
          maxWidth={540}
          footer={
            <button type="button" className="btn btn-primary" onClick={() => setDetalle(null)}>
              Cerrar
            </button>
          }
        >
          <div className="ru-detail-grid">
            <div className="ru-detail-item"><IdCard size={15} /> <strong>Documento:</strong> {detalle.tipo_doc} {detalle.documento}</div>
            <div className="ru-detail-item"><Mail size={15} /> <strong>Correo:</strong> {detalle.correo}</div>
            <div className="ru-detail-item"><Phone size={15} /> <strong>Teléfono:</strong> {detalle.telefono}</div>
            <div className="ru-detail-item"><MapPin size={15} /> <strong>Dirección:</strong> {detalle.direccion || "Sin registrar"}</div>
            <div className="ru-detail-item"><Briefcase size={15} /> <strong>Cargo:</strong> {detalle.cargo}</div>
            <div className="ru-detail-item"><ShieldCheck size={15} /> <strong>Rol:</strong> {detalle.rol}</div>
            <div className="ru-detail-item"><Calendar size={15} /> <strong>Fecha de ingreso:</strong> {detalle.fecha_ingreso || "—"}</div>
            <div className="ru-detail-item"><strong>Estado ficha:</strong> <EstadoPill estado={detalle.estado} /></div>
            <div className="ru-detail-item"><strong>Estado cuenta:</strong> <EstadoPill estado={detalle.estado_cuenta} /></div>
          </div>
        </ModalShell>
      )}

      {/* CONFIRMACIÓN DESACTIVAR / REACTIVAR */}
      <ConfirmModal
        isOpen={Boolean(confirmEstado)}
        onClose={() => !procesandoEstado && setConfirmEstado(null)}
        onConfirm={handleConfirmarEstado}
        title={
          confirmEstado?.estado === "Activo"
            ? "Desactivar empleado"
            : "Reactivar empleado"
        }
        message={
          confirmEstado?.estado === "Activo"
            ? `¿Deseas desactivar a ${confirmEstado?.nombre_completo}? También se desactivará su cuenta de acceso y se cerrarán sus sesiones activas.`
            : `¿Deseas reactivar a ${confirmEstado?.nombre_completo}?`
        }
        confirmText={confirmEstado?.estado === "Activo" ? "Desactivar" : "Reactivar"}
        confirmVariant={confirmEstado?.estado === "Activo" ? "danger" : "primary"}
        isLoading={procesandoEstado}
      />
    </div>
  );
}
