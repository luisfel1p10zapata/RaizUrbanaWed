import { useCallback, useEffect, useState } from "react";
import {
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
import ModalFormularioCliente from "./ModalFormularioCliente";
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

/* ============================================================
   MODAL: CONSULTAR CLIENTE (mismo diseño que Consultar Usuario)
   ============================================================ */
function DetalleClienteModal({ cliente, numero, onClose, onEditar }) {
  const esGeneral = Boolean(cliente.es_cliente_general);
  return (
    <ModalShell
      eyebrow={`CLIENTE #${numero}`}
      title="Consultar Cliente"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cerrar
          </button>
          {!esGeneral && (
            <button type="button" className="btn btn-primary" onClick={onEditar}>
              Editar cliente
            </button>
          )}
        </>
      }
    >
      <div className="ru-view-top">
        <Avatar nombre={cliente.nombre_completo} id={cliente.id_cliente} size={58} />
        <div>
          <p className="ru-view-name">{cliente.nombre_completo}</p>
          <p className="ru-view-registered">
            {esGeneral ? "Registro especial para ventas de mostrador" : `Registrado: ${cliente.fecha_registro || "—"}`}
          </p>
          <div className="ru-view-badges">
            <span className="ru-role-pill">{cliente.origen}</span>
            <EstadoPill estado={cliente.estado} />
          </div>
        </div>
      </div>

      <div className="ru-section-label">
        <IdCard size={13} /> INFORMACIÓN DE IDENTIFICACIÓN Y CONTACTO
      </div>
      <div className="ru-info-grid">
        <InfoItem icon={<IdCard size={15} />} label="Tipo y Número de Documento">
          {cliente.documento ? `${cliente.tipo_doc} - ${cliente.documento}` : "Sin registrar"}
        </InfoItem>
        <InfoItem icon={<Mail size={15} />} label="Correo de contacto">
          {cliente.correo_contacto || "Sin registrar"}
        </InfoItem>
        <InfoItem icon={<Phone size={15} />} label="Teléfono">
          {cliente.telefono || "No registrado"}
        </InfoItem>
        <InfoItem icon={<MapPin size={15} />} label="Dirección">
          {cliente.direccion || "No registrada"}
        </InfoItem>
        <InfoItem icon={<Users size={15} />} label="Género">
          {cliente.genero || "No especificado"}
        </InfoItem>
        <InfoItem icon={<Globe size={15} />} label="Cuenta tienda online">
          {cliente.tiene_cuenta ? `Sí (${cliente.correo_cuenta})` : "No tiene cuenta"}
        </InfoItem>
        <InfoItem icon={<Calendar size={15} />} label="Fecha de registro">
          {cliente.fecha_registro || "—"}
        </InfoItem>
      </div>
    </ModalShell>
  );
}

