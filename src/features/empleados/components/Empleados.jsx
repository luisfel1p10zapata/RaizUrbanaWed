import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  Clock,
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
} from "lucide-react";
import FiltrarBuscarGlobal from "../../../components/ui/FiltrarBuscarGlobal";
import TableGlobal from "../../../components/ui/TableGlobal";
import AppAlert from "../../../components/ui/AppAlert";
import ConfirmModal from "../../../components/ui/ConfirmModal";
import KpiGlobal from "../../../components/ui/KpiGlobal";
import useFilasTablaAdaptativa from "../../../hooks/useFilasTablaAdaptativa";
import {
  Avatar,
  EstadoPill,
  InfoItem,
  ModalShell,
} from "../../usuarios/components/FormularioPersonaUI";
import ModalFormularioEmpleado from "./ModalFormularioEmpleado";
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

/* ============================================================
   MODAL: CONSULTAR EMPLEADO (mismo diseño que Consultar Usuario)
   ============================================================ */
function DetalleEmpleadoModal({ empleado, numero, onClose, onEditar }) {
  const pendiente = empleado.estado_cuenta === "Pendiente";
  return (
    <ModalShell
      eyebrow={`EMPLEADO #${numero}`}
      title="Consultar Empleado"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cerrar
          </button>
          <button type="button" className="btn btn-primary" onClick={onEditar}>
            Editar empleado
          </button>
        </>
      }
    >
      <div className="ru-view-top">
        <Avatar nombre={empleado.nombre_completo} id={empleado.id_empleado} size={58} />
        <div>
          <p className="ru-view-name">{empleado.nombre_completo}</p>
          <p className="ru-view-registered">Ingreso: {empleado.fecha_ingreso || "—"}</p>
          <div className="ru-view-badges">
            <span className="ru-role-pill">{empleado.rol}</span>
            <EstadoPill estado={empleado.estado} />
          </div>
        </div>
      </div>

      {pendiente && (
        <div className="ru-activation-banner" style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <AlertTriangle size={20} style={{ color: "var(--warn-amber)", flexShrink: 0 }} />
          <div style={{ fontSize: "12.5px", color: "var(--primary)" }}>
            <strong>Cuenta pendiente de activación:</strong> el empleado aún no ha configurado su contraseña.
            Puedes reenviarle el enlace de activación desde la tabla.
          </div>
        </div>
      )}

      <div className="ru-section-label">
        <IdCard size={13} /> INFORMACIÓN DE IDENTIFICACIÓN Y CONTACTO
      </div>
      <div className="ru-info-grid">
        <InfoItem icon={<IdCard size={15} />} label="Tipo y Número de Documento">
          {empleado.tipo_doc} - {empleado.documento}
        </InfoItem>
        <InfoItem icon={<Mail size={15} />} label="Correo electrónico">
          {empleado.correo}
        </InfoItem>
        <InfoItem icon={<Phone size={15} />} label="Teléfono">
          {empleado.telefono || "No registrado"}
        </InfoItem>
        <InfoItem icon={<MapPin size={15} />} label="Dirección">
          {empleado.direccion || "No registrada"}
        </InfoItem>
        <InfoItem icon={<Briefcase size={15} />} label="Cargo">
          {empleado.cargo}
        </InfoItem>
        <InfoItem icon={<ShieldCheck size={15} />} label="Estado de la cuenta">
          <EstadoPill estado={empleado.estado_cuenta} />
        </InfoItem>
        <InfoItem icon={<Calendar size={15} />} label="Fecha de ingreso">
          {empleado.fecha_ingreso || "—"}
        </InfoItem>
      </div>
    </ModalShell>
  );
}

/* ============================================================
   MODAL: REGISTRO EXITOSO (mismo diseño que Usuario Registrado)
   ============================================================ */
