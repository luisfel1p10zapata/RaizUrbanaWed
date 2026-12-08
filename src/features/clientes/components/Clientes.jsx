import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Eye,
  Globe,
  IdCard,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Store,
  UserCheck,
  UserPlus,
  Users,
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
  actualizarCliente,
  cambiarEstadoCliente,
  crearCliente,
  obtenerAuxiliaresClientes,
  obtenerClientes,
} from "../services/clientesService";
import "../../usuarios/styles/Usuarios.css";
import "../../usuarios/styles/ModalsUsuarios.css";

const TIPOS_DOC_DEFAULT = [
  { id_tipodoc: 1, sigla: "CC", nombre: "Cédula de Ciudadanía" },
  { id_tipodoc: 2, sigla: "CE", nombre: "Cédula de Extranjería" },
  { id_tipodoc: 3, sigla: "TI", nombre: "Tarjeta de Identidad" },
];
const GENEROS_DEFAULT = ["Masculino", "Femenino", "Otro"];
const AVATAR_COLORS = [
  "#2E9E5B", "#D6558A", "#4A76A8", "#E0973F", "#4A76D8",
  "#3E9BC9", "#D1495B", "#5B6FD8", "#8A6FD6", "#3EB08A",
];

const FORM_INICIAL = {
  nombres: "",
  apellidos: "",
  tipo_doc: "",
  documento: "",
  telefono: "",
  correo_contacto: "",
  direccion: "",
  genero: "",
};

const iniciales = (nombre = "") =>
  nombre
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase() || "C";

function EstadoPill({ estado }) {
  const norm = String(estado || "").toLowerCase();
  const cls = norm === "activo" ? "active" : "inactive";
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

function validarCliente(form) {
  const errores = {};
  if (!form.nombres.trim()) {
    errores.nombres = "Los nombres son obligatorios.";
  }
  const doc = form.documento.trim();
  if (doc) {
    if (!form.tipo_doc) {
      errores.tipo_doc = "Selecciona el tipo de documento.";
    } else {
      const errDoc = validarNumeroDocumento(form.tipo_doc, doc);
      if (errDoc) errores.documento = errDoc;
    }
  }
  const correo = form.correo_contacto.trim();
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    errores.correo_contacto = "Ingresa un correo de contacto válido.";
  }
  const tel = form.telefono.trim();
  if (tel && (tel.length < 7 || tel.length > 15)) {
    errores.telefono = "El teléfono debe tener entre 7 y 15 caracteres.";
  }
  return errores;
}

