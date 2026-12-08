import {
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
import { Eye, Info } from "lucide-react";

const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

const fmtTickCop = (v) => {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n}`;
};

const CHART = {
  grid: "var(--chart-grid)",
  tick: "var(--chart-tick)",
  tickAlt: "var(--chart-tick-alt)",
  ropa: "var(--chart-1)",
  insumos: "var(--chart-2)",
  prov: "var(--chart-3)",
};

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
        <span>Total egresos</span>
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
        <strong>{Number(item.participacionPct || 0).toFixed(1)} %</strong>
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

export default function DashboardTabCompras({ datos, cargando, onOpenModal }) {
  if (cargando && !datos) {
    return <div className="ru-dash-empty-state">Cargando estadísticas de Compras y proveedores...</div>;
  }
  if (!datos) return null;

  const {
    periodoLabel,
    puedeVerRentabilidad,
    notaEstadosCompra,
    kpis = [],
    egresosPorMes = [],
    concentracionProveedores = [],
    todosProveedores = [],
  } = datos;

  const abrirTodosProveedores = () => {
    const columnas = [
      { key: "proveedor", label: "Proveedor", tipo: "texto" },
      { key: "compras", label: "Compras", tipo: "numero" },
      { key: "participacionPct", label: "Participación (%)", tipo: "porcentaje" },
    ];
    if (puedeVerRentabilidad) {
      columnas.splice(2, 0, { key: "monto", label: "Monto (COP)", tipo: "moneda" });
    }
    onOpenModal({
      titulo: "Concentración de compras por proveedor",
      subtitulo: periodoLabel,
      nota: notaEstadosCompra,
      columnas,
      filas: todosProveedores,
    });
  };

  return (
    <div className="ru-tab-stack">
      {notaEstadosCompra && (
        <div className="ru-transparency-strip">
          <div className="ru-transparency-item">
            <Info size={14} />
            <span>{notaEstadosCompra}</span>
          </div>
        </div>
      )}

      {/* KPIS DE COMPRAS */}
      <section className={`ru-kpi-grid ${kpis.length >= 4 ? "cols-4" : "cols-3"}`}>
        {kpis.map((k) => (
          <div key={k.clave} className="ru-kpi-card">
            <div className="ru-kpi-top">
              <span className="ru-kpi-label">{k.nombre}</span>
            </div>
            <div className="ru-kpi-value-row">
              <span className="ru-kpi-value">{k.valorFormateado}</span>
              {k.unidad && k.unidad !== "%" && <span className="ru-kpi-unit">{k.unidad}</span>}
            </div>
            {k.subtexto && <span className="ru-kpi-subtext">{k.subtexto}</span>}
          </div>
        ))}
      </section>

      {/* 2 GRÁFICAS LADO A LADO */}
      <section className="ru-charts-grid ru-dash-row-grow is-single-row">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Egresos por mes: productos terminados vs. insumos</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · {puedeVerRentabilidad ? "en pesos colombianos (COP)" : "costos solo para Administrador"}
              </p>
            </div>
          </div>

          <div className="ru-chart-wrap">
            {!puedeVerRentabilidad ? (
              <div className="ru-dash-empty-state">
                El detalle monetario de egresos está disponible solo para el rol Administrador.
              </div>
            ) : egresosPorMes.length < 2 ? (
              <div className="ru-dash-empty-state">
                No hay suficientes datos en este periodo para graficar la evolución mensual de egresos.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={275}>
                <BarChart data={egresosPorMes} margin={{ top: 22, right: 16, left: 10, bottom: 20 }}>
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
                    label={{ value: "Egresos (COP)", angle: -90, position: "insideLeft", offset: 4, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                  />
                  <Tooltip content={<TooltipEgresosMes />} />
                  <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: 12, paddingBottom: 10 }} />
                  <Bar dataKey="egresosRopa" name="Productos terminados (COP)" stackId="eg" fill={CHART.ropa} radius={[0, 0, 0, 0]} maxBarSize={44} />
                  <Bar dataKey="egresosInsumos" name="Insumos (COP)" stackId="eg" fill={CHART.insumos} radius={[6, 6, 0, 0]} maxBarSize={44}>
                    <LabelList
                      dataKey="totalEgresos"
                      position="top"
                      formatter={(v) => fmtCop(v)}
                      style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Concentración de compras por proveedor (%)</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · participación sobre el total comprado</p>
            </div>
            {todosProveedores.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodosProveedores}>
                <Eye size={14} />
                <span>Ver todo ({todosProveedores.length})</span>
              </button>
            )}
          </div>

          <div className="ru-chart-wrap">
            {concentracionProveedores.length === 0 ? (
              <div className="ru-dash-empty-state">No hay suficientes datos en este periodo.</div>
            ) : (
              <ResponsiveContainer width="100%" height={275}>
                <BarChart data={concentracionProveedores} layout="vertical" margin={{ top: 10, right: 48, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} horizontal={false} />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Participación (%)", position: "insideBottom", offset: -12, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis type="category" dataKey="proveedor" width={135} tick={{ fill: CHART.tickAlt, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<TooltipProveedor puedeVerRentabilidad={puedeVerRentabilidad} />} />
                  <Bar dataKey="participacionPct" name="Participación (%)" fill={CHART.prov} radius={[0, 6, 6, 0]} maxBarSize={26}>
                    <LabelList
                      dataKey="participacionPct"
                      position="right"
                      formatter={(v) => `${Number(v || 0).toFixed(1).replace(".", ",")} %`}
                      style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
      </section>
    </div>
  );
}
