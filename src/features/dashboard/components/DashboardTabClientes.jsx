import { useState } from "react";
import { AlertTriangle, Eye, Info } from "lucide-react";

const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

export default function DashboardTabClientes({ datos, cargando, onOpenModal }) {
  const [subtabContactar, setSubtabContactar] = useState("inactivos"); // inactivos | nunca

  if (cargando && !datos) {
    return <div className="ru-dash-empty-state">Cargando estadísticas de Clientes...</div>;
  }
  if (!datos) return null;

  const {
    periodoLabel,
    notaClientesNuevos,
    ventasUsuariosInternos = 0,
    kpis = [],
    topClientes = [],
    todosClientes = [],
    clientesInactivos = [],
    todosInactivos = [],
    clientesSinCompras = [],
    todosSinCompras = [],
  } = datos;

  const abrirTodosClientes = () => {
    onOpenModal({
      titulo: "Todos los clientes con compras en el periodo",
      subtitulo: periodoLabel,
      columnas: [
        { key: "cliente", label: "Cliente", tipo: "texto" },
        { key: "tipo", label: "Tipo", tipo: "badge" },
        { key: "pedidos", label: "Pedidos", tipo: "numero" },
        { key: "unidades", label: "Unidades", tipo: "numero" },
        { key: "ingresoReal", label: "Ingreso real (COP)", tipo: "moneda" },
        { key: "ticketPromedio", label: "Ticket prom. (COP)", tipo: "moneda" },
        { key: "ultimaCompra", label: "Última compra", tipo: "texto" },
      ],
      filas: todosClientes,
    });
  };

  const abrirTodoContactar = () => {
    if (subtabContactar === "inactivos") {
      onOpenModal({
        titulo: "Clientes inactivos (+60 días sin comprar)",
        subtitulo: "Clientes con historial de compra completada",
        nota: "Útil para campañas de reactivación por WhatsApp o correo.",
        columnas: [
          { key: "cliente", label: "Cliente", tipo: "texto" },
          { key: "correo", label: "Correo", tipo: "texto" },
          { key: "telefono", label: "Teléfono", tipo: "texto" },
          { key: "pedidosHistoricos", label: "Pedidos", tipo: "numero" },
          { key: "totalHistorico", label: "Total histórico (COP)", tipo: "moneda" },
          { key: "ultimaCompra", label: "Última compra", tipo: "texto" },
          { key: "diasSinComprar", label: "Días sin comprar", tipo: "numero" },
        ],
        filas: todosInactivos,
      });
    } else {
      onOpenModal({
        titulo: "Clientes registrados que nunca han comprado",
        subtitulo: "Cuentas de rol Cliente activas sin pedidos completados",
        nota: "Oportunidad de campaña de bienvenida o primer descuento.",
        columnas: [
          { key: "cliente", label: "Cliente", tipo: "texto" },
          { key: "correo", label: "Correo", tipo: "texto" },
          { key: "telefono", label: "Teléfono", tipo: "texto" },
        ],
        filas: todosSinCompras,
      });
    }
  };

  return (
    <div className="ru-tab-stack">
      {(notaClientesNuevos || ventasUsuariosInternos > 0) && (
        <div className="ru-transparency-strip">
          {notaClientesNuevos && (
            <div className="ru-transparency-item">
              <Info size={14} />
              <span>{notaClientesNuevos}</span>
            </div>
          )}
          {ventasUsuariosInternos > 0 && (
            <div className="ru-transparency-item is-warn">
              <AlertTriangle size={14} />
              <span>
                <strong>
                  {ventasUsuariosInternos}{" "}
                  {ventasUsuariosInternos === 1
                    ? "venta registrada"
                    : "ventas registradas"}{" "}
                  a nombre de usuarios internos
                </strong>{" "}
                (excluidas de las métricas de clientes).
              </span>
            </div>
          )}
        </div>
      )}

      {/* KPIS DE CLIENTES */}
      <section className="ru-kpi-grid cols-4">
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

      {/* 2 TABLAS LADO A LADO EN ESCRITORIO: TOP 10 CLIENTES + CLIENTES PARA CONTACTAR */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Top 10 clientes por valor</h2>
            <p className="ru-panel-subtitle">{periodoLabel} · ordenados por ingreso real (COP)</p>
          </div>
          {todosClientes.length > 0 && (
            <button type="button" className="ru-detail-btn" onClick={abrirTodosClientes}>
              <Eye size={14} />
              <span>Ver todo ({todosClientes.length})</span>
            </button>
          )}
        </div>

        {topClientes.length === 0 ? (
          <div className="ru-dash-empty-state">No hay clientes con ventas completadas en este periodo.</div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Tipo</th>
                  <th className="is-num">Ped.</th>
                  <th className="is-num">Ingreso (COP)</th>
                  <th>Última</th>
                </tr>
              </thead>
              <tbody>
                {topClientes.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.cliente}</strong></td>
                    <td>
                      <span className={`ru-status-pill ${c.tipo === "Recurrente" ? "is-ok" : "is-neutral"}`}>
                        {c.tipo}
                      </span>
                    </td>
                    <td className="is-num">{c.pedidos}</td>
                    <td className="is-num">{fmtCop(c.ingresoReal)}</td>
                    <td>{c.ultimaCompra}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </article>

        {/* TABLA UNIFICADA: CLIENTES PARA CONTACTAR (2 PESTAÑAS INTERNAS) */}
        <article className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Clientes para contactar</h2>
            <p className="ru-panel-subtitle">
              Oportunidades de reactivación y primera compra
            </p>
          </div>
          <div className="ru-alerts-controls" role="tablist" aria-label="Segmentos de clientes para contactar">
            <button
              type="button"
              role="tab"
              aria-selected={subtabContactar === "inactivos"}
              className={`ru-alert-filter-btn ${subtabContactar === "inactivos" ? "is-active" : ""}`}
              onClick={() => setSubtabContactar("inactivos")}
            >
              Inactivos (+60 días) ({todosInactivos.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subtabContactar === "nunca"}
              className={`ru-alert-filter-btn ${subtabContactar === "nunca" ? "is-active" : ""}`}
              onClick={() => setSubtabContactar("nunca")}
            >
              Nunca han comprado ({todosSinCompras.length})
            </button>
            {((subtabContactar === "inactivos" && todosInactivos.length > 0) ||
              (subtabContactar === "nunca" && todosSinCompras.length > 0)) && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodoContactar}>
                <Eye size={14} />
                <span>Ver todo</span>
              </button>
            )}
          </div>
        </div>

        {subtabContactar === "inactivos" ? (
          clientesInactivos.length === 0 ? (
            <div className="ru-dash-empty-state">No hay clientes inactivos de más de 60 días en este momento.</div>
          ) : (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th className="is-num">Ped.</th>
                    <th className="is-num">Total hist.</th>
                    <th>Última</th>
                    <th className="is-num">Días</th>
                  </tr>
                </thead>
                <tbody>
                  {clientesInactivos.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.cliente}</strong>
                        {c.telefono && <div className="ru-cell-sub">{c.telefono}</div>}
                      </td>
                      <td className="is-num">{c.pedidosHistoricos}</td>
                      <td className="is-num">{fmtCop(c.totalHistorico)}</td>
                      <td>{c.ultimaCompra}</td>
                      <td className="is-num"><span className="ru-status-pill is-urgent">{c.diasSinComprar} d</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : clientesSinCompras.length === 0 ? (
          <div className="ru-dash-empty-state">Todos los clientes registrados activos tienen al menos una compra.</div>
        ) : (
          <div className="ru-table-wrap">
            <table className="ru-data-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Correo</th>
                  <th>Teléfono</th>
                </tr>
              </thead>
              <tbody>
                {clientesSinCompras.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.cliente}</strong></td>
                    <td>{c.correo || "—"}</td>
                    <td>{c.telefono || "—"}</td>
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
