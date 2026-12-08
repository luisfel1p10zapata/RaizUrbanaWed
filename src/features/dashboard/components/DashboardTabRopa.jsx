import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Eye, Info } from "lucide-react";

const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "Sin costo registrado";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

const CHART = {
  grid: "var(--chart-grid)",
  tick: "var(--chart-tick)",
  tickAlt: "var(--chart-tick-alt)",
  ropa: "var(--chart-1)",
  sec: "var(--chart-3)",
};

function TooltipSimple({ active, payload, campoLabel }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item[campoLabel]}</div>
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

function SimpleKpiCard({ kpi }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ru-kpi-card">
      <div className="ru-kpi-top">
        <div className="ru-kpi-label-wrap">
          <span className="ru-kpi-label">{kpi.nombre}</span>
          {kpi.tooltip && (
            <span
              className="ru-info-trigger-wrap"
              onMouseEnter={() => setOpen(true)}
              onMouseLeave={() => setOpen(false)}
            >
              <button
                type="button"
                className="ru-info-btn"
                aria-label={`Información sobre ${kpi.nombre}`}
                onClick={() => setOpen((p) => !p)}
              >
                <Info size={14} />
              </button>
              {open && <span className="ru-info-popover" role="tooltip">{kpi.tooltip}</span>}
            </span>
          )}
        </div>
      </div>
      <div className="ru-kpi-value-row">
        <span className="ru-kpi-value">{kpi.valorFormateado}</span>
        {kpi.unidad && kpi.unidad !== "%" && <span className="ru-kpi-unit">{kpi.unidad}</span>}
      </div>
      {kpi.subtexto && <span className="ru-kpi-subtext">{kpi.subtexto}</span>}
    </div>
  );
}

