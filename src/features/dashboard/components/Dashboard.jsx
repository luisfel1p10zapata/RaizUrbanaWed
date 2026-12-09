import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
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
  DollarSign,
  Eye,
  Gem,
  Package,
  Percent,
  Receipt,
  RotateCcw,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Store,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  obtenerAccesoriosDashboard,
  obtenerClientesDashboard,
  obtenerComprasDashboard,
  obtenerResumenDashboard,
  obtenerRopaDashboard,
  obtenerVentasDashboard,
} from "../services/dashboardService";
import DashboardModalArea, {
  DashboardChartFrame,
  InfoHint,
} from "./DashboardModalArea";
import {
  CHART_COLORS,
  fmtCop,
  fmtPctEs,
  fmtTickCop,
  truncarTexto,
} from "../utils/dashboardFormat";
import DashboardModalDetalle from "./DashboardModalDetalle";
import "./Dashboard.css";

/* ============================================================
   UTILIDADES DE FECHAS Y CONSTANTES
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
  const d = new Date(hoy.getFullYear(), 0, 1);
  return { fechaDesde: toIsoDate(d), fechaHasta: hasta };
};

const acortarLinea = (item) => {
  if (item?.claveLinea === "ropa") return "Ropa";
  if (item?.claveLinea === "accesorios") return "Accesorios";
  return String(item?.linea || "").replace(/\s*\([^)]*\)/g, "").trim() || item?.linea || "";
};

const ordenarVariantes = (lista, modo) => {
  const arr = [...(lista || [])];
  if (modo === "menos") {
    return arr.sort(
      (a, b) =>
        a.unidadesVendidas - b.unidadesVendidas ||
        b.stock - a.stock ||
        a.producto.localeCompare(b.producto, "es-CO")
    );
  }
  return arr.sort(
    (a, b) =>
      b.unidadesVendidas - a.unidadesVendidas ||
      b.ingresoReal - a.ingresoReal ||
      a.producto.localeCompare(b.producto, "es-CO")
  );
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

const KPI_ICONS = {
  ingreso_real: DollarSign,
  ganancia_bruta: TrendingUp,
  margen_bruto: Percent,
  ticket_promedio: Receipt,
  num_pedidos: ShoppingBag,
  unidades_vendidas: Package,
};

const EMPTY_LIST = [];

/* ============================================================
   TOOLTIPS DE GRÁFICAS PRINCIPALES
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
            <span>Costo de los productos</span>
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
                ? fmtPctEs(item.margenBrutoPct)
                : "Sin dato"}
            </strong>
          </div>
          <div className="ru-chart-tooltip-meta">
            Ventas con costo registrado: {fmtPctEs(item.coberturaCostoPct || 0)} del total
          </div>
        </>
      )}
      <div className="ru-chart-tooltip-meta">
        {item.pedidos} pedido(s) · {item.unidades} unidad(es)
      </div>
    </div>
  );
}

function TooltipFlujoCaja({ active, payload, puedeVerRentabilidad }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.mesLargo || item.mes}</div>
      <div className="ru-chart-tooltip-row">
        <span>Entradas (ventas)</span>
        <strong>{fmtCop(item.ingresosReales)}</strong>
      </div>
      {puedeVerRentabilidad && (
        <>
          <div className="ru-chart-tooltip-row">
            <span>Gastos en compras</span>
            <strong>{fmtCop(item.egresos)}</strong>
          </div>
          <div className="ru-chart-tooltip-row ru-chart-tooltip-divider">
            <span>Diferencia del mes</span>
            <strong className={item.saldo < 0 ? "is-neg" : "is-pos"}>
              {fmtCop(item.saldo)}
            </strong>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================================================
   TARJETA KPI PRINCIPAL
   ============================================================ */

function KpiCard({ kpi, alignRight = false }) {
  const Icon = KPI_ICONS[kpi.clave] || DollarSign;
  const isUp = kpi.tendencia === "up";
  const isDown = kpi.tendencia === "down";
  const toneClass = isUp ? "up" : isDown ? "down" : "neutral";

  return (
    <div className="ru-kpi-card">
      <div className="ru-kpi-top">
        <div className="ru-kpi-label-wrap">
          <span className="ru-kpi-label">{kpi.nombre}</span>
          {kpi.tooltip && (
            <InfoHint
              label={`Información sobre ${kpi.nombre}`}
              texto={kpi.tooltip}
              alignRight={alignRight}
            />
          )}
        </div>
        <span className="ru-kpi-icon" aria-hidden="true">
          <Icon size={16} />
        </span>
      </div>

      <div className="ru-kpi-value-row">
        <span className="ru-kpi-value">{kpi.valorFormateado}</span>
        {kpi.unidad && kpi.unidad !== "%" && (
          <span className="ru-kpi-unit">{kpi.unidad}</span>
        )}
      </div>

      <div className="ru-kpi-bottom">
        {kpi.variacionLabel && (
          <span className={`ru-kpi-delta ${toneClass}`}>
            {isUp && <TrendingUp size={11} />}
            {isDown && <TrendingDown size={11} />}
            <span>{kpi.variacionLabel}</span>
          </span>
        )}
        {kpi.subtexto && <span className="ru-kpi-subtext">{kpi.subtexto}</span>}
      </div>
    </div>
  );
}

