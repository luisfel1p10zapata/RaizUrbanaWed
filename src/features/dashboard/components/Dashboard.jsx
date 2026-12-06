import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  DollarSign,
  Eye,
  Filter,
  Info,
  Percent,
  Receipt,
  RotateCcw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  obtenerAccesoriosDashboard,
  obtenerClientesDashboard,
  obtenerComprasDashboard,
  obtenerResumenDashboard,
  obtenerRopaDashboard,
  obtenerVentasDashboard,
} from "../services/dashboardService";
import DashboardModalDetalle from "./DashboardModalDetalle";
import DashboardTabAccesorios from "./DashboardTabAccesorios";
import DashboardTabClientes from "./DashboardTabClientes";
import DashboardTabCompras from "./DashboardTabCompras";
import DashboardTabRopa from "./DashboardTabRopa";
import DashboardTabVentas from "./DashboardTabVentas";
import "./Dashboard.css";

/* ============================================================
   UTILIDADES DE FORMATO Y FECHAS
   ============================================================ */

const toIsoDate = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const calcularRangoPreset = (preset) => {
  const hoy = new Date();
  const hasta = toIsoDate(hoy);

  if (preset === "hoy") {
    return { fechaDesde: hasta, fechaHasta: hasta };
  }
  if (preset === "7d") {
    const d = new Date(hoy);
    d.setDate(d.getDate() - 6);
    return { fechaDesde: toIsoDate(d), fechaHasta: hasta };
  }
  if (preset === "30d") {
    const d = new Date(hoy);
    d.setDate(d.getDate() - 29);
    return { fechaDesde: toIsoDate(d), fechaHasta: hasta };
  }
  if (preset === "mes") {
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
    return { fechaDesde: toIsoDate(d), fechaHasta: hasta };
  }
  // Default: este año
  const d = new Date(hoy.getFullYear(), 0, 1);
  return { fechaDesde: toIsoDate(d), fechaHasta: hasta };
};

const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "Sin dato";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

