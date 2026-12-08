import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Globe,
  Info,
  Store,
  X,
} from "lucide-react";

import {
  CHART_COLORS,
  fmtCop,
  fmtPctEs,
  fmtTickCop,
  truncarTexto,
} from "../utils/dashboardFormat";

/* ============================================================
   CONTENEDOR DE GRÁFICAS Y TOOLTIP ⓘ COMPARTIDOS
   ============================================================ */

/**
 * Contenedor robusto para Recharts 3.x:
 * - Evita height=0 / gráficas en blanco dentro de modales o grids flexibles.
 * - Aplica `key` para remontar limpiamente al cambiar layout o dataKey.
 */
export function DashboardChartFrame({ height = 230, chartKey, children }) {
  return (
    <div className="ru-chart-frame" style={{ width: "100%", height: `${height}px` }}>
      <ResponsiveContainer
        key={chartKey}
        width="100%"
        height={height}
        minWidth={0}
        initialDimension={{ width: 520, height }}
      >
        {children}
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Ícono de información (ⓘ) reutilizable con popover que no desborda el borde derecho.
 */
export function InfoHint({ label, texto, alignRight = false }) {
  const [open, setOpen] = useState(false);
  if (!texto) return null;
  return (
    <span
      className="ru-info-trigger-wrap"
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="ru-info-btn"
        aria-label={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
      >
        <Info size={14} />
      </button>
      {open && (
        <span className={`ru-info-popover ${alignRight ? "align-right" : ""}`} role="tooltip">
          {texto}
        </span>
      )}
    </span>
  );
}

/* ============================================================
   TABLA ORDENABLE CON ENCABEZADO FIJO PARA MODALES DE ÁREA
   ============================================================ */

function formatearCelda(valor, tipo) {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (tipo === "moneda") return fmtCop(valor);
  if (tipo === "porcentaje") return fmtPctEs(valor);
  if (tipo === "numero") return Number(valor).toLocaleString("es-CO");
  if (tipo === "badge") {
    return <span className="ru-dash-table-badge">{String(valor)}</span>;
  }
  if (tipo === "status_st") {
    const n = Number(valor || 0);
    return (
      <span className={`ru-status-pill ${n < 20 ? "is-urgent" : "is-ok"}`}>
        {fmtPctEs(n)}
      </span>
    );
  }
  if (tipo === "status_cap") {
    const n = Number(valor);
    return (
      <span className={`ru-status-pill ${n === 0 ? "is-urgent" : "is-ok"}`}>
        {n} uds
      </span>
    );
  }
  return String(valor);
}

function TablaOrdenableModal({
  columnas,
  filas,
  emptyText = "No hay registros para mostrar en este periodo.",
  defaultSortKey = null,
  defaultSortDir = "desc",
}) {
  const [sortCol, setSortCol] = useState(defaultSortKey);
  const [sortDir, setSortDir] = useState(defaultSortDir);

  const filasOrdenadas = useMemo(() => {
    const base = filas || [];
    if (!sortCol) return base;
    const colDef = columnas.find((c) => c.key === sortCol);
    const esNumerica =
      colDef &&
      ["moneda", "numero", "porcentaje", "status_st", "status_cap"].includes(colDef.tipo);

    return [...base].sort((a, b) => {
      const va = a?.[sortCol];
      const vb = b?.[sortCol];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (esNumerica) {
        const diff = Number(va) - Number(vb);
        return sortDir === "asc" ? diff : -diff;
      }
      const cmp = String(va).localeCompare(String(vb), "es-CO", {
        numeric: true,
        sensitivity: "base",
      });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filas, sortCol, sortDir, columnas]);

  const toggleSort = (key) => {
    if (sortCol === key) {
      setSortDir((p) => (p === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(key);
      setSortDir("desc");
    }
  };

  if (!filasOrdenadas.length) {
    return <div className="ru-dash-empty-state is-compact">{emptyText}</div>;
  }

  return (
    <div className="ru-modal-section-table">
      <table className="ru-modal-table">
        <thead>
          <tr>
            {columnas.map((col) => {
              const isNum = ["moneda", "numero", "porcentaje", "status_st", "status_cap"].includes(
                col.tipo
              );
              const active = sortCol === col.key;
              return (
                <th key={col.key} className={isNum ? "is-num" : ""}>
                  <button
                    type="button"
                    className={`ru-sort-btn ${active ? "is-active" : ""}`}
                    onClick={() => toggleSort(col.key)}
                  >
                    <span>{col.label}</span>
                    {active ? (
                      sortDir === "asc" ? (
                        <ArrowUp size={12} />
                      ) : (
                        <ArrowDown size={12} />
                      )
                    ) : (
                      <ArrowUpDown size={12} className="ru-sort-idle" />
                    )}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {filasOrdenadas.map((fila, idx) => (
            <tr key={fila.id ?? fila.codigo ?? idx}>
              {columnas.map((col) => {
                const isNum = [
                  "moneda",
                  "numero",
                  "porcentaje",
                  "status_st",
                  "status_cap",
                ].includes(col.tipo);
                const val = fila?.[col.key];
                const isNeg = isNum && typeof val === "number" && val < 0;
                const sinCosto = col.mutedIfNull && (val === null || val === undefined);
                return (
                  <td
                    key={col.key}
                    className={`${isNum ? "is-num" : ""} ${isNeg ? "is-neg" : ""}`}
                  >
                    {sinCosto ? (
                      <span className="ru-muted-cell">Sin costo</span>
                    ) : (
                      formatearCelda(val, col.tipo)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ============================================================
   TOOLTIPS DE GRÁFICAS DE ÁREA
   ============================================================ */

function TooltipVentasMes({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.mesLargo || item.mes}</div>
      <div className="ru-chart-tooltip-row">
        <span>Ingreso real</span>
        <strong>{fmtCop(item.ingresoReal)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Pedidos completados</span>
        <strong>{item.pedidos}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Valor promedio por pedido</span>
        <strong>{fmtCop(item.ticketPromedio)}</strong>
      </div>
    </div>
  );
}

function TooltipTallaColor({ active, payload, campo }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item[campo]}</div>
      <div className="ru-chart-tooltip-row">
        <span>Unidades vendidas</span>
        <strong>{item.unidades}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Ingreso real</span>
        <strong>{fmtCop(item.ingresoReal)}</strong>
      </div>
    </div>
  );
}

function TooltipProdVsVentas({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.accesorio || item.producto}</div>
      <div className="ru-chart-tooltip-row">
        <span>Unidades fabricadas</span>
        <strong>{item.unidadesProducidas}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Unidades vendidas</span>
        <strong>{item.unidadesVendidas}</strong>
      </div>
      <div className="ru-chart-tooltip-row ru-chart-tooltip-divider">
        <span>Diferencia (Fabricadas − Vendidas)</span>
        <strong>{item.diferencia >= 0 ? `+${item.diferencia}` : item.diferencia}</strong>
      </div>
    </div>
  );
}

function TooltipEgresosMes({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.mesLargo || item.mes}</div>
      <div className="ru-chart-tooltip-row">
        <span>Productos terminados</span>
        <strong>{fmtCop(item.egresosRopa)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Insumos</span>
        <strong>{fmtCop(item.egresosInsumos)}</strong>
      </div>
      <div className="ru-chart-tooltip-row ru-chart-tooltip-divider">
        <span>Total en compras</span>
        <strong>{fmtCop(item.totalEgresos)}</strong>
      </div>
      <div className="ru-chart-tooltip-meta">{item.compras} compra(s)</div>
    </div>
  );
}

function TooltipProveedor({ active, payload, puedeVerRentabilidad }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.proveedor}</div>
      <div className="ru-chart-tooltip-row">
        <span>Participación</span>
        <strong>{fmtPctEs(item.participacionPct)}</strong>
      </div>
      {puedeVerRentabilidad && (
        <div className="ru-chart-tooltip-row">
          <span>Monto comprado</span>
          <strong>{fmtCop(item.monto)}</strong>
        </div>
      )}
      <div className="ru-chart-tooltip-row">
        <span>Compras</span>
        <strong>{item.compras}</strong>
      </div>
    </div>
  );
}

/* Label superior robusto para barras apiladas (funciona incluso cuando la barra superior es 0) */
function LabelTotalEgreso({ x, y, width, value }) {
  if (value === null || value === undefined || Number(value) <= 0) return null;
  const cx = Number(x || 0) + Number(width || 0) / 2;
  const cy = Math.max(12, Number(y || 0) - 7);
  return (
    <text
      x={cx}
      y={cy}
      textAnchor="middle"
      fill="var(--primary)"
      fontSize={10.5}
      fontWeight={600}
    >
      {fmtCop(value)}
    </text>
  );
}

/* ============================================================
   CONTENIDO DE CADA MODAL DE ÁREA
   ============================================================ */

function ContenidoModalVentas({ datos, datosClientes, puedeVerClientes }) {
  const resumenCanales = datos?.resumenCanales || [];
  const ventasPorMes = datos?.ventasPorMes || [];
  const devoluciones = datos?.devoluciones;
  const cancelaciones = datos?.cancelaciones;

  const canalWeb = resumenCanales.find((c) => c.clave === "web") || {
    ingresoReal: 0,
    pedidos: 0,
    participacionPct: 0,
  };
  const canalFisico = resumenCanales.find((c) => c.clave === "fisico") || {
    ingresoReal: 0,
    pedidos: 0,
    participacionPct: 0,
  };

  const filasPerdidas = useMemo(() => {
    const dev = (devoluciones?.detalle || []).map((d, i) => ({
      id: `dev-${i}`,
      tipo: "Devolución",
      referencia: `${d.codigo} (Venta #${d.venta})`,
      fecha: d.fecha,
      motivo: d.motivo,
      monto: d.monto_reembolso,
    }));
    const canc = (cancelaciones?.detalle || []).map((c, i) => ({
      id: `canc-${i}`,
      tipo: "Cancelación",
      referencia: `Venta #${c.codigo}`,
      fecha: c.fecha,
      motivo: c.motivo,
      monto: c.monto,
    }));
    return [...canc, ...dev];
  }, [devoluciones, cancelaciones]);

  const top10Clientes = useMemo(
    () => (datosClientes?.topClientes || []).slice(0, 10),
    [datosClientes]
  );

  const notaClientes = useMemo(() => {
    const internas = datosClientes?.ventasUsuariosInternos || 0;
    const base =
      "Solo incluye usuarios con rol Cliente (excluye usuarios internos y Cliente General).";
    return internas > 0
      ? `${base} Se excluyeron ${internas} venta(s) registrada(s) a nombre de usuarios internos.`
      : base;
  }, [datosClientes]);

  return (
    <div className="ru-modal-sections">
      {/* 1. Resumen de canales */}
      <div className="ru-modal-channel-grid">
        <div className="ru-modal-mini-stat">
          <div className="ru-modal-mini-stat-top">
            <span>Tienda online</span>
            <Globe size={15} />
          </div>
          <strong>{fmtCop(canalWeb.ingresoReal)}</strong>
          <span>
            {canalWeb.pedidos} pedido(s) · {fmtPctEs(canalWeb.participacionPct)}
          </span>
        </div>
        <div className="ru-modal-mini-stat">
          <div className="ru-modal-mini-stat-top">
            <span>Tienda física</span>
            <Store size={15} />
          </div>
          <strong>{fmtCop(canalFisico.ingresoReal)}</strong>
          <span>
            {canalFisico.pedidos} pedido(s) · {fmtPctEs(canalFisico.participacionPct)}
          </span>
        </div>
      </div>

      {/* 2. Gráficas: Ingreso real por mes + Pedidos completados por mes */}
      <div className="ru-modal-charts-grid">
        <div className="ru-modal-chart-card">
          <div className="ru-modal-section-head">
            <h4>Ingreso real por mes</h4>
            <span>Valores en COP</span>
          </div>
          {ventasPorMes.length === 0 ? (
            <div className="ru-dash-empty-state is-compact">
              No hay ventas completadas en este periodo.
            </div>
          ) : (
            <DashboardChartFrame height={235} chartKey={`ventas-ing-${ventasPorMes.length}`}>
              <BarChart
                data={ventasPorMes}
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
                  domain={[0, (max) => Math.max(1, Math.ceil((Number(max) || 0) * 1.22))]}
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
                <Tooltip content={<TooltipVentasMes />} />
                <Bar
                  dataKey="ingresoReal"
                  name="Ingreso real (COP)"
                  fill={CHART_COLORS.c1}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={46}
                  minPointSize={4}
                >
                  <LabelList
                    dataKey="ingresoReal"
                    position="top"
                    formatter={(v) => fmtCop(v)}
                    style={{ fill: "var(--primary)", fontSize: 10.5, fontWeight: 600 }}
                  />
                </Bar>
              </BarChart>
            </DashboardChartFrame>
          )}
        </div>

        <div className="ru-modal-chart-card">
          <div className="ru-modal-section-head">
            <h4>Pedidos completados por mes</h4>
            <span>Cantidad de pedidos</span>
          </div>
          {ventasPorMes.length === 0 ? (
            <div className="ru-dash-empty-state is-compact">
              No hay pedidos completados en este periodo.
            </div>
          ) : ventasPorMes.length === 1 ? (
            <DashboardChartFrame height={235} chartKey="ventas-ped-1m">
              <BarChart
                data={ventasPorMes}
                margin={{ top: 24, right: 16, left: 8, bottom: 28 }}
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
                  allowDecimals={false}
                  tickCount={4}
                  domain={[0, (max) => Math.max(2, Math.ceil((Number(max) || 0) * 1.25))]}
                  tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  label={{
                    value: "Pedidos",
                    angle: -90,
                    position: "insideLeft",
                    dx: -2,
                    fill: CHART_COLORS.tick,
                    fontSize: 11,
                    style: { textAnchor: "middle" },
                  }}
                />
                <Tooltip content={<TooltipVentasMes />} />
                <Bar
                  dataKey="pedidos"
                  name="Pedidos"
                  fill={CHART_COLORS.c1}
                  radius={[6, 6, 0, 0]}
                  maxBarSize={46}
                  minPointSize={4}
                >
                  <LabelList
                    dataKey="pedidos"
                    position="top"
                    style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </DashboardChartFrame>
          ) : (
            <DashboardChartFrame height={235} chartKey="ventas-ped-line">
              <LineChart
                data={ventasPorMes}
                margin={{ top: 24, right: 20, left: 8, bottom: 28 }}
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
                  allowDecimals={false}
                  tickCount={4}
                  domain={[0, (max) => Math.max(2, Math.ceil((Number(max) || 0) * 1.25))]}
                  tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                  label={{
                    value: "Pedidos",
                    angle: -90,
                    position: "insideLeft",
                    dx: -2,
                    fill: CHART_COLORS.tick,
                    fontSize: 11,
                    style: { textAnchor: "middle" },
                  }}
                />
                <Tooltip content={<TooltipVentasMes />} />
                <Line
                  type="monotone"
                  dataKey="pedidos"
                  name="Pedidos"
                  stroke={CHART_COLORS.c1}
                  strokeWidth={2.4}
                  dot={{ r: 4, fill: CHART_COLORS.c1 }}
                  activeDot={{ r: 6 }}
                >
                  <LabelList
                    dataKey="pedidos"
                    position="top"
                    offset={9}
                    style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 700 }}
                  />
                </Line>
              </LineChart>
            </DashboardChartFrame>
          )}
        </div>
      </div>

      {/* 3. Devoluciones y cancelaciones */}
      <div className="ru-modal-section-block">
        <div className="ru-modal-section-head">
          <h4>Devoluciones y cancelaciones</h4>
          <span>
            {devoluciones?.totalDevoluciones ?? 0} dev. ({fmtCop(devoluciones?.montoReembolsado || 0)}) ·{" "}
            {cancelaciones?.totalCanceladas ?? 0} canc. ({fmtCop(cancelaciones?.montoCancelado || 0)})
          </span>
        </div>
        <TablaOrdenableModal
          columnas={[
            { key: "tipo", label: "Tipo", tipo: "badge" },
            { key: "referencia", label: "Referencia", tipo: "texto" },
            { key: "fecha", label: "Fecha", tipo: "texto" },
            { key: "motivo", label: "Motivo", tipo: "texto" },
            { key: "monto", label: "Monto (COP)", tipo: "moneda" },
          ]}
          filas={filasPerdidas}
          emptyText="No hay devoluciones ni cancelaciones en este periodo."
        />
      </div>

      {/* 4. Top clientes por valor (Top 10) */}
      {puedeVerClientes && (
        <div className="ru-modal-section-block">
          <div className="ru-modal-section-head">
            <div className="ru-kpi-label-wrap">
              <h4>Top clientes por valor</h4>
              <InfoHint label="Nota sobre exclusión de usuarios internos" texto={notaClientes} />
            </div>
            <span>
              Top 10 · Clientes que volvieron a comprar: {fmtPctEs(datosClientes?.tasaRecompraPct || 0)}
            </span>
          </div>
          <TablaOrdenableModal
            columnas={[
              { key: "cliente", label: "Cliente", tipo: "texto" },
              { key: "tipo", label: "Tipo", tipo: "badge" },
              { key: "pedidos", label: "Pedidos", tipo: "numero" },
              { key: "unidades", label: "Unidades", tipo: "numero" },
              { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
              { key: "ticketPromedio", label: "Prom. por pedido (COP)", tipo: "moneda" },
              { key: "ultimaCompra", label: "Última compra", tipo: "texto" },
            ]}
            filas={top10Clientes}
            defaultSortKey="ingresoReal"
            emptyText="No hay clientes con compras completadas en este periodo."
          />
        </div>
      )}
    </div>
  );
}

function ContenidoModalRopa({ datos, puedeVerRentabilidad }) {
  const [modoGrafica, setModoGrafica] = useState("talla"); // talla | color
  const [filtroDias, setFiltroDias] = useState("todas"); // todas | 30 | 60 | 90

  const filasUnificadas = useMemo(() => {
    if (!datos) return [];
    const stList = datos.sellThrough?.todosProductos || [];
    const margenMap = new Map((datos.todosMargenProductos || []).map((m) => [m.producto, m]));
    const inmovList = datos.inmovilizado30D || datos.inmovilizado30d || [];
    const inmovMap = new Map();
    for (const item of inmovList) {
      const prev = inmovMap.get(item.producto);
      if (!prev) {
        inmovMap.set(item.producto, {
          diasSinVenta: item.diasSinVenta,
          valorInmovilizado: Number(item.valorInmovilizado || 0),
          tieneSinCosto: !item.tieneCosto,
        });
      } else {
        prev.diasSinVenta = Math.max(prev.diasSinVenta, item.diasSinVenta);
        prev.valorInmovilizado += Number(item.valorInmovilizado || 0);
        if (!item.tieneCosto) prev.tieneSinCosto = true;
      }
    }

    return stList.map((st) => {
      const m = margenMap.get(st.producto);
      const inm = inmovMap.get(st.producto);
      const dias = inm ? inm.diasSinVenta : 0;
      const valInm = inm ? Math.round(inm.valorInmovilizado) : 0;
      return {
        id: st.id,
        producto: st.producto,
        unidadesVendidas: st.unidadesVendidas,
        stockActual: st.stockActual,
        sellThroughPct: st.sellThroughPct,
        diasSinVenta: dias,
        diasLabel: dias >= 999 ? "Nunca vendido" : dias > 0 ? `${dias} d` : "Reciente",
        valorInmovilizado: valInm,
        baseInmov:
          valInm > 0
            ? inm?.tieneSinCosto
              ? "Precio de venta (sin costo)"
              : "Costo de compra"
            : "—",
        margenBrutoPct: m && m.tieneCosto ? m.margenBrutoPct : null,
      };
    });
  }, [datos]);

  const filasFiltradas = useMemo(() => {
    const umbral = filtroDias === "todas" ? 0 : Number(filtroDias);
    if (!umbral) return filasUnificadas;
    return filasUnificadas.filter((f) => f.stockActual > 0 && f.diasSinVenta >= umbral);
  }, [filasUnificadas, filtroDias]);

  if (datos?.excluidaPorFiltro) {
    return (
      <div className="ru-dash-empty-state">
        {datos.mensajeFiltro || "Ropa está excluida por el filtro de tipo de producto activo."}
      </div>
    );
  }

  const dataGrafica = modoGrafica === "talla" ? datos?.porTalla || [] : datos?.porColor || [];
  const campo = modoGrafica === "talla" ? "talla" : "color";
  const labelEjeX = modoGrafica === "talla" ? "Talla" : "Color";

  const columnas = [
    { key: "producto", label: "Producto", tipo: "texto" },
    { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
    { key: "stockActual", label: "Disponible", tipo: "numero" },
    { key: "sellThroughPct", label: "% vendido del inventario", tipo: "status_st" },
    { key: "diasLabel", label: "Sin venta", tipo: "texto" },
  ];
  if (puedeVerRentabilidad) {
    columnas.push(
      { key: "valorInmovilizado", label: "Dinero en mercancía sin vender (COP)", tipo: "moneda" },
      { key: "baseInmov", label: "Calculado con", tipo: "badge" },
      { key: "margenBrutoPct", label: "Margen bruto %", tipo: "porcentaje", mutedIfNull: true }
    );
  }

  const notaRopa = [
    "Porcentaje vendido frente al total disponible (unidades vendidas más inventario actual).",
    puedeVerRentabilidad
      ? `Ventas con costo registrado: ${fmtPctEs(datos?.coberturaCostoPct || 0)} (${fmtCop(
          datos?.ingresoConCosto || 0
        )}).`
      : "",
    datos?.notaEstadosCompra || "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="ru-modal-sections">
      {/* 1. Gráfica Ventas por talla / color */}
      <div className="ru-modal-chart-card">
        <div className="ru-modal-section-head">
          <div>
            <h4>Ventas por {modoGrafica === "talla" ? "talla" : "color"}</h4>
            <span>Unidades vendidas</span>
          </div>
          <div className="ru-segmented" role="group" aria-label="Selector talla o color">
            <button
              type="button"
              className={`ru-seg-btn ${modoGrafica === "talla" ? "is-active" : ""}`}
              onClick={() => setModoGrafica("talla")}
            >
              Talla
            </button>
            <button
              type="button"
              className={`ru-seg-btn ${modoGrafica === "color" ? "is-active" : ""}`}
              onClick={() => setModoGrafica("color")}
            >
              Color
            </button>
          </div>
        </div>

        {dataGrafica.length === 0 ? (
          <div className="ru-dash-empty-state is-compact">
            No hay ventas de ropa en este periodo.
          </div>
        ) : (
          <DashboardChartFrame height={240} chartKey={`ropa-${modoGrafica}-${dataGrafica.length}`}>
            <BarChart
              data={dataGrafica}
              margin={{ top: 24, right: 16, left: 10, bottom: 28 }}
            >
              <CartesianGrid
                strokeDasharray="3 4"
                stroke={CHART_COLORS.grid}
                strokeOpacity={0.7}
                vertical={false}
              />
              <XAxis
                dataKey={campo}
                tick={{ fill: CHART_COLORS.tickAlt, fontSize: 11.5 }}
                axisLine={{ stroke: CHART_COLORS.grid }}
                tickLine={false}
                label={{
                  value: labelEjeX,
                  position: "insideBottom",
                  offset: -16,
                  fill: CHART_COLORS.tick,
                  fontSize: 11,
                }}
              />
              <YAxis
                allowDecimals={false}
                tickCount={4}
                domain={[0, (max) => Math.max(2, Math.ceil((Number(max) || 0) * 1.24))]}
                tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={56}
                label={{
                  value: "Unidades",
                  angle: -90,
                  position: "insideLeft",
                  dx: -2,
                  fill: CHART_COLORS.tick,
                  fontSize: 11,
                  style: { textAnchor: "middle" },
                }}
              />
              <Tooltip content={<TooltipTallaColor campo={campo} />} />
              <Bar
                dataKey="unidades"
                name="Unidades"
                fill={CHART_COLORS.c1}
                radius={[6, 6, 0, 0]}
                maxBarSize={48}
                minPointSize={4}
              >
                <LabelList
                  dataKey="unidades"
                  position="top"
                  style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 700 }}
                />
              </Bar>
            </BarChart>
          </DashboardChartFrame>
        )}
      </div>

      {/* 2. Tabla Rendimiento de prendas */}
      <div className="ru-modal-section-block">
        <div className="ru-modal-section-head">
          <div className="ru-kpi-label-wrap">
            <h4>Rendimiento de prendas</h4>
            <InfoHint label="Cómo se calcula el % vendido del inventario" texto={notaRopa} />
          </div>
          <div className="ru-segmented" role="group" aria-label="Filtrar prendas sin venta">
            {[
              { id: "todas", label: "Todas" },
              { id: "30", label: "30+ d" },
              { id: "60", label: "60+ d" },
              { id: "90", label: "90+ d" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`ru-seg-btn ${filtroDias === f.id ? "is-active" : ""}`}
                onClick={() => setFiltroDias(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <TablaOrdenableModal
          columnas={columnas}
          filas={filasFiltradas}
          defaultSortKey="sellThroughPct"
          defaultSortDir="asc"
          emptyText="No hay prendas que coincidan con este filtro."
        />
      </div>
    </div>
  );
}

function ContenidoModalAccesorios({ datos, puedeVerRentabilidad }) {
  const [subTabla, setSubTabla] = useState("bajas"); // bajas | ordenes | noconformes

  const filasAccesorios = useMemo(() => {
    if (!datos) return [];
    const capMap = new Map((datos.todaCapacidadFabricacion || []).map((c) => [c.id, c]));
    return (datos.todosCostoVsPrecio || []).map((a) => {
      const cap = capMap.get(a.id);
      return {
        ...a,
        accesorioNombre: `${a.producto} (${a.variante})`,
        unidadesFabricables: cap ? cap.unidadesFabricables : null,
        insumoLimitante: cap ? cap.insumoLimitante : "Sin ficha",
      };
    });
  }, [datos]);

  if (datos?.excluidaPorFiltro) {
    return (
      <div className="ru-dash-empty-state">
        {datos.mensajeFiltro || "Accesorios está excluido por el filtro de tipo de producto activo."}
      </div>
    );
  }

  const prodVsVentas = (datos?.produccionVsVentas || []).slice(0, 6);
  const bajas = datos?.bajasInsumos;
  const ordenes = datos?.ordenesResumen;
  const noConformes = datos?.noConformes;

  const alturaProdChart = Math.max(265, prodVsVentas.length * 52 + 74);

  const colsAccesorios = [
    { key: "accesorioNombre", label: "Accesorio", tipo: "texto" },
    { key: "precioVenta", label: "Precio (COP)", tipo: "moneda" },
  ];
  if (puedeVerRentabilidad) {
    colsAccesorios.splice(1, 0, {
      key: "costoProduccion",
      label: "Costo de insumos",
      tipo: "moneda",
      mutedIfNull: true,
    });
    colsAccesorios.push({
      key: "margenBrutoPct",
      label: "Margen bruto %",
      tipo: "porcentaje",
      mutedIfNull: true,
    });
  }
  colsAccesorios.push(
    { key: "unidadesFabricables", label: "Se pueden fabricar", tipo: "status_cap" },
    { key: "insumoLimitante", label: "Insumo que se agota primero", tipo: "texto" }
  );

  const colsBajas = [
    { key: "fecha", label: "Fecha", tipo: "texto" },
    { key: "insumo", label: "Insumo", tipo: "texto" },
    { key: "cantidad", label: "Unidades", tipo: "numero" },
    { key: "motivo", label: "Motivo", tipo: "texto" },
  ];
  if (puedeVerRentabilidad) {
    colsBajas.push({ key: "perdida_cop", label: "Pérdida (COP)", tipo: "moneda" });
  }

  return (
    <div className="ru-modal-sections">
      {/* 1. Gráfica Producción vs. ventas */}
      <div className="ru-modal-chart-card">
        <div className="ru-modal-section-head">
          <h4>Producción vs. ventas por accesorio</h4>
          <span>Comparativa en unidades</span>
        </div>
        {prodVsVentas.length === 0 ? (
          <div className="ru-dash-empty-state is-compact">
            No hay producción ni ventas de accesorios en este periodo.
          </div>
        ) : (
          <DashboardChartFrame height={alturaProdChart} chartKey={`acc-pv-${prodVsVentas.length}`}>
            <BarChart
              data={prodVsVentas}
              layout="vertical"
              barGap={3}
              barCategoryGap="24%"
              margin={{ top: 10, right: 50, left: 16, bottom: 28 }}
            >
              <CartesianGrid
                strokeDasharray="3 4"
                stroke={CHART_COLORS.grid}
                strokeOpacity={0.7}
                horizontal={false}
              />
              <XAxis
                type="number"
                allowDecimals={false}
                tickCount={4}
                domain={[0, (max) => Math.max(2, Math.ceil((Number(max) || 0) * 1.15))]}
                tick={{ fill: CHART_COLORS.tick, fontSize: 11 }}
                axisLine={{ stroke: CHART_COLORS.grid }}
                tickLine={false}
                label={{
                  value: "Unidades",
                  position: "insideBottom",
                  offset: -16,
                  fill: CHART_COLORS.tick,
                  fontSize: 11,
                }}
              />
              <YAxis
                type="category"
                dataKey="producto"
                width={156}
                tickFormatter={(v) => truncarTexto(v, 19)}
                tick={{ fill: CHART_COLORS.tickAlt, fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                label={{
                  value: "Accesorio",
                  angle: -90,
                  position: "insideLeft",
                  dx: -4,
                  fill: CHART_COLORS.tick,
                  fontSize: 11,
                  style: { textAnchor: "middle" },
                }}
              />
              <Tooltip content={<TooltipProdVsVentas />} />
              <Legend
                verticalAlign="top"
                align="right"
                iconType="circle"
                iconSize={8}
                wrapperStyle={{ fontSize: 11.5, paddingBottom: 8 }}
              />
              <Bar
                dataKey="unidadesProducidas"
                name="Fabricadas"
                fill={CHART_COLORS.c1}
                radius={[0, 5, 5, 0]}
                maxBarSize={14}
                minPointSize={4}
              >
                <LabelList
                  dataKey="unidadesProducidas"
                  position="right"
                  style={{ fill: "var(--primary)", fontSize: 10.5, fontWeight: 700 }}
                />
              </Bar>
              <Bar
                dataKey="unidadesVendidas"
                name="Vendidas"
                fill={CHART_COLORS.c2}
                radius={[0, 5, 5, 0]}
                maxBarSize={14}
                minPointSize={4}
              >
                <LabelList
                  dataKey="unidadesVendidas"
                  position="right"
                  style={{ fill: "var(--secondary)", fontSize: 10.5, fontWeight: 700 }}
                />
              </Bar>
            </BarChart>
          </DashboardChartFrame>
        )}
      </div>

      {/* 2. Tabla de accesorios */}
      <div className="ru-modal-section-block">
        <div className="ru-modal-section-head">
          <div className="ru-kpi-label-wrap">
            <h4>Accesorios — Precio y unidades que se pueden fabricar</h4>
            {puedeVerRentabilidad && (
              <InfoHint
                label="Nota sobre costos de accesorios"
                texto={`El costo solo incluye los insumos usados; no incluye mano de obra. Ventas con costo registrado: ${fmtPctEs(
                  datos?.coberturaCostoPct || 0
                )} (${fmtCop(datos?.ingresoConCosto || 0)}).`}
              />
            )}
          </div>
          <span>{filasAccesorios.length} producto(s)</span>
        </div>
        <TablaOrdenableModal
          columnas={colsAccesorios}
          filas={filasAccesorios}
          emptyText="No hay accesorios activos para mostrar."
        />
      </div>

      {/* 3. Insumos dañados o perdidos, Órdenes de producción y Productos con defectos */}
      <div className="ru-modal-section-block">
        <div className="ru-modal-section-head">
          <div className="ru-segmented" role="group" aria-label="Detalle operativo de producción">
            <button
              type="button"
              className={`ru-seg-btn ${subTabla === "bajas" ? "is-active" : ""}`}
              onClick={() => setSubTabla("bajas")}
            >
              Insumos dañados o perdidos ({bajas?.totalRegistros ?? 0})
            </button>
            <button
              type="button"
              className={`ru-seg-btn ${subTabla === "ordenes" ? "is-active" : ""}`}
              onClick={() => setSubTabla("ordenes")}
            >
              Órdenes ({ordenes?.total ?? 0})
            </button>
            <button
              type="button"
              className={`ru-seg-btn ${subTabla === "noconformes" ? "is-active" : ""}`}
              onClick={() => setSubTabla("noconformes")}
            >
              Productos con defectos ({noConformes?.totalUnidadesNoConformes ?? 0})
            </button>
          </div>

          {subTabla === "bajas" && puedeVerRentabilidad && (
            <span>Pérdida total: {fmtCop(bajas?.perdidaTotalCop || 0)}</span>
          )}
          {subTabla === "ordenes" && (
            <span>
              {ordenes?.retrasadas ?? 0} retrasada(s) · {ordenes?.enProceso ?? 0} en proceso
            </span>
          )}
          {subTabla === "noconformes" && (
            <span>
              {fmtPctEs(noConformes?.tasaNoConformePct || 0)} de{" "}
              {noConformes?.totalUnidadesProducidas ?? 0} uds
            </span>
          )}
        </div>

        {subTabla === "bajas" ? (
          <TablaOrdenableModal
            key="acc-bajas"
            columnas={colsBajas}
            filas={bajas?.detalle || []}
            emptyText="No hay insumos dañados o perdidos en este periodo."
          />
        ) : subTabla === "ordenes" ? (
          <TablaOrdenableModal
            key="acc-ordenes"
            columnas={[
              { key: "codigo", label: "Código", tipo: "badge" },
              { key: "fecha", label: "Creación", tipo: "texto" },
              { key: "fecha_estimada", label: "Fecha estimada", tipo: "texto" },
              { key: "unidades", label: "Unidades", tipo: "numero" },
              { key: "estado", label: "Estado", tipo: "badge" },
            ]}
            filas={ordenes?.detalle || []}
            emptyText="No hay órdenes de producción en este periodo."
          />
        ) : (
          <TablaOrdenableModal
            key="acc-noconformes"
            columnas={[
              { key: "orden", label: "Orden", tipo: "badge" },
              { key: "fecha", label: "Fecha", tipo: "texto" },
              { key: "producto", label: "Accesorio", tipo: "texto" },
              { key: "cantidad", label: "Unidades", tipo: "numero" },
              { key: "motivo", label: "Motivo", tipo: "texto" },
              { key: "accion", label: "Acción", tipo: "texto" },
              { key: "estado", label: "Estado", tipo: "badge" },
            ]}
            filas={noConformes?.detalle || []}
            emptyText="No hay productos con defectos en este periodo."
          />
        )}
      </div>
    </div>
  );
}

function ContenidoModalCompras({ datos, puedeVerRentabilidad }) {
  const egresosPorMes = datos?.egresosPorMes || [];
  const proveedores = (datos?.concentracionProveedores || []).slice(0, 6);
  const todosReposicion = datos?.todosInsumosReposicion || [];
  const variacionPrecios = datos?.variacionPreciosInsumos || [];

  const alturaProv = Math.max(240, proveedores.length * 46 + 68);

  const colsReposicion = [
    { key: "insumo", label: "Insumo", tipo: "texto" },
    { key: "stock", label: "Disponible", tipo: "numero" },
    { key: "stockMinimo", label: "Mínimo", tipo: "numero" },
    { key: "faltante", label: "Faltante", tipo: "numero" },
  ];
  if (puedeVerRentabilidad) {
    colsReposicion.push(
      { key: "precioUnitario", label: "Precio unitario (COP)", tipo: "moneda" },
      { key: "costoReposicion", label: "Costo estimado para reponer (COP)", tipo: "moneda" }
    );
  }

  return (
    <div className="ru-modal-sections">
      {/* 1. Gráficas: Gastos en compras por mes (solo Admin) + Compras por proveedor (%) */}
      <div className={puedeVerRentabilidad ? "ru-modal-charts-grid" : ""}>
        {puedeVerRentabilidad && (
          <div className="ru-modal-chart-card">
            <div className="ru-modal-section-head">
              <div className="ru-kpi-label-wrap">
                <h4>Gastos en compras por mes</h4>
                {datos?.notaEstadosCompra && (
                  <InfoHint
                    label="Compras incluidas en gastos"
                    texto={datos.notaEstadosCompra}
                  />
                )}
              </div>
              <span>Productos terminados vs. insumos (COP)</span>
            </div>

            {egresosPorMes.length === 0 ? (
              <div className="ru-dash-empty-state is-compact">
                No hay compras registradas en este periodo.
              </div>
            ) : (
              <DashboardChartFrame height={250} chartKey={`comp-eg-${egresosPorMes.length}`}>
                <BarChart
                  data={egresosPorMes}
                  margin={{ top: 26, right: 16, left: 12, bottom: 28 }}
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
                      value: "Gastos en compras (COP)",
                      angle: -90,
                      position: "insideLeft",
                      dx: -4,
                      fill: CHART_COLORS.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <Tooltip content={<TooltipEgresosMes />} />
                  <Legend
                    verticalAlign="top"
                    align="right"
                    iconType="circle"
                    iconSize={8}
                    wrapperStyle={{ fontSize: 11.5, paddingBottom: 8 }}
                  />
                  <Bar
                    dataKey="egresosRopa"
                    name="Terminados"
                    stackId="eg"
                    fill={CHART_COLORS.c1}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="egresosInsumos"
                    name="Insumos"
                    stackId="eg"
                    fill={CHART_COLORS.c2}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={44}
                  >
                    <LabelList dataKey="totalEgresos" content={<LabelTotalEgreso />} />
                  </Bar>
                </BarChart>
              </DashboardChartFrame>
            )}
          </div>
        )}

        <div className="ru-modal-chart-card">
          <div className="ru-modal-section-head">
            <h4>Compras por proveedor (%)</h4>
            <span>Participación sobre el total</span>
          </div>
          {proveedores.length === 0 ? (
            <div className="ru-dash-empty-state is-compact">
              No hay compras a proveedores en este periodo.
            </div>
          ) : (
            <DashboardChartFrame height={alturaProv} chartKey={`comp-prov-${proveedores.length}`}>
              <BarChart
                data={proveedores}
                layout="vertical"
                margin={{ top: 10, right: 68, left: 16, bottom: 28 }}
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
                    value: "Participación (%)",
                    position: "insideBottom",
                    offset: -16,
                    fill: CHART_COLORS.tick,
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="category"
                  dataKey="proveedor"
                  width={154}
                  tickFormatter={(v) => truncarTexto(v, 18)}
                  tick={{ fill: CHART_COLORS.tickAlt, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  label={{
                    value: "Proveedor",
                    angle: -90,
                    position: "insideLeft",
                    dx: -4,
                    fill: CHART_COLORS.tick,
                    fontSize: 11,
                    style: { textAnchor: "middle" },
                  }}
                />
                <Tooltip content={<TooltipProveedor puedeVerRentabilidad={puedeVerRentabilidad} />} />
                <Bar
                  dataKey="participacionPct"
                  name="Participación (%)"
                  fill={CHART_COLORS.c1}
                  radius={[0, 6, 6, 0]}
                  maxBarSize={24}
                  minPointSize={4}
                >
                  <LabelList
                    dataKey="participacionPct"
                    position="right"
                    formatter={(v) => fmtPctEs(v)}
                    style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 700 }}
                  />
                </Bar>
              </BarChart>
            </DashboardChartFrame>
          )}
        </div>
      </div>

      {/* 2. Insumos por debajo del mínimo */}
      <div className="ru-modal-section-block">
        <div className="ru-modal-section-head">
          <h4>Insumos por debajo del mínimo</h4>
          <span>{todosReposicion.length} insumo(s)</span>
        </div>
        <TablaOrdenableModal
          columnas={colsReposicion}
          filas={todosReposicion}
          defaultSortKey="faltante"
          emptyText="Todos los insumos activos están por encima de su mínimo."
        />
      </div>

      {/* 3. Precios de insumos (solo Admin) */}
      {puedeVerRentabilidad && (
        <div className="ru-modal-section-block">
          <div className="ru-modal-section-head">
            <h4>Cambios de precio en insumos</h4>
            <span>{variacionPrecios.length} insumo(s)</span>
          </div>
          <TablaOrdenableModal
            columnas={[
              { key: "insumo", label: "Insumo", tipo: "texto" },
              { key: "comprasCount", label: "Compras", tipo: "numero" },
              { key: "unidadesCompradas", label: "Unidades", tipo: "numero" },
              { key: "precioInicial", label: "Precio inicial (COP)", tipo: "moneda" },
              { key: "precioReciente", label: "Precio reciente (COP)", tipo: "moneda" },
              { key: "variacionPct", label: "Variación (%)", tipo: "porcentaje" },
            ]}
            filas={variacionPrecios}
            emptyText="No hay compras de insumos en este periodo para comparar precios."
          />
        </div>
      )}
    </div>
  );
}

/* ============================================================
   COMPONENTE PRINCIPAL: MODAL DE ÁREA
   ============================================================ */

const AREA_META = {
  ventas: {
    titulo: "Ventas y tienda online",
    subtitulo: "Ventas por mes, canales, devoluciones, cancelaciones y clientes",
  },
  ropa: {
    titulo: "Ropa (reventa)",
    subtitulo: "Ventas por talla o color y rendimiento de prendas",
  },
  accesorios: {
    titulo: "Accesorios (fabricados)",
    subtitulo: "Producción vs. ventas, unidades que se pueden fabricar, insumos dañados y órdenes",
  },
  compras: {
    titulo: "Compras y proveedores",
    subtitulo: "Compras por proveedor, insumos por debajo del mínimo y cambios de precio",
  },
};

export default function DashboardModalArea({
  area,
  periodoLabel,
  puedeVerRentabilidad,
  puedeVerClientes,
  datosArea,
  datosClientes,
  cargando,
  onClose,
}) {
  useEffect(() => {
    if (!area) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [area, onClose]);

  if (!area) return null;

  const meta = AREA_META[area] || { titulo: "Detalle", subtitulo: "" };

  return (
    <div
      className="ru-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={meta.titulo}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="ru-modal-card ru-modal-area-card">
        <div className="ru-modal-header">
          <div>
            <h3 className="ru-modal-title">{meta.titulo}</h3>
            <p className="ru-modal-subtitle">
              {periodoLabel ? `${periodoLabel} · ` : ""}
              {meta.subtitulo}
            </p>
          </div>
          <button
            type="button"
            className="ru-modal-close"
            onClick={onClose}
            aria-label="Cerrar detalle"
          >
            <X size={18} />
          </button>
        </div>

        <div className="ru-modal-body">
          {cargando && !datosArea ? (
            <div className="ru-dash-empty-state">Cargando detalle del área...</div>
          ) : !datosArea ? (
            <div className="ru-dash-empty-state">
              No fue posible cargar los datos de esta sección.
            </div>
          ) : area === "ventas" ? (
            <ContenidoModalVentas
              datos={datosArea}
              datosClientes={datosClientes}
              puedeVerClientes={puedeVerClientes}
            />
          ) : area === "ropa" ? (
            <ContenidoModalRopa
              datos={datosArea}
              puedeVerRentabilidad={puedeVerRentabilidad}
            />
          ) : area === "accesorios" ? (
            <ContenidoModalAccesorios
              datos={datosArea}
              puedeVerRentabilidad={puedeVerRentabilidad}
            />
          ) : area === "compras" ? (
            <ContenidoModalCompras
              datos={datosArea}
              puedeVerRentabilidad={puedeVerRentabilidad}
            />
          ) : null}
        </div>

        <div className="ru-modal-footer">
          <span className="ru-modal-count">{periodoLabel || "Periodo activo"}</span>
          <button type="button" className="ru-btn-secondary" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
