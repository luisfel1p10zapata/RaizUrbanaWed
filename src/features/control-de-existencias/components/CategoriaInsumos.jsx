import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Layers,
  Pencil,
  Plus,
  Power,
  Tags,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

import AppAlert from '../../../components/ui/AppAlert';
import ConfirmModal from '../../../components/ui/ConfirmModal';
import FiltrarBuscarGlobal from '../../../components/ui/FiltrarBuscarGlobal';
import KpiGlobal from '../../../components/ui/KpiGlobal';
import TableGlobal from '../../../components/ui/TableGlobal';

import {
  actualizarCategoriaInsumoApi,
  cambiarEstadoCategoriaInsumoApi,
  eliminarCategoriaInsumoApi,
  listarCategoriasInsumosApi,
  registrarCategoriaInsumoApi,
} from '../services/categoriaInsumoService';
import {
  buscarDuplicadoPorNombre,
  limpiarEspacios,
  validarNombreConLetra,
} from '../validations/insumosValidations';

import '../../../styles/kpiglobal.css';
import './Insumos.css';
import './CategoriaInsumos.css';

const FILAS_POR_PAGINA = 5;

function normalizarCategoria(categoria) {
  return {
    id: categoria.id_categoria_insumo ?? categoria.idCategoriaInsumo,
    nombre: categoria.nombre ?? '',
    estado: categoria.estado ?? 'Activo',
    cantidadInsumos: Number(
      categoria.cantidad_insumos ?? categoria.cantidadInsumos ?? 0
    ),
  };
}

