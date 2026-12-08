import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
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
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
  { id: "mes", label: "Mes" },
  { id: "anio", label: "Año" },
];

const PESTANAS_DEF = [
  { id: "resumen", label: "Resumen ejecutivo", disponible: true },
  { id: "ventas", label: "Ventas y tienda online", disponible: true },
  { id: "ropa", label: "Ropa (reventa)", disponible: true },
  { id: "accesorios", label: "Accesorios (fabricación)", disponible: true },
  { id: "compras", label: "Compras y proveedores", disponible: true },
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

const fmtPctEs = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "";
  return `${Number(v).toFixed(1).replace(".", ",")} %`;
};

function MargenYAxisTick({ x, y, payload, data }) {
  const item = (data || []).find((d) => d.linea === payload?.value);
  const cob = item ? Number(item.coberturaCostoPct || 0).toFixed(1).replace(".", ",") : "0,0";
  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={-8}
        y={-4}
        textAnchor="end"
        fill="var(--chart-tick-alt)"
        fontSize={12}
        fontWeight={600}
      >
        {payload?.value}
      </text>
      <text
        x={-8}
        y={12}
        textAnchor="end"
        fill="var(--chart-tick)"
        fontSize={10.5}
      >
        {`Cobertura: ${cob} % de las ventas`}
      </text>
    </g>
  );
}

