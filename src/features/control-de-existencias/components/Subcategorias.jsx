import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  Eye,
  FolderOpen,
  Layers3,
  Pencil,
  Plus,
  Shapes,
  Trash2,
  X,
  XCircle,
} from "lucide-react";

import TableGlobal from "../../../components/ui/TableGlobal";
import KpiGlobal from "../../../components/ui/KpiGlobal";
import AppAlert from "../../../components/ui/AppAlert";
import FiltrarBuscarGlobal from "../../../components/ui/FiltrarBuscarGlobal";
import useFilasPorPagina from "../../../components/hooks/useFilasPorPagina";

import "../../../styles/kpiglobal.css";
import "./Subcategorias.css";

import {
  listarSubcategoriasApi,
  consultarSubcategoriaApi,
  registrarSubcategoriaApi,
  actualizarSubcategoriaApi,
  cambiarEstadoSubcategoriaApi,
  listarCategoriasSubcategoriasApi,
} from "../services/subcategoriaService";

const inicial = { nombre: "", icono: "", id_categoria: "", estado: true };

const normalizar = (valor) =>
  String(valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const etiquetaEstado = (estado) => (estado ? "Activo" : "Inactivo");

const validarNombre = (valor) => {
  const nombre = valor.trim();
  if (!nombre) return "El nombre es obligatorio.";
  if (nombre.length < 2) return "El nombre debe tener mínimo 2 caracteres.";
  if (nombre.length > 150) return "Máximo 150 caracteres.";
  if (!/[a-záéíóúüñ]/i.test(nombre)) return "El nombre debe contener letras.";
  if (!/^[\p{L}\p{N} .,'’()/-]+$/u.test(nombre)) {
    return "No se permiten símbolos especiales.";
  }
  return "";
};

const validarIcono = (valor) => {
  const icono = valor.trim();
  if (icono.length > 100) return "Máximo 100 caracteres.";
  if (icono && !/^[a-zA-Z0-9_-]+$/.test(icono)) {
    return "Usa solo letras, números, guiones o guion bajo.";
  }
  return "";
};

function extraerCategorias(respuesta) {
  const registros = Array.isArray(respuesta)
    ? respuesta
    : [
        respuesta?.items,
        respuesta?.categorias,
        respuesta?.data,
        respuesta?.resultados,
        respuesta?.registros,
      ].find(Array.isArray) || [];
  return registros
    .map((c) => ({
      id: Number(c.id_categoria ?? c.id),
      nombre: String(c.nombre ?? c.nombre_categoria ?? ""),
      estado: c.estado,
    }))
    .filter((c) => Number.isInteger(c.id) && c.id > 0 && c.nombre);
}

/* =========================================
   COMPONENTE MODAL (ESTÉTICA INSUMOS)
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
      className="sub-modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="sub-modal sub-form-modal-custom"
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
      >
        <div className="sub-modal-header">
          <div>
            {subtitulo && (
              <span className="sub-modal-eyebrow">{subtitulo}</span>
            )}
            <h2 className="sub-modal-title">{titulo}</h2>
          </div>
          <button
            type="button"
            className="sub-close-button"
            aria-label="Cerrar ventana"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {children}

        {footer && (
          <div className="sub-custom-modal-footer">{footer}</div>
        )}
      </div>
    </div>,
    document.body
  );
}

function CampoError({ mensaje }) {
  if (!mensaje) return null;
  return (
    <small className="sub-field-error" role="alert">
      {mensaje}
    </small>
  );
}

/* =========================================
   COMPONENTE PRINCIPAL
========================================= */
export default function Subcategorias() {
  const [registros, setRegistros] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [alerta, setAlerta] = useState(null);

  const [buscar, setBuscar] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("");
  const [pagina, setPagina] = useState(1);
  const tableSlotRef = useRef(null);

  const [modal, setModal] = useState(null);
  const [seleccionada, setSeleccionada] = useState(null);
  const [formulario, setFormulario] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [cambiandoId, setCambiandoId] = useState(null);
  const [tocados, setTocados] = useState({});
  const [intentoGuardar, setIntentoGuardar] = useState(false);

  useEffect(() => {
    let vigente = true;
    Promise.allSettled([
      listarSubcategoriasApi(),
      listarCategoriasSubcategoriasApi(),
    ])
      .then((resultados) => {
        if (!vigente) return;
        const [sub, cat] = resultados;
        if (sub.status === "fulfilled") {
          setRegistros(Array.isArray(sub.value) ? sub.value : []);
        } else {
          setAlerta({ type: "error", message: sub.reason.message });
        }
        if (cat.status === "fulfilled") {
          setCategorias(extraerCategorias(cat.value));
        } else {
          setAlerta({
            type: "error",
            message:
              "No se pudo cargar el catálogo de categorías. Revisa GET /api/categorias.",
          });
        }
      })
      .finally(() => {
        if (vigente) setCargando(false);
      });
    return () => {
      vigente = false;
    };
  }, []);

  async function refrescar() {
    const lista = await listarSubcategoriasApi();
    setRegistros(Array.isArray(lista) ? lista : []);
  }

  const categoriasDisponibles = useMemo(() => {
    const mapa = new Map(categorias.map((c) => [c.id, c]));
    registros.forEach((s) => {
      const id = Number(s.id_categoria);
      if (!mapa.has(id) && id > 0) {
        mapa.set(id, {
          id,
          nombre: s.categoria_nombre || `Categoría #${id}`,
          estado: "Activo",
        });
      }
    });
    return [...mapa.values()].sort((a, b) => a.id - b.id);
  }, [categorias, registros]);

  const nombreCategoriaDe = (subcategoria) =>
    subcategoria.categoria_nombre ||
    categoriasDisponibles.find(
      (c) => c.id === Number(subcategoria.id_categoria)
    )?.nombre ||
    `Categoría #${subcategoria.id_categoria}`;

  const filtradas = useMemo(
    () =>
      registros
        .filter((s) => {
          if (
            filtroCategoria &&
            Number(s.id_categoria) !== Number(filtroCategoria)
          ) {
            return false;
          }
          if (
            filtroEstado !== "" &&
            Boolean(s.estado) !== (filtroEstado === "true")
          ) {
            return false;
          }
          if (!buscar.trim()) return true;
          const texto = normalizar(buscar.trim());
          const nombreCategoria = nombreCategoriaDe(s);
          return [
            s.id,
            `#${s.id}`,
            s.nombre,
            s.icono,
            nombreCategoria,
            s.id_categoria,
            etiquetaEstado(s.estado),
          ].some((valor) => normalizar(valor).includes(texto));
        })
        .sort((a, b) => Number(a.id) - Number(b.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nombreCategoriaDe depende de categoriasDisponibles, que ya está en las dependencias
    [registros, buscar, filtroCategoria, filtroEstado, categoriasDisponibles]
  );

  // Filas por página según el alto disponible (sin scroll en la tabla)
  const porPagina = useFilasPorPagina(tableSlotRef, {
    alCambiar: () => setPagina(1),
    recalcularCon: filtradas.length,
  });
  const paginas = Math.max(1, Math.ceil(filtradas.length / porPagina));
  const paginaActual = Math.min(pagina, paginas);
  const desde = (paginaActual - 1) * porPagina;
  const visibles = filtradas.slice(desde, desde + porPagina);

  const activos = registros.filter((s) => s.estado === true).length;
  const inactivos = registros.length - activos;

  const indicadores = useMemo(
    () => [
      {
        title: "Total subcategorías",
        value: registros.length,
        label: "Registradas en el catálogo",
        icon: <Layers3 size={22} />,
      },
      {
        title: "Activas",
        value: activos,
        label: "Disponibles para uso",
        icon: <CheckCircle2 size={22} />,
      },
      {
        title: "Categorías",
        value: categoriasDisponibles.length,
        label: "Asociadas al catálogo",
        icon: <FolderOpen size={22} />,
      },
      {
        title: "Inactivas",
        value: inactivos,
        label: "Deshabilitadas",
        icon: <XCircle size={22} />,
      },
    ],
    [registros.length, activos, inactivos, categoriasDisponibles.length]
  );

  const erroresFormulario = useMemo(() => {
    const errores = {};
    errores.nombre = validarNombre(formulario.nombre);
    errores.icono = validarIcono(formulario.icono);
    const categoria = categoriasDisponibles.find(
      (c) => c.id === Number(formulario.id_categoria)
    );
    errores.id_categoria = !formulario.id_categoria
      ? "Selecciona una categoría."
      : !categoria
        ? "La categoría seleccionada no existe."
        : "";
    if (!errores.nombre && !errores.id_categoria) {
      const repetida = registros.some(
        (s) =>
          Number(s.id_categoria) === Number(formulario.id_categoria) &&
          normalizar(s.nombre) === normalizar(formulario.nombre) &&
          (modal !== "editar" || Number(s.id) !== Number(seleccionada?.id))
      );
      if (repetida) {
        errores.nombre =
          "Ya existe una subcategoría con este nombre en la categoría seleccionada.";
      }
    }
    return errores;
  }, [formulario, categoriasDisponibles, registros, modal, seleccionada]);

  const mostrarError = (campo) =>
    tocados[campo] || intentoGuardar ? erroresFormulario[campo] : "";

  const cambiarCampo = (campo, valor) => {
    setFormulario((prev) => ({ ...prev, [campo]: valor }));
    setTocados((prev) => ({ ...prev, [campo]: true }));
  };

  const cerrar = () => {
    if (!guardando) {
      setModal(null);
      setSeleccionada(null);
    }
  };

  const abrirNuevo = () => {
    setSeleccionada(null);
    setFormulario({ ...inicial });
    setTocados({});
    setIntentoGuardar(false);
    setModal("crear");
  };

  const abrirEditar = (s) => {
    setSeleccionada(s);
    setFormulario({
      nombre: s.nombre || "",
      icono: s.icono || "",
      id_categoria: String(s.id_categoria),
      estado: Boolean(s.estado),
    });
    setTocados({});
    setIntentoGuardar(false);
    setModal("editar");
  };

  const abrirConsultar = async (s) => {
    try {
      const detalle = await consultarSubcategoriaApi(s.id);
      setSeleccionada(detalle);
      setModal("consultar");
    } catch (e) {
      setAlerta({ type: "error", message: e.message });
    }
  };

  async function guardar(e) {
    e.preventDefault();
    if (guardando) return;
    setIntentoGuardar(true);
    if (Object.values(erroresFormulario).some(Boolean)) return;

    const nombre = formulario.nombre.trim();
    const datos = {
      nombre,
      icono: formulario.icono.trim() || null,
      id_categoria: Number(formulario.id_categoria),
      estado: formulario.estado,
    };
    const esEdicion = modal === "editar";
    setGuardando(true);

    try {
      if (esEdicion) {
        await actualizarSubcategoriaApi(seleccionada.id, datos);
      } else {
        await registrarSubcategoriaApi(datos);
      }
      await refrescar();
      setPagina(1);
      setModal(null);
      setSeleccionada(null);
      setAlerta({
        type: "success",
        message: esEdicion
          ? "Subcategoría actualizada correctamente."
          : "Subcategoría registrada correctamente.",
      });
    } catch (error) {
      setAlerta({ type: "error", message: error.message });
    } finally {
      setGuardando(false);
    }
  }

  async function cambiarEstado(s) {
    if (cambiandoId !== null) return;
    setCambiandoId(s.id);
    try {
      await cambiarEstadoSubcategoriaApi(s.id, !s.estado);
      await refrescar();
      setAlerta({
        type: "success",
        message: `Subcategoría ${s.estado ? "inactivada" : "activada"} correctamente.`,
      });
    } catch (error) {
      setAlerta({ type: "error", message: error.message });
    } finally {
      setCambiandoId(null);
    }
  }

  /* =========================================
     COLUMNAS DE TABLEGLOBAL (IGUAL A INSUMOS)
  ========================================= */
  const columnas = [
    {
      header: "ID",
      render: (s) => `#${s.id}`,
    },
    {
      header: "Subcategoría",
      render: (s) => (
        <div className="sub-ref-item-cell">
          <div className="sub-ref-avatar">
            <Layers3 size={20} />
          </div>
          <div className="sub-ref-item-info">
            <strong>{s.nombre}</strong>
          </div>
        </div>
      ),
    },
    {
      header: "Categoría",
      render: (s) => (
        <span className="sub-chip-cat">
          <FolderOpen size={13} />
          <span>{nombreCategoriaDe(s)}</span>
        </span>
      ),
    },
    {
      header: "Icono",
      render: (s) => (
        <div className="sub-icon-cell">
          <Shapes size={15} />
          <span>{s.icono || "Sin icono"}</span>
        </div>
      ),
    },
    {
      header: "Estado",
      render: (s) => (
        <button
          type="button"
          className="sub-status-toggle"
          title={s.estado ? "Cambiar a Inactivo" : "Cambiar a Activo"}
          disabled={cambiandoId !== null}
          onClick={() => cambiarEstado(s)}
        >
          <span
            className={`sub-status-pill ${s.estado ? "active" : "inactive"}`}
          >
            <span className="sub-status-dot" />
            {cambiandoId === s.id
              ? "Guardando..."
              : etiquetaEstado(s.estado)}
          </span>
        </button>
      ),
    },
    {
      header: "Acciones",
      render: (s) => (
        <div className="sub-ref-actions">
          <button
            type="button"
            className="btn-icon view"
            title="Consultar"
            aria-label={`Consultar ${s.nombre}`}
            onClick={() => abrirConsultar(s)}
          >
            <Eye size={16} />
          </button>
          <button
            type="button"
            className="btn-icon edit"
            title="Editar"
            aria-label={`Editar ${s.nombre}`}
            onClick={() => abrirEditar(s)}
          >
            <Pencil size={16} />
          </button>
          <button
            type="button"
            className="btn-icon delete"
            title="Eliminar no disponible"
            aria-label={`Eliminar ${s.nombre} (inhabilitado)`}
            disabled
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="ru-root ru-list-view ru-list-page subcategorias-page">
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
          <h1 className="ru-v-title">Gestión de Subcategorías</h1>
        </div>
      </div>

      <KpiGlobal kpis={indicadores} />

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por ID, nombre, categoría, icono o estado..."
        searchValue={buscar}
        onSearchChange={(valor) => {
          setBuscar(valor);
          setPagina(1);
        }}
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={abrirNuevo}
            disabled={cargando}
          >
            <Plus size={16} />
            <span>NUEVA SUBCATEGORÍA</span>
          </button>
        }
        filters={
          <>
            <div className="sub-filtro-grupo">
              <label htmlFor="sub-filtro-categoria">Categoría:</label>
              <select
                id="sub-filtro-categoria"
                value={filtroCategoria}
                onChange={(event) => {
                  setFiltroCategoria(event.target.value);
                  setPagina(1);
                }}
              >
                <option value="">Todas las categorías</option>
                {categoriasDisponibles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div className="sub-filtro-grupo">
              <label htmlFor="sub-filtro-estado">Estado:</label>
              <select
                id="sub-filtro-estado"
                value={filtroEstado}
                onChange={(event) => {
                  setFiltroEstado(event.target.value);
                  setPagina(1);
                }}
              >
                <option value="">Todos los estados</option>
                <option value="true">Activo</option>
                <option value="false">Inactivo</option>
              </select>
            </div>

            {(filtroCategoria || filtroEstado) && (
              <button
                type="button"
                className="sub-limpiar-filtros"
                onClick={() => {
                  setFiltroCategoria("");
                  setFiltroEstado("");
                  setPagina(1);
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
          title="Listado de Subcategorías"
          totalCount={filtradas.length}
          pageInfoTop={`Página ${paginaActual} de ${paginas}`}
          columns={columnas}
          data={visibles}
          currentPage={paginaActual}
          totalPages={paginas}
          onPageChange={setPagina}
          paginationText={`Mostrando ${
            filtradas.length ? desde + 1 : 0
          }-${Math.min(desde + porPagina, filtradas.length)} de ${
            filtradas.length
          } registros`}
          emptyMessage={
            cargando
              ? "Cargando subcategorías..."
              : "No se encontraron subcategorías."
          }
        />
      </div>

      {/* =====================================
          REGISTRAR / EDITAR SUBCATEGORÍA
      ===================================== */}
      {(modal === "crear" || modal === "editar") && (
        <Modal
          titulo={
            modal === "crear"
              ? "Registrar Subcategoría"
              : "Editar Subcategoría"
          }
          subtitulo={
            modal === "crear"
              ? "NUEVA SUBCATEGORÍA"
              : `EDITAR · SUBCATEGORÍA #${seleccionada?.id}`
          }
          onClose={cerrar}
          footer={
            <>
              <button
                type="button"
                className="btn-cancel-custom"
                disabled={guardando}
                onClick={cerrar}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="subcategorias-form"
                className="btn-submit-custom"
                disabled={guardando}
              >
                {guardando
                  ? "Guardando..."
                  : modal === "crear"
                    ? "Registrar"
                    : "Guardar cambios"}
              </button>
            </>
          }
        >
          <form id="subcategorias-form" onSubmit={guardar} noValidate>
            <div className="sub-form-body-custom">
              <div className="sub-section-divider">
                Información de la subcategoría
              </div>

              <div className="sub-field-group full">
                <label htmlFor="sub-nombre">Nombre *</label>
                <input
                  id="sub-nombre"
                  required
                  minLength={2}
                  maxLength={150}
                  placeholder="Ej: Camisetas Urbanas"
                  value={formulario.nombre}
                  onChange={(e) => cambiarCampo("nombre", e.target.value)}
                  onBlur={() =>
                    setTocados((prev) => ({ ...prev, nombre: true }))
                  }
                  aria-invalid={Boolean(mostrarError("nombre"))}
                />
                <CampoError mensaje={mostrarError("nombre")} />
              </div>

              <div className="sub-form-row-2">
                <div className="sub-field-group">
                  <label htmlFor="sub-categoria">Categoría *</label>
                  <select
                    id="sub-categoria"
                    required
                    value={formulario.id_categoria}
                    onChange={(e) =>
                      cambiarCampo("id_categoria", e.target.value)
                    }
                    onBlur={() =>
                      setTocados((prev) => ({ ...prev, id_categoria: true }))
                    }
                    aria-invalid={Boolean(mostrarError("id_categoria"))}
                  >
                    <option value="">Seleccionar categoría</option>
                    {categoriasDisponibles.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                  <CampoError mensaje={mostrarError("id_categoria")} />
                </div>

                <div className="sub-field-group">
                  <label htmlFor="sub-icono">Icono</label>
                  <input
                    id="sub-icono"
                    maxLength={100}
                    placeholder="Ej: shirt"
                    value={formulario.icono}
                    onChange={(e) => cambiarCampo("icono", e.target.value)}
                    onBlur={() =>
                      setTocados((prev) => ({ ...prev, icono: true }))
                    }
                    aria-invalid={Boolean(mostrarError("icono"))}
                  />
                  <CampoError mensaje={mostrarError("icono")} />
                </div>
              </div>

              <div className="sub-section-divider">Estado</div>

              <div className="sub-estado-opciones">
                {[true, false].map((valor) => (
                  <button
                    key={String(valor)}
                    type="button"
                    className={`sub-estado-opcion ${
                      formulario.estado === valor ? "activo" : ""
                    }`}
                    onClick={() => cambiarCampo("estado", valor)}
                  >
                    <span className="sub-estado-opcion-info">
                      <span
                        className={`sub-punto ${valor ? "verde" : "rojo"}`}
                      />
                      <span>{etiquetaEstado(valor)}</span>
                    </span>
                    {formulario.estado === valor && <CheckCircle2 size={16} />}
                  </button>
                ))}
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* =====================================
          CONSULTAR SUBCATEGORÍA
      ===================================== */}
      {modal === "consultar" && seleccionada && (
        <Modal
          titulo="Consultar Subcategoría"
          subtitulo={`SUBCATEGORÍA #${seleccionada.id}`}
          onClose={cerrar}
          footer={
            <>
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={cerrar}
              >
                Cerrar
              </button>
              <button
                type="button"
                className="btn-submit-custom"
                onClick={() => abrirEditar(seleccionada)}
              >
                Editar
              </button>
            </>
          }
        >
          <div className="sub-form-body-custom">
            <div className="sub-view-hero-card">
              <div className="sub-view-avatar">
                <Layers3 size={28} />
              </div>
              <div className="sub-view-hero-details">
                <h3>{seleccionada.nombre}</h3>
                <p>
                  {nombreCategoriaDe(seleccionada)} ·{" "}
                  {etiquetaEstado(seleccionada.estado)}
                </p>
              </div>
            </div>

            <div className="sub-view-details-table">
              <div className="sub-view-row">
                <span className="lbl">ID</span>
                <span className="val">#{seleccionada.id}</span>
              </div>
              <div className="sub-view-row">
                <span className="lbl">Categoría</span>
                <span className="val">{nombreCategoriaDe(seleccionada)}</span>
              </div>
              <div className="sub-view-row">
                <span className="lbl">Icono</span>
                <span className="val">
                  {seleccionada.icono || "Sin icono"}
                </span>
              </div>
              <div className="sub-view-row">
                <span className="lbl">Estado</span>
                <span className="val">
                  {etiquetaEstado(seleccionada.estado)}
                </span>
              </div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}