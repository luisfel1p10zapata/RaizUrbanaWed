import {
  Bar,
  BarChart,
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
  AlertTriangle,
  Ban,
  CreditCard,
  Eye,
  Globe,
  Info,
  RotateCcw,
  ShoppingCart,
  Store,
} from "lucide-react";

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
  c1: "var(--chart-1)",
  c2: "var(--chart-2)",
  c3: "var(--chart-3)",
  c5: "var(--chart-5)",
};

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
        <span>Ticket promedio</span>
        <strong>{fmtCop(item.ticketPromedio)}</strong>
      </div>
    </div>
  );
}

function TooltipDiaSemana({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.dia}</div>
      <div className="ru-chart-tooltip-row">
        <span>Ingreso real</span>
        <strong>{fmtCop(item.ingresoReal)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Pedidos completados</span>
        <strong>{item.pedidos}</strong>
      </div>
    </div>
  );
}

function TooltipMetodo({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="ru-chart-tooltip">
      <div className="ru-chart-tooltip-title">{item.metodo}</div>
      <div className="ru-chart-tooltip-row">
        <span>Ingreso real</span>
        <strong>{fmtCop(item.ingresoReal)}</strong>
      </div>
      <div className="ru-chart-tooltip-row">
        <span>Pedidos</span>
        <strong>{item.pedidos}</strong>
      </div>
    </div>
  );
}

