import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Building2,
  CheckCircle2,
  Eye,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Truck,
  X,
  XCircle,
} from "lucide-react";

import TableGlobal from "../../../components/ui/TableGlobal";
import KpiGlobal from "../../../components/ui/KpiGlobal";
import AppAlert from "../../../components/ui/AppAlert";
import FiltrarBuscarGlobal from "../../../components/ui/FiltrarBuscarGlobal";
import useFilasPorPagina from "../../../components/hooks/useFilasPorPagina";

import "../../../styles/kpiglobal.css";
import "./Proveedores.css";

import {
  registrarProveedorApi,
  listarProveedoresApi,
  consultarProveedorApi,
  actualizarProveedorApi,
} from "../services/proveedorService";

const normalizarBusqueda = (valor) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const validarProveedor = (
  { nombre, nit, direccion, telefono, email },
  proveedores,
  idActual,
  esEdicion = false
) => {
  const errores = {};

  if (!esEdicion) {
    const razon = nombre.trim();
    if (!razon) errores.nombre = "La razón social es obligatoria.";
    else if (razon.length < 2)
      errores.nombre = "Debe tener al menos 2 caracteres.";
    else if (razon.length > 150) errores.nombre = "Máximo 150 caracteres.";
    else if (!/^[\p{L}\p{N} .,&'()/-]+$/u.test(razon))
      errores.nombre = "Contiene caracteres no permitidos.";
    else if (!/[\p{L}]/u.test(razon)) errores.nombre = "Debe incluir letras.";
    else if (
      proveedores.some(
        (p) =>
          String(p.id) !== String(idActual ?? "") &&
          p.nombre?.trim().toLocaleLowerCase("es") ===
            razon.toLocaleLowerCase("es")
      )
    )
      errores.nombre = "Ya existe un proveedor con este nombre.";

    const identificacion = nit.trim();
    if (identificacion && !/^\d{5,15}(?:-\d)?$/.test(identificacion))
      errores.nit =
        "Usa entre 5 y 15 dígitos; puedes añadir - y el dígito de verificación.";
    else if (
      identificacion &&
      proveedores.some(
        (p) =>
          String(p.id) !== String(idActual ?? "") &&
          p.nit?.trim() === identificacion
      )
    )
      errores.nit = "Este NIT ya está registrado.";
  }

  const domicilio = direccion.trim();
  if (domicilio && domicilio.length < 5)
    errores.direccion = "La dirección debe tener al menos 5 caracteres.";
  else if (domicilio.length > 200) errores.direccion = "Máximo 200 caracteres.";

  const contacto = telefono.trim();
  if (contacto && !/^\+?[\d ()-]+$/.test(contacto))
    errores.telefono =
      "Solo se permiten números, espacios, +, guiones y paréntesis.";
  else if (
    contacto &&
    (contacto.replace(/\D/g, "").length < 7 ||
      contacto.replace(/\D/g, "").length > 15)
  )
    errores.telefono = "El teléfono debe contener entre 7 y 15 dígitos.";

  const correo = email.trim();
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))
    errores.email = "Ingresa un correo electrónico válido.";
  else if (correo.length > 254) errores.email = "Máximo 254 caracteres.";

  return errores;
};

/* =========================================
   COMPONENTE MODAL (ESTÉTICA ESTÁNDAR)
========================================= */
function Modal({ titulo, subtitulo, onClose, children, footer }) {
  useEffect(() => {
    const anterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const tecla = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = anterior;
      document.removeEventListener("keydown", tecla);
    };
  }, [onClose]);

  return createPortal(
    <div
      className="prov-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="prov-modal prov-form-modal-custom"
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
      >
        <div className="prov-modal-header">
          <div>
            {subtitulo && (
              <span className="prov-modal-eyebrow">{subtitulo}</span>
            )}
            <h2 className="prov-modal-title">{titulo}</h2>
          </div>
          <button
            type="button"
            className="prov-close-button"
            aria-label="Cerrar ventana"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {children}

        {footer && (
          <div className="prov-custom-modal-footer">{footer}</div>
        )}
      </div>
    </div>,
    document.body
  );
}

