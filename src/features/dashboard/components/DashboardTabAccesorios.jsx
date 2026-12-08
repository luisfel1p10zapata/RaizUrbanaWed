import { useMemo, useState } from "react";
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
import {
  AlertCircle,
  AlertTriangle,
  Clock,
  DollarSign,
  Eye,
  Info,
  Percent,
  Trash2,
} from "lucide-react";

const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "Sin costo registrado";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

const CHART = {
  grid: "var(--chart-grid)",
  tick: "var(--chart-tick)",
  tickAlt: "var(--chart-tick-alt)",
  acc: "var(--chart-2)",
  prod: "var(--chart-1)",
};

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

export default function DashboardTabAccesorios({ datos, cargando, onOpenModal }) {
  const [margenInfoOpen, setMargenInfoOpen] = useState(false);

  const filasUnificadas = useMemo(() => {
    if (!datos) return [];
    const capMap = new Map((datos.todaCapacidadFabricacion || []).map((c) => [c.id, c]));
    return (datos.todosCostoVsPrecio || []).map((a) => {
      const cap = capMap.get(a.id);
      return {
        ...a,
        unidadesFabricables: cap ? cap.unidadesFabricables : null,
        insumoLimitante: cap ? cap.insumoLimitante : "Sin ficha",
        capacidadLabel: cap ? `${cap.unidadesFabricables} uds (${cap.insumoLimitante})` : "Sin ficha",
      };
    });
  }, [datos]);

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
    notaGananciaBruta,
    coberturaCostoPct,
    ingresoConCosto,
    kpis = [],
    produccionVsVentas = [],
    todosProduccionVsVentas = [],
    noConformes,
    bajasInsumos,
    ordenesResumen,
  } = datos;

  const kpiIngreso = kpis.find((k) => k.clave === "acc_ingreso");
  const kpiMargen = kpis.find((k) => k.clave === "acc_margen");

  const abrirTodosAccesorios = () => {
    const columnas = [
      { key: "producto", label: "Accesorio", tipo: "texto" },
      { key: "variante", label: "Variante", tipo: "badge" },
      { key: "precioVenta", label: "Precio venta (COP)", tipo: "moneda" },
    ];
    if (puedeVerRentabilidad) {
      columnas.push(
        { key: "costoProduccion", label: "Costo insumos (COP)", tipo: "moneda" },
        { key: "margenBrutoPct", label: "Margen bruto (%)", tipo: "porcentaje" }
      );
    }
    columnas.push(
      { key: "unidadesFabricables", label: "Fabricables hoy", tipo: "numero" },
      { key: "insumoLimitante", label: "Insumo limitante", tipo: "texto" }
    );
    onOpenModal({
      titulo: "Accesorios — Costo, precio, margen y capacidad de fabricación",
      subtitulo: periodoLabel,
      nota: puedeVerRentabilidad
        ? "El costo de producción solo incluye insumos; no incluye mano de obra."
        : "",
      columnas,
      filas: filasUnificadas,
    });
  };

  const abrirTodasOrdenes = () => {
    onOpenModal({
      titulo: "Órdenes de producción del periodo",
      subtitulo: periodoLabel,
      nota: `${ordenesResumen?.total ?? 0} orden(es) total(es) · ${ordenesResumen?.retrasadas ?? 0} retrasada(s) · ${ordenesResumen?.enProceso ?? 0} en proceso.`,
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

  const abrirDetalleNoConformes = () => {
    onOpenModal({
      titulo: "Productos no conformes y motivos",
      subtitulo: periodoLabel,
      nota: `${noConformes?.totalUnidadesNoConformes ?? 0} unidad(es) no conforme(s) de ${noConformes?.totalUnidadesProducidas ?? 0} producida(s) (${Number(noConformes?.tasaNoConformePct || 0).toFixed(1)} %).`,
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
      titulo: "Pérdidas por bajas de insumos",
      subtitulo: periodoLabel,
      nota: `${bajasInsumos?.totalRegistros ?? 0} baja(s) · ${bajasInsumos?.totalUnidades ?? 0} unidad(es) · pérdida total: ${fmtCop(bajasInsumos?.perdidaTotalCop ?? 0)}.`,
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

  return (
    <div className="ru-tab-stack">
      {/* FILA DE 5 KPIS (4 PARA NO-ADMIN) — CADA UNO ABRE SU MODAL */}
      <section className={`ru-kpi-grid ${puedeVerRentabilidad ? "cols-5" : "cols-4"}`}>
        <div
          className="ru-kpi-card is-clickable"
          role="button"
          tabIndex={0}
          onClick={abrirTodosAccesorios}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirTodosAccesorios(); } }}
        >
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">Ingreso real</span>
            <span className="ru-kpi-icon" aria-hidden="true"><DollarSign size={16} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{kpiIngreso?.valorFormateado || "$0"}</span>
            <span className="ru-kpi-unit">COP</span>
          </div>
          <span className="ru-kpi-subtext">{kpiIngreso?.subtexto || "Accesorios fabricados"}</span>
        </div>

        {puedeVerRentabilidad && (
          <div
            className="ru-kpi-card is-clickable"
            role="button"
            tabIndex={0}
            onClick={abrirTodosAccesorios}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirTodosAccesorios(); } }}
          >
            <div className="ru-kpi-top">
              <div className="ru-kpi-label-wrap">
                <span className="ru-kpi-label">Margen bruto %</span>
                <span
                  className="ru-info-trigger-wrap"
                  onClick={(e) => e.stopPropagation()}
                  onMouseEnter={() => setMargenInfoOpen(true)}
                  onMouseLeave={() => setMargenInfoOpen(false)}
                >
                  <button
                    type="button"
                    className="ru-info-btn"
                    aria-label="Información sobre Margen bruto de Accesorios"
                    onClick={(e) => { e.stopPropagation(); setMargenInfoOpen((p) => !p); }}
                  >
                    <Info size={14} />
                  </button>
                  {margenInfoOpen && (
                    <span className="ru-info-popover" role="tooltip">
                      {kpiMargen?.tooltip || notaGananciaBruta}
                    </span>
                  )}
                </span>
              </div>
              <span className="ru-kpi-icon" aria-hidden="true"><Percent size={16} /></span>
            </div>
            <div className="ru-kpi-value-row">
              <span className="ru-kpi-value">{kpiMargen?.valorFormateado || "Sin dato"}</span>
            </div>
            <span className="ru-kpi-subtext">{kpiMargen?.subtexto}</span>
          </div>
        )}

        <div
          className="ru-kpi-card is-clickable"
          role="button"
          tabIndex={0}
          onClick={abrirTodasOrdenes}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirTodasOrdenes(); } }}
        >
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">Órdenes retrasadas</span>
            <span className="ru-kpi-icon" aria-hidden="true"><Clock size={16} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{ordenesResumen?.retrasadas ?? 0}</span>
            <span className="ru-kpi-unit">de {ordenesResumen?.total ?? 0}</span>
          </div>
          <span className="ru-kpi-subtext">Clic para ver órdenes de producción</span>
        </div>

        <div
          className="ru-kpi-card is-clickable"
          role="button"
          tabIndex={0}
          onClick={abrirDetalleNoConformes}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirDetalleNoConformes(); } }}
        >
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">% No conformes</span>
            <span className="ru-kpi-icon" aria-hidden="true"><AlertCircle size={16} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{Number(noConformes?.tasaNoConformePct || 0).toFixed(1)} %</span>
          </div>
          <span className="ru-kpi-subtext">
            {noConformes?.totalUnidadesNoConformes ?? 0} de {noConformes?.totalUnidadesProducidas ?? 0} uds · clic para detalle
          </span>
        </div>

        <div
          className="ru-kpi-card is-clickable"
          role="button"
          tabIndex={0}
          onClick={abrirDetalleBajas}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrirDetalleBajas(); } }}
        >
          <div className="ru-kpi-top">
            <span className="ru-kpi-label">Pérdidas por bajas</span>
            <span className="ru-kpi-icon" aria-hidden="true"><Trash2 size={16} /></span>
          </div>
          <div className="ru-kpi-value-row">
            <span className="ru-kpi-value">{fmtCop(bajasInsumos?.perdidaTotalCop ?? 0)}</span>
            <span className="ru-kpi-unit">COP</span>
          </div>
          <span className="ru-kpi-subtext">
            {bajasInsumos?.totalUnidades ?? 0} uds ({bajasInsumos?.totalRegistros ?? 0} bajas) · clic para detalle
          </span>
        </div>
      </section>

      {/* GRÁFICA PRODUCCIÓN VS VENTAS + TABLA ACCESORIOS LADO A LADO EN ESCRITORIO */}
      <section className="ru-split-asymmetric ru-dash-row-grow is-single-row">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Producción vs. ventas por accesorio</h2>
              <p className="ru-panel-subtitle">{periodoLabel} · comparativa en unidades</p>
            </div>
            {todosProduccionVsVentas.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodoProdVsVentas}>
                <Eye size={13} />
                <span>Ver todo</span>
              </button>
            )}
          </div>

          {produccionVsVentas.length === 0 ? (
            <div className="ru-dash-empty-state">
              No hay suficientes datos en este periodo (sin producción ni ventas de accesorios).
            </div>
          ) : (
            <div className="ru-chart-wrap is-compact">
              <ResponsiveContainer width="100%" height={275}>
                <BarChart
                  data={produccionVsVentas}
                  layout="vertical"
                  margin={{ top: 6, right: 34, left: 6, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART.grid} horizontal={false} />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: CHART.tick, fontSize: 10.5 }}
                    axisLine={{ stroke: CHART.grid }}
                    tickLine={false}
                    label={{ value: "Unidades", position: "insideBottom", offset: -10, fill: CHART.tick, fontSize: 11 }}
                  />
                  <YAxis
                    type="category"
                    dataKey="producto"
                    width={126}
                    tick={{ fill: CHART.tickAlt, fontSize: 10.5 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<TooltipProdVsVentas />} />
                  <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: 11, paddingBottom: 6 }} />
                  <Bar dataKey="unidadesProducidas" name="Producidas" fill={CHART.prod} radius={[0, 5, 5, 0]} maxBarSize={16}>
                    <LabelList dataKey="unidadesProducidas" position="right" style={{ fill: "var(--primary)", fontSize: 10.5, fontWeight: 700 }} />
                  </Bar>
                  <Bar dataKey="unidadesVendidas" name="Vendidas" fill={CHART.acc} radius={[0, 5, 5, 0]} maxBarSize={16}>
                    <LabelList dataKey="unidadesVendidas" position="right" style={{ fill: "var(--secondary)", fontSize: 10.5, fontWeight: 700 }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        {/* TABLA ÚNICA: ACCESORIOS */}
        <article className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Accesorios</h2>
            <p className="ru-panel-subtitle">
              {periodoLabel} · costo de insumos, precio, margen y capacidad de fabricación hoy
              {puedeVerRentabilidad
                ? ` · cobertura ventas: ${Number(coberturaCostoPct || 0).toFixed(1)} % (${fmtCop(ingresoConCosto)})`
                : ""}
            </p>
          </div>
          {filasUnificadas.length > 0 && (
            <button type="button" className="ru-detail-btn" onClick={abrirTodosAccesorios}>
              <Eye size={14} />
              <span>Ver todo ({filasUnificadas.length})</span>
            </button>
          )}
        </div>

        {filasUnificadas.length === 0 ? (
          <div className="ru-dash-empty-state">No hay accesorios activos para mostrar.</div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Accesorio</th>
                  {puedeVerRentabilidad && <th className="is-num">Costo</th>}
                  <th className="is-num">Precio</th>
                  {puedeVerRentabilidad && <th className="is-num">Margen</th>}
                  <th className="is-num">Capacidad</th>
                  <th>Limitante</th>
                </tr>
              </thead>
              <tbody>
                {filasUnificadas.slice(0, 9).map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.producto}</strong>
                      <span className="ru-inline-variant">({a.variante})</span>
                    </td>
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {a.tieneCosto ? (
                          fmtCop(a.costoProduccion)
                        ) : (
                          <span className="ru-no-cost-pill">
                            <AlertTriangle size={11} /> Sin costo
                          </span>
                        )}
                      </td>
                    )}
                    <td className="is-num">{fmtCop(a.precioVenta)}</td>
                    {puedeVerRentabilidad && (
                      <td className="is-num">
                        {a.tieneCosto && a.margenBrutoPct !== null
                          ? `${Number(a.margenBrutoPct).toFixed(1)} %`
                          : <span className="ru-muted-cell">Sin costo</span>}
                      </td>
                    )}
                    <td className="is-num">
                      {a.unidadesFabricables !== null ? (
                        <span className={`ru-status-pill ${a.unidadesFabricables === 0 ? "is-urgent" : "is-ok"}`}>
                          {a.unidadesFabricables} uds
                        </span>
                      ) : (
                        <span className="ru-muted-cell">Sin ficha</span>
                      )}
                    </td>
                    <td>{a.insumoLimitante}</td>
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