const fmtTickCop = (v) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n}`;
};

const FECHA_HOY = new Intl.DateTimeFormat("es-CO", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
}).format(new Date());
const FECHA_HOY_CAP = FECHA_HOY.charAt(0).toUpperCase() + FECHA_HOY.slice(1);

const PRESETS = [
  { id: "hoy", label: "Hoy" },
  { id: "7d", label: "Últimos 7 días" },
  { id: "30d", label: "Últimos 30 días" },
  { id: "mes", label: "Este mes" },
  { id: "anio", label: "Este año" },
];

const PESTANAS_DEF = [
  { id: "resumen", label: "Resumen ejecutivo", disponible: true },
  { id: "ventas", label: "Ventas y tienda online", disponible: true },
  { id: "ropa", label: "Ropa (reventa)", disponible: true },
  { id: "accesorios", label: "Accesorios (fabricación)", disponible: true },
  { id: "compras", label: "Compras y proveedores", disponible: true },
  { id: "clientes", label: "Clientes", disponible: true },
];

const KPI_ICONS = {
  ingreso_real: DollarSign,
  ganancia_bruta: TrendingUp,
  margen_bruto: Percent,
  ticket_promedio: Receipt,
  num_pedidos: ShoppingBag,
  por_cobrar: Clock,
};

const CHART = {
  grid: "var(--chart-grid)",
  tick: "var(--chart-tick)",
  tickAlt: "var(--chart-tick-alt)",
  c1: "var(--chart-1)",
  c2: "var(--chart-2)",
  c3: "var(--chart-3)",
  c4: "var(--chart-4)",
  c5: "var(--chart-5)",
};

/* ============================================================
   TOOLTIPS PERSONALIZADOS DE GRÁFICAS
   ============================================================ */

function TooltipRentabilidad({ active, payload, puedeVerRentabilidad }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.linea}</div>
      <div className="ru-chart-tooltip-row">
        <span>Ingreso real</span>
        <strong>{fmtCop(item.ingresoReal)}</strong>
      </div>
      {puedeVerRentabilidad && (
        <>
          <div className="ru-chart-tooltip-row">
            <span>Ventas con costo</span>
            <strong>{fmtCop(item.ingresoConCosto)}</strong>
          </div>
          <div className="ru-chart-tooltip-row">
            <span>Costo conocido</span>
            <strong>{fmtCop(item.costoVendido)}</strong>
          </div>
          <div className="ru-chart-tooltip-row">
            <span>Ganancia bruta</span>
            <strong>{fmtCop(item.gananciaBruta)}</strong>
          </div>
          <div className="ru-chart-tooltip-row">
            <span>Margen bruto %</span>
            <strong>
              {item.margenBrutoPct !== null && item.margenBrutoPct !== undefined
                ? `${Number(item.margenBrutoPct).toFixed(1)} %`
                : "Sin dato"}
            </strong>
          </div>
          <div className="ru-chart-tooltip-meta">
            Calculado sobre {fmtCop(item.ingresoConCosto)} con costo registrado (
            {Number(item.coberturaCostoPct || 0).toFixed(1)} % del ingreso real)
          </div>
        </>
      )}
      <div className="ru-chart-tooltip-meta">
        {item.pedidos} pedido(s) · {item.unidades} unidad(es)
      </div>
    </div>
  );
}

function TooltipFlujoCaja({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.mesLargo || item.mes}</div>
      <div className="ru-chart-tooltip-row">
        <span>Ingresos reales</span>
        <strong>{fmtCop(item.ingresosReales)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Egresos (compras)</span>
        <strong>{fmtCop(item.egresos)}</strong>
      </div>
      <div className="ru-chart-tooltip-row ru-chart-tooltip-divider">
        <span>Saldo del mes</span>
        <strong className={item.saldo < 0 ? "is-neg" : "is-pos"}>
          {fmtCop(item.saldo)}
        </strong>
      </div>
    </div>
  );
}

/* ============================================================
   TARJETA KPI CON ÍCONO DE INFORMACIÓN (ⓘ)
   ============================================================ */

function KpiCard({ kpi, onOpenDetail }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const Icon = KPI_ICONS[kpi.clave] || DollarSign;
  const isUp = kpi.tendencia === "up";
  const isDown = kpi.tendencia === "down";
  const toneClass =
    kpi.clave === "por_cobrar"
      ? isUp
        ? "down"
        : isDown
          ? "up"
          : "neutral"
      : isUp
        ? "up"
        : isDown
          ? "down"
          : "neutral";

  return (
    <div
      className={`ru-kpi-card ${kpi.detalleClave ? "is-clickable" : ""}`}
      onClick={() => {
        if (kpi.detalleClave) onOpenDetail?.(kpi);
      }}
      role={kpi.detalleClave ? "button" : undefined}
      tabIndex={kpi.detalleClave ? 0 : undefined}
      onKeyDown={(e) => {
        if (kpi.detalleClave && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onOpenDetail?.(kpi);
        }
      }}
    >
      <div className="ru-kpi-top">
        <div className="ru-kpi-label-wrap">
          <span className="ru-kpi-label">{kpi.nombre}</span>
          {kpi.tooltip && (
            <span
              className="ru-info-trigger-wrap"
              onClick={(e) => e.stopPropagation()}
              onMouseEnter={() => setInfoOpen(true)}
              onMouseLeave={() => setInfoOpen(false)}
            >
              <button
                type="button"
                className="ru-info-btn"
                aria-label={`Información sobre ${kpi.nombre}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setInfoOpen((prev) => !prev);
                }}
              >
                <Info size={14} />
              </button>
              {infoOpen && (
                <span className="ru-info-popover" role="tooltip">
                  {kpi.tooltip}
                </span>
              )}
            </span>
          )}
        </div>
        <span className="ru-kpi-icon" aria-hidden="true">
          <Icon size={17} />
        </span>
      </div>

      <div className="ru-kpi-value-row">
        <span className="ru-kpi-value">{kpi.valorFormateado}</span>
        {kpi.unidad && kpi.unidad !== "%" && (
          <span className="ru-kpi-unit">{kpi.unidad}</span>
        )}
      </div>

      <div className="ru-kpi-bottom">
        <span className={`ru-kpi-delta ${toneClass}`}>
          {isUp && <TrendingUp size={12} />}
          {isDown && <TrendingDown size={12} />}
          <span>{kpi.variacionLabel}</span>
        </span>
        {kpi.subtexto && <span className="ru-kpi-subtext">{kpi.subtexto}</span>}
      </div>
    </div>
  );
}

/* ============================================================
   COMPONENTE PRINCIPAL: DASHBOARD FASE 1
   ============================================================ */