export default function Clientes() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");
  const [estadoFiltro, setEstadoFiltro] = useState("Todos");
  const [origenFiltro, setOrigenFiltro] = useState("Todos");
  const [loading, setLoading] = useState(true);
  const [resumen, setResumen] = useState({ total: 0, activos: 0, inactivos: 0, conCuenta: 0 });

  // Filas por página calculadas según el alto disponible (vista sin scroll)
  const { tableSlotRef, pageSize } = useFilasTablaAdaptativa({
    maxFilas: 9,
    onCambioFilas: () => setPage(1),
    dependencias: [loading, items.length],
  });

  const [auxiliares, setAuxiliares] = useState({
    tipos_documento: TIPOS_DOC_DEFAULT,
    generos: GENEROS_DEFAULT,
  });

  const [alerta, setAlerta] = useState({ type: "", message: "" });
  const [modalForm, setModalForm] = useState({ abierto: false, modo: "crear", cliente: null });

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
  }, [search, estadoFiltro, origenFiltro, page, pageSize]);

  // KPIs calculados sobre todos los clientes (sin contar el registro Cliente General)
  const cargarResumen = useCallback(async () => {
    try {
      const data = await obtenerClientes({ page: 1, pageSize: 100 });
      const lista = (Array.isArray(data?.items) ? data.items : []).filter(
        (c) => !c.es_cliente_general
      );
      setResumen({
        total: lista.length,
        activos: lista.filter((c) => c.estado === "Activo").length,
        inactivos: lista.filter((c) => c.estado === "Inactivo").length,
        conCuenta: lista.filter((c) => c.tiene_cuenta).length,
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

  const abrirCrear = () => setModalForm({ abierto: true, modo: "crear", cliente: null });
  const abrirEditar = (cli) => {
    if (cli.es_cliente_general) return;
    setModalForm({ abierto: true, modo: "editar", cliente: cli });
  };
  const cerrarForm = () => setModalForm({ abierto: false, modo: "crear", cliente: null });

  // Recibe los datos ya validados desde el modal; si falla, el modal sigue abierto
  const handleGuardar = async (payload) => {
    try {
      if (modalForm.modo === "crear") {
        await crearCliente(payload);
        setAlerta({ type: "success", message: "Cliente registrado correctamente (Tienda física)." });
      } else {
        await actualizarCliente(modalForm.cliente.id_cliente, payload);
        setAlerta({ type: "success", message: "Datos del cliente actualizados correctamente." });
      }
      cerrarForm();
      cargarClientes();
      cargarResumen();
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No fue posible guardar el cliente." });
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
      cargarResumen();
    } catch (err) {
      setAlerta({ type: "error", message: err.message || "No se pudo cambiar el estado del cliente." });
    } finally {
      setProcesandoEstado(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const inicio = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const fin = Math.min(total, page * pageSize);

  // Número consecutivo de la fila (igual que en Usuarios)
  const numeroFila = (cli) =>
    (page - 1) * pageSize + items.findIndex((x) => x.id_cliente === cli.id_cliente) + 1;

  const columns = [
    {
      header: "ID",
      className: "ru-col-id",
      render: (cli) => <span className="ru-badge-id">#{numeroFila(cli)}</span>,
    },
    {
      header: "Cliente",
      className: "ru-col-user",
      render: (cli) => (
        <div className="ru-user-cell">
          <Avatar nombre={cli.nombre_completo} id={cli.id_cliente} />
          <div className="ru-user-info">
            <span className="ru-user-name" title={cli.nombre_completo}>{cli.nombre_completo}</span>
            {cli.es_cliente_general && <span className="ru-user-phone">Mostrador</span>}
          </div>
        </div>
      ),
    },
    {
      header: "Correo",
      render: (cli) => (
        <span className="ru-cell-truncate" title={cli.correo_contacto || ""}>
          {cli.correo_contacto || "Sin correo"}
        </span>
      ),
    },
    {
      header: "Documento",
      className: "ru-col-doc",
      render: (cli) =>
        cli.documento ? (
          <span className="ru-badge-id" title={`${cli.tipo_doc || "Doc"} ${cli.documento}`}>
            {cli.tipo_doc || "Doc"} {cli.documento}
          </span>
        ) : (
          <span className="ru-cell-truncate" style={{ color: "var(--muted-text)" }}>Sin documento</span>
        ),
    },
    {
      header: "Teléfono",
      className: "ru-col-tel",
      render: (cli) => <span className="ru-cell-truncate">{cli.telefono || "—"}</span>,
    },
    {
      header: "Origen",
      render: (cli) => (
        <span className="ru-role-pill" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
          {cli.origen === "Tienda online" ? <Globe size={12} /> : <Store size={12} />} {cli.origen}
        </span>
      ),
    },
    {
      header: "Cuenta web",
      render: (cli) =>
        cli.tiene_cuenta ? (
          <EstadoPill estado="Activo" texto="Con cuenta" />
        ) : (
          <EstadoPill estado="Pendiente" texto="Sin cuenta" />
        ),
    },
    {
      header: "Estado",
      className: "ru-col-estado",
      render: (cli) => <EstadoPill estado={cli.estado} />,
    },
    {
      header: "Acciones",
      className: "ru-col-acciones",
      render: (cli) => {
        const esActivo = cli.estado === "Activo";
        return (
          <div className="ru-actions">
            <button
              type="button"
              className="ru-icon-btn view"
              title="Ver"
              onClick={() => setDetalle({ cliente: cli, numero: numeroFila(cli) })}
            >
              <Eye size={15} />
            </button>
            {!cli.es_cliente_general && (
              <>
                <button
                  type="button"
                  className="ru-icon-btn edit"
                  title="Editar"
                  onClick={() => abrirEditar(cli)}
                >
                  <Pencil size={15} />
                </button>
                {esActivo ? (
                  <button
                    type="button"
                    className="ru-icon-btn delete"
                    title="Desactivar"
                    onClick={() => setConfirmEstado(cli)}
                  >
                    <UserX size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ru-icon-btn activate"
                    title="Reactivar"
                    onClick={() => setConfirmEstado(cli)}
                  >
                    <UserCheck size={15} />
                  </button>
                )}
              </>
            )}
          </div>
        );
      },
    },
  ];

  const hayFiltrosActivos = estadoFiltro !== "Todos" || origenFiltro !== "Todos";

  const kpis = [
    { icon: <Users size={18} />, title: "Total clientes", value: resumen.total, label: "registrados" },
    { icon: <UserCheck size={18} />, title: "Clientes activos", value: resumen.activos, label: "habilitados" },
    { icon: <UserX size={18} />, title: "Clientes inactivos", value: resumen.inactivos, label: "deshabilitados" },
    { icon: <Globe size={18} />, title: "Con cuenta web", value: resumen.conCuenta, label: "tienda online" },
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
            <h1 className="ru-v-title">Gestión de Clientes</h1>
          </div>
        </div>

        {/* Fila de 4 KPIs */}
        <KpiGlobal kpis={kpis} />

        {/* Barra global de búsqueda + filtros + botón de registrar */}
        <FiltrarBuscarGlobal
          searchPlaceholder="Buscar por nombre, documento, correo, teléfono u origen..."
          searchValue={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          filters={
            <>
              <div className="ru-filter-group">
                <label htmlFor="clientes-filtro-estado" className="ru-filter-label">
                  Estado:
                </label>
                <select
                  id="clientes-filtro-estado"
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

              <div className="ru-filter-group">
                <label htmlFor="clientes-filtro-origen" className="ru-filter-label">
                  Origen:
                </label>
                <select
                  id="clientes-filtro-origen"
                  className="ru-filter-select"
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
              </div>

              {hayFiltrosActivos && (
                <button
                  type="button"
                  className="ru-clear-filters"
                  onClick={() => {
                    setEstadoFiltro("Todos");
                    setOrigenFiltro("Todos");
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
              <span>REGISTRAR CLIENTE</span>
            </button>
          }
        />

        {/* Tabla global adaptativa (filas calculadas según el alto disponible) */}
        <div className="ru-v-table-slot" ref={tableSlotRef}>
          <TableGlobal
            title="Lista de Clientes"
            totalCount={total}
            pageInfoTop={`Página ${page} de ${totalPages}`}
            columns={columns}
            data={loading ? [] : items}
            currentPage={page}
            totalPages={totalPages}
            onPageChange={setPage}
            paginationText={`Mostrando ${inicio}–${fin} de ${total} registros`}
            emptyMessage={loading ? "Cargando clientes..." : "No se encontraron registros."}
          />
        </div>
      </div>

      {/* MODAL REGISTRAR / EDITAR CLIENTE */}
      {modalForm.abierto && (
        <ModalFormularioCliente
          key={modalForm.cliente?.id_cliente ?? "nuevo"}
          modo={modalForm.modo}
          cliente={modalForm.cliente}
          auxiliares={auxiliares}
          onClose={cerrarForm}
          onGuardar={handleGuardar}
        />
      )}

      {/* MODAL CONSULTAR */}
      {detalle && (
        <DetalleClienteModal
          cliente={detalle.cliente}
          numero={detalle.numero}
          onClose={() => setDetalle(null)}
          onEditar={() => {
            const cli = detalle.cliente;
            setDetalle(null);
            abrirEditar(cli);
          }}
        />
      )}

      {/* CONFIRMACIÓN DESACTIVAR / REACTIVAR: ConfirmModal siempre se muestra al renderizarse,
          por eso solo se monta cuando hay un cliente seleccionado */}
      {confirmEstado && (
        <ConfirmModal
          onClose={() => !procesandoEstado && setConfirmEstado(null)}
          onConfirm={handleConfirmarEstado}
          title={confirmEstado.estado === "Activo" ? "Desactivar cliente" : "Reactivar cliente"}
          message={
            confirmEstado.estado === "Activo"
              ? confirmEstado.tiene_cuenta
                ? `¿Deseas desactivar a ${confirmEstado.nombre_completo}? También se desactivará su cuenta de tienda online y se cerrarán sus sesiones.`
                : `¿Deseas desactivar a ${confirmEstado.nombre_completo}?`
              : `¿Deseas reactivar a ${confirmEstado.nombre_completo}?`
          }
          confirmText={confirmEstado.estado === "Activo" ? "Desactivar" : "Reactivar"}
          confirmVariant={confirmEstado.estado === "Activo" ? "destructive" : "primary"}
        />
      )}
    </div>
  );
}