function RegistroExitosoModal({ registro, onClose }) {
  const vinculado = Boolean(registro.vinculadoDesdeCliente);
  const cuentaActiva = String(registro.estadoCuenta || "").toLowerCase() === "activo";
  return (
    <ModalShell
      eyebrow={vinculado ? "CUENTA VINCULADA · EMPLEADO" : "REGISTRO EXITOSO · SEGURIDAD"}
      title="Empleado Registrado"
      onClose={onClose}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Entendido
        </button>
      }
    >
      <div style={{ textAlign: "center", marginBottom: "18px" }}>
        <div style={{ color: "var(--positive)", display: "inline-block", marginBottom: "10px" }}>
          <ShieldCheck size={48} />
        </div>
        <h3 style={{ fontSize: "18px", color: "var(--primary)", margin: "0 0 6px" }}>
          {registro.nombres} {registro.apellidos}
        </h3>
        {vinculado ? (
          <p style={{ fontSize: "13px", color: "var(--muted-text)", margin: 0 }}>
            Se vinculó a su cuenta existente ({cuentaActiva ? "Activa" : registro.estadoCuenta || "Pendiente"}) con rol{" "}
            <strong style={{ color: "var(--primary)" }}>{registro.rol}</strong>.
          </p>
        ) : (
          <p style={{ fontSize: "13px", color: "var(--muted-text)", margin: 0 }}>
            Su cuenta quedó en estado <strong style={{ color: "var(--warn-amber)" }}>Pendiente</strong>.
          </p>
        )}
      </div>

      <div className="ru-activation-banner">
        {vinculado ? (
          <div style={{ fontSize: "13px", color: "var(--primary)" }}>
            {cuentaActiva ? (
              <>
                <strong>Acceso inmediato habilitado:</strong> El empleado puede iniciar sesión con su correo{" "}
                <strong>{registro.correo}</strong> y su contraseña actual. También conserva su ficha de cliente.
              </>
            ) : (
              <>
                <strong>Cuenta vinculada (pendiente de activación):</strong> La cuenta{" "}
                <strong>{registro.correo}</strong> aún no ha configurado contraseña; puedes reenviarle el enlace de activación desde la tabla.
              </>
            )}
          </div>
        ) : (
          <>
            <div style={{ fontSize: "13px", color: "var(--primary)", marginBottom: "6px" }}>
              {registro.correoEnviado ? (
                <>
                  <strong>Correo de activación enviado:</strong> Se envió un mensaje a <strong>{registro.correo}</strong> con
                  el enlace seguro para configurar su contraseña (vigente por 48 horas).
                </>
              ) : (
                <>
                  <strong>No se pudo enviar el correo de activación</strong> a <strong>{registro.correo}</strong>.
                  Puedes reenviarlo desde la tabla con el botón de enviar activación.
                </>
              )}
            </div>
            <div style={{ fontSize: "12px", color: "var(--secondary)" }}>
              Por seguridad, el enlace de activación solo se entrega al correo registrado del empleado.
            </div>
          </>
        )}
      </div>
    </ModalShell>
  );
}