export default function DashboardTabRopa({ datos, cargando, onOpenModal }) {
  const [modoGrafica, setModoGrafica] = useState("talla"); // talla | color
  const [filtroDias, setFiltroDias] = useState("todas"); // todas | 30 | 60 | 90
  const [sortCol, setSortCol] = useState("sellThroughPct");
  const [sortDir, setSortDir] = useState("asc");
  const [stInfoOpen, setStInfoOpen] = useState(false);

  const filasUnificadas = useMemo(() => {
    if (!datos) return [];
    const stList = datos.sellThrough?.todosProductos || [];
    const margenMap = new Map((datos.todosMargenProductos || []).map((m) => [m.producto, m]));

    // Agregar inmovilizado por nombre de producto (30d contiene también 60d y 90d)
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
        categoria: st.categoria,
        unidadesVendidas: st.unidadesVendidas,
        stockActual: st.stockActual,
        sellThroughPct: st.sellThroughPct,
        diasSinVenta: dias,
        diasLabel: dias >= 999 ? "Nunca vendido" : dias > 0 ? `${dias} d` : "Reciente",
        valorInmovilizado: valInm,
        inmovSinCosto: inm ? inm.tieneSinCosto : false,
        baseInmov: valInm > 0
          ? (inm?.tieneSinCosto ? "A precio de venta, sin costo registrado" : "A costo")
          : "—",
        margenBrutoPct: m && m.tieneCosto ? m.margenBrutoPct : null,
        tieneCosto: Boolean(m && m.tieneCosto),
      };
    });
  }, [datos]);

  const filasFiltradasOrdenadas = useMemo(() => {
    const umbral = filtroDias === "todas" ? 0 : Number(filtroDias);
    const filtradas = umbral > 0
      ? filasUnificadas.filter((f) => f.stockActual > 0 && f.diasSinVenta >= umbral)
      : filasUnificadas;

    return [...filtradas].sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === "number" && typeof vb === "number") {
        return sortDir === "asc" ? va - vb : vb - va;
      }
      const cmp = String(va).localeCompare(String(vb), "es-CO", { sensitivity: "base" });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [filasUnificadas, filtroDias, sortCol, sortDir]);

  if (cargando && !datos) {
    return <div className="ru-dash-empty-state">Cargando estadísticas de Ropa (reventa)...</div>;
  }
  if (!datos) return null;

  if (datos.excluidaPorFiltro) {
    return (
      <section className="ru-phase-placeholder">
        <h2>Filtro de línea activo</h2>
        <p>{datos.mensajeFiltro}</p>
      </section>
    );
  }

  const {
    periodoLabel,
    puedeVerRentabilidad,
    notaEstadosCompra,
    coberturaCostoPct,
    ingresoConCosto,
    kpis = [],
    sellThrough,
    porTalla = [],
    porColor = [],
  } = datos;

  const dataGrafica = modoGrafica === "talla" ? porTalla : porColor;
  const campoGrafica = modoGrafica === "talla" ? "talla" : "color";
  const labelEjeX = modoGrafica === "talla" ? "Talla" : "Color";

  const toggleSort = (col) => {
    if (sortCol === col) {
      setSortDir((p) => (p === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir(col === "sellThroughPct" ? "asc" : "desc");
    }
  };

  const renderSortIcon = (col) => {
    if (sortCol !== col) return <ArrowUpDown size={12} className="ru-sort-idle" />;
    return sortDir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
  };

  const abrirTodoRendimiento = () => {
    const columnas = [
      { key: "producto", label: "Producto", tipo: "texto" },
      { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
      { key: "stockActual", label: "Stock", tipo: "numero" },
      { key: "sellThroughPct", label: "Sell-through (%)", tipo: "porcentaje" },
      { key: "diasLabel", label: "Días sin venta", tipo: "texto" },
      { key: "valorInmovilizado", label: "Valor inmov. (COP)", tipo: "moneda" },
      { key: "baseInmov", label: "Base valor", tipo: "badge" },
    ];
    if (puedeVerRentabilidad) {
      columnas.push({ key: "margenBrutoPct", label: "Margen bruto (%)", tipo: "porcentaje" });
    }
    onOpenModal({
      titulo: "Rendimiento de prendas (Ropa)",
      subtitulo: periodoLabel,
      nota: sellThrough?.notaFormula || "Porcentaje vendido del total disponible (vendido + stock actual).",
      columnas,
      filas: filasFiltradasOrdenadas,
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

      {/* KPIS DE ROPA */}
      <section className={`ru-kpi-grid ${puedeVerRentabilidad ? "cols-4" : "cols-2"}`}>
        {kpis.map((k) => (
          <SimpleKpiCard key={k.clave} kpi={k} />
        ))}
      </section>

      {/* GRÁFICA COMPACTA + TABLA RENDIMIENTO DE PRENDAS LADO A LADO EN ESCRITORIO */}
      <section className="ru-split-asymmetric ru-dash-row-grow is-single-row">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">
                Ventas por {modoGrafica === "talla" ? "talla" : "color"}
              </h2>
              <p className="ru-panel-subtitle">{periodoLabel} · unidades</p>
            </div>
            <div className="ru-alerts-controls" role="group" aria-label="Selector talla o color">
              <button
                type="button"
                className={`ru-alert-filter-btn ${modoGrafica === "talla" ? "is-active" : ""}`}
                onClick={() => setModoGrafica("talla")}
              >
                Talla
              </button>
              <button
                type="button"
                className={`ru-alert-filter-btn ${modoGrafica === "color" ? "is-active" : ""}`}
                onClick={() => setModoGrafica("color")}
              >
                Color
              </button>
            </div>
          </div>

          <div className="ru-chart-wrap is-compact">
            {dataGrafica.length < 2 ? (
              dataGrafica.length === 1 ? (
                <div className="ru-table-wrap">
                  <table className="ru-data-table">
                    <thead>
                      <tr>
                        <th>{labelEjeX}</th>
                        <th className="is-num">Unidades</th>
                        <th className="is-num">Ingreso (COP)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dataGrafica.map((item) => (
                        <tr key={item[campoGrafica]}>
                          <td>{item[campoGrafica]}</td>
                          <td className="is-num">{item.unidades}</td>
                          <td className="is-num">{fmtCop(item.ingresoReal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="ru-dash-empty-state">No hay suficientes datos en este periodo.</div>
              )
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={dataGrafica} margin={{ top: 20, right: 12, left: 4, bottom: 22 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey={campoGrafica}
                    tick={{ fill: CHART.tickAlt, fontSize: 11.5 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: labelEjeX, position: "insideBottom", offset: -10, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                    label={{ value: "Unidades", angle: -90, position: "insideLeft", offset: 8, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                  />
                  <Tooltip content={<TooltipSimple campoLabel={campoGrafica} />} />
                  <Bar
                    dataKey="unidades"
                    name="Unidades"
                    fill={modoGrafica === "talla" ? CHART.ropa : CHART.sec}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={44}
                  >
                    <LabelList
                      dataKey="unidades"
                      position="top"
                      style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 700 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        {/* TABLA UNIFICADA: RENDIMIENTO DE PRENDAS */}
        <article className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <div className="ru-kpi-label-wrap">
              <h2 className="ru-panel-title">Rendimiento de prendas</h2>
              <span
                className="ru-info-trigger-wrap"
                onMouseEnter={() => setStInfoOpen(true)}
                onMouseLeave={() => setStInfoOpen(false)}
              >
                <button
                  type="button"
                  className="ru-info-btn"
                  aria-label="Fórmula de Sell-through"
                  onClick={() => setStInfoOpen((p) => !p)}
                >
                  <Info size={14} />
                </button>
                {stInfoOpen && (
                  <span className="ru-info-popover" role="tooltip">
                    {sellThrough?.notaFormula || "Porcentaje vendido del total disponible (vendido + stock actual)."}
                  </span>
                )}
              </span>
            </div>
            <p className="ru-panel-subtitle">
              {periodoLabel} · Sell-through total:{" "}
              <strong>{Number(sellThrough?.sellThroughTotalPct || 0).toFixed(1)} %</strong>
              {puedeVerRentabilidad
                ? ` · cobertura costos: ${Number(coberturaCostoPct || 0).toFixed(1)} % (${fmtCop(ingresoConCosto)})`
                : ""}
            </p>
          </div>
          <div className="ru-alerts-controls">
            {[
              { id: "todas", label: "Todas" },
              { id: "30", label: "30+ días" },
              { id: "60", label: "60+ días" },
              { id: "90", label: "90+ días" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`ru-alert-filter-btn ${filtroDias === f.id ? "is-active" : ""}`}
                onClick={() => setFiltroDias(f.id)}
              >
                {f.label}
              </button>
            ))}
            {filasFiltradasOrdenadas.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodoRendimiento}>
                <Eye size={14} />
                <span>Ver todo ({filasFiltradasOrdenadas.length})</span>
              </button>
            )}
          </div>
        </div>

        {filasFiltradasOrdenadas.length === 0 ? (
          <div className="ru-dash-empty-state">
            No hay prendas que coincidan con este filtro en el periodo.
          </div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>
                    <button type="button" className="ru-sort-btn" onClick={() => toggleSort("producto")}>
                      <span>Producto</span> {renderSortIcon("producto")}
                    </button>
                  </th>
                  <th className="is-num">
                    <button type="button" className="ru-sort-btn" onClick={() => toggleSort("unidadesVendidas")}>
                      <span>Vend.</span> {renderSortIcon("unidadesVendidas")}
                    </button>
                  </th>
                  <th className="is-num">
                    <button type="button" className="ru-sort-btn" onClick={() => toggleSort("stockActual")}>
                      <span>Stock</span> {renderSortIcon("stockActual")}
                    </button>
                  </th>
                  <th className="is-num">
                    <button type="button" className="ru-sort-btn" onClick={() => toggleSort("sellThroughPct")}>
                      <span>Sell-through</span> {renderSortIcon("sellThroughPct")}
                    </button>
                  </th>
                  <th className="is-num">
                    <button type="button" className="ru-sort-btn" onClick={() => toggleSort("diasSinVenta")}>
                      <span>Sin venta</span> {renderSortIcon("diasSinVenta")}
                    </button>
                  </th>
                  <th className="is-num">
                    <button type="button" className="ru-sort-btn" onClick={() => toggleSort("valorInmovilizado")}>
                      <span>Inmovilizado</span> {renderSortIcon("valorInmovilizado")}
                    </button>
                  </th>
                  {puedeVerRentabilidad && (
                    <th className="is-num">
                      <button type="button" className="ru-sort-btn" onClick={() => toggleSort("margenBrutoPct")}>
                        <span>Margen</span> {renderSortIcon("margenBrutoPct")}
                      </button>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filasFiltradasOrdenadas.slice(0, 10).map((f) => (
                  <tr key={f.id}>
                    <td><strong>{f.producto}</strong></td>
                    <td className="is-num">{f.unidadesVendidas}</td>
                    <td className="is-num">{f.stockActual}</td>
                    <td className="is-num">
                      <span className={`ru-status-pill ${f.sellThroughPct < 20 ? "is-urgent" : "is-ok"}`}>
                        {Number(f.sellThroughPct || 0).toFixed(1)} %
                      </span>
                    </td>
                    <td className="is-num">{f.diasLabel}</td>
                    <td className="is-num">
                      {f.valorInmovilizado > 0 ? (
                        <div>
                          <div>{fmtCop(f.valorInmovilizado)}</div>
                          {f.inmovSinCosto && (
                            <span className="ru-muted-cell">a precio de venta, sin costo</span>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {f.tieneCosto && f.margenBrutoPct !== null ? (
                          `${Number(f.margenBrutoPct).toFixed(1)} %`
                        ) : (
                          <span className="ru-no-cost-pill">
                            <AlertTriangle size={12} /> Sin costo registrado
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </article>
      </section>
    </div>
  );
}