export default function Clientes() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [search, setSearch] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("Todos");
  const [origenFiltro, setOrigenFiltro] = useState("Todos");
  const [loading, setLoading] = useState(true);

  const [auxiliares, setAuxiliares] = useState({
    tipos_documento: TIPOS_DOC_DEFAULT,
    generos: GENEROS_DEFAULT,
  });

  const [alerta, setAlerta] = useState({ type: "", message: "" });
  const [modalForm, setModalForm] = useState({ abierto: false, modo: "crear", cliente: null });
  const [form, setForm] = useState(FORM_INICIAL);
  const [tocados, setTocados] = useState({});
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const [detalle, setDetalle] = useState(null);
  const [confirmEstado, setConfirmEstado] = useState(null);
  const [procesandoEstado, setProcesandoEstado] = useState(false);

  const cargarClientes = useCallback(async () => {
    setLoading(true);
    try {
      const data = await obtenerClientes({
        search,
        estado: estadoFiltro,
        origen: origenFiltro,
        page,
        pageSize,
      });
      setItems(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number(data?.total || 0));
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No fue posible cargar los clientes." });
    } finally {
      setLoading(false);
    }
  }, [search, estadoFiltro, origenFiltro, page]);

  useEffect(() => {
    obtenerAuxiliaresClientes()
      .then((res) => {
        if (res) {
          setAuxiliares({
            tipos_documento: res.tipos_documento?.length ? res.tipos_documento : TIPOS_DOC_DEFAULT,
            generos: res.generos?.length ? res.generos : GENEROS_DEFAULT,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      cargarClientes();
    }, 180);
    return () => clearTimeout(timer);
  }, [cargarClientes]);

  const abrirCrear = () => {
    setForm(FORM_INICIAL);
    setTocados({});
    setIntentoGuardar(false);
    setModalForm({ abierto: true, modo: "crear", cliente: null });
  };

  const abrirEditar = (cli) => {
    if (cli.es_cliente_general) return;
    setForm({
      nombres: cli.nombres || "",
      apellidos: cli.apellidos || "",
      tipo_doc: cli.tipo_doc || "",
      documento: cli.documento || "",
      telefono: cli.telefono || "",
      correo_contacto: cli.correo_contacto || "",
      direccion: cli.direccion || "",
      genero: cli.genero || "",
    });
    setTocados({});
    setIntentoGuardar(false);
    setModalForm({ abierto: true, modo: "editar", cliente: cli });
  };

  const cerrarForm = () => {
    if (guardando) return;
    setModalForm({ abierto: false, modo: "crear", cliente: null });
  };

  const errores = useMemo(() => validarCliente(form), [form]);
  const errorDe = (campo) => (tocados[campo] || intentoGuardar ? errores[campo] : "");

  const cambiarCampo = (campo, valor) => {
    setForm((prev) => {
      if (campo === "tipo_doc") {
        return {
          ...prev,
          tipo_doc: valor,
          documento: valor ? formatearEntradaDocumento(valor, prev.documento) : prev.documento,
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
        tipo_doc: form.documento.trim() ? form.tipo_doc : null,
        documento: form.documento.trim() || null,
        telefono: form.telefono.trim() || null,
        correo_contacto: form.correo_contacto.trim().toLowerCase() || null,
        direccion: form.direccion.trim() || null,
        genero: form.genero || null,
      };

      if (modalForm.modo === "crear") {
        await crearCliente(payload);
        setAlerta({ type: "success", message: "Cliente registrado correctamente (Tienda física)." });
      } else {
        await actualizarCliente(modalForm.cliente.id_cliente, payload);
        setAlerta({ type: "success", message: "Datos del cliente actualizados correctamente." });
      }
      setModalForm({ abierto: false, modo: "crear", cliente: null });
      cargarClientes();
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No fue posible guardar el cliente." });
    } finally {
      setGuardando(false);
    }
  };

  const handleConfirmarEstado = async () => {
    if (!confirmEstado || procesandoEstado) return;
    setProcesandoEstado(true);
    try {
      const nuevoEstado = confirmEstado.estado === "Activo" ? "Inactivo" : "Activo";
      await cambiarEstadoCliente(confirmEstado.id_cliente, nuevoEstado);
      setAlerta({
        type: "success",
        message:
          nuevoEstado === "Inactivo"
            ? "Cliente desactivado correctamente."
            : "Cliente reactivado correctamente.",
      });
      setConfirmEstado(null);
      cargarClientes();
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No se pudo cambiar el estado del cliente." });
    } finally {
      setProcesandoEstado(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const inicio = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const fin = Math.min(total, page * pageSize);

  const docConfig = form.tipo_doc ? getDocumentoConfig(form.tipo_doc) : null;
  const clienteConCuenta =
    modalForm.modo === "editar" && Boolean(modalForm.cliente?.tiene_cuenta);

  const columns = [
    {
      header: "Cliente",
      render: (cli) => (
        <div className="ru-u-cell">
          <span
            className="ru-u-avatar"
            style={{ background: AVATAR_COLORS[Math.abs((cli.id_cliente || 1) - 1) % AVATAR_COLORS.length] }}
          >
            {iniciales(cli.nombre_completo)}
          </span>
          <div className="ru-u-info">
            <div className="ru-u-name">
              {cli.nombre_completo}
              {cli.es_cliente_general && (
                <span className="ru-role-badge" style={{ marginLeft: 8, fontSize: 11 }}>
                  Mostrador
                </span>
              )}
            </div>
            <div className="ru-u-email">{cli.correo_contacto || "Sin correo"}</div>
          </div>
        </div>
      ),
    },
    {
      header: "Documento",
      render: (cli) =>
        cli.documento ? (
          <span>
            <strong>{cli.tipo_doc || "Doc"}</strong> {cli.documento}
          </span>
        ) : (
          <span style={{ color: "var(--muted-text)" }}>Sin documento</span>
        ),
    },
    {
      header: "Teléfono",
      render: (cli) => <span>{cli.telefono || "—"}</span>,
    },
    {
      header: "Origen",
      render: (cli) => (
        <span className="ru-role-badge">
          {cli.origen === "Tienda online" ? <Globe size={13} /> : <Store size={13} />} {cli.origen}
        </span>
      ),
    },
    {
      header: "Cuenta web",
      render: (cli) =>
        cli.tiene_cuenta ? (
          <span className="ru-status active">
            <span className="dot" /> Con cuenta online
          </span>
        ) : (
          <span className="ru-status pending">
            <span className="dot" /> Sin cuenta
          </span>
        ),
    },
    {
      header: "Estado",
      render: (cli) => <EstadoPill estado={cli.estado} />,
    },
    {
      header: "Acciones",
      render: (cli) => {
        const esActivo = cli.estado === "Activo";
        return (
          <div className="ru-actions-group">
            <button
              type="button"
              className="ru-icon-btn"
              title="Ver detalle"
              onClick={() => setDetalle(cli)}
            >
              <Eye size={16} />
            </button>
            {!cli.es_cliente_general && (
              <>
                <button
                  type="button"
                  className="ru-icon-btn"
                  title="Editar cliente"
                  onClick={() => abrirEditar(cli)}
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  className={`ru-icon-btn ${esActivo ? "danger" : "success"}`}
                  title={esActivo ? "Desactivar cliente" : "Reactivar cliente"}
                  onClick={() => setConfirmEstado(cli)}
                >
                  {esActivo ? <UserX size={16} /> : <UserCheck size={16} />}
                </button>
              </>
            )}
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
            <Users size={24} /> Clientes
          </h1>
          <p className="ru-page-sub">
            Consulta y registra clientes de tienda física y tienda online.
          </p>
        </div>
      </div>

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por nombre, documento, correo, teléfono u origen..."
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        filters={
          <>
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
            <select
              className="ru-select"
              aria-label="Filtrar por origen"
              value={origenFiltro}
              onChange={(e) => {
                setOrigenFiltro(e.target.value);
                setPage(1);
              }}
            >
              <option value="Todos">Todos los orígenes</option>
              <option value="Tienda física">Tienda física</option>
              <option value="Tienda online">Tienda online</option>
            </select>
          </>
        }
        action={
          <button type="button" className="btn btn-primary" onClick={abrirCrear}>
            <UserPlus size={16} /> Nuevo cliente
          </button>
        }
      />

      <TableGlobal
        title="Clientes registrados"
        totalCount={total}
        pageInfoTop={`Página ${page} de ${totalPages}`}
        columns={columns}
        data={items}
        currentPage={page}
        totalPages={totalPages}
        onPageChange={setPage}
        paginationText={`Mostrando ${inicio}-${fin} de ${total} clientes`}
        emptyMessage={loading ? "Cargando clientes..." : "No se encontraron clientes con esos filtros."}
      />

      {/* MODAL CREAR / EDITAR CLIENTE */}
      {modalForm.abierto && (
        <ModalShell
          eyebrow={modalForm.modo === "crear" ? "TIENDA FÍSICA · SIN CUENTA" : "ACTUALIZAR CLIENTE"}
          title={modalForm.modo === "crear" ? "Registrar cliente" : "Editar cliente"}
          onClose={cerrarForm}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={cerrarForm} disabled={guardando}>
                Cancelar
              </button>
              <button type="submit" form="form-cliente" className="btn btn-primary" disabled={guardando}>
                {guardando
                  ? "Guardando..."
                  : modalForm.modo === "crear"
                  ? "Registrar cliente"
                  : "Guardar cambios"}
              </button>
            </>
          }
        >
          <form id="form-cliente" onSubmit={handleGuardar} noValidate>
            <div className="ru-form-grid">
              <div className="ru-form-field">
                <label className="ru-form-label">Nombres <span className="req">*</span></label>
                <input
                  className={`ru-form-input ${errorDe("nombres") ? "is-invalid" : ""}`}
                  value={form.nombres}
                  maxLength={50}
                  onChange={(e) => cambiarCampo("nombres", e.target.value)}
                  placeholder="Ej. Juliana"
                />
                {errorDe("nombres") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("nombres")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Apellidos</label>
                <input
                  className="ru-form-input"
                  value={form.apellidos}
                  maxLength={50}
                  onChange={(e) => cambiarCampo("apellidos", e.target.value)}
                  placeholder="Ej. Mejía Pérez"
                />
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Tipo de documento</label>
                <select
                  className={`ru-form-input ${errorDe("tipo_doc") ? "is-invalid" : ""}`}
                  value={form.tipo_doc}
                  onChange={(e) => cambiarCampo("tipo_doc", e.target.value)}
                >
                  <option value="">Sin documento</option>
                  {auxiliares.tipos_documento.map((td) => (
                    <option key={td.id_tipodoc} value={td.sigla}>
                      {td.sigla} - {td.nombre}
                    </option>
                  ))}
                </select>
                {errorDe("tipo_doc") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("tipo_doc")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Número de documento</label>
                <input
                  className={`ru-form-input ${errorDe("documento") ? "is-invalid" : ""}`}
                  value={form.documento}
                  maxLength={docConfig?.maxLength || 20}
                  onChange={(e) => cambiarCampo("documento", e.target.value)}
                  placeholder={docConfig?.placeholder || "Opcional"}
                />
                {errorDe("documento") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("documento")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Teléfono</label>
                <input
                  className={`ru-form-input ${errorDe("telefono") ? "is-invalid" : ""}`}
                  value={form.telefono}
                  maxLength={15}
                  onChange={(e) => cambiarCampo("telefono", e.target.value)}
                  placeholder="Opcional"
                />
                {errorDe("telefono") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("telefono")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Correo de contacto</label>
                <input
                  type="email"
                  className={`ru-form-input ${errorDe("correo_contacto") ? "is-invalid" : ""}`}
                  value={form.correo_contacto}
                  maxLength={100}
                  disabled={clienteConCuenta}
                  onChange={(e) => cambiarCampo("correo_contacto", e.target.value)}
                  placeholder="Opcional"
                />
                {clienteConCuenta && (
                  <span className="ru-field-hint">
                    Sincronizado automáticamente con la cuenta de tienda online.
                  </span>
                )}
                {errorDe("correo_contacto") && <span className="ru-field-error"><AlertCircle size={13} /> {errorDe("correo_contacto")}</span>}
              </div>

              <div className="ru-form-field">
                <label className="ru-form-label">Género</label>
                <select
                  className="ru-form-input"
                  value={form.genero}
                  onChange={(e) => cambiarCampo("genero", e.target.value)}
                >
                  <option value="">Sin especificar</option>
                  {auxiliares.generos.map((g) => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
              </div>

              <div className="ru-form-field">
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
                El cliente quedará registrado para tienda física sin cuenta web. Si luego se registra en la tienda online con el mismo documento, su cuenta se vinculará automáticamente.
              </p>
            )}
          </form>
        </ModalShell>
      )}

      {/* MODAL DETALLE */}
      {detalle && (
        <ModalShell
          eyebrow="FICHA DEL CLIENTE"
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
            <div className="ru-detail-item">
              <IdCard size={15} /> <strong>Documento:</strong>{" "}
              {detalle.documento ? `${detalle.tipo_doc} ${detalle.documento}` : "Sin registrar"}
            </div>
            <div className="ru-detail-item"><Mail size={15} /> <strong>Correo de contacto:</strong> {detalle.correo_contacto || "Sin registrar"}</div>
            <div className="ru-detail-item"><Phone size={15} /> <strong>Teléfono:</strong> {detalle.telefono || "Sin registrar"}</div>
            <div className="ru-detail-item"><MapPin size={15} /> <strong>Dirección:</strong> {detalle.direccion || "Sin registrar"}</div>
            <div className="ru-detail-item"><strong>Género:</strong> {detalle.genero || "Sin especificar"}</div>
            <div className="ru-detail-item"><strong>Origen:</strong> {detalle.origen}</div>
            <div className="ru-detail-item">
              <strong>Cuenta tienda online:</strong>{" "}
              {detalle.tiene_cuenta ? `Sí (${detalle.correo_cuenta})` : "No tiene cuenta"}
            </div>
            <div className="ru-detail-item"><Calendar size={15} /> <strong>Fecha de registro:</strong> {detalle.fecha_registro || "—"}</div>
            <div className="ru-detail-item"><strong>Estado:</strong> <EstadoPill estado={detalle.estado} /></div>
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
            ? "Desactivar cliente"
            : "Reactivar cliente"
        }
        message={
          confirmEstado?.estado === "Activo"
            ? confirmEstado?.tiene_cuenta
              ? `¿Deseas desactivar a ${confirmEstado?.nombre_completo}? También se desactivará su cuenta de tienda online y se cerrarán sus sesiones.`
              : `¿Deseas desactivar a ${confirmEstado?.nombre_completo}?`
            : `¿Deseas reactivar a ${confirmEstado?.nombre_completo}?`
        }
        confirmText={confirmEstado?.estado === "Activo" ? "Desactivar" : "Reactivar"}
        confirmVariant={confirmEstado?.estado === "Activo" ? "danger" : "primary"}
        isLoading={procesandoEstado}
      />
    </div>
  );
}