export default function Empleados() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("Todos");
  const [loading, setLoading] = useState(true);
  const [resumen, setResumen] = useState({ total: 0, activos: 0, inactivos: 0, pendientes: 0 });

  // Filas por página calculadas según el alto disponible (vista sin scroll)
  const { tableSlotRef, pageSize } = useFilasTablaAdaptativa({
    maxFilas: 9,
    onCambioFilas: () => setPage(1),
    dependencias: [loading, items.length],
  });

  const [auxiliares, setAuxiliares] = useState({
    tipos_documento: TIPOS_DOC_DEFAULT,
    roles: ROLES_DEFAULT,
    cargos: CARGOS_DEFAULT,
  });

  const [alerta, setAlerta] = useState({ type: "", message: "" });
  const [modalForm, setModalForm] = useState({ abierto: false, modo: "crear", empleado: null });
  const [registroExitoso, setRegistroExitoso] = useState(null);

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
  }, [search, estadoFiltro, page, pageSize]);

  // KPIs calculados sobre todos los empleados (no solo la página visible)
  const cargarResumen = useCallback(async () => {
    try {
      const data = await obtenerEmpleados({ page: 1, pageSize: 100 });
      const lista = Array.isArray(data?.items) ? data.items : [];
      setResumen({
        total: Number(data?.total ?? lista.length),
        activos: lista.filter((e) => e.estado === "Activo").length,
        inactivos: lista.filter((e) => e.estado === "Inactivo").length,
        pendientes: lista.filter((e) => e.estado_cuenta === "Pendiente").length,
      });
    } catch {
      // Los KPIs son informativos; un fallo aquí no bloquea la vista
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(cargarResumen, 0);
    return () => clearTimeout(timer);
  }, [cargarResumen]);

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

  const abrirCrear = () => setModalForm({ abierto: true, modo: "crear", empleado: null });
  const abrirEditar = (emp) => setModalForm({ abierto: true, modo: "editar", empleado: emp });
  const cerrarForm = () => setModalForm({ abierto: false, modo: "crear", empleado: null });

  // Recibe los datos ya validados desde el modal; si falla, el modal sigue abierto
  const handleGuardar = async (payload) => {
    try {
      if (modalForm.modo === "crear") {
        const creado = await crearEmpleado(payload);
        cerrarForm();
        setRegistroExitoso({
          nombres: payload.nombres,
          apellidos: payload.apellidos,
          correo: payload.correo,
          rol: creado?.rol || payload.rol,
          estadoCuenta: creado?.estado_cuenta || "Pendiente",
          vinculadoDesdeCliente: Boolean(creado?.vinculado_desde_cliente),
          correoEnviado: Boolean(creado?.correo_activacion_enviado),
        });
      } else {
        await actualizarEmpleado(modalForm.empleado.id_empleado, payload);
        cerrarForm();
        setAlerta({ type: "success", message: "Datos del empleado actualizados correctamente." });
      }
      cargarEmpleados();
      cargarResumen();
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No fue posible guardar el empleado." });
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
      cargarResumen();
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

  // Número consecutivo de la fila (igual que en Usuarios)
  const numeroFila = (emp) =>
    (page - 1) * pageSize + items.findIndex((x) => x.id_empleado === emp.id_empleado) + 1;

  const columns = [
    {
      header: "ID",
      className: "ru-col-id",
      render: (emp) => <span className="ru-badge-id">#{numeroFila(emp)}</span>,
    },
    {
      header: "Empleado",
      className: "ru-col-user",
      render: (emp) => (
        <div className="ru-user-cell">
          <Avatar nombre={emp.nombre_completo} id={emp.id_empleado} />
          <div className="ru-user-info">
            <span className="ru-user-name" title={emp.nombre_completo}>{emp.nombre_completo}</span>
          </div>
        </div>
      ),
    },
    {
      header: "Correo",
      render: (emp) => (
        <span className="ru-cell-truncate" title={emp.correo || ""}>
          {emp.correo || "Sin correo"}
        </span>
      ),
    },
    {
      header: "Documento",
      className: "ru-col-doc",
      render: (emp) => (
        <span className="ru-badge-id" title={`${emp.tipo_doc} ${emp.documento}`}>
          {emp.tipo_doc} {emp.documento}
        </span>
      ),
    },
    {
      header: "Cargo",
      render: (emp) => <span className="ru-cell-truncate">{emp.cargo}</span>,
    },
    {
      header: "Rol",
      className: "ru-col-rol",
      render: (emp) => <span className="ru-role-pill">{emp.rol}</span>,
    },
    {
      header: "Cuenta",
      render: (emp) => <EstadoPill estado={emp.estado_cuenta} />,
    },
    {
      header: "Estado",
      className: "ru-col-estado",
      render: (emp) => <EstadoPill estado={emp.estado} />,
    },
    {
      header: "Acciones",
      className: "ru-col-acciones",
      render: (emp) => {
        const esActivo = emp.estado === "Activo";
        const bloquearDesactivar = esActivo && emp.es_ultimo_administrador;
        return (
          <div className="ru-actions">
            <button
              type="button"
              className="ru-icon-btn view"
              title="Ver"
              onClick={() => setDetalle({ empleado: emp, numero: numeroFila(emp) })}
            >
              <Eye size={15} />
            </button>
            <button
              type="button"
              className="ru-icon-btn edit"
              title="Editar"
              onClick={() => abrirEditar(emp)}
            >
              <Pencil size={15} />
            </button>
            {esActivo && emp.estado_cuenta === "Pendiente" && (
              <button
                type="button"
                className="ru-icon-btn view"
                title="Reenviar enlace de activación"
                onClick={() => handleReenviarActivacion(emp)}
              >
                <Send size={14} />
              </button>
            )}
            {esActivo ? (
              <button
                type="button"
                className="ru-icon-btn delete"
                disabled={bloquearDesactivar}
                title={
                  bloquearDesactivar
                    ? "No se puede desactivar al último administrador activo"
                    : "Desactivar"
                }
                onClick={() => !bloquearDesactivar && setConfirmEstado(emp)}
              >
                <UserX size={15} />
              </button>
            ) : (
              <button
                type="button"
                className="ru-icon-btn activate"
                title="Reactivar"
                onClick={() => setConfirmEstado(emp)}
              >
                <UserCheck size={15} />
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const hayFiltrosActivos = estadoFiltro !== "Todos";

  const kpis = [
    { icon: <UserCog size={18} />, title: "Total empleados", value: resumen.total, label: "registrados" },
    { icon: <UserCheck size={18} />, title: "Empleados activos", value: resumen.activos, label: "habilitados" },
    { icon: <UserX size={18} />, title: "Empleados inactivos", value: resumen.inactivos, label: "deshabilitados" },
    { icon: <Clock size={18} />, title: "Cuentas pendientes", value: resumen.pendientes, label: "sin activar" },
  ];

  return (
    <div className="ru-root ru-list-view ru-usuarios-root">
      <div className="ru-list-page ru-usuarios-page">
        {alerta.message && (
          <AppAlert
            type={alerta.type}
            message={alerta.message}
            duration={3800}
            onClose={() => setAlerta({ type: "", message: "" })}
          />
        )}

        {/* Encabezado */}
        <div className="ru-v-header">
          <div className="ru-v-header-info">
            <div className="ru-eyebrow">MÓDULO</div>
            <h1 className="ru-v-title">Gestión de Empleados</h1>
          </div>
        </div>

        {/* Fila de 4 KPIs */}
        <KpiGlobal kpis={kpis} />

        {/* Barra global de búsqueda + filtros + botón de registrar */}
        <FiltrarBuscarGlobal
          searchPlaceholder="Buscar por nombre, correo, documento, cargo o rol..."
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          filters={
            <>
              <div className="ru-filter-group">
                <label htmlFor="empleados-filtro-estado" className="ru-filter-label">
                  Estado:
                </label>
                <select
                  id="empleados-filtro-estado"
                  className="ru-filter-select"
                  value={estadoFiltro}
                  onChange={(e) => {
                    setEstadoFiltro(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="Todos">Todos los estados</option>
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                </select>
              </div>

              {hayFiltrosActivos && (
                <button
                  type="button"
                  className="ru-clear-filters"
                  onClick={() => {
                    setEstadoFiltro("Todos");
                    setPage(1);
                  }}
                >
                  Limpiar filtros
                </button>
              )}
            </>
          }
          action={
            <button type="button" className="btn btn-primary" onClick={abrirCrear}>
              <UserPlus size={15} />
              <span>REGISTRAR EMPLEADO</span>
            </button>
          }
        />

        {/* Tabla global adaptativa (filas calculadas según el alto disponible) */}
        <div className="ru-v-table-slot" ref={tableSlotRef}>
          <TableGlobal
            title="Lista de Empleados"
            totalCount={total}
            pageInfoTop={`Página ${page} de ${totalPages}`}
            columns={columns}
            data={loading ? [] : items}
            currentPage={page}
            totalPages={totalPages}
            onPageChange={setPage}
            paginationText={`Mostrando ${inicio}–${fin} de ${total} registros`}
            emptyMessage={loading ? "Cargando empleados..." : "No se encontraron registros."}
          />
        </div>
      </div>

      {/* MODAL REGISTRAR / EDITAR EMPLEADO */}
      {modalForm.abierto && (
        <ModalFormularioEmpleado
          key={modalForm.empleado?.id_empleado ?? "nuevo"}
          modo={modalForm.modo}
          empleado={modalForm.empleado}
          auxiliares={auxiliares}
          onClose={cerrarForm}
          onGuardar={handleGuardar}
        />
      )}

      {/* MODAL REGISTRO EXITOSO */}
      {registroExitoso && (
        <RegistroExitosoModal registro={registroExitoso} onClose={() => setRegistroExitoso(null)} />
      )}

      {/* MODAL CONSULTAR */}
      {detalle && (
        <DetalleEmpleadoModal
          empleado={detalle.empleado}
          numero={detalle.numero}
          onClose={() => setDetalle(null)}
          onEditar={() => {
            const emp = detalle.empleado;
            setDetalle(null);
            abrirEditar(emp);
          }}
        />
      )}

      {/* CONFIRMACIÓN DESACTIVAR / REACTIVAR: ConfirmModal siempre se muestra al renderizarse,
          por eso solo se monta cuando hay un empleado seleccionado */}
      {confirmEstado && (
        <ConfirmModal
          onClose={() => !procesandoEstado && setConfirmEstado(null)}
          onConfirm={handleConfirmarEstado}
          title={confirmEstado.estado === "Activo" ? "Desactivar empleado" : "Reactivar empleado"}
          message={
            confirmEstado.estado === "Activo"
              ? `¿Deseas desactivar a ${confirmEstado.nombre_completo}? También se desactivará su cuenta de acceso y se cerrarán sus sesiones activas.`
              : `¿Deseas reactivar a ${confirmEstado.nombre_completo}?`
          }
          confirmText={confirmEstado.estado === "Activo" ? "Desactivar" : "Reactivar"}
          confirmVariant={confirmEstado.estado === "Activo" ? "destructive" : "primary"}
        />
      )}
    </div>
  );
}