function TooltipTopCliente({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.cliente}</div>
      <div className="ru-chart-tooltip-row">
        <span>Ingreso real</span>
        <strong>{fmtCop(item.ingresoReal)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Pedidos</span>
        <strong>{item.pedidos} ({item.tipo})</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Ticket promedio</span>
        <strong>{fmtCop(item.ticketPromedio)}</strong>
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
  const [datosClientesResumen, setDatosClientesResumen] = useState(null);
  const [infoCliOpen, setInfoCliOpen] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const [datosTab, setDatosTab] = useState({
    ventas: null,
    ropa: null,
    accesorios: null,
    compras: null,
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
      const [resp, respCli] = await Promise.all([
        obtenerResumenDashboard(filtrosActuales),
        obtenerClientesDashboard(filtrosActuales).catch(() => null),
      ]);
      setDatos(resp);
      setDatosClientesResumen(respCli);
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

  const kpisVisiblesResumen = useMemo(() => {
    const ticketKpi = kpis.find((k) => k.clave === "ticket_promedio");
    const pedidosKpi = kpis.find((k) => k.clave === "num_pedidos");
    return kpis
      .filter((k) => k.clave !== "ticket_promedio" && k.clave !== "num_pedidos")
      .map((k) => {
        if (k.clave !== "ingreso_real") return k;
        const partes = [];
        if (pedidosKpi) partes.push(`${pedidosKpi.valorFormateado} pedido(s)`);
        if (ticketKpi) partes.push(`Ticket prom.: ${ticketKpi.valorFormateado}`);
        if (k.subtexto && k.subtexto.includes("Reembolsos")) partes.push(k.subtexto);
        return {
          ...k,
          subtexto: partes.join(" · "),
        };
      });
  }, [kpis]);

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

  const abrirTodosTopClientes = () => {
    const todos = datosClientesResumen?.todosClientes || [];
    const internas = datosClientesResumen?.ventasUsuariosInternos || 0;
    setModalConfig({
      abierto: true,
      titulo: "Top clientes por valor",
      subtitulo: metadata?.periodoLabel || "",
      nota: internas > 0
        ? `Solo incluye usuarios con rol Cliente. ${internas} venta(s) registrada(s) a nombre de usuarios internos se excluyen.`
        : "Solo incluye usuarios con rol Cliente.",
      columnas: [
        { key: "cliente", label: "Cliente", tipo: "texto" },
        { key: "tipo", label: "Tipo", tipo: "badge" },
        { key: "pedidos", label: "Pedidos", tipo: "numero" },
        { key: "unidades", label: "Unidades", tipo: "numero" },
        { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
        { key: "ticketPromedio", label: "Ticket prom. (COP)", tipo: "moneda" },
        { key: "ultimaCompra", label: "Última compra", tipo: "texto" },
      ],
      filas: todos,
    });
  };

  /* ============================================================
     RENDER
     ============================================================ */

  return (
    <div className="ru-root ru-dashboard-root">
      <div className="ru-dash-container">
        {/* ENCABEZADO EN 1 LÍNEA */}
        <header className="ru-dash-header">
          <div className="ru-dash-header-left">
            <h1 className="ru-dash-title">Dashboard</h1>
            <p className="ru-dash-subtitle">
              {metadata?.periodoLabel
                ? `Periodo: ${metadata.periodoLabel}`
                : "Indicadores de Raíz Urbana"}
            </p>
          </div>
          <div className="ru-dash-date-pill">
            <Calendar size={13} />
            <span>{FECHA_HOY_CAP}</span>
          </div>
        </header>

        {/* BARRA DE FILTROS GLOBALES (UNA SOLA FILA EN ESCRITORIO) */}
        <section className="ru-filters-card" aria-label="Filtros globales del dashboard">
          <div className="ru-filters-single-row">
            <div className="ru-presets-group" role="group" aria-label="Rangos rápidos de fecha">
              <span className="ru-filters-icon" aria-hidden="true"><Filter size={14} /></span>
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

            <div className="ru-filters-controls">
              <label className="ru-filter-inline" title="Fecha desde">
                <span>Desde</span>
                <input
                  type="date"
                  value={filtros.fechaDesde}
                  max={filtros.fechaHasta || undefined}
                  onChange={(e) => actualizarFiltro("fechaDesde", e.target.value)}
                />
              </label>

              <label className="ru-filter-inline" title="Fecha hasta">
                <span>Hasta</span>
                <input
                  type="date"
                  value={filtros.fechaHasta}
                  min={filtros.fechaDesde || undefined}
                  onChange={(e) => actualizarFiltro("fechaHasta", e.target.value)}
                />
              </label>

              <select
                aria-label="Filtrar por línea"
                value={filtros.linea}
                onChange={(e) => actualizarFiltro("linea", e.target.value)}
              >
                <option value="todo">Línea: Todas</option>
                <option value="ropa">Ropa (reventa)</option>
                <option value="accesorios">Accesorios (fabricados)</option>
              </select>

              <select
                aria-label="Filtrar por categoría"
                value={filtros.categoriaId}
                onChange={(e) => actualizarFiltro("categoriaId", e.target.value)}
              >
                <option value="">Categoría: Todas</option>
                {categorias.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.nombre}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por canal"
                value={filtros.canal}
                onChange={(e) => actualizarFiltro("canal", e.target.value)}
              >
                <option value="todos">Canal: Todos</option>
                <option value="web">Web</option>
                <option value="fisico">Físico / Panel</option>
              </select>

              {hayFiltrosModificados && (
                <button
                  type="button"
                  className="ru-reset-btn"
                  onClick={restablecerFiltros}
                  title="Restablecer filtros"
                >
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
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

            {/* TARJETAS KPI (4 para Admin, 2 para no-Admin) */}
            <section
              className={`ru-kpi-grid ${
                permisos.puedeVerRentabilidad ? "cols-4" : "cols-2"
              } ${cargando && !datos ? "is-loading" : ""}`}
              aria-label="Indicadores clave"
            >
              {cargando && !datos
                ? Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="ru-kpi-card ru-skeleton-card" />
                  ))
                : kpisVisiblesResumen.map((kpi) => (
                    <KpiCard
                      key={kpi.clave}
                      kpi={kpi}
                      onOpenDetail={abrirDetalleKpi}
                    />
                  ))}
            </section>

            {/* GRÁFICAS DE RENTABILIDAD POR LÍNEA */}
            <section className="ru-charts-grid ru-dash-row-grow">
              {/* GRÁFICA 1A: INGRESO REAL Y GANANCIA BRUTA POR LÍNEA */}
              <article className="ru-panel-card">
                <div className="ru-panel-header">
                  <div>
                    <h2 className="ru-panel-title">
                      {permisos.puedeVerRentabilidad
                        ? "Ingreso real y ganancia bruta por línea"
                        : "Ingreso real por línea"}
                    </h2>
                    <p className="ru-panel-subtitle">
                      {metadata?.periodoLabel || "Periodo seleccionado"} · Valores en COP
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

                <div className="ru-chart-wrap is-compact">
                  {cargando && !datos ? (
                    <div className="ru-dash-empty-state">Cargando gráfica...</div>
                  ) : !hayDatosRentabilidad ? (
                    <div className="ru-dash-empty-state">
                      No hay datos en este periodo
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height={205}>
                      <BarChart
                        data={rentabilidadPorLinea}
                        margin={{ top: 20, right: 12, left: 4, bottom: 14 }}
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
                          dataKey="ingresoReal"
                          name="Ingreso real (COP)"
                          fill={CHART.c1}
                          radius={[6, 6, 0, 0]}
                          maxBarSize={54}
                        >
                          <LabelList
                            dataKey="ingresoReal"
                            position="top"
                            formatter={(v) => fmtCop(v)}
                            style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 600 }}
                          />
                        </Bar>
                        {permisos.puedeVerRentabilidad && (
                          <Bar
                            dataKey="gananciaBruta"
                            name="Ganancia bruta (COP)"
                            fill={CHART.c2}
                            radius={[6, 6, 0, 0]}
                            maxBarSize={54}
                          >
                            <LabelList
                              dataKey="gananciaBruta"
                              position="top"
                              formatter={(v) => (v !== null && v !== undefined ? fmtCop(v) : "Sin dato")}
                              style={{ fill: "var(--secondary)", fontSize: 11, fontWeight: 600 }}
                            />
                          </Bar>
                        )}
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </article>

              {/* GRÁFICA 1B (SOLO ADMIN): MARGEN BRUTO POR LÍNEA (BARRAS HORIZONTALES 0–100 %) */}
              {permisos.puedeVerRentabilidad ? (
                <article className="ru-panel-card">
                  <div className="ru-panel-header">
                    <div>
                      <h2 className="ru-panel-title">Margen bruto por línea</h2>
                      <p className="ru-panel-subtitle">
                        Calculado solo sobre ventas con costo registrado
                      </p>
                    </div>
                  </div>

                  <div className="ru-chart-wrap is-compact">
                    {cargando && !datos ? (
                      <div className="ru-dash-empty-state">Cargando gráfica...</div>
                    ) : !hayDatosRentabilidad ? (
                      <div className="ru-dash-empty-state">
                        No hay datos en este periodo
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={205}>
                        <BarChart
                          data={rentabilidadPorLinea}
                          layout="vertical"
                          margin={{ top: 8, right: 54, left: 6, bottom: 16 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} horizontal={false} />
                          <XAxis
                            type="number"
                            domain={[0, 100]}
                            tickFormatter={(v) => `${v} %`}
                            tick={{ fill: CHART.tick, fontSize: 11 }}
                            axisLine={{ stroke: CHART.grid }}
                            tickLine={false}
                            label={{
                              value: "Margen bruto (%)",
                              position: "insideBottom",
                              offset: -12,
                              fill: CHART.tick,
                              fontSize: 11,
                            }}
                          />
                          <YAxis
                            type="category"
                            dataKey="linea"
                            width={185}
                            axisLine={false}
                            tickLine={false}
                            tick={(props) => (
                              <MargenYAxisTick {...props} data={rentabilidadPorLinea} />
                            )}
                          />
                          <Tooltip
                            content={
                              <TooltipRentabilidad
                                puedeVerRentabilidad={permisos.puedeVerRentabilidad}
                              />
                            }
                          />
                          <Bar
                            dataKey="margenBrutoPct"
                            name="Margen bruto (%)"
                            fill={CHART.c3}
                            radius={[0, 6, 6, 0]}
                            maxBarSize={36}
                          >
                            <LabelList
                              dataKey="margenBrutoPct"
                              position="right"
                              formatter={(v) => (v !== null && v !== undefined ? fmtPctEs(v) : "Sin dato")}
                              style={{ fill: "var(--primary)", fontSize: 12, fontWeight: 700 }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </article>
              ) : (
                /* Para no-Admin, colocamos Flujo de caja al lado de Ingreso real por línea para no dejar espacio vacío */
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
                      <ResponsiveContainer width="100%" height={205}>
                        <AreaChart
                          data={flujoCaja}
                          margin={{ top: 10, right: 14, left: 8, bottom: 16 }}
                        >
                          <defs>
                            <linearGradient id="ruGradIngresosAlt" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#22223B" stopOpacity={0.22} />
                              <stop offset="95%" stopColor="#22223B" stopOpacity={0.02} />
                            </linearGradient>
                            <linearGradient id="ruGradEgresosAlt" x1="0" y1="0" x2="0" y2="1">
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
                            label={{ value: "Mes", position: "insideBottom", offset: -12, fill: CHART.tick, fontSize: 11 }}
                          />
                          <YAxis
                            tickFormatter={fmtTickCop}
                            tick={{ fill: CHART.tick, fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                            width={64}
                            label={{ value: "Valor (COP)", angle: -90, position: "insideLeft", offset: 4, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                          />
                          <Tooltip content={<TooltipFlujoCaja />} />
                          <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: 12, paddingBottom: 10 }} />
                          <Area type="monotone" dataKey="ingresosReales" name="Ingresos reales (COP)" stroke={CHART.c1} strokeWidth={2.4} fill="url(#ruGradIngresosAlt)" dot={{ r: 4, fill: CHART.c1 }} activeDot={{ r: 6 }} />
                          <Area type="monotone" dataKey="egresos" name="Egresos por compras (COP)" stroke={CHART.c2} strokeWidth={2.4} fill="url(#ruGradEgresosAlt)" dot={{ r: 4, fill: CHART.c2 }} activeDot={{ r: 6 }} />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </article>
              )}
            </section>

            {/* FILA 2 DE GRÁFICAS: FLUJO DE CAJA MENSUAL + TOP CLIENTES POR VALOR */}
            {permisos.puedeVerRentabilidad && (
              <section className="ru-charts-grid ru-dash-row-grow">
                <article className="ru-panel-card">
                  <div className="ru-panel-header">
                    <div>
                      <h2 className="ru-panel-title">
                        Flujo de caja: ingresos reales vs. egresos por mes
                      </h2>
                      <p className="ru-panel-subtitle">
                        {metadata?.periodoLabel || "Periodo seleccionado"} · Valores en COP
                      </p>
                    </div>
                    <button
                      type="button"
                      className="ru-detail-btn"
                      onClick={abrirDetalleFlujo}
                    >
                      <Eye size={13} />
                      <span>Ver detalle</span>
                    </button>
                  </div>

                  <div className="ru-chart-wrap is-compact">
                    {cargando && !datos ? (
                      <div className="ru-dash-empty-state">Cargando gráfica...</div>
                    ) : !hayDatosFlujo ? (
                      <div className="ru-dash-empty-state">No hay datos en este periodo</div>
                    ) : (
                      <ResponsiveContainer width="100%" height={205}>
                        <AreaChart
                          data={flujoCaja}
                          margin={{ top: 8, right: 14, left: 6, bottom: 16 }}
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
                            tick={{ fill: CHART.tickAlt, fontSize: 11 }}
                            axisLine={{ stroke: CHART.grid }}
                            tickLine={false}
                            label={{ value: "Mes", position: "insideBottom", offset: -10, fill: CHART.tick, fontSize: 10.5 }}
                          />
                          <YAxis
                            tickFormatter={fmtTickCop}
                            tick={{ fill: CHART.tick, fontSize: 10.5 }}
                            axisLine={false}
                            tickLine={false}
                            width={60}
                            label={{ value: "Valor (COP)", angle: -90, position: "insideLeft", offset: 4, fill: CHART.tick, fontSize: 10.5, style: { textAnchor: "middle" } }}
                          />
                          <Tooltip content={<TooltipFlujoCaja />} />
                          <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                          <Area type="monotone" dataKey="ingresosReales" name="Ingresos reales" stroke={CHART.c1} strokeWidth={2.2} fill="url(#ruGradIngresos)" dot={{ r: 3.5, fill: CHART.c1 }} />
                          <Area type="monotone" dataKey="egresos" name="Egresos (compras)" stroke={CHART.c2} strokeWidth={2.2} fill="url(#ruGradEgresos)" dot={{ r: 3.5, fill: CHART.c2 }} />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </article>

                {/* GRÁFICA: TOP CLIENTES POR VALOR (MOVIDA DESDE PESTAÑA CLIENTES) */}
                <article className="ru-panel-card">
                  <div className="ru-panel-header">
                    <div>
                      <div className="ru-kpi-label-wrap">
                        <h2 className="ru-panel-title">Top clientes por valor</h2>
                        {(datosClientesResumen?.ventasUsuariosInternos || 0) > 0 && (
                          <span
                            className="ru-info-trigger-wrap"
                            onMouseEnter={() => setInfoCliOpen(true)}
                            onMouseLeave={() => setInfoCliOpen(false)}
                          >
                            <button
                              type="button"
                              className="ru-info-btn"
                              aria-label="Nota sobre usuarios internos"
                              onClick={() => setInfoCliOpen((p) => !p)}
                            >
                              <Info size={13} />
                            </button>
                            {infoCliOpen && (
                              <span className="ru-info-popover" role="tooltip">
                                Solo incluye rol Cliente ({datosClientesResumen.ventasUsuariosInternos} venta(s) a nombre de usuarios internos excluidas). Recompra: {Number(datosClientesResumen.tasaRecompraPct || 0).toFixed(1)} %.
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                      <p className="ru-panel-subtitle">
                        {metadata?.periodoLabel || "Periodo seleccionado"} · Valores en COP · Tasa recompra: {Number(datosClientesResumen?.tasaRecompraPct || 0).toFixed(1)} %
                      </p>
                    </div>
                    {(datosClientesResumen?.todosClientes || []).length > 0 && (
                      <button type="button" className="ru-detail-btn" onClick={abrirTodosTopClientes}>
                        <Eye size={13} />
                        <span>Ver todo ({datosClientesResumen.todosClientes.length})</span>
                      </button>
                    )}
                  </div>

                  <div className="ru-chart-wrap is-compact">
                    {!(datosClientesResumen?.topClientes || []).length ? (
                      <div className="ru-dash-empty-state">No hay datos en este periodo</div>
                    ) : (
                      <ResponsiveContainer width="100%" height={205}>
                        <BarChart
                          data={datosClientesResumen.topClientes.slice(0, 5)}
                          layout="vertical"
                          margin={{ top: 4, right: 64, left: 6, bottom: 16 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} horizontal={false} />
                          <XAxis
                            type="number"
                            tickFormatter={fmtTickCop}
                            tick={{ fill: CHART.tick, fontSize: 10.5 }}
                            axisLine={{ stroke: CHART.grid }}
                            tickLine={false}
                            label={{ value: "Ingreso real (COP)", position: "insideBottom", offset: -10, fill: CHART.tick, fontSize: 10.5 }}
                          />
                          <YAxis
                            type="category"
                            dataKey="cliente"
                            width={122}
                            tick={{ fill: CHART.tickAlt, fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip content={<TooltipTopCliente />} />
                          <Bar dataKey="ingresoReal" name="Ingreso real (COP)" fill={CHART.c3} radius={[0, 5, 5, 0]} maxBarSize={20}>
                            <LabelList
                              dataKey="ingresoReal"
                              position="right"
                              formatter={(v) => fmtCop(v)}
                              style={{ fill: "var(--primary)", fontSize: 10.5, fontWeight: 700 }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </article>
              </section>
            )}

            {/* PANEL DE ALERTAS ACCIONABLES (COMPACTO) */}
            <section className="ru-panel-card ru-alerts-panel" aria-label="Alertas accionables">
              <div className="ru-panel-header ru-alerts-header">
                <div className="ru-dash-header-left">
                  <h2 className="ru-panel-title">Alertas accionables</h2>
                  <span className="ru-panel-subtitle">Clic para ver detalle</span>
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
                <div className="ru-alerts-grid">
                  {alertasFiltradas.map((alerta) => {
                    const esUrgente = alerta.prioridad === "urgente";
                    return (
                      <button
                        key={alerta.id}
                        type="button"
                        className={`ru-alert-compact-card ${esUrgente ? "is-urgent" : "is-warn"}`}
                        onClick={() => abrirDetalleAlerta(alerta)}
                      >
                        <div className="ru-alert-compact-top">
                          <span className={`ru-alert-pill ${esUrgente ? "is-urgent" : "is-warn"}`}>
                            {esUrgente ? <AlertCircle size={11} /> : <AlertTriangle size={11} />}
                            <span>{esUrgente ? "Urgente" : "Atención"}</span>
                          </span>
                          <span className="ru-alert-cat">{alerta.categoria}</span>
                          {alerta.valorImpacto !== null && alerta.valorImpacto !== undefined && (
                            <span className="ru-alert-impact">{fmtCop(alerta.valorImpacto)}</span>
                          )}
                        </div>
                        <div className="ru-alert-title">{alerta.titulo}</div>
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