function CampoError({ mensaje }) {
  if (!mensaje) return null;
  return (
    <small className="prov-field-error" role="alert">
      {mensaje}
    </small>
  );
}

/* =========================================
   COMPONENTE PRINCIPAL
========================================= */
export default function Proveedores() {
  const [proveedoresList, setProveedoresList] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [alerta, setAlerta] = useState(null);

  const [searchTerm, setSearchTerm] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const tableSlotRef = useRef(null);

  const [modalMode, setModalMode] = useState(null);
  const [selectedProveedor, setSelectedProveedor] = useState(null);

  const [nombre, setNombre] = useState("");
  const [nit, setNit] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [direccion, setDireccion] = useState("");
  const [modalEstado, setModalEstado] = useState("Activo");

  const [guardando, setGuardando] = useState(false);
  const [cambiandoEstadoId, setCambiandoEstadoId] = useState(null);
  const [camposTocados, setCamposTocados] = useState({});
  const [intentoGuardar, setIntentoGuardar] = useState(false);

  const esEdicion = modalMode === "edit";

  const erroresCampos = useMemo(
    () =>
      validarProveedor(
        { nombre, nit, direccion, telefono, email },
        proveedoresList,
        esEdicion ? selectedProveedor?.id : null,
        esEdicion
      ),
    [
      nombre,
      nit,
      direccion,
      telefono,
      email,
      proveedoresList,
      esEdicion,
      selectedProveedor,
    ]
  );

  const mostrarError = (campo) =>
    camposTocados[campo] || intentoGuardar ? erroresCampos[campo] : "";

  const tocarCampo = (campo) =>
    setCamposTocados((prev) => ({ ...prev, [campo]: true }));

  const refrescar = async () => {
    const datos = await listarProveedoresApi();
    setProveedoresList(Array.isArray(datos) ? datos : []);
  };

  useEffect(() => {
    let vivo = true;
    listarProveedoresApi()
      .then((datos) => {
        if (vivo) setProveedoresList(Array.isArray(datos) ? datos : []);
      })
      .catch((e) => {
        if (vivo) setAlerta({ type: "error", message: e.message });
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const handleOpenCreate = () => {
    setSelectedProveedor(null);
    setNombre("");
    setNit("");
    setTelefono("");
    setEmail("");
    setDireccion("");
    setModalEstado("Activo");
    setCamposTocados({});
    setIntentoGuardar(false);
    setModalMode("create");
  };

  const handleOpenView = async (prov) => {
    try {
      const detalle = await consultarProveedorApi(prov.id);
      setSelectedProveedor(detalle);
      setModalMode("view");
    } catch (e) {
      setAlerta({ type: "error", message: e.message });
    }
  };

  const handleOpenEdit = (prov) => {
    setSelectedProveedor(prov);
    setNombre(prov.nombre || "");
    setNit(prov.nit || "");
    setTelefono(prov.telefono === "N/A" ? "" : prov.telefono || "");
    setEmail(prov.email === "N/A" ? "" : prov.email || "");
    setDireccion(prov.direccion === "N/A" ? "" : prov.direccion || "");
    setModalEstado(prov.estado || "Activo");
    setCamposTocados({});
    setIntentoGuardar(false);
    setModalMode("edit");
  };

  const handleCloseModal = () => {
    if (guardando) return;
    setModalMode(null);
    setSelectedProveedor(null);
  };

  const handleSaveProveedor = async (e) => {
    e.preventDefault();
    if (guardando) return;
    setIntentoGuardar(true);
    if (Object.keys(erroresCampos).length) return;

    setGuardando(true);
    try {
      const datos =
        modalMode === "edit"
          ? {
              nombre: selectedProveedor.nombre,
              nit: selectedProveedor.nit || null,
              telefono: telefono.trim() || "N/A",
              direccion: direccion.trim() || "N/A",
              email: email.trim() || "N/A",
              estado: modalEstado,
            }
          : {
              nombre: nombre.trim(),
              nit: nit.trim() || null,
              telefono: telefono.trim() || "N/A",
              direccion: direccion.trim() || "N/A",
              email: email.trim() || "N/A",
              estado: modalEstado,
            };

      if (modalMode === "edit") {
        await actualizarProveedorApi(selectedProveedor.id, datos);
      } else {
        await registrarProveedorApi(datos);
      }
      await refrescar();
      setCurrentPage(1);
      setModalMode(null);
      setSelectedProveedor(null);
      setAlerta({
        type: "success",
        message:
          modalMode === "edit"
            ? "Proveedor actualizado correctamente."
            : "Proveedor registrado correctamente.",
      });
    } catch (error) {
      setAlerta({ type: "error", message: error.message });
    } finally {
      setGuardando(false);
    }
  };

  const handleCambiarEstado = async (prov) => {
    if (cambiandoEstadoId !== null) return;
    const nuevoEstado = prov.estado === "Activo" ? "Inactivo" : "Activo";
    if (!prov.nombre || !prov.telefono || !prov.direccion || !prov.email) {
      setAlerta({
        type: "error",
        message:
          "Faltan datos del proveedor en la respuesta de FastAPI. Actualiza schemas.py y repository.py antes de cambiar su estado.",
      });
      return;
    }
    setCambiandoEstadoId(prov.id);
    try {
      await actualizarProveedorApi(prov.id, {
        nombre: prov.nombre,
        nit: prov.nit || null,
        telefono: prov.telefono,
        direccion: prov.direccion,
        email: prov.email,
        estado: nuevoEstado,
      });
      await refrescar();
      setAlerta({
        type: "success",
        message: `Proveedor ${nuevoEstado.toLowerCase()} correctamente.`,
      });
    } catch (error) {
      setAlerta({ type: "error", message: error.message });
    } finally {
      setCambiandoEstadoId(null);
    }
  };

  const filteredProveedores = useMemo(
    () =>
      [...proveedoresList]
        .sort((a, b) => Number(a.id) - Number(b.id))
        .filter((proveedor) => {
          if (filtroEstado && proveedor.estado !== filtroEstado) return false;
          const consulta = normalizarBusqueda(searchTerm.trim());
          if (!consulta) return true;
          return [
            proveedor.id,
            `#${proveedor.id}`,
            proveedor.nombre,
            proveedor.nit,
            proveedor.telefono,
            proveedor.direccion,
            proveedor.email,
            proveedor.estado,
          ].some((valor) => normalizarBusqueda(valor).includes(consulta));
        }),
    [proveedoresList, searchTerm, filtroEstado]
  );

  const totalCount = proveedoresList.length;
  const activeCount = proveedoresList.filter(
    (p) => p.estado === "Activo"
  ).length;
  const inactiveCount = proveedoresList.filter(
    (p) => p.estado === "Inactivo"
  ).length;
  const conNitCount = proveedoresList.filter((p) => Boolean(p.nit)).length;

  const indicadores = useMemo(
    () => [
      {
        title: "Total proveedores",
        value: totalCount,
        label: "Registrados en el sistema",
        icon: <Truck size={22} />,
      },
      {
        title: "Activos",
        value: activeCount,
        label: "Disponibles para compras",
        icon: <CheckCircle2 size={22} />,
      },
      {
        title: "Con NIT",
        value: conNitCount,
        label: "Identificación tributaria",
        icon: <Building2 size={22} />,
      },
      {
        title: "Inactivos",
        value: inactiveCount,
        label: "Deshabilitados",
        icon: <XCircle size={22} />,
      },
    ],
    [totalCount, activeCount, conNitCount, inactiveCount]
  );

  const porPagina = useFilasPorPagina(tableSlotRef, {
    alCambiar: () => setCurrentPage(1),
    recalcularCon: filteredProveedores.length,
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filteredProveedores.length / porPagina)
  );
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * porPagina;
  const currentProveedores = filteredProveedores.slice(
    startIndex,
    startIndex + porPagina
  );

  /* =========================================
     COLUMNAS DE TABLEGLOBAL
  ========================================= */
  const columnas = [
    {
      header: "ID",
      render: (prov) => `#${prov.id}`,
    },
    {
      header: "Proveedor",
      render: (prov) => (
        <div className="prov-ref-item-cell">
          <div className="prov-ref-avatar">
            <Building2 size={20} />
          </div>
          <div className="prov-ref-item-info">
            <strong>{prov.nombre}</strong>
          </div>
        </div>
      ),
    },
    {
      header: "NIT",
      render: (prov) => (
        <span className="prov-nit-badge">{prov.nit || "Sin NIT"}</span>
      ),
    },
    {
      header: "Teléfono",
      render: (prov) => (
        <div className="prov-icon-cell">
          <Phone size={14} />
          <span>{prov.telefono || "N/A"}</span>
        </div>
      ),
    },
    {
      header: "Dirección",
      render: (prov) => (
        <div className="prov-icon-cell">
          <MapPin size={14} />
          <span>{prov.direccion || "N/A"}</span>
        </div>
      ),
    },
    {
      header: "Email",
      render: (prov) => (
        <div className="prov-icon-cell">
          <Mail size={14} />
          <span>{prov.email || "N/A"}</span>
        </div>
      ),
    },
    {
      header: "Estado",
      render: (prov) => (
        <button
          type="button"
          className="prov-status-toggle"
          onClick={() => handleCambiarEstado(prov)}
          disabled={
            cambiandoEstadoId !== null ||
            !["Activo", "Inactivo"].includes(prov.estado)
          }
          title={
            prov.estado === "Activo"
              ? "Clic para inactivar"
              : "Clic para activar"
          }
          aria-label={`Cambiar estado de ${prov.nombre} a ${
            prov.estado === "Activo" ? "Inactivo" : "Activo"
          }`}
        >
          <span
            className={`prov-status-pill ${
              prov.estado === "Inactivo" ? "inactive" : "active"
            }`}
          >
            <span className="prov-status-dot" />
            {cambiandoEstadoId === prov.id
              ? "Guardando..."
              : prov.estado || "Sin estado"}
          </span>
        </button>
      ),
    },
    {
      header: "Acciones",
      render: (prov) => (
        <div className="prov-ref-actions">
          <button
            type="button"
            className="btn-icon view"
            title="Consultar"
            aria-label={`Consultar ${prov.nombre}`}
            onClick={() => handleOpenView(prov)}
          >
            <Eye size={16} />
          </button>
          <button
            type="button"
            className="btn-icon edit"
            title="Editar"
            aria-label={`Editar ${prov.nombre}`}
            onClick={() => handleOpenEdit(prov)}
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            className="btn-icon delete"
            title="Eliminar no disponible"
            aria-label={`Eliminar ${prov.nombre} (inhabilitado)`}
            disabled
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="ru-root ru-list-view ru-list-page proveedores-page">
      {alerta && (
        <AppAlert
          key={`${alerta.type}-${alerta.message}`}
          type={alerta.type}
          message={alerta.message}
          duration={3000}
          onClose={() => setAlerta(null)}
        />
      )}

      <div className="ru-v-header">
        <div className="ru-v-header-info">
          <div className="ru-eyebrow">MÓDULO</div>
          <h1 className="ru-v-title">Gestión de Proveedores</h1>
        </div>
      </div>

      <KpiGlobal kpis={indicadores} />

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por ID, proveedor, NIT, teléfono, dirección, email o estado..."
        searchValue={searchTerm}
        onSearchChange={(valor) => {
          setSearchTerm(valor);
          setCurrentPage(1);
        }}
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOpenCreate}
            disabled={cargando}
          >
            <Plus size={16} />
            <span>NUEVO PROVEEDOR</span>
          </button>
        }
        filters={
          <>
            <div className="prov-filtro-grupo">
              <label htmlFor="prov-filtro-estado">Estado:</label>
              <select
                id="prov-filtro-estado"
                value={filtroEstado}
                onChange={(event) => {
                  setFiltroEstado(event.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="">Todos los estados</option>
                <option value="Activo">Activo</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>

            {filtroEstado && (
              <button
                type="button"
                className="prov-limpiar-filtros"
                onClick={() => {
                  setFiltroEstado("");
                  setCurrentPage(1);
                }}
              >
                Limpiar filtros
              </button>
            )}
          </>
        }
      />

      <div className="ru-v-table-slot" ref={tableSlotRef}>
        <TableGlobal
          title="Listado de Proveedores"
          totalCount={filteredProveedores.length}
          pageInfoTop={`Página ${safeCurrentPage} de ${totalPages}`}
          columns={columnas}
          data={currentProveedores}
          currentPage={safeCurrentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          paginationText={`Mostrando ${
            filteredProveedores.length > 0 ? startIndex + 1 : 0
          }-${Math.min(
            startIndex + porPagina,
            filteredProveedores.length
          )} de ${filteredProveedores.length} registros`}
          emptyMessage={
            cargando
              ? "Cargando proveedores..."
              : "No se encontraron proveedores."
          }
        />
      </div>

      {/* =====================================
          MODAL REGISTRAR / EDITAR PROVEEDOR
      ===================================== */}
      {(modalMode === "create" || modalMode === "edit") && (
        <Modal
          titulo={
            modalMode === "create"
              ? "Registrar Proveedor"
              : "Editar Proveedor"
          }
          subtitulo={
            modalMode === "create"
              ? "NUEVO PROVEEDOR"
              : `EDITAR · PROVEEDOR #${selectedProveedor?.id}`
          }
          onClose={handleCloseModal}
          footer={
            <>
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={handleCloseModal}
                disabled={guardando}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="proveedor-form"
                className="btn-submit-custom"
                disabled={guardando}
              >
                {guardando
                  ? "Guardando..."
                  : modalMode === "create"
                    ? "Registrar"
                    : "Guardar cambios"}
              </button>
            </>
          }
        >
          <form id="proveedor-form" onSubmit={handleSaveProveedor} noValidate>
            <div className="prov-form-body-custom">
              <div className="prov-section-divider">Datos de la empresa</div>

              <div className="prov-form-row-2">
                <div className="prov-field-group">
                  <label htmlFor="prov-nombre">Razón Social / Nombre *</label>
                  <input
                    id="prov-nombre"
                    type="text"
                    placeholder="Ej: Textiles SA"
                    value={nombre}
                    onChange={(e) => {
                      if (esEdicion) return;
                      setNombre(e.target.value);
                      tocarCampo("nombre");
                    }}
                    onBlur={() => {
                      if (!esEdicion) tocarCampo("nombre");
                    }}
                    aria-invalid={!esEdicion && Boolean(mostrarError("nombre"))}
                    readOnly={esEdicion}
                    disabled={esEdicion}
                    title={
                      esEdicion
                        ? "La razón social no se puede modificar"
                        : undefined
                    }
                    required={!esEdicion}
                    minLength={2}
                    maxLength={150}
                  />
                  {!esEdicion && <CampoError mensaje={mostrarError("nombre")} />}
                </div>

                <div className="prov-field-group">
                  <label htmlFor="prov-nit">NIT de la empresa</label>
                  <input
                    id="prov-nit"
                    type="text"
                    placeholder={esEdicion && !nit ? "Sin NIT" : "Ej: 900123456-7"}
                    value={nit}
                    onChange={(e) => {
                      if (esEdicion) return;
                      setNit(e.target.value);
                      tocarCampo("nit");
                    }}
                    onBlur={() => {
                      if (!esEdicion) tocarCampo("nit");
                    }}
                    aria-invalid={!esEdicion && Boolean(mostrarError("nit"))}
                    readOnly={esEdicion}
                    disabled={esEdicion}
                    title={
                      esEdicion ? "El NIT no se puede modificar" : undefined
                    }
                    maxLength={30}
                  />
                  {!esEdicion && <CampoError mensaje={mostrarError("nit")} />}
                </div>
              </div>

              <div className="prov-section-divider">
                Información de contacto
              </div>

              <div className="prov-field-group full">
                <label htmlFor="prov-direccion">Dirección</label>
                <input
                  id="prov-direccion"
                  type="text"
                  placeholder="Ej: Medellín, Antioquia"
                  value={direccion}
                  onChange={(e) => {
                    setDireccion(e.target.value);
                    tocarCampo("direccion");
                  }}
                  onBlur={() => tocarCampo("direccion")}
                  aria-invalid={Boolean(mostrarError("direccion"))}
                />
                <CampoError mensaje={mostrarError("direccion")} />
              </div>

              <div className="prov-form-row-2">
                <div className="prov-field-group">
                  <label htmlFor="prov-telefono">Teléfono</label>
                  <input
                    id="prov-telefono"
                    type="tel"
                    placeholder="+57 300 123 4567"
                    value={telefono}
                    onChange={(e) => {
                      setTelefono(e.target.value);
                      tocarCampo("telefono");
                    }}
                    onBlur={() => tocarCampo("telefono")}
                    aria-invalid={Boolean(mostrarError("telefono"))}
                  />
                  <CampoError mensaje={mostrarError("telefono")} />
                </div>

                <div className="prov-field-group">
                  <label htmlFor="prov-email">Correo electrónico</label>
                  <input
                    id="prov-email"
                    type="email"
                    placeholder="ventas@empresa.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      tocarCampo("email");
                    }}
                    onBlur={() => tocarCampo("email")}
                    aria-invalid={Boolean(mostrarError("email"))}
                  />
                  <CampoError mensaje={mostrarError("email")} />
                </div>
              </div>

              <div className="prov-section-divider">Estado</div>

              <div className="prov-estado-opciones">
                {["Activo", "Inactivo"].map((estadoItem) => (
                  <button
                    key={estadoItem}
                    type="button"
                    className={`prov-estado-opcion ${
                      modalEstado === estadoItem ? "activo" : ""
                    }`}
                    onClick={() => setModalEstado(estadoItem)}
                  >
                    <span className="prov-estado-opcion-info">
                      <span
                        className={`prov-punto ${
                          estadoItem === "Activo" ? "verde" : "rojo"
                        }`}
                      />
                      <span>{estadoItem}</span>
                    </span>
                    {modalEstado === estadoItem && <CheckCircle2 size={16} />}
                  </button>
                ))}
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* =====================================
          MODAL CONSULTAR PROVEEDOR
      ===================================== */}
      {modalMode === "view" && selectedProveedor && (
        <Modal
          titulo="Consultar Proveedor"
          subtitulo={`PROVEEDOR #${selectedProveedor.id}`}
          onClose={handleCloseModal}
          footer={
            <>
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={handleCloseModal}
              >
                Cerrar
              </button>
              <button
                type="button"
                className="btn-submit-custom"
                onClick={() => handleOpenEdit(selectedProveedor)}
              >
                Editar
              </button>
            </>
          }
        >
          <div className="prov-form-body-custom">
            <div className="prov-view-hero-card">
              <div className="prov-view-avatar">
                <Building2 size={28} />
              </div>
              <div className="prov-view-hero-details">
                <h3>{selectedProveedor.nombre}</h3>
                <p>
                  {selectedProveedor.nit || "Sin NIT"} ·{" "}
                  {selectedProveedor.estado}
                </p>
              </div>
            </div>

            <div className="prov-view-details-table">
              <div className="prov-view-row">
                <span className="lbl">
                  <Building2 size={15} />
                  <span>NIT</span>
                </span>
                <span className="val">
                  {selectedProveedor.nit || "Sin NIT"}
                </span>
              </div>
              <div className="prov-view-row">
                <span className="lbl">
                  <Phone size={15} />
                  <span>Teléfono</span>
                </span>
                <span className="val">{selectedProveedor.telefono}</span>
              </div>
              <div className="prov-view-row">
                <span className="lbl">
                  <Mail size={15} />
                  <span>Correo electrónico</span>
                </span>
                <span className="val">{selectedProveedor.email}</span>
              </div>
              <div className="prov-view-row">
                <span className="lbl">
                  <MapPin size={15} />
                  <span>Dirección</span>
                </span>
                <span className="val">{selectedProveedor.direccion}</span>
              </div>
              <div className="prov-view-row">
                <span className="lbl">
                  <span>Estado</span>
                </span>
                <span className="val">{selectedProveedor.estado}</span>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}