export default function DashboardTabVentas({ datos, cargando, onOpenModal }) {
  if (cargando && !datos) {
    return <div className="ru-dash-empty-state">Cargando estadísticas de Ventas y tienda online...</div>;
  }
  if (!datos) return null;

  const {
    periodoLabel,
    puedeVerRentabilidad,
    coberturaCostoPct,
    ingresoConCosto,
    resumenCanales = [],
    ventasPorMes = [],
    ventasPorDiaSemana = [],
    metodosPago = [],
    estadosVenta = [],
    mercadoPago,
    cancelaciones,
    embudoCarritos,
    devoluciones,
    topProductos = [],
    todosProductos = [],
  } = datos;

  const diasConVentas = ventasPorDiaSemana.filter((d) => d.pedidos > 0).length;

  const abrirTodosProductos = () => {
    const columnas = [
      { key: "producto", label: "Producto", tipo: "texto" },
      { key: "linea", label: "Línea", tipo: "badge" },
      { key: "categoria", label: "Categoría", tipo: "texto" },
      { key: "unidades", label: "Unidades", tipo: "numero" },
      { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
    ];
    if (puedeVerRentabilidad) {
      columnas.push(
        { key: "gananciaBruta", label: "Ganancia bruta (COP)", tipo: "moneda" },
        { key: "margenBrutoPct", label: "Margen bruto (%)", tipo: "porcentaje" },
        { key: "estadoCosto", label: "Costo", tipo: "badge" }
      );
    }
    onOpenModal({
      titulo: "Todos los productos vendidos",
      subtitulo: periodoLabel,
      nota: puedeVerRentabilidad
        ? `Cobertura de costos: ${fmtCop(ingresoConCosto)} con costo registrado (${Number(coberturaCostoPct || 0).toFixed(1)} % del ingreso real).`
        : "",
      columnas,
      filas: todosProductos,
    });
  };

  const abrirDetalleDevoluciones = () => {
    onOpenModal({
      titulo: "Detalle de devoluciones y reembolsos",
      subtitulo: periodoLabel,
      nota: "Los montos reembolsados ya están descontados del Ingreso real.",
      columnas: [
        { key: "codigo", label: "Código", tipo: "badge" },
        { key: "venta", label: "Venta #", tipo: "badge" },
        { key: "fecha", label: "Fecha", tipo: "texto" },
        { key: "producto", label: "Producto", tipo: "texto" },
        { key: "motivo", label: "Motivo", tipo: "texto" },
        { key: "resolucion", label: "Resolución", tipo: "texto" },
        { key: "monto_reembolso", label: "Reembolso (COP)", tipo: "moneda" },
      ],
      filas: devoluciones?.detalle || [],
    });
  };

  const abrirDetalleCancelaciones = () => {
    onOpenModal({
      titulo: "Ventas canceladas en el periodo",
      subtitulo: periodoLabel,
      nota: "Las ventas canceladas no se incluyen en el Ingreso real.",
      columnas: [
        { key: "codigo", label: "Venta #", tipo: "badge" },
        { key: "fecha", label: "Fecha", tipo: "texto" },
        { key: "cliente", label: "Cliente", tipo: "texto" },
        { key: "canal", label: "Canal", tipo: "badge" },
        { key: "motivo", label: "Motivo", tipo: "texto" },
        { key: "monto", label: "Monto (COP)", tipo: "moneda" },
      ],
      filas: cancelaciones?.detalle || [],
    });
  };

  return (
    <div className="ru-tab-stack">
      {/* FILA 1: CANALES + EMBUDO DE CARRITOS */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Ventas por canal: Web vs. Físico / Panel</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · valores en pesos colombianos (COP)
              </p>
            </div>
          </div>

          <div className="ru-channel-cards">
            {resumenCanales.map((c) => (
              <div key={c.clave} className="ru-channel-card">
                <div className="ru-channel-top">
                  <span className="ru-channel-name">
                    {c.clave === "web" ? <Globe size={15} /> : <Store size={15} />}
                    <span>{c.canal}</span>
                  </span>
                  <span className="ru-dash-table-badge">{Number(c.participacionPct || 0).toFixed(1)} %</span>
                </div>
                <div className="ru-channel-val">{fmtCop(c.ingresoReal)}</div>
                <div className="ru-channel-meta">
                  <span>{c.pedidos} pedido(s)</span>
                  <span>·</span>
                  <span>{c.unidades} ud(s)</span>
                  <span>·</span>
                  <span>Ticket: {fmtCop(c.ticketPromedio)}</span>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Estado actual de carritos (tienda online)</h2>
              <p className="ru-panel-subtitle">
                Instantánea actual en base de datos · pedidos web del periodo: {embudoCarritos?.pedidosWebPeriodo ?? 0}
              </p>
            </div>
            <span className="ru-kpi-icon" aria-hidden="true">
              <ShoppingCart size={16} />
            </span>
          </div>

          <div className="ru-mini-kpi-grid">
            <div className="ru-mini-kpi">
              <span>Carritos activos</span>
              <strong>{embudoCarritos?.carritosActivos ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Con productos</span>
              <strong>{embudoCarritos?.carritosConProductos ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Artículos en carrito</span>
              <strong>{embudoCarritos?.articulosEnCarrito ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Valor potencial</span>
              <strong>{fmtCop(embudoCarritos?.valorEnCarrito ?? 0)}</strong>
            </div>
          </div>

          {embudoCarritos?.notaLimitacion && (
            <div className="ru-inline-note">
              <Info size={14} />
              <span>{embudoCarritos.notaLimitacion}</span>
            </div>
          )}
        </article>
      </section>

      {/* FILA 2: EVOLUCIÓN MENSUAL + VENTAS POR DÍA DE LA SEMANA */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Evolución de ventas y pedidos por mes</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · barras en COP · línea en cantidad de pedidos
              </p>
            </div>
          </div>

          <div className="ru-chart-wrap">
            {ventasPorMes.length < 2 ? (
              <div className="ru-dash-empty-state">
                No hay suficientes datos en este periodo para graficar la tendencia mensual.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={290}>
                <ComposedChart data={ventasPorMes} margin={{ top: 14, right: 20, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="mes"
                    tick={{ fill: CHART.tickAlt, fontSize: 12 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Mes", position: "insideBottom", offset: -12, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    yAxisId="cop"
                    tickFormatter={fmtTickCop}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    label={{
                      value: "Ingreso real (COP)",
                      angle: -90,
                      position: "insideLeft",
                      offset: 4,
                      fill: CHART.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <YAxis
                    yAxisId="ped"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                    label={{
                      value: "Pedidos",
                      angle: 90,
                      position: "insideRight",
                      offset: 4,
                      fill: CHART.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <Tooltip content={<TooltipVentasMes />} />
                  <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: 12, paddingBottom: 10 }} />
                  <Bar yAxisId="cop" dataKey="ingresoReal" name="Ingreso real (COP)" fill={CHART.c1} radius={[6, 6, 0, 0]} maxBarSize={44} />
                  <Line yAxisId="ped" type="monotone" dataKey="pedidos" name="Pedidos" stroke={CHART.c5} strokeWidth={2.5} dot={{ r: 4, fill: CHART.c5 }} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Ventas por día de la semana</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · ingreso real en pesos colombianos (COP)
              </p>
            </div>
          </div>

          <div className="ru-chart-wrap">
            {diasConVentas < 2 ? (
              <div className="ru-dash-empty-state">
                No hay suficientes datos en este periodo para comparar días de la semana.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={290}>
                <BarChart data={ventasPorDiaSemana} margin={{ top: 14, right: 16, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="dia"
                    tick={{ fill: CHART.tickAlt, fontSize: 12 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Día de la semana", position: "insideBottom", offset: -12, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    tickFormatter={fmtTickCop}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    label={{
                      value: "Ingreso real (COP)",
                      angle: -90,
                      position: "insideLeft",
                      offset: 4,
                      fill: CHART.tick,
                      fontSize: 11,
                      style: { textAnchor: "middle" },
                    }}
                  />
                  <Tooltip content={<TooltipDiaSemana />} />
                  <Bar dataKey="ingresoReal" name="Ingreso real (COP)" fill={CHART.c3} radius={[6, 6, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
      </section>

      {/* FILA 3: MÉTODOS DE PAGO + ESTADO DE PAGOS MERCADO PAGO */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Ingreso real por método de pago</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · en pesos colombianos (COP)</p>
            </div>
          </div>

          <div className="ru-chart-wrap">
            {metodosPago.length === 0 ? (
              <div className="ru-dash-empty-state">No hay suficientes datos en este periodo.</div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={metodosPago} layout="vertical" margin={{ top: 10, right: 20, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={fmtTickCop}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Ingreso real (COP)", position: "insideBottom", offset: -12, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis type="category" dataKey="metodo" width={135} tick={{ fill: CHART.tickAlt, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<TooltipMetodo />} />
                  <Bar dataKey="ingresoReal" name="Ingreso real (COP)" fill={CHART.c1} radius={[0, 6, 6, 0]} maxBarSize={26} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Estado de pagos de Mercado Pago</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · {mercadoPago?.totalPagos ?? 0} pago(s) registrados con pasarela
              </p>
            </div>
            <span className="ru-kpi-icon" aria-hidden="true">
              <CreditCard size={16} />
            </span>
          </div>

          {(mercadoPago?.totalPagos || 0) === 0 ? (
            <div className="ru-dash-empty-state">
              No hay suficientes datos en este periodo (sin pagos registrados con Mercado Pago).
            </div>
          ) : (
            <>
              <div className="ru-mini-kpi-grid cols-3">
                <div className="ru-mini-kpi">
                  <span>Aprobados</span>
                  <strong>{mercadoPago.aprobados}</strong>
                </div>
                <div className="ru-mini-kpi">
                  <span>Pendientes</span>
                  <strong>{mercadoPago.pendientes}</strong>
                </div>
                <div className="ru-mini-kpi is-danger">
                  <span>Rechazados</span>
                  <strong>{mercadoPago.rechazados}</strong>
                </div>
              </div>
              <div className="ru-table-wrap">
                <table className="ru-data-table">
                  <thead>
                    <tr>
                      <th>Estado</th>
                      <th className="is-num">Pedidos</th>
                      <th className="is-num">Monto (COP)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mercadoPago.porEstado.map((e) => (
                      <tr key={e.estado}>
                        <td><span className="ru-dash-table-badge">{e.estado}</span></td>
                        <td className="is-num">{e.pedidos}</td>
                        <td className="is-num">{fmtCop(e.monto)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </article>
      </section>

      {/* FILA 4: ESTADOS DE VENTA + DEVOLUCIONES + CANCELACIONES */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Cancelaciones y motivos</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · tasa sobre pedidos del periodo: {Number(cancelaciones?.tasaCancelacionPct || 0).toFixed(1)} %
              </p>
            </div>
            {(cancelaciones?.totalCanceladas || 0) > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirDetalleCancelaciones}>
                <Eye size={14} />
                <span>Ver listado</span>
              </button>
            )}
          </div>

          <div className="ru-mini-kpi-grid cols-3">
            <div className="ru-mini-kpi is-danger">
              <span>Canceladas</span>
              <strong>{cancelaciones?.totalCanceladas ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Monto cancelado</span>
              <strong>{fmtCop(cancelaciones?.montoCancelado ?? 0)}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Tasa cancelación</span>
              <strong>{Number(cancelaciones?.tasaCancelacionPct || 0).toFixed(1)} %</strong>
            </div>
          </div>

          {(cancelaciones?.porMotivo || []).length > 0 ? (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Motivo</th>
                    <th className="is-num">Casos</th>
                    <th className="is-num">Monto (COP)</th>
                  </tr>
                </thead>
                <tbody>
                  {cancelaciones.porMotivo.map((m) => (
                    <tr key={m.motivo}>
                      <td>{m.motivo}</td>
                      <td className="is-num">{m.cantidad}</td>
                      <td className="is-num">{fmtCop(m.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ru-inline-note">
              <Ban size={14} />
              <span>Sin ventas canceladas en este periodo.</span>
            </div>
          )}
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Devoluciones y reembolsos</h2>
              <p className="ru-panel-subtitle">
                {periodoLabel} · tasa sobre pedidos completados: {Number(devoluciones?.tasaDevolucionPct || 0).toFixed(1)} %
              </p>
            </div>
            {(devoluciones?.totalDevoluciones || 0) > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirDetalleDevoluciones}>
                <Eye size={14} />
                <span>Ver listado</span>
              </button>
            )}
          </div>

          <div className="ru-mini-kpi-grid cols-3">
            <div className="ru-mini-kpi">
              <span>Devoluciones</span>
              <strong>{devoluciones?.totalDevoluciones ?? 0}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Reembolsado</span>
              <strong>{fmtCop(devoluciones?.montoReembolsado ?? 0)}</strong>
            </div>
            <div className="ru-mini-kpi">
              <span>Tasa devolución</span>
              <strong>{Number(devoluciones?.tasaDevolucionPct || 0).toFixed(1)} %</strong>
            </div>
          </div>

          {(devoluciones?.porMotivo || []).length > 0 ? (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Motivo</th>
                    <th className="is-num">Casos</th>
                    <th className="is-num">Reembolso (COP)</th>
                  </tr>
                </thead>
                <tbody>
                  {devoluciones.porMotivo.map((m) => (
                    <tr key={m.motivo}>
                      <td>{m.motivo}</td>
                      <td className="is-num">{m.cantidad}</td>
                      <td className="is-num">{fmtCop(m.monto_reembolso)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ru-inline-note">
              <RotateCcw size={14} />
              <span>Sin devoluciones registradas en este periodo.</span>
            </div>
          )}
        </article>
      </section>

      {/* FILA 5: ESTADOS DE VENTA + TOP 10 PRODUCTOS */}
      {estadosVenta.length > 0 && (
        <section className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Distribución por estado de venta</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · solo Completadas cuentan como ingreso real</p>
            </div>
          </div>
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Estado</th>
                  <th className="is-num">Pedidos</th>
                  <th className="is-num">Monto (COP)</th>
                </tr>
              </thead>
              <tbody>
                {estadosVenta.map((e) => (
                  <tr key={e.estado}>
                    <td><span className="ru-dash-table-badge">{e.estado}</span></td>
                    <td className="is-num">{e.pedidos}</td>
                    <td className="is-num">{fmtCop(e.monto)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Top 10 productos más vendidos</h2>
            <p className="ru-panel-subtitle">
              {periodoLabel} · ordenados por ingreso real (COP)
              {puedeVerRentabilidad
                ? ` · cobertura global de costos: ${Number(coberturaCostoPct || 0).toFixed(1)} % (${fmtCop(ingresoConCosto)})`
                : ""}
            </p>
          </div>
          {todosProductos.length > 0 && (
            <button type="button" className="ru-detail-btn" onClick={abrirTodosProductos}>
              <Eye size={14} />
              <span>Ver todo ({todosProductos.length})</span>
            </button>
          )}
        </div>

        {topProductos.length === 0 ? (
          <div className="ru-dash-empty-state">No hay productos vendidos en este periodo.</div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Producto</th>
                  <th>Línea</th>
                  <th>Categoría</th>
                  <th className="is-num">Unidades</th>
                  <th className="is-num">Ingreso real (COP)</th>
                  {puedeVerRentabilidad && <th className="is-num">Ganancia bruta</th>}
                  {puedeVerRentabilidad && <th className="is-num">Margen bruto %</th>}
                </tr>
              </thead>
              <tbody>
                {topProductos.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.producto}</strong></td>
                    <td>
                      <span className={`ru-line-pill ${p.claveLinea === "ropa" ? "is-ropa" : "is-acc"}`}>
                        {p.linea}
                      </span>
                    </td>
                    <td>{p.categoria}</td>
                    <td className="is-num">{p.unidades}</td>
                    <td className="is-num">{fmtCop(p.ingresoReal)}</td>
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
    </div>
  );
}