function Modal({ titulo, subtitulo, onClose, children }) {
  useEffect(() => {
    const cerrarConEscape = (evento) => {
      if (evento.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', cerrarConEscape);
    return () => window.removeEventListener('keydown', cerrarConEscape);
  }, [onClose]);

  return (
    <div className="ins-modal-overlay" onMouseDown={onClose}>
      <div
        className="ins-modal ins-form-modal-custom cat-ins-modal"
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onMouseDown={(evento) => evento.stopPropagation()}
      >
        <div className="ins-modal-header">
          <div>
            {subtitulo && <span className="ins-modal-eyebrow">{subtitulo}</span>}
            <h2 className="ins-modal-title">{titulo}</h2>
          </div>

          <button
            type="button"
            className="ins-close-button"
            aria-label="Cerrar ventana"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

function EstadoPill({ estado }) {
  return (
    <span className={`ins-status-pill ${estado === 'Activo' ? 'active' : 'inactive'}`}>
      <span className="ins-status-dot" />
      {estado}
    </span>
  );
}

export default function CategoriaInsumos() {
  const [categorias, setCategorias] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('');
  const [pagina, setPagina] = useState(1);

  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [procesando, setProcesando] = useState(false);

  // registrar | editar | consultar | estado | eliminar | relacionada
  const [modal, setModal] = useState(null);
  const [seleccionada, setSeleccionada] = useState(null);
  const [nombre, setNombre] = useState('');
  const [campoTocado, setCampoTocado] = useState(false);
  const [intentoGuardar, setIntentoGuardar] = useState(false);
  const [errorModal, setErrorModal] = useState('');

  const [alerta, setAlerta] = useState(null);

  const cargarCategorias = useCallback(async () => {
    const resultado = await listarCategoriasInsumosApi();

    if (!Array.isArray(resultado)) {
      throw new Error('El servidor devolvió una respuesta inesperada.');
    }

    setCategorias(resultado.map(normalizarCategoria));
  }, []);

  useEffect(() => {
    let activo = true;

    listarCategoriasInsumosApi()
      .then((resultado) => {
        if (!activo) return;

        if (!Array.isArray(resultado)) {
          throw new Error('El servidor devolvió una respuesta inesperada.');
        }

        setCategorias(resultado.map(normalizarCategoria));
      })
      .catch((error) => {
        if (!activo) return;

        const mensaje = error.message || 'No fue posible cargar las categorías.';
        setErrorCarga(mensaje);
        setAlerta({ type: 'error', message: mensaje });
      })
      .finally(() => {
        if (activo) setCargando(false);
      });

    return () => {
      activo = false;
    };
  }, []);

  const recargarDespuesDeCambio = async (mensaje, tipo = 'success') => {
    try {
      await cargarCategorias();
      setErrorCarga('');
      setAlerta({ type: tipo, message: mensaje });
    } catch {
      setAlerta({
        type: 'error',
        message:
          'El cambio se guardó, pero no fue posible actualizar la lista. Recarga la página.',
      });
    }
  };

  const categoriasFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLocaleLowerCase('es');

    return categorias.filter((categoria) => {
      const coincideBusqueda =
        !texto ||
        String(categoria.id).includes(texto) ||
        categoria.nombre.toLocaleLowerCase('es').includes(texto);

      const coincideEstado = !filtroEstado || categoria.estado === filtroEstado;

      return coincideBusqueda && coincideEstado;
    });
  }, [categorias, busqueda, filtroEstado]);

  const totalPaginas = Math.max(
    1,
    Math.ceil(categoriasFiltradas.length / FILAS_POR_PAGINA)
  );
  const paginaActual = Math.min(pagina, totalPaginas);
  const inicio = (paginaActual - 1) * FILAS_POR_PAGINA;
  const categoriasPagina = categoriasFiltradas.slice(
    inicio,
    inicio + FILAS_POR_PAGINA
  );

  const indicadores = [
    {
      title: 'Total categorías',
      value: categorias.length,
      label: 'Registradas',
      icon: <Tags size={22} />,
    },
    {
      title: 'Activas',
      value: categorias.filter((c) => c.estado === 'Activo').length,
      label: 'Disponibles para insumos',
      icon: <CheckCircle2 size={22} />,
    },
    {
      title: 'Inactivas',
      value: categorias.filter((c) => c.estado === 'Inactivo').length,
      label: 'Fuera de uso',
      icon: <XCircle size={22} />,
    },
    {
      title: 'Con insumos',
      value: categorias.filter((c) => c.cantidadInsumos > 0).length,
      label: 'Tienen insumos asociados',
      icon: <Layers size={22} />,
    },
  ];

  // Validación en tiempo real: formato + duplicado en la lista cargada.
  const errorFormato = validarNombreConLetra(nombre, { min: 2, max: 80 });
  const duplicada =
    !errorFormato &&
    buscarDuplicadoPorNombre(categorias, nombre, {
      idIgnorado: modal === 'editar' ? seleccionada?.id : undefined,
    });
  const errorNombre =
    errorFormato || (duplicada ? `Ya existe la categoría «${duplicada.nombre}».` : '');
  const mostrarErrorNombre = (campoTocado || intentoGuardar) && errorNombre;

  const cerrarModal = useCallback(() => {
    if (procesando) return;

    setModal(null);
    setSeleccionada(null);
    setNombre('');
    setCampoTocado(false);
    setIntentoGuardar(false);
    setErrorModal('');
  }, [procesando]);

  const abrir = (tipo, categoria = null) => {
    setSeleccionada(categoria);
    setNombre(tipo === 'editar' && categoria ? categoria.nombre : '');
    setCampoTocado(false);
    setIntentoGuardar(false);
    setErrorModal('');

    // Una categoría con insumos no se elimina: se ofrece inactivarla.
    if (tipo === 'eliminar' && categoria?.cantidadInsumos > 0) {
      setModal('relacionada');
      return;
    }

    setModal(tipo);
  };

  const guardar = async (evento) => {
    evento.preventDefault();
    setIntentoGuardar(true);
    setCampoTocado(true);
    setErrorModal('');

    if (errorNombre || procesando) return;

    const esEdicion = modal === 'editar' && seleccionada;
    const nombreLimpio = limpiarEspacios(nombre);

    if (esEdicion && nombreLimpio === seleccionada.nombre) {
      setErrorModal('No hay cambios para guardar.');
      return;
    }

    setProcesando(true);

    try {
      if (esEdicion) {
        await actualizarCategoriaInsumoApi(seleccionada.id, { nombre: nombreLimpio });
      } else {
        await registrarCategoriaInsumoApi({ nombre: nombreLimpio });
      }

      setModal(null);
      setSeleccionada(null);
      setNombre('');
      setPagina(1);

      await recargarDespuesDeCambio(
        esEdicion
          ? 'Categoría actualizada correctamente.'
          : 'Categoría registrada correctamente.',
        esEdicion ? 'info' : 'success'
      );
    } catch (error) {
      setErrorModal(error.message || 'No fue posible guardar la categoría.');
    } finally {
      setProcesando(false);
    }
  };

  const confirmarEstado = async () => {
    if (!seleccionada || procesando) return;

    const nuevoEstado = seleccionada.estado === 'Activo' ? 'Inactivo' : 'Activo';

    setProcesando(true);

    try {
      await cambiarEstadoCategoriaInsumoApi(seleccionada.id, nuevoEstado);

      setModal(null);
      setSeleccionada(null);

      await recargarDespuesDeCambio(
        nuevoEstado === 'Activo'
          ? 'Categoría activada correctamente.'
          : 'Categoría inactivada correctamente.',
        'warning'
      );
    } catch (error) {
      setModal(null);
      setAlerta({
        type: 'error',
        message: error.message || 'No fue posible cambiar el estado.',
      });
    } finally {
      setProcesando(false);
    }
  };

  const confirmarEliminacion = async () => {
    if (!seleccionada || procesando) return;

    setProcesando(true);

    try {
      await eliminarCategoriaInsumoApi(seleccionada.id);

      setModal(null);
      setSeleccionada(null);

      await recargarDespuesDeCambio('Categoría eliminada correctamente.', 'error');
    } catch (error) {
      // Si otro usuario la asoció mientras tanto, el backend responde 409.
      if (error.status === 409) {
        setModal('relacionada');
        setErrorModal(error.message);
      } else {
        setModal(null);
        setAlerta({
          type: 'error',
          message: error.message || 'No fue posible eliminar la categoría.',
        });
      }

      try {
        await cargarCategorias();
      } catch {
        // Se conserva la lista actual.
      }
    } finally {
      setProcesando(false);
    }
  };

  const columnas = [
    {
      header: 'ID',
      render: (categoria) => `#${categoria.id}`,
    },
    {
      header: 'Categoría',
      render: (categoria) => (
        <div className="ins-ref-item-info">
          <strong>{categoria.nombre}</strong>
        </div>
      ),
    },
    {
      header: 'Insumos asociados',
      render: (categoria) => (
        <span className="cat-ins-contador">{categoria.cantidadInsumos}</span>
      ),
    },
    {
      header: 'Estado',
      render: (categoria) => (
        <button
          type="button"
          className="ins-status-toggle"
          title="Cambiar estado"
          disabled={procesando}
          onClick={() => abrir('estado', categoria)}
        >
          <EstadoPill estado={categoria.estado} />
        </button>
      ),
    },
    {
      header: 'Acciones',
      render: (categoria) => (
        <div className="ins-ref-actions">
          <button
            type="button"
            className="btn-icon view"
            title="Consultar"
            aria-label={`Consultar ${categoria.nombre}`}
            onClick={() => abrir('consultar', categoria)}
          >
            <Eye size={16} />
          </button>

          <button
            type="button"
            className="btn-icon edit"
            title="Editar"
            aria-label={`Editar ${categoria.nombre}`}
            disabled={procesando}
            onClick={() => abrir('editar', categoria)}
          >
            <Pencil size={16} />
          </button>

          <button
            type="button"
            className="btn-icon delete"
            title={
              categoria.cantidadInsumos > 0
                ? 'Tiene insumos asociados: no se puede eliminar'
                : 'Eliminar'
            }
            aria-label={`Eliminar ${categoria.nombre}`}
            disabled={procesando}
            onClick={() => abrir('eliminar', categoria)}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ];

  const mensajeVacio = cargando
    ? 'Cargando categorías...'
    : errorCarga
      ? 'No fue posible cargar las categorías. Intenta recargar la página.'
      : categorias.length === 0
        ? 'Aún no hay categorías de insumos. Registra la primera con «Registrar categoría».'
        : 'No se encontraron categorías con esa búsqueda o filtro.';

  return (
    <div className="ru-root ru-list-view ru-list-page insumos-page cat-ins-page">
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
          <h1 className="ru-v-title">Categorías de insumos</h1>
        </div>
      </div>

      <KpiGlobal kpis={indicadores} />

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por nombre o ID..."
        searchValue={busqueda}
        onSearchChange={(valor) => {
          setBusqueda(valor);
          setPagina(1);
        }}
        filters={
          <>
            <div className="ru-filter-group">
              <label className="ru-filter-label" htmlFor="cat-ins-filtro-estado">
                Estado:
              </label>

              <select
                id="cat-ins-filtro-estado"
                className="ru-filter-select"
                value={filtroEstado}
                onChange={(evento) => {
                  setFiltroEstado(evento.target.value);
                  setPagina(1);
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
                className="ru-clear-filters"
                onClick={() => {
                  setFiltroEstado('');
                  setPagina(1);
                }}
              >
                Limpiar filtros
              </button>
            )}
          </>
        }
        action={
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => abrir('registrar')}
            disabled={cargando}
          >
            <Plus size={16} />
            <span>REGISTRAR CATEGORÍA</span>
          </button>
        }
      />

      <div className="ru-v-table-slot">
        <TableGlobal
          title="Listado de categorías de insumos"
          totalCount={categoriasFiltradas.length}
          pageInfoTop={`Página ${paginaActual} de ${totalPaginas}`}
          columns={columnas}
          data={categoriasPagina}
          currentPage={paginaActual}
          totalPages={totalPaginas}
          onPageChange={setPagina}
          paginationText={`Mostrando ${
            categoriasFiltradas.length ? inicio + 1 : 0
          }-${Math.min(inicio + FILAS_POR_PAGINA, categoriasFiltradas.length)} de ${
            categoriasFiltradas.length
          } registros`}
          emptyMessage={mensajeVacio}
        />
      </div>

      {(modal === 'registrar' || modal === 'editar') && (
        <Modal
          titulo={modal === 'registrar' ? 'Registrar categoría' : 'Editar categoría'}
          subtitulo={
            modal === 'registrar'
              ? 'NUEVA CATEGORÍA DE INSUMO'
              : `EDITAR · CATEGORÍA #${seleccionada?.id}`
          }
          onClose={cerrarModal}
        >
          <form onSubmit={guardar} noValidate>
            <div className="ins-form-body-custom">
              <div className="ins-field-group full">
                <label htmlFor="cat-ins-nombre">Nombre *</label>

                <input
                  id="cat-ins-nombre"
                  type="text"
                  value={nombre}
                  maxLength={80}
                  autoComplete="off"
                  placeholder="Ejemplo: Balines"
                  disabled={procesando}
                  aria-invalid={Boolean(mostrarErrorNombre)}
                  aria-describedby="cat-ins-nombre-ayuda"
                  onChange={(evento) => {
                    setNombre(evento.target.value);
                    setCampoTocado(true);
                    setErrorModal('');
                  }}
                  onBlur={() => setCampoTocado(true)}
                />

                {mostrarErrorNombre ? (
                  <small id="cat-ins-nombre-ayuda" className="ins-field-error" role="alert">
                    {errorNombre}
                  </small>
                ) : (
                  <small id="cat-ins-nombre-ayuda" className="ins-field-hint">
                    Entre 2 y 80 caracteres, con al menos una letra. Puede incluir
                    números. {limpiarEspacios(nombre).length}/80
                  </small>
                )}
              </div>

              {errorModal && (
                <p className="ins-form-error" role="alert">
                  {errorModal}
                </p>
              )}
            </div>

            <div className="ins-custom-modal-footer">
              <button
                type="button"
                className="btn-cancel-custom"
                onClick={cerrarModal}
                disabled={procesando}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="btn-submit-custom"
                disabled={procesando || Boolean(errorNombre)}
              >
                {procesando
                  ? 'Guardando...'
                  : modal === 'registrar'
                    ? 'Registrar'
                    : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'consultar' && seleccionada && (
        <Modal
          titulo="Consultar categoría"
          subtitulo={`CATEGORÍA #${seleccionada.id}`}
          onClose={cerrarModal}
        >
          <div className="ins-form-body-custom">
            <div className="ins-view-details-table">
              <div className="ins-view-row">
                <span className="lbl">ID</span>
                <span className="val">#{seleccionada.id}</span>
              </div>

              <div className="ins-view-row">
                <span className="lbl">Nombre</span>
                <span className="val">{seleccionada.nombre}</span>
              </div>

              <div className="ins-view-row">
                <span className="lbl">Estado</span>
                <span className="val">
                  <EstadoPill estado={seleccionada.estado} />
                </span>
              </div>

              <div className="ins-view-row">
                <span className="lbl">Insumos asociados</span>
                <span className="val">{seleccionada.cantidadInsumos}</span>
              </div>
            </div>
          </div>

          <div className="ins-custom-modal-footer">
            <button type="button" className="btn-cancel-custom" onClick={cerrarModal}>
              Cerrar
            </button>
          </div>
        </Modal>
      )}

      {modal === 'estado' && seleccionada && (
        <ConfirmModal
          title={
            seleccionada.estado === 'Activo'
              ? '¿Inactivar categoría?'
              : '¿Activar categoría?'
          }
          message={
            seleccionada.estado === 'Activo'
              ? `La categoría «${seleccionada.nombre}» dejará de aparecer al registrar insumos. Los insumos que ya la usan la conservan.`
              : `La categoría «${seleccionada.nombre}» volverá a estar disponible al registrar insumos.`
          }
          confirmText={
            procesando
              ? 'Guardando...'
              : seleccionada.estado === 'Activo'
                ? 'Sí, inactivar'
                : 'Sí, activar'
          }
          confirmVariant="primary"
          icon={<Power size={24} />}
          onConfirm={confirmarEstado}
          onClose={cerrarModal}
        />
      )}

      {modal === 'eliminar' && seleccionada && (
        <ConfirmModal
          title="¿Eliminar categoría?"
          message={`Se eliminará la categoría «${seleccionada.nombre}». Esta acción no se puede deshacer.`}
          confirmText={procesando ? 'Eliminando...' : 'Sí, eliminar'}
          onConfirm={confirmarEliminacion}
          onClose={cerrarModal}
        />
      )}

      {modal === 'relacionada' && seleccionada && (
        <ConfirmModal
          title="No se puede eliminar"
          message={
            errorModal ||
            `La categoría «${seleccionada.nombre}» tiene ${seleccionada.cantidadInsumos} insumo(s) asociado(s). ` +
              (seleccionada.estado === 'Activo'
                ? 'Puedes inactivarla para que no se use en nuevos insumos.'
                : 'Ya está inactiva.')
          }
          confirmText={seleccionada.estado === 'Activo' ? 'Inactivar' : 'Entendido'}
          cancelText="Cerrar"
          confirmVariant="primary"
          onConfirm={() => {
            if (seleccionada.estado === 'Activo') {
              setErrorModal('');
              setModal('estado');
            } else {
              cerrarModal();
            }
          }}
          onClose={cerrarModal}
        />
      )}
    </div>
  );
}
