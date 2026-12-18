import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ClipboardList,
  Eye,
  PackageMinus,
  Plus,
  Trophy,
  X,
} from 'lucide-react';

import AppAlert from '../../../components/ui/AppAlert';
import FiltrarBuscarGlobal from '../../../components/ui/FiltrarBuscarGlobal';
import KpiGlobal from '../../../components/ui/KpiGlobal';
import useFilasPorPagina from '../../../components/hooks/useFilasPorPagina';
import TableGlobal from '../../../components/ui/TableGlobal';

import { listarBajasInsumosApi } from '../services/bajasInsumosService';
import { listarInsumosApi } from '../services/insumoService';
import {
  ETIQUETA_MOTIVO_HISTORICO,
  MOTIVOS_BAJA,
  describirMotivoBaja,
} from '../validations/insumosValidations';

import FormularioBajaInsumo from './FormularioBajaInsumo';

import '../../../styles/kpiglobal.css';
import './BajasInsumos.css';

const FILTRO_HISTORICO = '__historico__';

function formatearFecha(fecha) {
  if (!fecha) return '—';

  const partes = String(fecha).split('-');

  if (partes.length !== 3) {
    return fecha;
  }

  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function normalizarInsumo(insumo) {
  return {
    id: insumo.idInsumo ?? insumo.id_insumo,
    nombre: insumo.nombre ?? '',
    stock: insumo.stock ?? 0,
    estado: insumo.estado ?? '',
  };
}

/**
 * Insumo con más UNIDADES dadas de baja (suma de cantidades, no número de
 * registros). Si hay empate, se elige por orden alfabético del nombre.
 */
function calcularInsumoMasDadoDeBaja(bajas) {
  const totales = new Map();

  for (const baja of bajas) {
    const clave = String(baja.idInsumo);
    const actual = totales.get(clave) || {
      nombre: baja.nombreInsumo || `Insumo #${baja.idInsumo}`,
      unidades: 0,
    };

    actual.unidades += Number(baja.cantidad) || 0;
    totales.set(clave, actual);
  }

  const ordenados = [...totales.values()].sort(
    (a, b) =>
      b.unidades - a.unidades ||
      a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' })
  );

  if (!ordenados.length) return null;

  const [primero] = ordenados;
  const empatados = ordenados.filter(
    (item) => item.unidades === primero.unidades
  ).length;

  return { ...primero, empatados: empatados - 1 };
}

export default function BajasInsumos() {
  const [bajas, setBajas] = useState([]);
  const [insumos, setInsumos] = useState([]);

  const [busqueda, setBusqueda] = useState('');
  const [filtroMotivo, setFiltroMotivo] = useState('');
  const [pagina, setPagina] = useState(1);
  const tableSlotRef = useRef(null);

  const [cargando, setCargando] = useState(true);
  const [modalRegistro, setModalRegistro] = useState(false);
  const [bajaSeleccionada, setBajaSeleccionada] = useState(null);
  const [alerta, setAlerta] = useState(null);

  const cargarDatos = useCallback(async () => {
    const [bajasApi, insumosApi] = await Promise.all([
      listarBajasInsumosApi(),
      listarInsumosApi(),
    ]);

    setBajas(Array.isArray(bajasApi) ? bajasApi : []);
    setInsumos(
      Array.isArray(insumosApi) ? insumosApi.map(normalizarInsumo) : []
    );
  }, []);

  useEffect(() => {
    let activo = true;

    Promise.all([listarBajasInsumosApi(), listarInsumosApi()])
      .then(([bajasApi, insumosApi]) => {
        if (!activo) return;

        setBajas(Array.isArray(bajasApi) ? bajasApi : []);
        setInsumos(
          Array.isArray(insumosApi) ? insumosApi.map(normalizarInsumo) : []
        );
      })
      .catch((error) => {
        if (!activo) return;

        setAlerta({
          tipo: 'error',
          mensaje: error.message || 'No fue posible cargar la información.',
        });
      })
      .finally(() => {
        if (activo) setCargando(false);
      });

    return () => {
      activo = false;
    };
  }, []);

  const bajasFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();

    return bajas.filter((baja) => {
      const motivo = describirMotivoBaja(baja);

      if (filtroMotivo === FILTRO_HISTORICO && !motivo.historico) return false;
      if (
        filtroMotivo &&
        filtroMotivo !== FILTRO_HISTORICO &&
        baja.tipoMotivo !== filtroMotivo
      ) {
        return false;
      }

      if (!texto) return true;

      return [
        baja.idBaja,
        baja.nombreInsumo,
        baja.nombreEmpleado || baja.nombreUsuario,
        motivo.tipo,
        motivo.descripcion,
        baja.motivo,
      ].some((valor) =>
        String(valor ?? '').toLowerCase().includes(texto)
      );
    });
  }, [bajas, busqueda, filtroMotivo]);

  // Filas por página según el alto disponible (sin scroll en la tabla)
  const registrosPorPagina = useFilasPorPagina(tableSlotRef, {
    alCambiar: () => setPagina(1),
    recalcularCon: bajasFiltradas.length,
  });

  const totalPaginas = Math.max(
    1,
    Math.ceil(bajasFiltradas.length / registrosPorPagina)
  );

  const paginaVisible = Math.min(pagina, totalPaginas);

  const bajasPagina = bajasFiltradas.slice(
    (paginaVisible - 1) * registrosPorPagina,
    paginaVisible * registrosPorPagina
  );

  // Los KPI se calculan sobre TODO el historial, no sobre los filtros.
  const unidadesTotales = bajas.reduce(
    (total, baja) => total + (Number(baja.cantidad) || 0),
    0
  );

  const masDadoDeBaja = calcularInsumoMasDadoDeBaja(bajas);

  const indicadores = [
    {
      title: 'Registros de bajas',
      value: bajas.length,
      label: 'Bajas registradas',
      icon: <ClipboardList size={22} />,
    },
    {
      title: 'Unidades dadas de baja',
      value: unidadesTotales,
      label: 'Suma de cantidades',
      icon: <PackageMinus size={22} />,
    },
    {
      title: 'Insumo con más unidades dadas de baja',
      value: masDadoDeBaja ? masDadoDeBaja.nombre : '—',
      label: masDadoDeBaja
        ? `${masDadoDeBaja.unidades} unidades` +
          (masDadoDeBaja.empatados > 0
            ? ` · empate con ${masDadoDeBaja.empatados} más (se muestra por orden alfabético)`
            : '')
        : 'Sin bajas registradas',
      icon: <Trophy size={22} />,
    },
  ];

  const abrirRegistro = () => setModalRegistro(true);

  const manejarBajaRegistrada = async () => {
    setModalRegistro(false);
    setPagina(1);

    try {
      await cargarDatos();

      setAlerta({
        tipo: 'success',
        mensaje: 'La baja se registró correctamente.',
      });
    } catch {
      setAlerta({
        tipo: 'error',
        mensaje:
          'La baja se registró, pero no fue posible actualizar la lista. Recarga la página.',
      });
    }
  };

  const columnas = [
    {
      header: 'ID',
      render: (baja) => `#${baja.idBaja}`,
    },
    {
      header: 'Insumo',
      render: (baja) => <strong>{baja.nombreInsumo}</strong>,
    },
    {
      header: 'Cantidad',
      render: (baja) => baja.cantidad,
    },
    {
      header: 'Motivo',
      render: (baja) => {
        const motivo = describirMotivoBaja(baja);

        // Bajas anteriores a la normalización: se muestra su motivo
        // original tal como quedó guardado, sin etiquetas adicionales.
        if (motivo.historico) {
          return (
            <div className="bajas-motivo">
              <span className="bajas-motivo-original" title={motivo.descripcion}>
                {motivo.descripcion}
              </span>
            </div>
          );
        }

        return (
          <div className="bajas-motivo">
            <span className="bajas-motivo-tipo">{motivo.tipo}</span>

            {motivo.descripcion && (
              <span className="bajas-motivo-desc" title={motivo.descripcion}>
                {motivo.descripcion}
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: 'Responsable',
      render: (baja) => baja.nombreEmpleado || baja.nombreUsuario || '—',
    },
    {
      header: 'Fecha',
      render: (baja) => formatearFecha(baja.fechaBaja),
    },
    {
      header: 'Acciones',
      render: (baja) => (
        <button
          type="button"
          className="bajas-ver-btn"
          onClick={() => setBajaSeleccionada(baja)}
          aria-label={`Consultar baja ${baja.idBaja}`}
          title="Consultar"
        >
          <Eye size={17} aria-hidden="true" />
        </button>
      ),
    },
  ];

  const motivoSeleccionado = bajaSeleccionada
    ? describirMotivoBaja(bajaSeleccionada)
    : null;

  return (
    <main className="ru-root ru-list-view ru-list-page bajas-page">
      {alerta && (
        <AppAlert
          key={`${alerta.tipo}-${alerta.mensaje}`}
          type={alerta.tipo}
          message={alerta.mensaje}
          duration={3000}
          onClose={() => setAlerta(null)}
        />
      )}

      <div className="ru-v-header">
        <div className="ru-v-header-info">
          <div className="ru-eyebrow">MÓDULO</div>
          <h1 className="ru-v-title">Bajas de insumos</h1>
        </div>
      </div>

      <KpiGlobal kpis={indicadores} />

      <FiltrarBuscarGlobal
        searchPlaceholder="Buscar por insumo, responsable o motivo..."
        searchValue={busqueda}
        onSearchChange={(valor) => {
          setBusqueda(valor);
          setPagina(1);
        }}
        filters={
          <>
            <div className="ru-filter-group">
              <label className="ru-filter-label" htmlFor="bajas-filtro-motivo">
                Motivo:
              </label>

              <select
                id="bajas-filtro-motivo"
                className="ru-filter-select"
                value={filtroMotivo}
                onChange={(evento) => {
                  setFiltroMotivo(evento.target.value);
                  setPagina(1);
                }}
              >
                <option value="">Todos los motivos</option>
                {MOTIVOS_BAJA.map((motivo) => (
                  <option key={motivo} value={motivo}>
                    {motivo}
                  </option>
                ))}
                <option value={FILTRO_HISTORICO}>
                  {ETIQUETA_MOTIVO_HISTORICO}
                </option>
              </select>
            </div>

            {filtroMotivo && (
              <button
                type="button"
                className="ru-clear-filters"
                onClick={() => {
                  setFiltroMotivo('');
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
            onClick={abrirRegistro}
            disabled={cargando}
          >
            <Plus size={16} aria-hidden="true" />
            <span>REGISTRAR BAJA</span>
          </button>
        }
      />

      <div className="ru-v-table-slot" ref={tableSlotRef}>
        <TableGlobal
          title="Historial de bajas"
          totalCount={bajasFiltradas.length}
          pageInfoTop={`Página ${paginaVisible} de ${totalPaginas}`}
          columns={columnas}
          data={bajasPagina}
          currentPage={paginaVisible}
          totalPages={totalPaginas}
          onPageChange={setPagina}
          paginationText={`Mostrando ${
            bajasFiltradas.length === 0
              ? 0
              : (paginaVisible - 1) * registrosPorPagina + 1
          }-${Math.min(
            paginaVisible * registrosPorPagina,
            bajasFiltradas.length
          )} de ${bajasFiltradas.length} registros`}
          emptyMessage={
            cargando
              ? 'Cargando bajas...'
              : bajas.length === 0
                ? 'Todavía no hay bajas registradas.'
                : 'No se encontraron bajas con esos filtros.'
          }
        />
      </div>

      {modalRegistro && (
        <FormularioBajaInsumo
          insumos={insumos}
          onCerrar={() => setModalRegistro(false)}
          onRegistrada={manejarBajaRegistrada}
        />
      )}

      {bajaSeleccionada && motivoSeleccionado && (
        <div
          className="bajas-modal-fondo"
          onClick={(evento) => {
            if (evento.target === evento.currentTarget) {
              setBajaSeleccionada(null);
            }
          }}
        >
          <section
            className="bajas-modal bajas-modal--detalle"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bajas-titulo-detalle"
          >
            <div className="bajas-modal__header">
              <div>
                <span>BAJA #{bajaSeleccionada.idBaja}</span>
                <h2 id="bajas-titulo-detalle">Consultar baja</h2>
              </div>

              <button
                type="button"
                className="bajas-cerrar"
                onClick={() => setBajaSeleccionada(null)}
                aria-label="Cerrar"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <div className="bajas-modal__contenido">
              <div className="bajas-detalle">
                <div>
                  <span>Insumo</span>
                  <strong>{bajaSeleccionada.nombreInsumo}</strong>
                </div>

                <div>
                  <span>Cantidad</span>
                  <strong>{bajaSeleccionada.cantidad}</strong>
                </div>

                {motivoSeleccionado.historico ? (
                  <div>
                    <span>Motivo</span>
                    <strong>{motivoSeleccionado.descripcion}</strong>
                  </div>
                ) : (
                  <>
                    <div>
                      <span>Motivo</span>
                      <strong>{motivoSeleccionado.tipo}</strong>
                    </div>

                    <div>
                      <span>Descripción</span>
                      <strong>{motivoSeleccionado.descripcion || '—'}</strong>
                    </div>
                  </>
                )}

                <div>
                  <span>Responsable</span>
                  <strong>
                    {bajaSeleccionada.nombreEmpleado ||
                      bajaSeleccionada.nombreUsuario ||
                      '—'}
                  </strong>
                </div>

                <div>
                  <span>Fecha</span>
                  <strong>{formatearFecha(bajaSeleccionada.fechaBaja)}</strong>
                </div>
              </div>
            </div>

            <div className="bajas-modal__acciones">
              <button
                type="button"
                className="bajas-btn bajas-btn--secundario"
                onClick={() => setBajaSeleccionada(null)}
              >
                Cerrar
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
