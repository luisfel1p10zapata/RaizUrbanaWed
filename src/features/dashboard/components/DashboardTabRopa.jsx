import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Eye, Info } from "lucide-react";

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
  const [umbralInmov, setUmbralInmov] = useState("60");
  const [stInfoOpen, setStInfoOpen] = useState(false);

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
    margenProductos = [],
    todosMargenProductos = [],
    sellThrough,
    porTalla = [],
    porColor = [],
    inmovilizado30d = [],
    inmovilizado60d = [],
    inmovilizado90d = [],
  } = datos;

  const listaInmovActual =
    umbralInmov === "30"
      ? inmovilizado30d
      : umbralInmov === "90"
        ? inmovilizado90d
        : inmovilizado60d;
  const totalValorInmovActual = listaInmovActual.reduce(
    (acc, it) => acc + Number(it.valorInmovilizado || 0),
    0
  );

  const abrirTodosProductos = () => {
    const columnas = [
      { key: "producto", label: "Producto", tipo: "texto" },
      { key: "categoria", label: "Categoría", tipo: "texto" },
      { key: "proveedor", label: "Proveedor", tipo: "texto" },
      { key: "unidades", label: "Unidades", tipo: "numero" },
      { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
    ];
    if (puedeVerRentabilidad) {
      columnas.push(
        { key: "costoVendido", label: "Costo conocido (COP)", tipo: "moneda" },
        { key: "gananciaBruta", label: "Ganancia bruta (COP)", tipo: "moneda" },
        { key: "margenBrutoPct", label: "Margen bruto (%)", tipo: "porcentaje" },
        { key: "estadoCosto", label: "Estado costo", tipo: "badge" }
      );
    }
    onOpenModal({
      titulo: "Todos los productos de Ropa vendidos",
      subtitulo: periodoLabel,
      nota: puedeVerRentabilidad
        ? `Calculado sobre ${fmtCop(ingresoConCosto)} con costo registrado (${Number(coberturaCostoPct || 0).toFixed(1)} % del ingreso real de Ropa).`
        : "",
      columnas,
      filas: todosMargenProductos,
    });
  };

  const abrirTodoSellThrough = () => {
    onOpenModal({
      titulo: "Sell-through (% vendido del disponible) — Ropa",
      subtitulo: periodoLabel,
      nota: sellThrough?.notaFormula || "Porcentaje vendido del total disponible (vendido + stock actual).",
      columnas: [
        { key: "producto", label: "Producto", tipo: "texto" },
        { key: "categoria", label: "Categoría", tipo: "texto" },
        { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
        { key: "stockActual", label: "Stock actual", tipo: "numero" },
        { key: "totalDisponible", label: "Disponible", tipo: "numero" },
        { key: "sellThroughPct", label: "Sell-through (%)", tipo: "porcentaje" },
      ],
      filas: sellThrough?.todosProductos || [],
    });
  };

  const abrirTodoInmovilizado = () => {
    onOpenModal({
      titulo: `Inventario de ropa sin ventas en ${umbralInmov}+ días`,
      subtitulo: `Valor total: ${fmtCop(totalValorInmovActual)}`,
      nota: "Valorado a costo de compra cuando existe; si la variante no tiene costo registrado, se usa el precio de venta y se indica explícitamente.",
      columnas: [
        { key: "producto", label: "Producto", tipo: "texto" },
        { key: "variante", label: "Variante", tipo: "badge" },
        { key: "stock", label: "Stock", tipo: "numero" },
        { key: "valorInmovilizado", label: "Valor inmovilizado (COP)", tipo: "moneda" },
        { key: "baseValor", label: "Base de cálculo", tipo: "badge" },
        { key: "ultimaVenta", label: "Última venta", tipo: "texto" },
      ],
      filas: listaInmovActual,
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

      {/* GRÁFICAS: TALLAS Y COLORES */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Unidades vendidas por talla (Ropa)</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · en unidades vendidas</p>
            </div>
          </div>

          <div className="ru-chart-wrap">
            {porTalla.length < 2 ? (
              porTalla.length === 1 ? (
                <div className="ru-table-wrap">
                  <table className="ru-data-table">
                    <thead>
                      <tr><th>Talla</th><th className="is-num">Unidades</th><th className="is-num">Ingreso real (COP)</th></tr>
                    </thead>
                    <tbody>
                      {porTalla.map((t) => (
                        <tr key={t.talla}><td>{t.talla}</td><td className="is-num">{t.unidades}</td><td className="is-num">{fmtCop(t.ingresoReal)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="ru-dash-empty-state">No hay suficientes datos en este periodo.</div>
              )
            ) : (
              <ResponsiveContainer width="100%" height={270}>
                <BarChart data={porTalla} margin={{ top: 12, right: 16, left: 6, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="talla"
                    tick={{ fill: CHART.tickAlt, fontSize: 12 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Talla", position: "insideBottom", offset: -12, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    label={{ value: "Unidades", angle: -90, position: "insideLeft", offset: 8, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                  />
                  <Tooltip content={<TooltipSimple campoLabel="talla" />} />
                  <Bar dataKey="unidades" name="Unidades" fill={CHART.ropa} radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Unidades vendidas por color (Ropa)</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · en unidades vendidas</p>
            </div>
          </div>

          <div className="ru-chart-wrap">
            {porColor.length < 2 ? (
              porColor.length === 1 ? (
                <div className="ru-table-wrap">
                  <table className="ru-data-table">
                    <thead>
                      <tr><th>Color</th><th className="is-num">Unidades</th><th className="is-num">Ingreso real (COP)</th></tr>
                    </thead>
                    <tbody>
                      {porColor.map((c) => (
                        <tr key={c.color}><td>{c.color}</td><td className="is-num">{c.unidades}</td><td className="is-num">{fmtCop(c.ingresoReal)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="ru-dash-empty-state">No hay suficientes datos en este periodo.</div>
              )
            ) : (
              <ResponsiveContainer width="100%" height={270}>
                <BarChart data={porColor} margin={{ top: 12, right: 16, left: 6, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="color"
                    tick={{ fill: CHART.tickAlt, fontSize: 12 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Color", position: "insideBottom", offset: -12, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                    label={{ value: "Unidades", angle: -90, position: "insideLeft", offset: 8, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                  />
                  <Tooltip content={<TooltipSimple campoLabel="color" />} />
                  <Bar dataKey="unidades" name="Unidades" fill={CHART.sec} radius={[6, 6, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
      </section>

      {/* SELL-THROUGH (% VENDIDO DEL TOTAL DISPONIBLE: VENDIDO + STOCK ACTUAL) */}
      <section className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <div className="ru-kpi-label-wrap">
              <h2 className="ru-panel-title">Sell-through por producto (Ropa)</h2>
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
              {periodoLabel} · ordenado de menor a mayor (los que más cuesta vender primero) · total:{" "}
              <strong>
                {Number(sellThrough?.sellThroughTotalPct || 0).toFixed(1)} % (
                {sellThrough?.totalVendidas ?? 0} vendidas / {sellThrough?.totalDisponible ?? 0} disponibles)
              </strong>
            </p>
          </div>
          {(sellThrough?.todosProductos || []).length > 0 && (
            <button type="button" className="ru-detail-btn" onClick={abrirTodoSellThrough}>
              <Eye size={14} />
              <span>Ver todo ({sellThrough.todosProductos.length})</span>
            </button>
          )}
        </div>

        {(sellThrough?.productos || []).length === 0 ? (
          <div className="ru-dash-empty-state">No hay suficientes datos en este periodo.</div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Categoría</th>
                  <th className="is-num">Vendidas</th>
                  <th className="is-num">Stock actual</th>
                  <th className="is-num">Disponible</th>
                  <th className="is-num">Sell-through %</th>
                </tr>
              </thead>
              <tbody>
                {sellThrough.productos.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.producto}</strong></td>
                    <td>{p.categoria}</td>
                    <td className="is-num">{p.unidadesVendidas}</td>
                    <td className="is-num">{p.stockActual}</td>
                    <td className="is-num">{p.totalDisponible}</td>
                    <td className="is-num">
                      <span className={`ru-status-pill ${p.sellThroughPct < 20 ? "is-urgent" : "is-ok"}`}>
                        {Number(p.sellThroughPct || 0).toFixed(1)} %
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* TABLA: MARGEN POR PRODUCTO Y PROVEEDOR (TOP 10) */}
      <section className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">
              {puedeVerRentabilidad
                ? "Margen bruto por producto de ropa y proveedor (Top 10)"
                : "Productos de ropa más vendidos (Top 10)"}
            </h2>
            <p className="ru-panel-subtitle">
              {periodoLabel}
              {puedeVerRentabilidad
                ? ` · cobertura de costos en Ropa: ${Number(coberturaCostoPct || 0).toFixed(1)} % (${fmtCop(ingresoConCosto)})`
                : ""}
            </p>
          </div>
          {todosMargenProductos.length > 0 && (
            <button type="button" className="ru-detail-btn" onClick={abrirTodosProductos}>
              <Eye size={14} />
              <span>Ver todo ({todosMargenProductos.length})</span>
            </button>
          )}
        </div>

        {margenProductos.length === 0 ? (
          <div className="ru-dash-empty-state">No hay ventas de ropa en este periodo.</div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Categoría</th>
                  <th>Proveedor</th>
                  <th className="is-num">Unidades</th>
                  <th className="is-num">Ingreso real (COP)</th>
                  {puedeVerRentabilidad && <th className="is-num">Costo conocido</th>}
                  {puedeVerRentabilidad && <th className="is-num">Ganancia bruta</th>}
                  {puedeVerRentabilidad && <th className="is-num">Margen bruto %</th>}
                </tr>
              </thead>
              <tbody>
                {margenProductos.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.producto}</strong></td>
                    <td>{p.categoria}</td>
                    <td>{p.proveedor}</td>
                    <td className="is-num">{p.unidades}</td>
                    <td className="is-num">{fmtCop(p.ingresoReal)}</td>
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {p.tieneCosto ? fmtCop(p.costoVendido) : <span className="ru-muted-cell">Sin costo registrado</span>}
                      </td>
                    )}
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {p.tieneCosto ? (
                          fmtCop(p.gananciaBruta)
                        ) : (
                          <span className="ru-no-cost-pill">
                            <AlertTriangle size={12} /> Sin costo registrado
                          </span>
                        )}
                      </td>
                    )}
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {p.tieneCosto && p.margenBrutoPct !== null
                          ? `${Number(p.margenBrutoPct).toFixed(1)} %`
                          : <span className="ru-muted-cell">Sin costo registrado</span>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* INVENTARIO SIN VENTAS EN 30 / 60 / 90 DÍAS (VALORADO A COSTO) */}
      <section className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Productos de ropa sin ventas en 30, 60 y 90 días</h2>
            <p className="ru-panel-subtitle">
              Valor inmovilizado calculado a costo (si no tiene costo, usa precio de venta y lo indica) · total {umbralInmov}d: <strong>{fmtCop(totalValorInmovActual)}</strong>
            </p>
          </div>
          <div className="ru-alerts-controls">
            <button
              type="button"
              className={`ru-alert-filter-btn ${umbralInmov === "30" ? "is-active" : ""}`}
              onClick={() => setUmbralInmov("30")}
            >
              30+ días ({inmovilizado30d.length})
            </button>
            <button
              type="button"
              className={`ru-alert-filter-btn ${umbralInmov === "60" ? "is-active" : ""}`}
              onClick={() => setUmbralInmov("60")}
            >
              60+ días ({inmovilizado60d.length})
            </button>
            <button
              type="button"
              className={`ru-alert-filter-btn ${umbralInmov === "90" ? "is-active" : ""}`}
              onClick={() => setUmbralInmov("90")}
            >
              90+ días ({inmovilizado90d.length})
            </button>
            {listaInmovActual.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodoInmovilizado}>
                <Eye size={14} />
                <span>Ver todo</span>
              </button>
            )}
          </div>
        </div>

        {listaInmovActual.length === 0 ? (
          <div className="ru-dash-empty-state">
            No hay prendas de ropa con stock sin ventas en los últimos {umbralInmov} días.
          </div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Variante</th>
                  <th className="is-num">Stock</th>
                  <th className="is-num">Valor inmovilizado (COP)</th>
                  <th>Base de cálculo</th>
                  <th>Última venta</th>
                </tr>
              </thead>
              <tbody>
                {listaInmovActual.slice(0, 10).map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.producto}</strong></td>
                    <td><span className="ru-dash-table-badge">{item.variante}</span></td>
                    <td className="is-num">{item.stock}</td>
                    <td className="is-num">{fmtCop(item.valorInmovilizado)}</td>
                    <td>
                      {item.tieneCosto ? (
                        <span className="ru-status-pill is-ok">{item.baseValor}</span>
                      ) : (
                        <span className="ru-no-cost-pill">{item.baseValor}</span>
                      )}
                    </td>
                    <td>{item.ultimaVenta}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