export default function Dashboard() {
  const rangoInicial = useMemo(() => calcularRangoPreset("anio"), []);

  const [presetActivo, setPresetActivo] = useState("anio");
  const [filtros, setFiltros] = useState({
    fechaDesde: rangoInicial.fechaDesde,
    fechaHasta: rangoInicial.fechaHasta,
    linea: "todo",
    categoriaId: "",
    canal: "todos",
  });

  const [pestanaActiva, setPestanaActiva] = useState("resumen");
  const [filtroAlerta, setFiltroAlerta] = useState("todas");

  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const [datosTab, setDatosTab] = useState({
    ventas: null,
    ropa: null,
    accesorios: null,
    compras: null,
    clientes: null,
  });
  const [cargandoTab, setCargandoTab] = useState(false);
  const [errorTab, setErrorTab] = useState("");

  const [modalConfig, setModalConfig] = useState({
    abierto: false,
    titulo: "",
    subtitulo: "",
    nota: "",
    columnas: [],
    filas: [],
  });

  const cargarResumen = useCallback(async (filtrosActuales) => {
    setCargando(true);
    setError("");
    try {
      const resp = await obtenerResumenDashboard(filtrosActuales);
      setDatos(resp);
    } catch (err) {
      setError(
        err?.message || "No fue posible cargar los indicadores del Dashboard."
      );
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarPestana = useCallback(async (tabId, filtrosActuales) => {
    const fetchers = {
      ventas: obtenerVentasDashboard,
      ropa: obtenerRopaDashboard,
      accesorios: obtenerAccesoriosDashboard,
      compras: obtenerComprasDashboard,
      clientes: obtenerClientesDashboard,
    };
    const fetcher = fetchers[tabId];
    if (!fetcher) return;
    setCargandoTab(true);
    setErrorTab("");
    try {
      const resp = await fetcher(filtrosActuales);
      setDatosTab((prev) => ({ ...prev, [tabId]: resp }));
    } catch (err) {
      setErrorTab(err?.message || "No fue posible cargar esta pestaña del Dashboard.");
    } finally {
      setCargandoTab(false);
    }
  }, []);

  useEffect(() => {
    cargarResumen(filtros);
  }, [filtros, cargarResumen]);

  useEffect(() => {
    if (pestanaActiva !== "resumen") {
      cargarPestana(pestanaActiva, filtros);
    }
  }, [pestanaActiva, filtros, cargarPestana]);

  const seleccionarPreset = (presetId) => {
    const rango = calcularRangoPreset(presetId);
    setPresetActivo(presetId);
    setFiltros((prev) => ({
      ...prev,
      fechaDesde: rango.fechaDesde,
      fechaHasta: rango.fechaHasta,
    }));
  };

  const actualizarFiltro = (campo, valor) => {
    if (campo === "fechaDesde" || campo === "fechaHasta") {
      setPresetActivo("personalizado");
    }
    setFiltros((prev) => ({ ...prev, [campo]: valor }));
  };

  const restablecerFiltros = () => {
    const rango = calcularRangoPreset("anio");
    setPresetActivo("anio");
    setFiltros({
      fechaDesde: rango.fechaDesde,
      fechaHasta: rango.fechaHasta,
      linea: "todo",
      categoriaId: "",
      canal: "todos",
    });
  };

  const hayFiltrosModificados =
    presetActivo !== "anio" ||
    filtros.linea !== "todo" ||
    filtros.categoriaId !== "" ||
    filtros.canal !== "todos";

  const permisos = datos?.permisos || {
    esAdministrador: false,
    puedeVerRentabilidad: false,
    pestanasPermitidas: ["resumen"],
  };
  const metadata = datos?.metadata;
  const categorias = datos?.filtrosOpciones?.categorias || [];
  const kpis = datos?.kpis || [];
  const rentabilidadPorLinea = datos?.rentabilidadPorLinea || [];
  const flujoCaja = datos?.flujoCaja || [];
  const alertas = datos?.alertas || [];
  const detallesKpi = datos?.detallesKpi || {};

  const pestanasVisibles = useMemo(() => {
    const permitidas = new Set(permisos.pestanasPermitidas || ["resumen"]);
    return PESTANAS_DEF.filter((p) => permitidas.has(p.id));
  }, [permisos.pestanasPermitidas]);

  const hayDatosRentabilidad = useMemo(
    () =>
      rentabilidadPorLinea.some(
        (r) => Number(r.ingresoReal || 0) > 0 || Number(r.pedidos || 0) > 0
      ),
    [rentabilidadPorLinea]
  );

  const hayDatosFlujo = useMemo(
    () =>
      flujoCaja.some(
        (f) => Number(f.ingresosReales || 0) > 0 || Number(f.egresos || 0) > 0
      ),
    [flujoCaja]
  );

  const alertasFiltradas = useMemo(() => {
    if (filtroAlerta === "todas") return alertas;
    return alertas.filter((a) => a.prioridad === filtroAlerta);
  }, [alertas, filtroAlerta]);

  const conteoAlertas = useMemo(() => {
    let urgentes = 0;
    let atencion = 0;
    for (const a of alertas) {
      if (a.prioridad === "urgente") urgentes += 1;
      else atencion += 1;
    }
    return { urgentes, atencion };
  }, [alertas]);

  /* ---------------- Acciones de apertura de modales de detalle ---------------- */

  const abrirDetalleKpi = (kpi) => {
    if (kpi.detalleClave === "pedidos_completados") {
      setModalConfig({
        abierto: true,
        titulo: `${kpi.nombre} — Pedidos completados`,
        subtitulo: metadata?.periodoLabel || "",
        nota: kpi.subtexto || "",
        columnas: [
          { key: "codigo", label: "Venta #", tipo: "badge" },
          { key: "fecha", label: "Fecha", tipo: "texto" },
          { key: "cliente", label: "Cliente", tipo: "texto" },
          { key: "canal", label: "Canal", tipo: "badge" },
          { key: "unidades", label: "Unidades", tipo: "numero" },
          { key: "total", label: "Total (COP)", tipo: "moneda" },
        ],
        filas: detallesKpi.pedidos_completados || [],
      });
      return;
    }

    if (kpi.detalleClave === "por_cobrar") {
      setModalConfig({
        abierto: true,
        titulo: "Ventas pendientes de pago (Por cobrar)",
        subtitulo: metadata?.periodoLabel || "",
        nota: "No se incluyen en el Ingreso real hasta que se completen y paguen.",
        columnas: [
          { key: "codigo", label: "Venta #", tipo: "badge" },
          { key: "fecha", label: "Fecha", tipo: "texto" },
          { key: "cliente", label: "Cliente", tipo: "texto" },
          { key: "canal", label: "Canal", tipo: "badge" },
          { key: "monto", label: "Monto pendiente (COP)", tipo: "moneda" },
        ],
        filas: detallesKpi.por_cobrar || [],
      });
      return;
    }

    if (kpi.detalleClave === "rentabilidad_linea") {
      abrirDetalleLineas();
    }
  };

  const abrirDetalleLineas = () => {
    const columnas = [
      { key: "linea", label: "Línea", tipo: "texto" },
      { key: "pedidos", label: "Pedidos", tipo: "numero" },
      { key: "unidades", label: "Unidades", tipo: "numero" },
      { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
    ];
    if (permisos.puedeVerRentabilidad) {
      columnas.push(
        { key: "ingresoConCosto", label: "Ventas con costo (COP)", tipo: "moneda" },
        { key: "costoVendido", label: "Costo conocido (COP)", tipo: "moneda" },
        { key: "gananciaBruta", label: "Ganancia bruta (COP)", tipo: "moneda" },
        { key: "margenBrutoPct", label: "Margen bruto (%)", tipo: "porcentaje" },
        { key: "coberturaCostoPct", label: "Cobertura costo (%)", tipo: "porcentaje" }
      );
    }

    setModalConfig({
      abierto: true,
      titulo: permisos.puedeVerRentabilidad
        ? "Rentabilidad bruta por línea de negocio"
        : "Ingreso real por línea de negocio",
      subtitulo: metadata?.periodoLabel || "",
      nota: permisos.puedeVerRentabilidad ? metadata?.notaGananciaBruta : "",
      columnas,
      filas: rentabilidadPorLinea,
    });
  };

  const abrirDetalleFlujo = () => {
    setModalConfig({
      abierto: true,
      titulo: "Flujo de caja mensual — Detalle",
      subtitulo: metadata?.periodoLabel || "",
      nota: metadata?.notaEstadosCompra || "",
      columnas: [
        { key: "mesLargo", label: "Mes", tipo: "texto" },
        { key: "ingresosReales", label: "Ingresos reales (COP)", tipo: "moneda" },
        { key: "egresos", label: "Egresos compras (COP)", tipo: "moneda" },
        { key: "saldo", label: "Saldo (COP)", tipo: "moneda" },
      ],
      filas: flujoCaja,
    });
  };

  const abrirDetalleAlerta = (alerta) => {
    setModalConfig({
      abierto: true,
      titulo: alerta.titulo,
      subtitulo: `${alerta.categoria} · ${alerta.prioridad === "urgente" ? "Prioridad urgente" : "Atención"}`,
      nota: `Acción sugerida: ${alerta.accionSugerida}`,
      columnas: alerta.columnas || [],
      filas: alerta.filas || [],
    });
  };

  /* ============================================================
     RENDER
     ============================================================ */

  return (
    <div className="ru-root ru-dashboard-root">
      <div className="ru-dash-container">
        {/* ENCABEZADO */}
        <header className="ru-dash-header">
          <div>
            <h1 className="ru-dash-title">Dashboard</h1>
            <p className="ru-dash-subtitle">
              {metadata?.periodoLabel
                ? `Periodo activo: ${metadata.periodoLabel}`
                : "Indicadores estratégicos y alertas operativas de Raíz Urbana"}
            </p>
          </div>
          <div className="ru-dash-date-pill">
            <Calendar size={14} />
            <span>{FECHA_HOY_CAP}</span>
          </div>
        </header>

        {/* BARRA DE FILTROS GLOBALES */}
        <section className="ru-filters-card" aria-label="Filtros globales del dashboard">
          <div className="ru-filters-top">
            <div className="ru-filters-heading">
              <Filter size={15} />
              <span>Filtros globales</span>
            </div>
            <div className="ru-presets-group" role="group" aria-label="Rangos rápidos de fecha">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`ru-preset-btn ${presetActivo === p.id ? "is-active" : ""}`}
                  onClick={() => seleccionarPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {hayFiltrosModificados && (
              <button
                type="button"
                className="ru-reset-btn"
                onClick={restablecerFiltros}
              >
                <RotateCcw size={13} />
                <span>Restablecer</span>
              </button>
            )}
          </div>

          <div className="ru-filters-grid">
            <label className="ru-filter-field">
              <span>Desde</span>
              <input
                type="date"
                value={filtros.fechaDesde}
                max={filtros.fechaHasta || undefined}
                onChange={(e) => actualizarFiltro("fechaDesde", e.target.value)}
              />
            </label>

            <label className="ru-filter-field">
              <span>Hasta</span>
              <input
                type="date"
                value={filtros.fechaHasta}
                min={filtros.fechaDesde || undefined}
                onChange={(e) => actualizarFiltro("fechaHasta", e.target.value)}
              />
            </label>

            <label className="ru-filter-field">
              <span>Línea</span>
              <select
                value={filtros.linea}
                onChange={(e) => actualizarFiltro("linea", e.target.value)}
              >
                <option value="todo">Todo el negocio</option>
                <option value="ropa">Ropa (reventa)</option>
                <option value="accesorios">Accesorios (fabricados)</option>
              </select>
            </label>

            <label className="ru-filter-field">
              <span>Categoría</span>
              <select
                value={filtros.categoriaId}
                onChange={(e) => actualizarFiltro("categoriaId", e.target.value)}
              >
                <option value="">Todas las categorías</option>
                {categorias.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </label>

            <label className="ru-filter-field">
              <span>Canal</span>
              <select
                value={filtros.canal}
                onChange={(e) => actualizarFiltro("canal", e.target.value)}
              >
                <option value="todos">Todos los canales</option>
                <option value="web">Web (tienda online)</option>
                <option value="fisico">Físico / Panel</option>
              </select>
            </label>
          </div>
        </section>

        {/* PESTAÑAS DEL DASHBOARD (filtradas por permisos; B-F deshabilitadas como "Próximamente") */}
        <nav className="ru-tabs-bar" aria-label="Secciones del dashboard">
          {pestanasVisibles.map((tab) => (
            <button
              key={tab.id}
              type="button"
              disabled={!tab.disponible}
              aria-disabled={!tab.disponible}
              title={!tab.disponible ? "Próximamente" : tab.label}
              className={`ru-tab-btn ${pestanaActiva === tab.id ? "is-active" : ""} ${
                !tab.disponible ? "is-disabled" : ""
              }`}
              onClick={() => {
                if (tab.disponible) setPestanaActiva(tab.id);
              }}
            >
              <span>{tab.label}</span>
              {!tab.disponible && (
                <span className="ru-tab-phase-tag">Próximamente</span>
              )}
            </button>
          ))}
        </nav>

        {/* ESTADO DE ERROR */}
        {(error || errorTab) && (
          <div className="ru-dash-error" role="alert">
            <AlertCircle size={18} />
            <span>{pestanaActiva === "resumen" ? error : errorTab || error}</span>
            <button
              type="button"
              className="ru-btn-secondary"
              onClick={() => {
                if (pestanaActiva === "resumen") cargarResumen(filtros);
                else cargarPestana(pestanaActiva, filtros);
              }}
            >
              Reintentar
            </button>
          </div>
        )}

        {/* CONTENIDO DE PESTAÑAS B A F */}
        {pestanaActiva === "ventas" ? (
          <DashboardTabVentas
            datos={datosTab.ventas}
            cargando={cargandoTab}
            onOpenModal={(cfg) => setModalConfig({ ...cfg, abierto: true })}
          />
        ) : pestanaActiva === "ropa" ? (
          <DashboardTabRopa
            datos={datosTab.ropa}
            cargando={cargandoTab}
            onOpenModal={(cfg) => setModalConfig({ ...cfg, abierto: true })}
          />
        ) : pestanaActiva === "accesorios" ? (
          <DashboardTabAccesorios
            datos={datosTab.accesorios}
            cargando={cargandoTab}
            onOpenModal={(cfg) => setModalConfig({ ...cfg, abierto: true })}
          />
        ) : pestanaActiva === "compras" ? (
          <DashboardTabCompras
            datos={datosTab.compras}
            cargando={cargandoTab}
            onOpenModal={(cfg) => setModalConfig({ ...cfg, abierto: true })}
          />
        ) : pestanaActiva === "clientes" ? (
          <DashboardTabClientes
            datos={datosTab.clientes}
            cargando={cargandoTab}
            onOpenModal={(cfg) => setModalConfig({ ...cfg, abierto: true })}
          />
        ) : (
          <>
            {/* NOTA TRANSPARENTE DE ESTADOS DE COMPRA Y COBERTURA DE COSTOS */}
            {metadata && (
              <div className="ru-transparency-strip">
                <div className="ru-transparency-item">
                  <Info size={14} />
                  <span>{metadata.notaEstadosCompra}</span>
                </div>
                {permisos.puedeVerRentabilidad && metadata.variantesSinCosto > 0 && (
                  <div className="ru-transparency-item is-warn">
                    <AlertTriangle size={14} />
                    <span>
                      Ganancia y margen bruto calculados sobre{" "}
                      <strong>{fmtCop(metadata.ingresoConCosto)}</strong> con costo registrado (
                      <strong>{Number(metadata.coberturaCostoPct || 0).toFixed(1)} %</strong> del ingreso real). Hay{" "}
                      <strong>{fmtCop(metadata.ingresoSinCosto)}</strong> en ventas sin costo registrado ({metadata.variantesSinCosto} variante(s)).
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* TARJETAS KPI */}
            <section
              className={`ru-kpi-grid ${
                permisos.puedeVerRentabilidad ? "cols-6" : "cols-4"
              } ${cargando && !datos ? "is-loading" : ""}`}
              aria-label="Indicadores clave"
            >
              {cargando && !datos
                ? Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="ru-kpi-card ru-skeleton-card" />
                  ))
                : kpis.map((kpi) => (
                    <KpiCard
                      key={kpi.clave}
                      kpi={kpi}
                      onOpenDetail={abrirDetalleKpi}
                    />
                  ))}
            </section>

            {/* GRÁFICAS PRINCIPALES (2 COLUMNAS) */}
            <section className="ru-charts-grid">
              {/* GRÁFICA 1: RENTABILIDAD POR LÍNEA (ROPA VS ACCESORIOS) */}
              <article className="ru-panel-card">
                <div className="ru-panel-header">
                  <div>
                    <h2 className="ru-panel-title">
                      {permisos.puedeVerRentabilidad
                        ? "Ganancia bruta y margen bruto por línea"
                        : "Ingreso real por línea de producto"}
                    </h2>
                    <p className="ru-panel-subtitle">
                      {metadata?.periodoLabel || "Periodo seleccionado"} ·{" "}
                      {permisos.puedeVerRentabilidad
                        ? "Barras en COP · Línea de margen bruto en %"
                        : "En pesos colombianos (COP)"}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ru-detail-btn"
                    onClick={abrirDetalleLineas}
                  >
                    <Eye size={14} />
                    <span>Ver detalle</span>
                  </button>
                </div>

                <div className="ru-chart-wrap">
                  {cargando && !datos ? (
                    <div className="ru-dash-empty-state">Cargando gráfica...</div>
                  ) : !hayDatosRentabilidad ? (
                    <div className="ru-dash-empty-state">
                      No hay datos en este periodo
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={300}>
                      <ComposedChart
                        data={rentabilidadPorLinea}
                        margin={{ top: 16, right: permisos.puedeVerRentabilidad ? 24 : 16, left: 10, bottom: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                        <XAxis
                          dataKey="linea"
                          tick={{ fill: CHART.tickAlt, fontSize: 12 }}
                          axisLine={{ stroke: CHART.grid }}
                          tickLine={false}
                          label={{
                            value: "Línea de producto",
                            position: "insideBottom",
                            offset: -12,
                            fill: CHART.tick,
                            fontSize: 11,
                          }}
                        />
                        <YAxis
                          yAxisId="cop"
                          tickFormatter={fmtTickCop}
                          tick={{ fill: CHART.tick, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          width={64}
                          label={{
                            value: "Valor (COP)",
                            angle: -90,
                            position: "insideLeft",
                            offset: 4,
                            fill: CHART.tick,
                            fontSize: 11,
                            style: { textAnchor: "middle" },
                          }}
                        />
                        {permisos.puedeVerRentabilidad && (
                          <YAxis
                            yAxisId="pct"
                            orientation="right"
                            domain={[0, 100]}
                            tickFormatter={(v) => `${v}%`}
                            tick={{ fill: CHART.tick, fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            width={52}
                            label={{
                              value: "Margen bruto (%)",
                              angle: 90,
                              position: "insideRight",
                              offset: 4,
                              fill: CHART.tick,
                              fontSize: 11,
                              style: { textAnchor: "middle" },
                            }}
                          />
                        )}
                        <Tooltip
                          content={
                            <TooltipRentabilidad
                              puedeVerRentabilidad={permisos.puedeVerRentabilidad}
                            />
                          }
                        />
                        <Legend
                          verticalAlign="top"
                          align="right"
                          wrapperStyle={{ fontSize: 12, paddingBottom: 10 }}
                        />
                        <Bar
                          yAxisId="cop"
                          dataKey="ingresoReal"
                          name="Ingreso real (COP)"
                          fill={CHART.c1}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={48}
                        />
                        {permisos.puedeVerRentabilidad && (
                          <Bar
                            yAxisId="cop"
                            dataKey="gananciaBruta"
                            name="Ganancia bruta (COP)"
                            fill={CHART.c2}
                            radius={[6, 6, 0, 0]}
                            maxBarSize={48}
                          />
                        )}
                        {permisos.puedeVerRentabilidad && (
                          <Line
                            yAxisId="pct"
                            type="monotone"
                            dataKey="margenBrutoPct"
                            name="Margen bruto (%)"
                            stroke={CHART.c5}
                            strokeWidth={2.5}
                            dot={{ r: 5, fill: CHART.c5, strokeWidth: 2, stroke: "#fff" }}
                            activeDot={{ r: 6 }}
                          />
                        )}
                      </ComposedChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </article>

              {/* GRÁFICA 2: FLUJO DE CAJA MENSUAL */}
              <article className="ru-panel-card">
                <div className="ru-panel-header">
                  <div>
                    <h2 className="ru-panel-title">
                      Flujo de caja: ingresos reales vs. egresos por mes
                    </h2>
                    <p className="ru-panel-subtitle">
                      {metadata?.periodoLabel || "Periodo seleccionado"} · en pesos colombianos (COP)
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ru-detail-btn"
                    onClick={abrirDetalleFlujo}
                  >
                    <Eye size={14} />
                    <span>Ver detalle</span>
                  </button>
                </div>

                <div className="ru-chart-wrap">
                  {cargando && !datos ? (
                    <div className="ru-dash-empty-state">Cargando gráfica...</div>
                  ) : !hayDatosFlujo ? (
                    <div className="ru-dash-empty-state">
                      No hay datos en este periodo
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={300}>
                      <AreaChart
                        data={flujoCaja}
                        margin={{ top: 16, right: 16, left: 10, bottom: 20 }}
                      >
                        <defs>
                          <linearGradient id="ruGradIngresos" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#22223B" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#22223B" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="ruGradEgresos" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#C9ADA7" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#C9ADA7" stopOpacity={0.04} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                        <XAxis
                          dataKey="mes"
                          tick={{ fill: CHART.tickAlt, fontSize: 12 }}
                          axisLine={{ stroke: CHART.grid }}
                          tickLine={false}
                          label={{
                            value: "Mes",
                            position: "insideBottom",
                            offset: -12,
                            fill: CHART.tick,
                            fontSize: 11,
                          }}
                        />
                        <YAxis
                          tickFormatter={fmtTickCop}
                          tick={{ fill: CHART.tick, fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                          width={64}
                          label={{
                            value: "Valor (COP)",
                            angle: -90,
                            position: "insideLeft",
                            offset: 4,
                            fill: CHART.tick,
                            fontSize: 11,
                            style: { textAnchor: "middle" },
                          }}
                        />
                        <Tooltip content={<TooltipFlujoCaja />} />
                        <Legend
                          verticalAlign="top"
                          align="right"
                          wrapperStyle={{ fontSize: 12, paddingBottom: 10 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="ingresosReales"
                          name="Ingresos reales (COP)"
                          stroke={CHART.c1}
                          strokeWidth={2.4}
                          fill="url(#ruGradIngresos)"
                          dot={{ r: 4, fill: CHART.c1 }}
                          activeDot={{ r: 6 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="egresos"
                          name="Egresos por compras (COP)"
                          stroke={CHART.c2}
                          strokeWidth={2.4}
                          fill="url(#ruGradEgresos)"
                          dot={{ r: 4, fill: CHART.c2 }}
                          activeDot={{ r: 6 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </article>
            </section>

            {/* PANEL DE ALERTAS ACCIONABLES */}
            <section className="ru-panel-card ru-alerts-panel" aria-label="Alertas accionables">
              <div className="ru-panel-header ru-alerts-header">
                <div>
                  <h2 className="ru-panel-title">Alertas accionables</h2>
                  <p className="ru-panel-subtitle">
                    Ordenadas por prioridad operativa · haz clic en cualquier alerta para ver el listado detallado
                  </p>
                </div>
                <div className="ru-alerts-controls">
                  <button
                    type="button"
                    className={`ru-alert-filter-btn ${filtroAlerta === "todas" ? "is-active" : ""}`}
                    onClick={() => setFiltroAlerta("todas")}
                  >
                    Todas ({alertas.length})
                  </button>
                  <button
                    type="button"
                    className={`ru-alert-filter-btn is-urgent ${filtroAlerta === "urgente" ? "is-active" : ""}`}
                    onClick={() => setFiltroAlerta("urgente")}
                  >
                    Urgentes ({conteoAlertas.urgentes})
                  </button>
                  <button
                    type="button"
                    className={`ru-alert-filter-btn is-warn ${filtroAlerta === "atencion" ? "is-active" : ""}`}
                    onClick={() => setFiltroAlerta("atencion")}
                  >
                    Atención ({conteoAlertas.atencion})
                  </button>
                </div>
              </div>

              {cargando && !datos ? (
                <div className="ru-dash-empty-state">Evaluando alertas operativas...</div>
              ) : alertasFiltradas.length === 0 ? (
                <div className="ru-alerts-empty">
                  <CheckCircle2 size={20} />
                  <span>No hay alertas pendientes en esta categoría.</span>
                </div>
              ) : (
                <div className="ru-alerts-list">
                  {alertasFiltradas.map((alerta) => {
                    const esUrgente = alerta.prioridad === "urgente";
                    return (
                      <button
                        key={alerta.id}
                        type="button"
                        className={`ru-alert-item ${esUrgente ? "is-urgent" : "is-warn"}`}
                        onClick={() => abrirDetalleAlerta(alerta)}
                      >
                        <div className="ru-alert-badge-col">
                          <span className={`ru-alert-pill ${esUrgente ? "is-urgent" : "is-warn"}`}>
                            {esUrgente ? <AlertCircle size={13} /> : <AlertTriangle size={13} />}
                            <span>{esUrgente ? "Urgente" : "Atención"}</span>
                          </span>
                          <span className="ru-alert-cat">{alerta.categoria}</span>
                        </div>

                        <div className="ru-alert-body">
                          <div className="ru-alert-title">{alerta.titulo}</div>
                          <div className="ru-alert-desc">{alerta.descripcion}</div>
                          <div className="ru-alert-action">
                            <strong>Acción sugerida:</strong> {alerta.accionSugerida}
                          </div>
                        </div>

                        <div className="ru-alert-right">
                          {alerta.valorImpacto !== null && alerta.valorImpacto !== undefined && (
                            <span className="ru-alert-impact">
                              {fmtCop(alerta.valorImpacto)}
                            </span>
                          )}
                          <span className="ru-alert-cta">
                            Ver listado <ChevronRight size={14} />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* MODAL DE DETALLE ORDENABLE */}
      <DashboardModalDetalle
        abierto={modalConfig.abierto}
        titulo={modalConfig.titulo}
        subtitulo={modalConfig.subtitulo}
        nota={modalConfig.nota}
        columnas={modalConfig.columnas}
        filas={modalConfig.filas}
        onClose={() => setModalConfig((prev) => ({ ...prev, abierto: false }))}
      />
    </div>
  );
}
