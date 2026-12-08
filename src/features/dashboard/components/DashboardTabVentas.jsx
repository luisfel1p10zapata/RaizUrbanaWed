import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Ban,
  DollarSign,
  Eye,
  Globe,
  Info,
  Store,
} from "lucide-react";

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

const CHART = {
  grid: "var(--chart-grid)",
  tick: "var(--chart-tick)",
  tickAlt: "var(--chart-tick-alt)",
  c1: "var(--chart-1)",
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

function ordenarVariantes(lista, modo) {
  const arr = [...(lista || [])];
  if (modo === "menos") {
    // Menos vendidos: menor unidades vendidas primero (incluye 0 ventas); desempate: mayor stock
    return arr.sort(
      (a, b) =>
        a.unidadesVendidas - b.unidadesVendidas ||
        b.stock - a.stock ||
        a.producto.localeCompare(b.producto, "es-CO")
    );
  }
  // Más vendidos: mayor unidades vendidas primero; desempate: mayor ingreso real
  return arr.sort(
    (a, b) =>
      b.unidadesVendidas - a.unidadesVendidas ||
      b.ingresoReal - a.ingresoReal ||
      a.producto.localeCompare(b.producto, "es-CO")
  );
}

export default function DashboardTabVentas({ datos, cargando, onOpenModal }) {
  const [modoRopa, setModoRopa] = useState("mas"); // mas | menos
  const [modoAcc, setModoAcc] = useState("mas"); // mas | menos
  const [infoProdOpen, setInfoProdOpen] = useState(false);

  const ropaOrdenada = useMemo(
    () => ordenarVariantes(datos?.ropaRendimientoVariantes, modoRopa),
    [datos?.ropaRendimientoVariantes, modoRopa]
  );

  const accOrdenada = useMemo(
    () => ordenarVariantes(datos?.accesoriosRendimientoVariantes, modoAcc),
    [datos?.accesoriosRendimientoVariantes, modoAcc]
  );

  if (cargando && !datos) {
    return <div className="ru-dash-empty-state">Cargando estadísticas de Ventas y tienda online...</div>;
  }
  if (!datos) return null;

  const {
    periodoLabel,
    lineaFiltro = "todo",
    ingresoRealTotal = 0,
    pedidosCompletados = 0,
    resumenCanales = [],
    ventasPorMes = [],
    cancelaciones,
    devoluciones,
  } = datos;

  const mostrarRopa = lineaFiltro !== "accesorios";
  const mostrarAcc = lineaFiltro !== "ropa";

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

  const cantDev = devoluciones?.totalDevoluciones ?? 0;
  const montoDev = Number(devoluciones?.montoReembolsado || 0);
  const cantCanc = cancelaciones?.totalCanceladas ?? 0;
  const montoCanc = Number(cancelaciones?.montoCancelado || 0);
  const totalPerdidasCant = cantDev + cantCanc;
  const totalPerdidasMonto = montoDev + montoCanc;

  const abrirDetallePerdidas = () => {
    const filasDev = (devoluciones?.detalle || []).map((d, i) => ({
      id: `dev-${i}`,
      tipo: "Devolución",
      referencia: `${d.codigo} (Venta #${d.venta})`,
      fecha: d.fecha,
      motivo: d.motivo,
      monto: d.monto_reembolso,
    }));
    const filasCanc = (cancelaciones?.detalle || []).map((c, i) => ({
      id: `canc-${i}`,
      tipo: "Cancelación",
      referencia: `Venta #${c.codigo}`,
      fecha: c.fecha,
      motivo: c.motivo,
      monto: c.monto,
    }));
    onOpenModal({
      titulo: "Ventas perdidas — Devoluciones y cancelaciones",
      subtitulo: periodoLabel,
      nota: `${cantDev} devolución(es) por ${fmtCop(montoDev)} y ${cantCanc} cancelación(es) por ${fmtCop(montoCanc)}.`,
      columnas: [
        { key: "tipo", label: "Tipo", tipo: "badge" },
        { key: "referencia", label: "Referencia", tipo: "texto" },
        { key: "fecha", label: "Fecha", tipo: "texto" },
        { key: "motivo", label: "Motivo", tipo: "texto" },
        { key: "monto", label: "Monto (COP)", tipo: "moneda" },
      ],
      filas: [...filasCanc, ...filasDev],
    });
  };

  const abrirTodoRopa = () => {
    onOpenModal({
      titulo: `Ropa (reventa) — ${modoRopa === "mas" ? "Más vendidos" : "Menos vendidos"}`,
      subtitulo: periodoLabel,
      nota: "Incluye todas las variantes activas de Ropa (también las que tienen 0 ventas en el periodo).",
      columnas: [
        { key: "producto", label: "Producto", tipo: "texto" },
        { key: "variante", label: "Talla · Color", tipo: "badge" },
        { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
        { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
        { key: "stock", label: "Stock", tipo: "numero" },
        { key: "diasSinVentaLabel", label: "Días sin venta", tipo: "texto" },
      ],
      filas: ropaOrdenada,
    });
  };

  const abrirTodoAcc = () => {
    onOpenModal({
      titulo: `Accesorios (fabricados) — ${modoAcc === "mas" ? "Más vendidos" : "Menos vendidos"}`,
      subtitulo: periodoLabel,
      nota: "Unidades fabricadas en órdenes de producción dentro del periodo seleccionado.",
      columnas: [
        { key: "producto", label: "Producto", tipo: "texto" },
        { key: "variante", label: "Variante", tipo: "badge" },
        { key: "unidadesVendidas", label: "Vendidas", tipo: "numero" },
        { key: "unidadesProducidas", label: "Producidas", tipo: "numero" },
        { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
        { key: "stock", label: "Stock", tipo: "numero" },
      ],
      filas: accOrdenada,
    });
  };

  return (
    <div className="ru-tab-stack">
      {/* FILA DE 4 KPIS COMPACTOS */}
      <section className="ru-kpi-grid cols-4" aria-label="Indicadores de ventas">
        <div className="ru-kpi-card">
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">Ingreso real</span>
            <span className="ru-kpi-icon" aria-hidden="true"><DollarSign size={15} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{fmtCop(ingresoRealTotal)}</span>
            <span className="ru-kpi-unit">COP</span>
          </div>
          <span className="ru-kpi-subtext">{pedidosCompletados} pedido(s) completado(s)</span>
        </div>

        <div className="ru-kpi-card">
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">Canal Web</span>
            <span className="ru-kpi-icon" aria-hidden="true"><Globe size={15} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{fmtCop(canalWeb.ingresoReal)}</span>
            <span className="ru-kpi-unit">COP</span>
          </div>
          <span className="ru-kpi-subtext">
            {canalWeb.pedidos} pedido(s) · {Number(canalWeb.participacionPct || 0).toFixed(1)} %
          </span>
        </div>

        <div className="ru-kpi-card">
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">Canal Físico / Panel</span>
            <span className="ru-kpi-icon" aria-hidden="true"><Store size={15} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{fmtCop(canalFisico.ingresoReal)}</span>
            <span className="ru-kpi-unit">COP</span>
          </div>
          <span className="ru-kpi-subtext">
            {canalFisico.pedidos} pedido(s) · {Number(canalFisico.participacionPct || 0).toFixed(1)} %
          </span>
        </div>

        <div
          className="ru-kpi-card is-clickable"
          role="button"
          tabIndex={0}
          onClick={abrirDetallePerdidas}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              abrirDetallePerdidas();
            }
          }}
        >
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">Ventas perdidas</span>
            <span className="ru-kpi-icon" aria-hidden="true"><Ban size={15} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{fmtCop(totalPerdidasMonto)}</span>
            <span className="ru-kpi-unit">COP</span>
          </div>
          <span className="ru-kpi-subtext">
            {totalPerdidasCant} caso(s) ({cantDev} dev. · {cantCanc} canc.) · ver detalle
          </span>
        </div>
      </section>

      {/* 2 GRÁFICAS SEPARADAS LADO A LADO */}
      <section className="ru-charts-grid ru-dash-row-grow">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Ingreso real por mes</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · Valores en COP</p>
            </div>
          </div>

          <div className="ru-chart-wrap is-compact">
            {ventasPorMes.length < 2 ? (
              <div className="ru-dash-empty-state">
                No hay suficientes datos en este periodo para graficar la tendencia mensual.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={ventasPorMes} margin={{ top: 18, right: 12, left: 6, bottom: 14 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="mes"
                    tick={{ fill: CHART.tickAlt, fontSize: 11.5 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Mes", position: "insideBottom", offset: -10, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    tickFormatter={fmtTickCop}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={60}
                    label={{ value: "Valor (COP)", angle: -90, position: "insideLeft", offset: 4, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                  />
                  <Tooltip content={<TooltipVentasMes />} />
                  <Bar dataKey="ingresoReal" name="Ingreso real (COP)" fill={CHART.c1} radius={[6, 6, 0, 0]} maxBarSize={48}>
                    <LabelList
                      dataKey="ingresoReal"
                      position="top"
                      formatter={(v) => fmtCop(v)}
                      style={{ fill: "var(--primary)", fontSize: 10.5, fontWeight: 600 }}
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
              <h2 className="ru-panel-title">Pedidos completados por mes</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · Cantidad de pedidos</p>
            </div>
          </div>

          <div className="ru-chart-wrap is-compact">
            {ventasPorMes.length < 2 ? (
              <div className="ru-dash-empty-state">
                No hay suficientes datos en este periodo para graficar la tendencia mensual.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={ventasPorMes} margin={{ top: 18, right: 16, left: 4, bottom: 14 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} vertical={false} />
                  <XAxis
                    dataKey="mes"
                    tick={{ fill: CHART.tickAlt, fontSize: 11.5 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Mes", position: "insideBottom", offset: -10, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: CHART.tick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    label={{ value: "Pedidos", angle: -90, position: "insideLeft", offset: 8, fill: CHART.tick, fontSize: 11, style: { textAnchor: "middle" } }}
                  />
                  <Tooltip content={<TooltipVentasMes />} />
                  <Line type="monotone" dataKey="pedidos" name="Pedidos" stroke={CHART.c5} strokeWidth={2.4} dot={{ r: 4.5, fill: CHART.c5 }} activeDot={{ r: 6 }}>
                    <LabelList dataKey="pedidos" position="top" offset={9} style={{ fill: "var(--primary)", fontSize: 11, fontWeight: 700 }} />
                  </Line>
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </article>
      </section>

      {/* PRODUCTOS MÁS Y MENOS VENDIDOS SEPARADOS POR LÍNEA (2 TARJETAS LADO A LADO) */}
      <section className={`${mostrarRopa && mostrarAcc ? "ru-charts-grid" : ""} ru-dash-row-grow`}>
        {mostrarRopa && (
          <article className="ru-panel-card ru-line-card-ropa">
            <div className="ru-panel-header">
              <div>
                <h2 className="ru-panel-title">Ropa (reventa)</h2>
                <p className="ru-panel-subtitle">
                  {periodoLabel} · {modoRopa === "mas" ? "Top 10 más vendidos" : "Top 10 menos vendidos (incluye 0 ventas)"}
                </p>
              </div>
              <div className="ru-alerts-controls">
                <button
                  type="button"
                  className={`ru-alert-filter-btn ${modoRopa === "mas" ? "is-active" : ""}`}
                  onClick={() => setModoRopa("mas")}
                >
                  Más vendidos
                </button>
                <button
                  type="button"
                  className={`ru-alert-filter-btn ${modoRopa === "menos" ? "is-active" : ""}`}
                  onClick={() => setModoRopa("menos")}
                >
                  Menos vendidos
                </button>
                {ropaOrdenada.length > 0 && (
                  <button type="button" className="ru-detail-btn" onClick={abrirTodoRopa}>
                    <Eye size={13} />
                    <span>Ver todo ({ropaOrdenada.length})</span>
                  </button>
                )}
              </div>
            </div>

            {ropaOrdenada.length === 0 ? (
              <div className="ru-dash-empty-state">No hay datos en este periodo</div>
            ) : (
              <div className="ru-table-wrap">
                <table className="ru-data-table">
                  <thead>
                    <tr>
                      <th>Producto (variante)</th>
                      <th className="is-num">Vend.</th>
                      <th className="is-num">Ingreso (COP)</th>
                      <th className="is-num">Stock</th>
                      <th className="is-num">Sin venta</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ropaOrdenada.slice(0, 6).map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.producto}</strong>
                          <span className="ru-inline-variant">({item.variante})</span>
                        </td>
                        <td className="is-num">{item.unidadesVendidas}</td>
                        <td className="is-num">{fmtCop(item.ingresoReal)}</td>
                        <td className="is-num">{item.stock}</td>
                        <td className="is-num">{item.diasSinVentaLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        )}

        {mostrarAcc && (
          <article className="ru-panel-card ru-line-card-acc">
            <div className="ru-panel-header">
              <div>
                <div className="ru-kpi-label-wrap">
                  <h2 className="ru-panel-title">Accesorios (fabricados)</h2>
                  <span
                    className="ru-info-trigger-wrap"
                    onMouseEnter={() => setInfoProdOpen(true)}
                    onMouseLeave={() => setInfoProdOpen(false)}
                  >
                    <button
                      type="button"
                      className="ru-info-btn"
                      aria-label="Información sobre unidades producidas"
                      onClick={() => setInfoProdOpen((p) => !p)}
                    >
                      <Info size={14} />
                    </button>
                    {infoProdOpen && (
                      <span className="ru-info-popover" role="tooltip">
                        Unidades fabricadas en órdenes de producción dentro del periodo seleccionado.
                      </span>
                    )}
                  </span>
                </div>
                <p className="ru-panel-subtitle">
                  {periodoLabel} · {modoAcc === "mas" ? "Top 10 más vendidos" : "Top 10 menos vendidos (incluye 0 ventas)"}
                </p>
              </div>
              <div className="ru-alerts-controls">
                <button
                  type="button"
                  className={`ru-alert-filter-btn ${modoAcc === "mas" ? "is-active" : ""}`}
                  onClick={() => setModoAcc("mas")}
                >
                  Más vendidos
                </button>
                <button
                  type="button"
                  className={`ru-alert-filter-btn ${modoAcc === "menos" ? "is-active" : ""}`}
                  onClick={() => setModoAcc("menos")}
                >
                  Menos vendidos
                </button>
                {accOrdenada.length > 0 && (
                  <button type="button" className="ru-detail-btn" onClick={abrirTodoAcc}>
                    <Eye size={13} />
                    <span>Ver todo ({accOrdenada.length})</span>
                  </button>
                )}
              </div>
            </div>

            {accOrdenada.length === 0 ? (
              <div className="ru-dash-empty-state">No hay datos en este periodo</div>
            ) : (
              <div className="ru-table-wrap">
                <table className="ru-data-table">
                  <thead>
                    <tr>
                      <th>Producto (variante)</th>
                      <th className="is-num">Vend.</th>
                      <th className="is-num">Prod.</th>
                      <th className="is-num">Ingreso (COP)</th>
                      <th className="is-num">Stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accOrdenada.slice(0, 6).map((item) => (
                      <tr key={item.id} className={item.produccionMayorVenta ? "is-warn-row" : ""}>
                        <td>
                          <strong>{item.producto}</strong>
                          <span className="ru-inline-variant">({item.variante})</span>
                          {item.produccionMayorVenta && (
                            <span className="ru-prod-warn-tag" style={{ marginLeft: 5 }}>
                              Producción mayor a la venta
                            </span>
                          )}
                        </td>
                        <td className="is-num">{item.unidadesVendidas}</td>
                        <td className="is-num"><strong>{item.unidadesProducidas}</strong></td>
                        <td className="is-num">{fmtCop(item.ingresoReal)}</td>
                        <td className="is-num">{item.stock}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        )}
      </section>
    </div>
  );
}
