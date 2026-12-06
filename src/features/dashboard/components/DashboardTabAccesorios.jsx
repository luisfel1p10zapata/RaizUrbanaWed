import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
  acc: "var(--chart-2)",
  costo: "var(--chart-3)",
  prod: "var(--chart-1)",
};

function TooltipCostoPrecio({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.accesorio}</div>
      <div className="ru-chart-tooltip-row">
        <span>Precio de venta</span>
        <strong>{fmtCop(item.precioVenta)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Costo de insumos</span>
        <strong>{fmtCop(item.costoProduccion)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Ganancia bruta unitaria</span>
        <strong>{fmtCop(item.gananciaUnitaria)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Margen bruto %</span>
        <strong>
          {item.margenBrutoPct !== null && item.margenBrutoPct !== undefined
            ? `${Number(item.margenBrutoPct).toFixed(1)} %`
            : "Sin costo registrado"}
        </strong>
      </div>
      <div className="ru-chart-tooltip-meta">Solo incluye insumos (sin mano de obra).</div>
    </div>
  );
}

function TooltipProdVsVentas({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.accesorio}</div>
      <div className="ru-chart-tooltip-row">
        <span>Unidades producidas</span>
        <strong>{item.unidadesProducidas}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Unidades vendidas</span>
        <strong>{item.unidadesVendidas}</strong>
      </div>
      <div className="ru-chart-tooltip-row ru-chart-tooltip-divider">
        <span>Balance (Prod. − Ventas)</span>
        <strong>{item.diferencia >= 0 ? `+${item.diferencia}` : item.diferencia}</strong>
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

export default function DashboardTabAccesorios({ datos, cargando, onOpenModal }) {
  if (cargando && !datos) {
    return <div className="ru-dash-empty-state">Cargando estadísticas de Accesorios (fabricación)...</div>;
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
    coberturaCostoPct,
    ingresoConCosto,
    kpis = [],
    costoVsPrecio = [],
    todosCostoVsPrecio = [],
    produccionVsVentas = [],
    todosProduccionVsVentas = [],
    capacidadFabricacion = [],
    todaCapacidadFabricacion = [],
    noConformes,
    bajasInsumos,
    ordenesResumen,
    insumosCriticos = [],
    todosInsumos = [],
  } = datos;

  const conCostoGrafica = costoVsPrecio.filter((a) => a.tieneCosto);
  const sinCostoCount = todosCostoVsPrecio.filter((a) => !a.tieneCosto).length;

  const abrirTodosAccesorios = () => {
    const columnas = [
      { key: "producto", label: "Accesorio", tipo: "texto" },
      { key: "variante", label: "Variante", tipo: "badge" },
      { key: "stock", label: "Stock", tipo: "numero" },
      { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
      { key: "precioVenta", label: "Precio venta (COP)", tipo: "moneda" },
    ];
    if (puedeVerRentabilidad) {
      columnas.push(
        { key: "costoProduccion", label: "Costo insumos (COP)", tipo: "moneda" },
        { key: "gananciaUnitaria", label: "Ganancia bruta ud.", tipo: "moneda" },
        { key: "margenBrutoPct", label: "Margen bruto (%)", tipo: "porcentaje" },
        { key: "estadoCosto", label: "Estado costo", tipo: "badge" }
      );
    }
    onOpenModal({
      titulo: "Accesorios fabricados — Costo de insumos vs. Precio",
      subtitulo: periodoLabel,
      nota: puedeVerRentabilidad
        ? "El costo de producción solo incluye insumos; no incluye mano de obra."
        : "",
      columnas,
      filas: todosCostoVsPrecio,
    });
  };

  const abrirTodoProdVsVentas = () => {
    onOpenModal({
      titulo: "Producción vs. ventas por accesorio (unidades)",
      subtitulo: periodoLabel,
      columnas: [
        { key: "accesorio", label: "Accesorio", tipo: "texto" },
        { key: "unidadesProducidas", label: "Producidas", tipo: "numero" },
        { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
        { key: "diferencia", label: "Balance", tipo: "numero" },
      ],
      filas: todosProduccionVsVentas,
    });
  };

  const abrirTodaCapacidad = () => {
    onOpenModal({
      titulo: "Capacidad de fabricación con el stock actual de insumos",
      subtitulo: "Calculado según ficha técnica (tb_detalle_ficha) e inventario actual de insumos",
      columnas: [
        { key: "producto", label: "Accesorio", tipo: "texto" },
        { key: "variante", label: "Variante", tipo: "badge" },
        { key: "stockActual", label: "Stock actual", tipo: "numero" },
        { key: "unidadesFabricables", label: "Fabricables hoy", tipo: "numero" },
        { key: "insumoLimitante", label: "Insumo limitante", tipo: "texto" },
        { key: "stockInsumoLimitante", label: "Stock insumo", tipo: "numero" },
      ],
      filas: todaCapacidadFabricacion,
    });
  };

  const abrirDetalleNoConformes = () => {
    onOpenModal({
      titulo: "Detalle de productos no conformes",
      subtitulo: periodoLabel,
      columnas: [
        { key: "orden", label: "Orden", tipo: "badge" },
        { key: "fecha", label: "Fecha", tipo: "texto" },
        { key: "producto", label: "Accesorio", tipo: "texto" },
        { key: "cantidad", label: "Unidades", tipo: "numero" },
        { key: "motivo", label: "Motivo", tipo: "texto" },
        { key: "accion", label: "Acción", tipo: "texto" },
        { key: "estado", label: "Estado", tipo: "badge" },
      ],
      filas: noConformes?.detalle || [],
    });
  };

  const abrirDetalleBajas = () => {
    onOpenModal({
      titulo: "Detalle de bajas de insumos en el periodo",
      subtitulo: periodoLabel,
      nota: "Pérdida calculada como cantidad dada de baja × precio unitario actual del insumo.",
      columnas: [
        { key: "fecha", label: "Fecha", tipo: "texto" },
        { key: "insumo", label: "Insumo", tipo: "texto" },
        { key: "cantidad", label: "Unidades", tipo: "numero" },
        { key: "motivo", label: "Motivo", tipo: "texto" },
        { key: "perdida_cop", label: "Pérdida (COP)", tipo: "moneda" },
      ],
      filas: bajasInsumos?.detalle || [],
    });
  };

  const abrirTodasOrdenes = () => {
    onOpenModal({
      titulo: "Órdenes de producción del periodo",
      subtitulo: periodoLabel,
      columnas: [
        { key: "codigo", label: "Código", tipo: "badge" },
        { key: "fecha", label: "Creación", tipo: "texto" },
        { key: "fecha_estimada", label: "Fecha estimada", tipo: "texto" },
        { key: "unidades", label: "Unidades", tipo: "numero" },
        { key: "estado", label: "Estado", tipo: "badge" },
      ],
      filas: ordenesResumen?.detalle || [],
    });
  };

  const abrirTodosInsumos = () => {
    onOpenModal({
      titulo: "Insumos activos — Stock y consumo en el periodo",
      subtitulo: periodoLabel,
      columnas: [
        { key: "insumo", label: "Insumo", tipo: "texto" },
        { key: "stock", label: "Stock actual", tipo: "numero" },
        { key: "stockMinimo", label: "Stock mínimo", tipo: "numero" },
        { key: "consumoPeriodo", label: "Consumido", tipo: "numero" },
        { key: "costoConsumo", label: "Costo consumo (COP)", tipo: "moneda" },
        { key: "estadoStock", label: "Estado", tipo: "badge" },
      ],
      filas: todosInsumos,
    });
  };

  return (
    <div className="ru-tab-stack">
      {/* KPIS DE ACCESORIOS */}
      <section className={`ru-kpi-grid ${puedeVerRentabilidad ? "cols-4" : "cols-2"}`}>
        {kpis.map((k) => (
          <SimpleKpiCard key={k.clave} kpi={k} />
        ))}
      </section>

      {/* FILA 1: COSTO VS PRECIO (ADMIN) + PRODUCCIÓN VS VENTAS (UNIDADES) */}
      <section className="ru-charts-grid">
        {puedeVerRentabilidad && (
          <article className="ru-panel-card">
            <div className="ru-panel-header">
              <div>
                <h2 className="ru-panel-title">Costo de insumos vs. precio de venta</h2>
                <p className="ru-panel-subtitle">
                  En COP · solo accesorios con costo registrado ({conCostoGrafica.length} de {todosCostoVsPrecio.length}) · cobertura ventas: {Number(coberturaCostoPct || 0).toFixed(1)} % ({fmtCop(ingresoConCosto)})
                </p>
              </div>
              <button type="button" className="ru-detail-btn" onClick={abrirTodosAccesorios}>
                <Eye size={14} />
                <span>Ver todo</span>
              </button>
            </div>

            {conCostoGrafica.length === 0 ? (
              <div className="ru-dash-empty-state">
                No hay suficientes datos en este periodo (sin accesorios con costo registrado).
              </div>
            ) : (
              <div className="ru-chart-wrap">
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={conCostoGrafica} margin={{ top: 14, right: 16, left: 10, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                    <XAxis
                      dataKey="producto"
                      tick={{ fill: CHART.tickAlt, fontSize: 11 }}
                      axisLine={{ stroke: CHART.grid }}
                      tickLine={false}
                      label={{ value: "Accesorio", position: "insideBottom", offset: -14, fill: CHART.tick, fontSize: 11 }}
                    />
                    <YAxis
                      tickFormatter={fmtTickCop}
                      tick={{ fill: CHART.tick, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={62}
                      label={{ value: "Valor unitario (COP)", angle: -90, position: "insideLeft", offset: 4, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                    />
                    <Tooltip content={<TooltipCostoPrecio />} />
                    <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: 12, paddingBottom: 10 }} />
                    <Bar dataKey="precioVenta" name="Precio venta (COP)" fill={CHART.acc} radius={[6, 6, 0, 0]} maxBarSize={38} />
                    <Bar dataKey="costoProduccion" name="Costo insumos (COP)" fill={CHART.costo} radius={[6, 6, 0, 0]} maxBarSize={38} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {sinCostoCount > 0 && (
              <div className="ru-inline-note">
                <Info size={14} />
                <span>
                  {sinCostoCount} accesorio(s) sin costo registrado en órdenes de producción (marcados como <strong>Sin costo registrado</strong> en el catálogo).
                </span>
              </div>
            )}
          </article>
        )}

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Producción vs. ventas por accesorio</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · comparativa en unidades</p>
            </div>
            {todosProduccionVsVentas.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodoProdVsVentas}>
                <Eye size={14} />
                <span>Ver todo ({todosProduccionVsVentas.length})</span>
              </button>
            )}
          </div>

          {produccionVsVentas.length === 0 ? (
            <div className="ru-dash-empty-state">
              No hay suficientes datos en este periodo (sin producción ni ventas de accesorios).
            </div>
          ) : (
            <div className="ru-chart-wrap">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={produccionVsVentas} margin={{ top: 14, right: 16, left: 6, bottom: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="producto"
                    tick={{ fill: CHART.tickAlt, fontSize: 11 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Accesorio", position: "insideBottom", offset: -14, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    label={{ value: "Unidades", angle: -90, position: "insideLeft", offset: 8, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                  />
                  <Tooltip content={<TooltipProdVsVentas />} />
                  <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: 12, paddingBottom: 10 }} />
                  <Bar dataKey="unidadesProducidas" name="Producidas (uds)" fill={CHART.prod} radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="unidadesVendidas" name="Vendidas (uds)" fill={CHART.acc} radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </section>

      {/* FILA 2: NO CONFORMES + PÉRDIDAS POR BAJAS DE INSUMOS */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Productos no conformes y motivos</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · tasa sobre unidades producidas ({noConformes?.totalUnidadesProducidas ?? 0} uds)
              </p>
            </div>
            {(noConformes?.totalUnidadesNoConformes || 0) > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirDetalleNoConformes}>
                <Eye size={14} />
                <span>Ver listado</span>
              </button>
            )}
          </div>

          <div className="ru-mini-kpi-grid cols-3">
            <div className="ru-mini-kpi is-danger">
              <span>No conformes</span>
              <strong>{noConformes?.totalUnidadesNoConformes ?? 0} uds</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Producidas</span>
              <strong>{noConformes?.totalUnidadesProducidas ?? 0} uds</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Tasa no conforme</span>
              <strong>{Number(noConformes?.tasaNoConformePct || 0).toFixed(1)} %</strong>
            </div>
          </div>

          {(noConformes?.porMotivo || []).length > 0 ? (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Motivo</th>
                    <th className="is-num">Unidades</th>
                  </tr>
                </thead>
                <tbody>
                  {noConformes.porMotivo.map((m) => (
                    <tr key={m.motivo}>
                      <td>{m.motivo}</td>
                      <td className="is-num">{m.unidades}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ru-dash-empty-state">
              No hay productos no conformes registrados en este periodo.
            </div>
          )}
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Pérdidas por bajas de insumos</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · valor en pesos colombianos (COP)</p>
            </div>
            {(bajasInsumos?.totalRegistros || 0) > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirDetalleBajas}>
                <Eye size={14} />
                <span>Ver listado</span>
              </button>
            )}
          </div>

          <div className="ru-mini-kpi-grid cols-3">
            <div className="ru-mini-kpi">
              <span>Bajas registradas</span>
              <strong>{bajasInsumos?.totalRegistros ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Unidades de baja</span>
              <strong>{bajasInsumos?.totalUnidades ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi is-danger">
              <span>Pérdida total</span>
              <strong>{fmtCop(bajasInsumos?.perdidaTotalCop ?? 0)}</strong>
            </div>
          </div>

          {(bajasInsumos?.porMotivo || []).length > 0 ? (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Motivo</th>
                    <th className="is-num">Unidades</th>
                    <th className="is-num">Pérdida (COP)</th>
                  </tr>
                </thead>
                <tbody>
                  {bajasInsumos.porMotivo.map((m) => (
                    <tr key={m.motivo}>
                      <td>{m.motivo}</td>
                      <td className="is-num">{m.unidades}</td>
                      <td className="is-num">{fmtCop(m.perdida_cop)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ru-dash-empty-state">
              No hay bajas de insumos registradas en este periodo.
            </div>
          )}
        </article>
      </section>

      {/* FILA 3: CAPACIDAD DE FABRICACIÓN CON STOCK ACTUAL DE INSUMOS */}
      <section className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Capacidad de fabricación con stock actual de insumos</h2>
            <p className="ru-panel-subtitle">
              Unidades que se pueden fabricar hoy según ficha técnica · ordenadas de menor a mayor capacidad (cuellos de botella primero)
            </p>
          </div>
          {todaCapacidadFabricacion.length > 0 && (
            <button type="button" className="ru-detail-btn" onClick={abrirTodaCapacidad}>
              <Eye size={14} />
              <span>Ver todo ({todaCapacidadFabricacion.length})</span>
            </button>
          )}
        </div>

        {capacidadFabricacion.length === 0 ? (
          <div className="ru-dash-empty-state">
            No hay accesorios con ficha técnica registrada para calcular capacidad de fabricación.
          </div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Accesorio</th>
                  <th>Variante</th>
                  <th className="is-num">Stock actual</th>
                  <th className="is-num">Fabricables hoy</th>
                  <th>Insumo limitante</th>
                  <th className="is-num">Stock insumo</th>
                </tr>
              </thead>
              <tbody>
                {capacidadFabricacion.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.producto}</strong></td>
                    <td><span className="ru-dash-table-badge">{c.variante}</span></td>
                    <td className="is-num">{c.stockActual}</td>
                    <td className="is-num">
                      <span className={`ru-status-pill ${c.unidadesFabricables === 0 ? "is-urgent" : "is-ok"}`}>
                        {c.unidadesFabricables} uds
                      </span>
                    </td>
                    <td>{c.insumoLimitante}</td>
                    <td className="is-num">{c.stockInsumoLimitante}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* FILA 4: CATÁLOGO DE ACCESORIOS */}
      <section className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Catálogo de accesorios fabricados (Top 10)</h2>
            <p className="ru-panel-subtitle">{periodoLabel} · ordenados por unidades vendidas</p>
          </div>
          {todosCostoVsPrecio.length > 0 && (
            <button type="button" className="ru-detail-btn" onClick={abrirTodosAccesorios}>
              <Eye size={14} />
              <span>Ver todo ({todosCostoVsPrecio.length})</span>
            </button>
          )}
        </div>

        {costoVsPrecio.length === 0 ? (
          <div className="ru-dash-empty-state">No hay accesorios activos para mostrar.</div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Accesorio</th>
                  <th>Variante</th>
                  <th className="is-num">Stock</th>
                  <th className="is-num">Vendidas</th>
                  <th className="is-num">Precio venta (COP)</th>
                  {puedeVerRentabilidad && <th className="is-num">Costo insumos</th>}
                  {puedeVerRentabilidad && <th className="is-num">Margen bruto %</th>}
                </tr>
              </thead>
              <tbody>
                {costoVsPrecio.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.producto}</strong></td>
                    <td><span className="ru-dash-table-badge">{a.variante}</span></td>
                    <td className="is-num">{a.stock}</td>
                    <td className="is-num">{a.unidadesVendidas}</td>
                    <td className="is-num">{fmtCop(a.precioVenta)}</td>
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {a.tieneCosto ? (
                          fmtCop(a.costoProduccion)
                        ) : (
                          <span className="ru-no-cost-pill">
                            <AlertTriangle size={12} /> Sin costo registrado
                          </span>
                        )}
                      </td>
                    )}
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {a.tieneCosto && a.margenBrutoPct !== null
                          ? `${Number(a.margenBrutoPct).toFixed(1)} %`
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

      {/* FILA 5: ÓRDENES DE PRODUCCIÓN + INSUMOS CRÍTICOS */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Órdenes de producción</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · estado y cumplimiento</p>
            </div>
            {(ordenesResumen?.total || 0) > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodasOrdenes}>
                <Eye size={14} />
                <span>Ver órdenes</span>
              </button>
            )}
          </div>

          <div className="ru-mini-kpi-grid cols-3">
            <div className="ru-mini-kpi">
              <span>Total</span>
              <strong>{ordenesResumen?.total ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>En proceso</span>
              <strong>{ordenesResumen?.enProceso ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi is-danger">
              <span>Retrasadas</span>
              <strong>{ordenesResumen?.retrasadas ?? 0}</strong>
            </div>
          </div>

          {(ordenesResumen?.detalle || []).length > 0 ? (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Estimada</th>
                    <th className="is-num">Uds.</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {ordenesResumen.detalle.slice(0, 6).map((o) => (
                    <tr key={o.codigo}>
                      <td><span className="ru-dash-table-badge">{o.codigo}</span></td>
                      <td>{o.fecha_estimada}</td>
                      <td className="is-num">{o.unidades}</td>
                      <td>
                        <span className={`ru-status-pill ${o.estado === "Retrasada" ? "is-urgent" : "is-neutral"}`}>
                          {o.estado}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ru-dash-empty-state">No hay órdenes de producción en este periodo.</div>
          )}
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Insumos críticos y consumo (Top 10)</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · priorizados por stock bajo mínimo y consumo</p>
            </div>
            {todosInsumos.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodosInsumos}>
                <Eye size={14} />
                <span>Ver todo ({todosInsumos.length})</span>
              </button>
            )}
          </div>

          {insumosCriticos.length === 0 ? (
            <div className="ru-dash-empty-state">No hay insumos activos registrados.</div>
          ) : (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Insumo</th>
                    <th className="is-num">Stock</th>
                    <th className="is-num">Mín.</th>
                    <th className="is-num">Consumo</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {insumosCriticos.map((ins) => (
                    <tr key={ins.id}>
                      <td><strong>{ins.insumo}</strong></td>
                      <td className="is-num">{ins.stock}</td>
                      <td className="is-num">{ins.stockMinimo}</td>
                      <td className="is-num">{ins.consumoPeriodo}</td>
                      <td>
                        <span className={`ru-status-pill ${ins.estadoStock === "Bajo mínimo" ? "is-urgent" : "is-ok"}`}>
                          {ins.estadoStock}
                        </span>
                      </td>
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