/* ============================================================
   COMPONENTE PRINCIPAL: DASHBOARD (UNA SOLA PÁGINA)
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

  const [masFiltrosAbierto, setMasFiltrosAbierto] = useState(false);
  const moreFiltersRef = useRef(null);

  const [modoRentabilidad, setModoRentabilidad] = useState("monto"); // monto | margen
  const [lineaProductos, setLineaProductos] = useState("ropa"); // ropa | accesorios
  const [modoProductos, setModoProductos] = useState("mas"); // mas | menos

  const [modalAlertasAbierto, setModalAlertasAbierto] = useState(false);
  const [filtroAlertaModal, setFiltroAlertaModal] = useState("todas");
  const [areaModalActiva, setAreaModalActiva] = useState(null); // ventas | ropa | accesorios | compras | null

  const [datos, setDatos] = useState(null);
  const [datosAreas, setDatosAreas] = useState({
    ventas: null,
    ropa: null,
    accesorios: null,
    compras: null,
    clientes: null,
  });
  const [cargando, setCargando] = useState(true);
  const [cargandoAreas, setCargandoAreas] = useState(true);
  const [error, setError] = useState("");
  const [recargaSeq, setRecargaSeq] = useState(0);
  const [alturaGrafica, setAlturaGrafica] = useState(() =>
    typeof window !== "undefined" && (window.innerHeight <= 820 || window.innerWidth <= 1440)
      ? 198
      : 230
  );

  useEffect(() => {
    const actualizarAltura = () => {
      const compacta = window.innerHeight <= 820 || window.innerWidth <= 1440;
      setAlturaGrafica(compacta ? 198 : 230);
    };
    window.addEventListener("resize", actualizarAltura);
    return () => window.removeEventListener("resize", actualizarAltura);
  }, []);

  const [modalConfig, setModalConfig] = useState({
    abierto: false,
    titulo: "",
    subtitulo: "",
    nota: "",
    columnas: [],
    filas: [],
  });

  // Cerrar popover "Más filtros" al hacer clic fuera o presionar Escape
  useEffect(() => {
    if (!masFiltrosAbierto) return undefined;
    const onPointerDown = (e) => {
      if (moreFiltersRef.current && !moreFiltersRef.current.contains(e.target)) {
        setMasFiltrosAbierto(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setMasFiltrosAbierto(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [masFiltrosAbierto]);

  // Cerrar modal de alertas con Escape
  useEffect(() => {
    if (!modalAlertasAbierto) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setModalAlertasAbierto(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalAlertasAbierto]);

  // Carga paralela de Resumen ejecutivo + áreas de soporte (sin modificar endpoints del backend)
  useEffect(() => {
    let cancelado = false;

    Promise.all([
      obtenerResumenDashboard(filtros),
      obtenerVentasDashboard(filtros).catch(() => null),
      obtenerRopaDashboard(filtros).catch(() => null),
      obtenerAccesoriosDashboard(filtros).catch(() => null),
      obtenerComprasDashboard(filtros).catch(() => null),
      obtenerClientesDashboard(filtros).catch(() => null),
    ])
      .then(([resumen, ventas, ropa, accesorios, compras, clientes]) => {
        if (cancelado) return;
        setError("");
        setDatos(resumen);
        setDatosAreas({ ventas, ropa, accesorios, compras, clientes });
      })
      .catch((err) => {
        if (cancelado) return;
        setError(err?.message || "No fue posible cargar los indicadores del Dashboard.");
      })
      .finally(() => {
        if (!cancelado) {
          setCargando(false);
          setCargandoAreas(false);
        }
      });

    return () => {
      cancelado = true;
    };
  }, [filtros, recargaSeq]);

  const reintentarCarga = useCallback(() => {
    setCargando(true);
    setCargandoAreas(true);
    setError("");
    setRecargaSeq((n) => n + 1);
  }, []);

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

  const filtrosAvanzadosActivos =
    (filtros.linea !== "todo" ? 1 : 0) +
    (filtros.categoriaId !== "" ? 1 : 0) +
    (filtros.canal !== "todos" ? 1 : 0);

  const hayFiltrosModificados = presetActivo !== "anio" || filtrosAvanzadosActivos > 0;

  const permisos = datos?.permisos || {
    esAdministrador: false,
    puedeVerRentabilidad: false,
    pestanasPermitidas: ["resumen"],
  };
  const areasPermitidas = useMemo(
    () => new Set(permisos.pestanasPermitidas || ["resumen"]),
    [permisos.pestanasPermitidas]
  );
  const puedeVerRentabilidad = Boolean(permisos.puedeVerRentabilidad);
  const puedeVerClientes = areasPermitidas.has("clientes") && Boolean(datosAreas.clientes);

  const metadata = datos?.metadata;
  const categorias = datos?.filtrosOpciones?.categorias || EMPTY_LIST;
  const kpis = datos?.kpis || EMPTY_LIST;
  const rentabilidadPorLinea = datos?.rentabilidadPorLinea || EMPTY_LIST;
  const flujoCaja = datos?.flujoCaja || EMPTY_LIST;
  const alertas = datos?.alertas || EMPTY_LIST;

  // Fila 2: 4 KPIs (Admin: Ingreso, Ganancia, Margen, Unidades; Empleado: Ingreso, Promedio, Pedidos, Unidades)
  const kpisVisiblesResumen = useMemo(() => {
    const coberturaNota =
      metadata && metadata.variantesSinCosto > 0
        ? ` Calculado sobre ${fmtCop(metadata.ingresoConCosto)} en ventas con costo registrado (${fmtPctEs(
            metadata.coberturaCostoPct || 0
          )} del total). Hay ${fmtCop(metadata.ingresoSinCosto)} en ventas sin costo (${metadata.variantesSinCosto} producto(s)).`
        : metadata
          ? ` Ventas con costo registrado: ${fmtPctEs(metadata.coberturaCostoPct || 0)} del total.`
          : "";

    if (!puedeVerRentabilidad) {
      return kpis.slice(0, 4).map((k) => {
        if (k.clave === "ingreso_real" && k.subtexto && k.subtexto.includes("Devoluciones")) {
          return {
            ...k,
            tooltip: [k.tooltip, k.subtexto].filter(Boolean).join(" "),
            subtexto: "Ventas completadas",
          };
        }
        return k;
      });
    }

    const ticketKpi = kpis.find((k) => k.clave === "ticket_promedio");
    const pedidosKpi = kpis.find((k) => k.clave === "num_pedidos");

    return kpis
      .filter((k) => k.clave !== "ticket_promedio" && k.clave !== "num_pedidos")
      .map((k) => {
        if (k.clave === "ingreso_real") {
          const partes = [];
          if (pedidosKpi) partes.push(`${pedidosKpi.valorFormateado} pedidos`);
          if (ticketKpi) partes.push(`promedio ${ticketKpi.valorFormateado}`);
          const notaDevol =
            k.subtexto && k.subtexto.includes("Devoluciones") ? k.subtexto : "";
          return {
            ...k,
            tooltip: [k.tooltip, notaDevol].filter(Boolean).join(" "),
            subtexto: partes.join(" · "),
          };
        }
        if (k.clave === "ganancia_bruta" || k.clave === "margen_bruto") {
          return {
            ...k,
            tooltip: `${k.tooltip || ""}${coberturaNota}`.trim(),
            subtexto:
              metadata && metadata.coberturaCostoPct !== undefined
                ? `Con costo registrado: ${fmtPctEs(metadata.coberturaCostoPct)}`
                : k.subtexto,
          };
        }
        return k;
      });
  }, [kpis, puedeVerRentabilidad, metadata]);

  // Datos para Fila 3 (Gráficas)
  const rentabilidadGrafica = useMemo(
    () =>
      rentabilidadPorLinea.map((r) => ({
        ...r,
        lineaCorta: acortarLinea(r),
      })),
    [rentabilidadPorLinea]
  );

  const hayDatosRentabilidad = useMemo(
    () =>
      rentabilidadPorLinea.some(
        (r) => Number(r.ingresoReal || 0) > 0 || Number(r.pedidos || 0) > 0
      ),
    [rentabilidadPorLinea]
  );

  const hayDatosFlujo = useMemo(
    () =>
      flujoCaja.some((f) =>
        puedeVerRentabilidad
          ? Number(f.ingresosReales || 0) > 0 || Number(f.egresos || 0) > 0
          : Number(f.ingresosReales || 0) > 0
      ),
    [flujoCaja, puedeVerRentabilidad]
  );

  // Datos para Fila 4 (Productos Top 5 + Alertas Top 3)
  const lineaProdActiva =
    filtros.linea === "ropa"
      ? "ropa"
      : filtros.linea === "accesorios"
        ? "accesorios"
        : lineaProductos;

  const productosOrdenados = useMemo(() => {
    const fuente =
      lineaProdActiva === "ropa"
        ? datosAreas.ventas?.ropaRendimientoVariantes
        : datosAreas.ventas?.accesoriosRendimientoVariantes;
    return ordenarVariantes(fuente, modoProductos);
  }, [datosAreas.ventas, lineaProdActiva, modoProductos]);

  const alertasOrdenadas = useMemo(() => {
    return [...alertas].sort((a, b) => {
      const pa = a.prioridad === "urgente" ? 0 : 1;
      const pb = b.prioridad === "urgente" ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return Number(b.valorImpacto || 0) - Number(a.valorImpacto || 0);
    });
  }, [alertas]);

  const alertasTop3 = useMemo(() => alertasOrdenadas.slice(0, 3), [alertasOrdenadas]);

  const alertasModalFiltradas = useMemo(() => {
    if (filtroAlertaModal === "todas") return alertasOrdenadas;
    return alertasOrdenadas.filter((a) => a.prioridad === filtroAlertaModal);
  }, [alertasOrdenadas, filtroAlertaModal]);

  const conteoAlertas = useMemo(() => {
    let urgentes = 0;
    let atencion = 0;
    for (const a of alertas) {
      if (a.prioridad === "urgente") urgentes += 1;
      else atencion += 1;
    }
    return { urgentes, atencion };
  }, [alertas]);

  // Datos para Fila 5 (4 mini tarjetas por área — 2 datos clave por tarjeta, respetando roles)
  const tarjetasArea = useMemo(() => {
    const lista = [];

    if (areasPermitidas.has("ventas")) {
      const v = datosAreas.ventas;
      const web = (v?.resumenCanales || []).find((c) => c.clave === "web") || {
        participacionPct: 0,
        pedidos: 0,
      };
      const perdidasMonto =
        Number(v?.devoluciones?.montoReembolsado || 0) +
        Number(v?.cancelaciones?.montoCancelado || 0);
      const perdidasCasos =
        Number(v?.devoluciones?.totalDevoluciones || 0) +
        Number(v?.cancelaciones?.totalCanceladas || 0);

      lista.push({
        id: "ventas",
        titulo: "Ventas",
        icon: Store,
        metricas: [
          {
            label: "Ventas perdidas",
            valor: v ? fmtCop(perdidasMonto) : "—",
            meta: v ? `${perdidasCasos} caso(s)` : "",
          },
          {
            label: "Tienda online",
            valor: v ? fmtPctEs(web.participacionPct) : "—",
            meta: v ? `${web.pedidos} pedido(s)` : "",
          },
        ],
      });
    }

    if (areasPermitidas.has("ropa")) {
      const r = datosAreas.ropa;
      const inmov30 = r?.inmovilizado30D || r?.inmovilizado30d || [];
      const totalInmov = inmov30.reduce(
        (acc, item) => acc + Number(item.valorInmovilizado || 0),
        0
      );
      const stPct = r?.sellThrough?.sellThroughTotalPct;
      const stockTotal = r?.sellThrough?.totalStock ?? 0;

      lista.push({
        id: "ropa",
        titulo: "Ropa",
        icon: Shirt,
        metricas: [
          {
            label: "% vendido del inventario",
            valor: r && !r.excluidaPorFiltro ? fmtPctEs(stPct || 0) : "—",
            meta: r?.excluidaPorFiltro ? "Filtrado" : "Del total disponible",
          },
          puedeVerRentabilidad
            ? {
                label: "Mercancía sin vender",
                valor: r && !r.excluidaPorFiltro ? fmtCop(totalInmov) : "—",
                meta: r && !r.excluidaPorFiltro ? `${inmov30.length} prenda(s) 30+ d` : "",
              }
            : {
                label: "Inventario actual",
                valor: r && !r.excluidaPorFiltro ? `${stockTotal} uds` : "—",
                meta: r && !r.excluidaPorFiltro ? `${inmov30.length} sin venta 30+ d` : "",
              },
        ],
      });
    }

    if (areasPermitidas.has("accesorios")) {
      const a = datosAreas.accesorios;
      const ord = a?.ordenesResumen;
      const nc = a?.noConformes;

      lista.push({
        id: "accesorios",
        titulo: "Accesorios",
        icon: Gem,
        metricas: [
          {
            label: "Órdenes retrasadas",
            valor: a && !a.excluidaPorFiltro ? `${ord?.retrasadas ?? 0}` : "—",
            meta: a && !a.excluidaPorFiltro ? `de ${ord?.total ?? 0} órdenes` : "Filtrado",
          },
          {
            label: "% con defectos",
            valor: a && !a.excluidaPorFiltro ? fmtPctEs(nc?.tasaNoConformePct || 0) : "—",
            meta:
              a && !a.excluidaPorFiltro
                ? `${nc?.totalUnidadesNoConformes ?? 0} de ${nc?.totalUnidadesProducidas ?? 0} uds`
                : "",
          },
        ],
      });
    }

    if (areasPermitidas.has("compras")) {
      const c = datosAreas.compras;
      const kpiEg = (c?.kpis || []).find((k) => k.clave === "comp_egresos");
      const kpiCant = (c?.kpis || []).find((k) => k.clave === "comp_cantidad");
      const topProv = (c?.todosProveedores || [])[0];

      lista.push({
        id: "compras",
        titulo: "Compras",
        icon: ShoppingCart,
        metricas: [
          puedeVerRentabilidad
            ? {
                label: "Gastos en compras",
                valor: c ? kpiEg?.valorFormateado || "$0" : "—",
                meta: c ? `${kpiCant?.valorFormateado || 0} compras` : "",
              }
            : {
                label: "Compras registradas",
                valor: c ? kpiCant?.valorFormateado || "0" : "—",
                meta: c ? `${(c.todosProveedores || []).length} proveedor(es)` : "",
              },
          {
            label: "Mayor proveedor",
            valor: topProv ? fmtPctEs(topProv.participacionPct) : "0,0 %",
            meta: topProv ? truncarTexto(topProv.proveedor, 20) : "Sin compras",
          },
        ],
      });
    }

    return lista;
  }, [areasPermitidas, datosAreas, puedeVerRentabilidad]);

  /* ---------------- Acciones de apertura de modales ---------------- */

  const abrirDetalleLineas = () => {
    const columnas = [
      { key: "linea", label: "Tipo de producto", tipo: "texto" },
      { key: "pedidos", label: "Pedidos", tipo: "numero" },
      { key: "unidades", label: "Unidades", tipo: "numero" },
      { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
    ];
    if (puedeVerRentabilidad) {
      columnas.push(
        { key: "ingresoConCosto", label: "Ventas con costo (COP)", tipo: "moneda" },
        { key: "costoVendido", label: "Costo de productos (COP)", tipo: "moneda" },
        { key: "gananciaBruta", label: "Ganancia bruta (COP)", tipo: "moneda" },
        { key: "margenBrutoPct", label: "Margen bruto (%)", tipo: "porcentaje" },
        { key: "coberturaCostoPct", label: "Ventas con costo registrado (%)", tipo: "porcentaje" }
      );
    }

    setModalConfig({
      abierto: true,
      titulo: puedeVerRentabilidad
        ? "Ganancia: Ropa vs. Accesorios"
        : "Ventas: Ropa vs. Accesorios",
      subtitulo: metadata?.periodoLabel || "",
      nota: puedeVerRentabilidad
        ? [metadata?.notaGananciaBruta, metadata?.notaEstadosCompra].filter(Boolean).join(" ")
        : "",
      columnas,
      filas: rentabilidadPorLinea,
    });
  };

  const abrirDetalleFlujo = () => {
    const columnas = [
      { key: "mesLargo", label: "Mes", tipo: "texto" },
      { key: "ingresosReales", label: "Entradas por ventas (COP)", tipo: "moneda" },
    ];
    if (puedeVerRentabilidad) {
      columnas.push(
        { key: "egresos", label: "Gastos en compras (COP)", tipo: "moneda" },
        { key: "saldo", label: "Diferencia (COP)", tipo: "moneda" }
      );
    }

    setModalConfig({
      abierto: true,
      titulo: puedeVerRentabilidad
        ? "Entradas y salidas de dinero — Detalle"
        : "Entradas por ventas al mes — Detalle",
      subtitulo: metadata?.periodoLabel || "",
      nota: puedeVerRentabilidad ? metadata?.notaEstadosCompra || "" : "",
      columnas,
      filas: flujoCaja,
    });
  };

  const abrirTodoProductos = () => {
    const esRopa = lineaProdActiva === "ropa";
    setModalConfig({
      abierto: true,
      titulo: `${esRopa ? "Ropa (reventa)" : "Accesorios (fabricados)"} — ${
        modoProductos === "mas" ? "Más vendidos" : "Menos vendidos"
      }`,
      subtitulo: metadata?.periodoLabel || "",
      nota: esRopa
        ? "Incluye todas las prendas activas de Ropa (también las que tienen 0 ventas en el periodo)."
        : "Unidades fabricadas en órdenes de producción dentro del periodo seleccionado.",
      columnas: esRopa
        ? [
            { key: "producto", label: "Producto", tipo: "texto" },
            { key: "variante", label: "Talla · Color", tipo: "badge" },
            { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
            { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
            { key: "stock", label: "Disponible", tipo: "numero" },
            { key: "diasSinVentaLabel", label: "Días sin venta", tipo: "texto" },
          ]
        : [
            { key: "producto", label: "Producto", tipo: "texto" },
            { key: "variante", label: "Variante", tipo: "badge" },
            { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
            { key: "unidadesProducidas", label: "Fabricadas", tipo: "numero" },
            { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
            { key: "stock", label: "Disponible", tipo: "numero" },
          ],
      filas: productosOrdenados,
    });
  };

  const abrirDetalleAlerta = (alerta) => {
    setModalAlertasAbierto(false);
    setModalConfig({
      abierto: true,
      titulo: alerta.titulo,
      subtitulo: `${alerta.categoria} · ${alerta.prioridad === "urgente" ? "Urgente" : "Atención"}`,
      nota: `Acción sugerida: ${alerta.accionSugerida}`,
      columnas: alerta.columnas || [],
      filas: alerta.filas || [],
    });
  };

  /* ============================================================
     RENDER — UNA SOLA PÁGINA (5 FILAS)
     ============================================================ */

  return (
    <div className="ru-root ru-dashboard-root">
      <div className="ru-dash-container">
        {/* FILA 1: ENCABEZADO + BARRA DE FILTROS COMPACTA */}
        <header className="ru-dash-header">
          <div className="ru-dash-header-left">
            <h1 className="ru-dash-title">Dashboard</h1>
            <p className="ru-dash-subtitle">
              {metadata?.periodoLabel
                ? `Periodo: ${metadata.periodoLabel}`
                : "Resumen ejecutivo · Raíz Urbana"}
            </p>
          </div>
          <div className="ru-dash-date-pill">
            <Calendar size={13} />
            <span>{FECHA_HOY_CAP}</span>
          </div>
        </header>

        <section className="ru-filters-card" aria-label="Filtros globales del dashboard">
          <div className="ru-filters-single-row">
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

              <div className="ru-more-filters-wrap" ref={moreFiltersRef}>
                <button
                  type="button"
                  className={`ru-more-filters-btn ${masFiltrosAbierto ? "is-open" : ""} ${
                    filtrosAvanzadosActivos > 0 ? "has-active" : ""
                  }`}
                  aria-expanded={masFiltrosAbierto}
                  onClick={() => setMasFiltrosAbierto((prev) => !prev)}
                >
                  <SlidersHorizontal size={14} />
                  <span>Más filtros</span>
                  {filtrosAvanzadosActivos > 0 && (
                    <span className="ru-filter-count-badge">{filtrosAvanzadosActivos}</span>
                  )}
                </button>

                {masFiltrosAbierto && (
                  <div
                    className="ru-more-filters-popover"
                    role="dialog"
                    aria-label="Filtros avanzados"
                  >
                    <div className="ru-popover-field">
                      <label htmlFor="ru-filter-linea">Tipo de producto</label>
                      <select
                        id="ru-filter-linea"
                        value={filtros.linea}
                        onChange={(e) => actualizarFiltro("linea", e.target.value)}
                      >
                        <option value="todo">Todos los tipos</option>
                        <option value="ropa">Ropa (reventa)</option>
                        <option value="accesorios">Accesorios (fabricados)</option>
                      </select>
                    </div>

                    <div className="ru-popover-field">
                      <label htmlFor="ru-filter-categoria">Categoría</label>
                      <select
                        id="ru-filter-categoria"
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
                    </div>

                    <div className="ru-popover-field">
                      <label htmlFor="ru-filter-canal">Canal de venta</label>
                      <select
                        id="ru-filter-canal"
                        value={filtros.canal}
                        onChange={(e) => actualizarFiltro("canal", e.target.value)}
                      >
                        <option value="todos">Todos los canales</option>
                        <option value="web">Tienda online</option>
                        <option value="fisico">Tienda física</option>
                      </select>
                    </div>

                    <div className="ru-popover-footer">
                      <button
                        type="button"
                        className="ru-text-link-btn"
                        onClick={restablecerFiltros}
                      >
                        Restablecer todo
                      </button>
                      <button
                        type="button"
                        className="ru-btn-primary"
                        onClick={() => setMasFiltrosAbierto(false)}
                      >
                        Listo
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {hayFiltrosModificados && (
                <button
                  type="button"
                  className="ru-reset-btn"
                  onClick={restablecerFiltros}
                  title="Restablecer filtros"
                  aria-label="Restablecer filtros"
                >
                  <RotateCcw size={14} />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* ESTADO DE ERROR */}
        {error && (
          <div className="ru-dash-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
            <button type="button" className="ru-btn-secondary" onClick={reintentarCarga}>
              Reintentar
            </button>
          </div>
        )}

        {/* FILA 2: 4 KPI PRINCIPALES (NO CLICABLES) */}
        <section className="ru-kpi-grid cols-4" aria-label="Indicadores clave">
          {cargando && !datos
            ? Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="ru-kpi-card ru-skeleton-card" />
              ))
            : kpisVisiblesResumen.map((kpi, idx) => (
                <KpiCard key={kpi.clave} kpi={kpi} alignRight={idx >= 2} />
              ))}
        </section>

        {/* FILA 3: 2 GRÁFICAS LADO A LADO (FLUJO DE CAJA + RENTABILIDAD POR LÍNEA) */}
        <section className="ru-charts-grid">
          {/* GRÁFICA 1: FLUJO DE CAJA MENSUAL (EMPLEADO: SOLO INGRESOS REALES POR MES) */}
          <article className="ru-panel-card">
            <div className="ru-panel-header">
              <div className="ru-panel-title-group">
                <div className="ru-kpi-label-wrap">
                  <h2 className="ru-panel-title">
                    {puedeVerRentabilidad
                      ? "Entradas y salidas de dinero"
                      : "Entradas por ventas al mes"}
                  </h2>
                  {puedeVerRentabilidad && metadata?.notaEstadosCompra && (
                    <InfoHint
                      label="Compras incluidas en gastos"
                      texto={metadata.notaEstadosCompra}
                    />
                  )}
                </div>
                <p className="ru-panel-subtitle">
                  {puedeVerRentabilidad
                    ? "Ventas vs. gastos en compras (COP)"
                    : "Ventas completadas por mes (COP)"}
                </p>
              </div>

              <button type="button" className="ru-detail-btn" onClick={abrirDetalleFlujo}>
                <Eye size={13} />
                <span>Ver detalle</span>
              </button>
            </div>

            {cargando && !datos ? (
              <div className="ru-dash-empty-state">Cargando gráfica...</div>
            ) : !hayDatosFlujo ? (
              <div className="ru-dash-empty-state">No hay datos en este periodo</div>
            ) : flujoCaja.length === 1 ? (
              <DashboardChartFrame
                height={alturaGrafica}
                chartKey={`flujo-bar-1m-${puedeVerRentabilidad}-${alturaGrafica}`}
              >
                <BarChart
                  data={flujoCaja}
                  margin={{ top: 24, right: 16, left: 12, bottom: 28 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke={CHART_COLORS.grid}
                    strokeOpacity={0.7}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="mes"
                    tick={{ fill: CHART_COLORS.tickAlt, fontSize: 11.5 }}
                    axisLine={{ stroke: CHART_COLORS.grid }}
                    tickLine={false}
                    label={{
                      value: "Mes",
                      position: "insideBottom",
                      offset: -16,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    tickCount={4}
                    domain={[0, (max) => Math.max(1, Math.ceil((Number(max) || 0) * 1.24))]}
                    tickFormatter={fmtTickCop}
                    tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={74}
                    label={{
                      value: "Valor (COP)",
                      angle: -90,
                      position: "insideLeft",
                      dx: -4,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <Tooltip
                    content={
                      <TooltipFlujoCaja puedeVerRentabilidad={puedeVerRentabilidad} />
                    }
                  />
                  {puedeVerRentabilidad && (
                    <Legend
                      verticalAlign="top"
                      align="right"
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: 11.5, paddingBottom: 8 }}
                    />
                  )}
                  <Bar
                    dataKey="ingresosReales"
                    name="Entradas (ventas)"
                    fill={CHART_COLORS.c1}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={48}
                    minPointSize={4}
                  >
                    <LabelList
                      dataKey="ingresosReales"
                      position="top"
                      formatter={(v) => fmtCop(v)}
                      style={{ fill: "var(--primary)", fontSize: 10.5, fontWeight: 600 }}
                    />
                  </Bar>
                  {puedeVerRentabilidad && (
                    <Bar
                      dataKey="egresos"
                      name="Gastos en compras"
                      fill={CHART_COLORS.c2}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                      minPointSize={4}
                    >
                      <LabelList
                        dataKey="egresos"
                        position="top"
                        formatter={(v) => fmtCop(v)}
                        style={{ fill: "var(--secondary)", fontSize: 10.5, fontWeight: 600 }}
                      />
                    </Bar>
                  )}
                </BarChart>
              </DashboardChartFrame>
            ) : (
              <DashboardChartFrame
                height={alturaGrafica}
                chartKey={`flujo-area-${puedeVerRentabilidad}-${flujoCaja.length}-${alturaGrafica}`}
              >
                <AreaChart
                  data={flujoCaja}
                  margin={{ top: 18, right: 16, left: 12, bottom: 28 }}
                >
                  <defs>
                    <linearGradient id="ruGradIngresos" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        style={{ stopColor: "var(--chart-1)", stopOpacity: 0.22 }}
                      />
                      <stop
                        offset="95%"
                        style={{ stopColor: "var(--chart-1)", stopOpacity: 0.01 }}
                      />
                    </linearGradient>
                    <linearGradient id="ruGradEgresos" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        style={{ stopColor: "var(--chart-2)", stopOpacity: 0.34 }}
                      />
                      <stop
                        offset="95%"
                        style={{ stopColor: "var(--chart-2)", stopOpacity: 0.02 }}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke={CHART_COLORS.grid}
                    strokeOpacity={0.7}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="mes"
                    tick={{ fill: CHART_COLORS.tickAlt, fontSize: 11.5 }}
                    axisLine={{ stroke: CHART_COLORS.grid }}
                    tickLine={false}
                    label={{
                      value: "Mes",
                      position: "insideBottom",
                      offset: -16,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    tickCount={4}
                    domain={[0, (max) => Math.max(1, Math.ceil((Number(max) || 0) * 1.18))]}
                    tickFormatter={fmtTickCop}
                    tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={74}
                    label={{
                      value: "Valor (COP)",
                      angle: -90,
                      position: "insideLeft",
                      dx: -4,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <Tooltip
                    content={
                      <TooltipFlujoCaja puedeVerRentabilidad={puedeVerRentabilidad} />
                    }
                  />
                  {puedeVerRentabilidad && (
                    <Legend
                      verticalAlign="top"
                      align="right"
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: 11.5, paddingBottom: 8 }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="ingresosReales"
                    name="Entradas (ventas)"
                    stroke={CHART_COLORS.c1}
                    strokeWidth={2.2}
                    fill="url(#ruGradIngresos)"
                    dot={{ r: 3.5, fill: CHART_COLORS.c1 }}
                    activeDot={{ r: 5 }}
                  />
                  {puedeVerRentabilidad && (
                    <Area
                      type="monotone"
                      dataKey="egresos"
                      name="Gastos en compras"
                      stroke={CHART_COLORS.c2}
                      strokeWidth={2.2}
                      fill="url(#ruGradEgresos)"
                      dot={{ r: 3.5, fill: CHART_COLORS.c2 }}
                      activeDot={{ r: 5 }}
                    />
                  )}
                </AreaChart>
              </DashboardChartFrame>
            )}
          </article>

          {/* GRÁFICA 2: RENTABILIDAD POR LÍNEA (CON TOGGLE INGRESO Y GANANCIA | MARGEN %) */}
          <article className="ru-panel-card">
            <div className="ru-panel-header">
              <div className="ru-panel-title-group">
                <div className="ru-kpi-label-wrap">
                  <h2 className="ru-panel-title">
                    {puedeVerRentabilidad
                      ? "Ganancia: Ropa vs. Accesorios"
                      : "Ventas: Ropa vs. Accesorios"}
                  </h2>
                  {puedeVerRentabilidad && metadata?.notaGananciaBruta && (
                    <InfoHint
                      label="Cómo se calcula la ganancia entre Ropa y Accesorios"
                      texto={metadata.notaGananciaBruta}
                      alignRight
                    />
                  )}
                </div>
                <p className="ru-panel-subtitle">
                  {puedeVerRentabilidad && modoRentabilidad === "margen"
                    ? "Margen bruto en ventas con costo registrado (%)"
                    : "Valores en COP"}
                </p>
              </div>

              <div className="ru-panel-actions">
                {puedeVerRentabilidad && (
                  <div className="ru-segmented" role="group" aria-label="Vista de rentabilidad">
                    <button
                      type="button"
                      className={`ru-seg-btn ${modoRentabilidad === "monto" ? "is-active" : ""}`}
                      onClick={() => setModoRentabilidad("monto")}
                    >
                      Ingreso y ganancia
                    </button>
                    <button
                      type="button"
                      className={`ru-seg-btn ${modoRentabilidad === "margen" ? "is-active" : ""}`}
                      onClick={() => setModoRentabilidad("margen")}
                    >
                      Margen %
                    </button>
                  </div>
                )}
                <button type="button" className="ru-detail-btn" onClick={abrirDetalleLineas}>
                  <Eye size={13} />
                  <span>Ver detalle</span>
                </button>
              </div>
            </div>

            {cargando && !datos ? (
              <div className="ru-dash-empty-state">Cargando gráfica...</div>
            ) : !hayDatosRentabilidad ? (
              <div className="ru-dash-empty-state">No hay datos en este periodo</div>
            ) : puedeVerRentabilidad && modoRentabilidad === "margen" ? (
              <DashboardChartFrame height={alturaGrafica} chartKey={`rent-margen-horizontal-${alturaGrafica}`}>
                <BarChart
                  data={rentabilidadGrafica}
                  layout="vertical"
                  margin={{ top: 14, right: 70, left: 14, bottom: 28 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke={CHART_COLORS.grid}
                    strokeOpacity={0.7}
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tickCount={5}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                    axisLine={{ stroke: CHART_COLORS.grid }}
                    tickLine={false}
                    label={{
                      value: "Margen bruto (%)",
                      position: "insideBottom",
                      offset: -16,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    type="category"
                    dataKey="lineaCorta"
                    width={98}
                    tick={{ fill: CHART_COLORS.tickAlt, fontSize: 12, fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                    label={{
                      value: "Tipo de producto",
                      angle: -90,
                      position: "insideLeft",
                      dx: -2,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <Tooltip
                    content={
                      <TooltipRentabilidad puedeVerRentabilidad={puedeVerRentabilidad} />
                    }
                  />
                  <Bar
                    dataKey="margenBrutoPct"
                    name="Margen bruto (%)"
                    fill={CHART_COLORS.c1}
                    radius={[0, 6, 6, 0]}
                    maxBarSize={32}
                    minPointSize={4}
                  >
                    <LabelList
                      dataKey="margenBrutoPct"
                      position="right"
                      formatter={(v) =>
                        v !== null && v !== undefined ? fmtPctEs(v) : "Sin dato"
                      }
                      style={{ fill: "var(--primary)", fontSize: 11.5, fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </DashboardChartFrame>
            ) : (
              <DashboardChartFrame
                height={alturaGrafica}
                chartKey={`rent-monto-vertical-${puedeVerRentabilidad}-${alturaGrafica}`}
              >
                <BarChart
                  data={rentabilidadGrafica}
                  margin={{ top: 24, right: 16, left: 12, bottom: 28 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 4"
                    stroke={CHART_COLORS.grid}
                    strokeOpacity={0.7}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="lineaCorta"
                    tick={{ fill: CHART_COLORS.tickAlt, fontSize: 12, fontWeight: 600 }}
                    axisLine={{ stroke: CHART_COLORS.grid }}
                    tickLine={false}
                    label={{
                      value: "Tipo de producto",
                      position: "insideBottom",
                      offset: -16,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                    }}
                  />
                  <YAxis
                    tickCount={4}
                    domain={[0, (max) => Math.max(1, Math.ceil((Number(max) || 0) * 1.24))]}
                    tickFormatter={fmtTickCop}
                    tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={74}
                    label={{
                      value: "Valor (COP)",
                      angle: -90,
                      position: "insideLeft",
                      dx: -4,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <Tooltip
                    content={
                      <TooltipRentabilidad puedeVerRentabilidad={puedeVerRentabilidad} />
                    }
                  />
                  {puedeVerRentabilidad && (
                    <Legend
                      verticalAlign="top"
                      align="right"
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: 11.5, paddingBottom: 8 }}
                    />
                  )}
                  <Bar
                    dataKey="ingresoReal"
                    name="Ingreso real"
                    fill={CHART_COLORS.c1}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={48}
                    minPointSize={4}
                  >
                    <LabelList
                      dataKey="ingresoReal"
                      position="top"
                      formatter={(v) => fmtCop(v)}
                      style={{ fill: "var(--primary)", fontSize: 10.5, fontWeight: 600 }}
                    />
                  </Bar>
                  {puedeVerRentabilidad && (
                    <Bar
                      dataKey="gananciaBruta"
                      name="Ganancia bruta"
                      fill={CHART_COLORS.c2}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                      minPointSize={4}
                    >
                      <LabelList
                        dataKey="gananciaBruta"
                        position="top"
                        formatter={(v) =>
                          v !== null && v !== undefined ? fmtCop(v) : "Sin dato"
                        }
                        style={{ fill: "var(--secondary)", fontSize: 10.5, fontWeight: 600 }}
                      />
                    </Bar>
                  )}
                </BarChart>
              </DashboardChartFrame>
            )}
          </article>
        </section>

        {/* FILA 4: PRODUCTOS (TOP 5) + ALERTAS PRIORITARIAS (TOP 3 + VER TODAS) */}
        <section className="ru-charts-grid">
          <article className="ru-panel-card">
            <div className="ru-panel-header">
              <div className="ru-panel-title-group">
                <div className="ru-kpi-label-wrap">
                  <h2 className="ru-panel-title">Productos (Top 5)</h2>
                  {lineaProdActiva === "accesorios" && (
                    <InfoHint
                      label="Información sobre unidades fabricadas"
                      texto="Fabricadas indica las unidades hechas en órdenes de producción durante el periodo."
                    />
                  )}
                </div>
                <p className="ru-panel-subtitle">
                  {lineaProdActiva === "ropa" ? "Ropa (reventa)" : "Accesorios (fabricados)"} ·{" "}
                  {modoProductos === "mas" ? "Más vendidos" : "Menos vendidos"}
                </p>
              </div>

              <div className="ru-panel-actions">
                {filtros.linea === "todo" && (
                  <div className="ru-segmented" role="group" aria-label="Tipo de producto">
                    <button
                      type="button"
                      className={`ru-seg-btn ${lineaProdActiva === "ropa" ? "is-active" : ""}`}
                      onClick={() => setLineaProductos("ropa")}
                    >
                      Ropa
                    </button>
                    <button
                      type="button"
                      className={`ru-seg-btn ${
                        lineaProdActiva === "accesorios" ? "is-active" : ""
                      }`}
                      onClick={() => setLineaProductos("accesorios")}
                    >
                      Accesorios
                    </button>
                  </div>
                )}

                <div className="ru-segmented" role="group" aria-label="Orden de productos">
                  <button
                    type="button"
                    className={`ru-seg-btn ${modoProductos === "mas" ? "is-active" : ""}`}
                    onClick={() => setModoProductos("mas")}
                  >
                    Más vendidos
                  </button>
                  <button
                    type="button"
                    className={`ru-seg-btn ${modoProductos === "menos" ? "is-active" : ""}`}
                    onClick={() => setModoProductos("menos")}
                  >
                    Menos vendidos
                  </button>
                </div>

                {productosOrdenados.length > 0 && (
                  <button type="button" className="ru-detail-btn" onClick={abrirTodoProductos}>
                    <Eye size={13} />
                    <span>Ver todo ({productosOrdenados.length})</span>
                  </button>
                )}
              </div>
            </div>

            {cargandoAreas && !datosAreas.ventas ? (
              <div className="ru-dash-empty-state is-compact">Cargando productos...</div>
            ) : productosOrdenados.length === 0 ? (
              <div className="ru-dash-empty-state is-compact">
                No hay productos en este periodo.
              </div>
            ) : lineaProdActiva === "ropa" ? (
              <div className="ru-table-wrap">
                <table className="ru-data-table">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th className="is-num">Vendidas</th>
                      <th className="is-num">Ingreso</th>
                      <th className="is-num">Disponible</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productosOrdenados.slice(0, 5).map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="ru-cell-stack">
                            <span className="ru-cell-primary">{item.producto}</span>
                            <span className="ru-cell-secondary">{item.variante}</span>
                          </div>
                        </td>
                        <td className="is-num">{item.unidadesVendidas}</td>
                        <td className="is-num">
                          <strong>{fmtCop(item.ingresoReal)}</strong>
                        </td>
                        <td className="is-num">{item.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="ru-table-wrap">
                <table className="ru-data-table">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th className="is-num">Vendidas</th>
                      <th className="is-num">Fabric.</th>
                      <th className="is-num">Ingreso</th>
                      <th className="is-num">Disponible</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productosOrdenados.slice(0, 5).map((item) => (
                      <tr key={item.id}>
                        <td>
                          <div className="ru-cell-stack">
                            <span className="ru-cell-primary">
                              {item.producto}
                              {item.produccionMayorVenta && (
                                <span
                                  className="ru-prod-warn-badge"
                                  title="Se fabricaron más unidades de las que se vendieron en este periodo"
                                >
                                  <AlertTriangle size={10} />
                                  Se fabricó más de lo vendido
                                </span>
                              )}
                            </span>
                            <span className="ru-cell-secondary">{item.variante}</span>
                          </div>
                        </td>
                        <td className="is-num">{item.unidadesVendidas}</td>
                        <td className="is-num">
                          <strong>{item.unidadesProducidas}</strong>
                        </td>
                        <td className="is-num">
                          <strong>{fmtCop(item.ingresoReal)}</strong>
                        </td>
                        <td className="is-num">{item.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>

          {/* ALERTAS PRIORITARIAS (SOLO TOP 3 + VER TODAS) */}
          <article className="ru-panel-card" aria-label="Alertas prioritarias">
            <div className="ru-panel-header">
              <div className="ru-panel-title-group">
                <h2 className="ru-panel-title">Alertas prioritarias</h2>
                <p className="ru-panel-subtitle">
                  {alertas.length === 0
                    ? "Sin pendientes activos"
                    : `${conteoAlertas.urgentes} urgente(s) · ${conteoAlertas.atencion} atención`}
                </p>
              </div>

              {alertas.length > 0 && (
                <button
                  type="button"
                  className="ru-detail-btn"
                  onClick={() => {
                    setFiltroAlertaModal("todas");
                    setModalAlertasAbierto(true);
                  }}
                >
                  <Eye size={13} />
                  <span>Ver todas ({alertas.length})</span>
                </button>
              )}
            </div>

            {cargando && !datos ? (
              <div className="ru-dash-empty-state is-compact">
                Evaluando alertas operativas...
              </div>
            ) : alertasTop3.length === 0 ? (
              <div className="ru-alerts-empty">
                <CheckCircle2 size={18} />
                <span>No hay alertas pendientes en este periodo.</span>
              </div>
            ) : (
              <div className="ru-priority-alerts-list">
                {alertasTop3.map((alerta) => {
                  const esUrgente = alerta.prioridad === "urgente";
                  return (
                    <button
                      key={alerta.id}
                      type="button"
                      className={`ru-alert-row-card ${esUrgente ? "is-urgent" : "is-warn"}`}
                      onClick={() => abrirDetalleAlerta(alerta)}
                    >
                      <div className="ru-alert-row-main">
                        <div className="ru-alert-row-meta">
                          <span
                            className={`ru-alert-pill ${esUrgente ? "is-urgent" : "is-warn"}`}
                          >
                            {esUrgente ? <AlertCircle size={11} /> : <AlertTriangle size={11} />}
                            <span>{esUrgente ? "Urgente" : "Atención"}</span>
                          </span>
                          <span className="ru-alert-cat">{alerta.categoria}</span>
                        </div>
                        <div className="ru-alert-title">{alerta.titulo}</div>
                      </div>

                      <div className="ru-alert-row-right">
                        {alerta.valorImpacto !== null && alerta.valorImpacto !== undefined && (
                          <span className="ru-alert-impact">{fmtCop(alerta.valorImpacto)}</span>
                        )}
                        <ChevronRight size={15} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </article>
        </section>

        {/* FILA 5: 4 MINI TARJETAS POR ÁREA (CON BOTÓN VER DETALLE → MODAL COMPLETO) */}
        {tarjetasArea.length > 0 && (
          <section
            className={`ru-areas-grid cols-${Math.min(tarjetasArea.length, 4)}`}
            aria-label="Resumen por área"
          >
            {tarjetasArea.map((area) => {
              const AreaIcon = area.icon;
              return (
                <article key={area.id} className="ru-area-card">
                  <div className="ru-area-card-head">
                    <div className="ru-area-card-title-wrap">
                      <span className="ru-area-card-icon" aria-hidden="true">
                        <AreaIcon size={15} />
                      </span>
                      <h3 className="ru-area-card-title">{area.titulo}</h3>
                    </div>
                    <button
                      type="button"
                      className="ru-detail-btn"
                      onClick={() => setAreaModalActiva(area.id)}
                    >
                      <Eye size={13} />
                      <span>Ver detalle</span>
                    </button>
                  </div>

                  <div className="ru-area-metrics">
                    {area.metricas.map((m) => (
                      <div key={m.label} className="ru-area-metric-item">
                        <span className="ru-area-metric-label">{m.label}</span>
                        <strong className="ru-area-metric-val">{m.valor}</strong>
                        {m.meta && <span className="ru-area-metric-meta">{m.meta}</span>}
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </div>

      {/* MODAL: TODAS LAS ALERTAS CON FILTRO DE PRIORIDAD */}
      {modalAlertasAbierto && (
        <div
          className="ru-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Todas las alertas"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalAlertasAbierto(false);
          }}
        >
          <div className="ru-modal-card">
            <div className="ru-modal-header">
              <div>
                <h3 className="ru-modal-title">Todas las alertas</h3>
                <p className="ru-modal-subtitle">
                  {metadata?.periodoLabel || ""} · Haz clic en una alerta para ver el detalle
                </p>
              </div>
              <button
                type="button"
                className="ru-modal-close"
                onClick={() => setModalAlertasAbierto(false)}
                aria-label="Cerrar alertas"
              >
                <X size={18} />
              </button>
            </div>

            <div className="ru-modal-toolbar">
              <div className="ru-segmented" role="group" aria-label="Filtrar alertas por prioridad">
                <button
                  type="button"
                  className={`ru-seg-btn ${filtroAlertaModal === "todas" ? "is-active" : ""}`}
                  onClick={() => setFiltroAlertaModal("todas")}
                >
                  Todas ({alertas.length})
                </button>
                <button
                  type="button"
                  className={`ru-seg-btn is-urgent ${
                    filtroAlertaModal === "urgente" ? "is-active" : ""
                  }`}
                  onClick={() => setFiltroAlertaModal("urgente")}
                >
                  Urgentes ({conteoAlertas.urgentes})
                </button>
                <button
                  type="button"
                  className={`ru-seg-btn is-warn ${
                    filtroAlertaModal === "atencion" ? "is-active" : ""
                  }`}
                  onClick={() => setFiltroAlertaModal("atencion")}
                >
                  Atención ({conteoAlertas.atencion})
                </button>
              </div>
            </div>

            <div className="ru-modal-body">
              {alertasModalFiltradas.length === 0 ? (
                <div className="ru-alerts-empty">
                  <CheckCircle2 size={18} />
                  <span>No hay alertas en esta categoría.</span>
                </div>
              ) : (
                <div className="ru-priority-alerts-list">
                  {alertasModalFiltradas.map((alerta) => {
                    const esUrgente = alerta.prioridad === "urgente";
                    return (
                      <button
                        key={alerta.id}
                        type="button"
                        className={`ru-alert-row-card ${esUrgente ? "is-urgent" : "is-warn"}`}
                        onClick={() => abrirDetalleAlerta(alerta)}
                      >
                        <div className="ru-alert-row-main">
                          <div className="ru-alert-row-meta">
                            <span
                              className={`ru-alert-pill ${esUrgente ? "is-urgent" : "is-warn"}`}
                            >
                              {esUrgente ? <AlertCircle size={11} /> : <AlertTriangle size={11} />}
                              <span>{esUrgente ? "Urgente" : "Atención"}</span>
                            </span>
                            <span className="ru-alert-cat">{alerta.categoria}</span>
                          </div>
                          <div className="ru-alert-title">{alerta.titulo}</div>
                          {alerta.descripcion && (
                            <div className="ru-alert-desc">{alerta.descripcion}</div>
                          )}
                          {alerta.accionSugerida && (
                            <div className="ru-alert-action">
                              <strong>Acción:</strong> {alerta.accionSugerida}
                            </div>
                          )}
                        </div>

                        <div className="ru-alert-row-right">
                          {alerta.valorImpacto !== null && alerta.valorImpacto !== undefined && (
                            <span className="ru-alert-impact">{fmtCop(alerta.valorImpacto)}</span>
                          )}
                          <ChevronRight size={16} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="ru-modal-footer">
              <span className="ru-modal-count">
                {alertasModalFiltradas.length} alerta
                {alertasModalFiltradas.length === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                className="ru-btn-secondary"
                onClick={() => setModalAlertasAbierto(false)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE DETALLE POR ÁREA (VENTAS, ROPA, ACCESORIOS, COMPRAS) */}
      <DashboardModalArea
        area={areaModalActiva}
        periodoLabel={metadata?.periodoLabel || ""}
        puedeVerRentabilidad={puedeVerRentabilidad}
        puedeVerClientes={puedeVerClientes}
        datosArea={areaModalActiva ? datosAreas[areaModalActiva] : null}
        datosClientes={datosAreas.clientes}
        cargando={cargandoAreas}
        onClose={() => setAreaModalActiva(null)}
      />

      {/* MODAL DE DETALLE ORDENABLE (KPIS, GRÁFICAS, PRODUCTOS, ALERTAS) */}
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
