import { AlertTriangle, Eye, Info, Repeat, UserPlus } from "lucide-react";

const fmtCop = (v) => {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return "—";
  return `$${Math.round(Number(v)).toLocaleString("es-CO")}`;
};

export default function DashboardTabClientes({ datos, cargando, onOpenModal }) {
  if (cargando && !datos) {
    return <div className="ru-dash-empty-state">Cargando estadísticas de Clientes...</div>;
  }
  if (!datos) return null;

  const {
    periodoLabel,
    notaClientesNuevos,
    ventasUsuariosInternos = 0,
    kpis = [],
    clientesNuevos = 0,
    clientesRecurrentes = 0,
    tasaRecompraPct = 0,
    topClientes = [],
    todosClientes = [],
    clientesInactivos = [],
    todosInactivos = [],
    clientesSinCompras = [],
    todosSinCompras = [],
  } = datos;

  const totalComp = clientesNuevos + clientesRecurrentes;
  const pctNuevos = totalComp > 0 ? ((clientesNuevos / totalComp) * 100).toFixed(1) : "0.0";
  const pctRec = totalComp > 0 ? ((clientesRecurrentes / totalComp) * 100).toFixed(1) : "0.0";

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

  const abrirTodosInactivos = () => {
    onOpenModal({
      titulo: "Clientes inactivos (más de 60 días sin comprar)",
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
  };

  const abrirTodosSinCompras = () => {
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

      {/* CLIENTES NUEVOS VS RECURRENTES */}
      <section className="ru-panel-card">
        <div className="ru-panel-header">
          <div>
            <h2 className="ru-panel-title">Clientes nuevos vs. recurrentes</h2>
            <p className="ru-panel-subtitle">
              {periodoLabel} · tasa de recompra: <strong>{Number(tasaRecompraPct || 0).toFixed(1)} %</strong>
            </p>
          </div>
        </div>

        {totalComp === 0 ? (
          <div className="ru-dash-empty-state">No hay suficientes datos en este periodo.</div>
        ) : (
          <div className="ru-channel-cards">
            <div className="ru-channel-card">
              <div className="ru-channel-top">
                <span className="ru-channel-name">
                  <UserPlus size={15} />
                  <span>Clientes nuevos (1 compra)</span>
                </span>
                <span className="ru-dash-table-badge">{pctNuevos} %</span>
              </div>
              <div className="ru-channel-val">{clientesNuevos} cliente(s)</div>
              <div className="ru-channel-meta">
                <span>Primera compra completada registrada</span>
              </div>
            </div>

            <div className="ru-channel-card">
              <div className="ru-channel-top">
                <span className="ru-channel-name">
                  <Repeat size={15} />
                  <span>Clientes recurrentes (2+ compras)</span>
                </span>
                <span className="ru-dash-table-badge">{pctRec} %</span>
              </div>
              <div className="ru-channel-val">{clientesRecurrentes} cliente(s)</div>
              <div className="ru-channel-meta">
                <span>Clientes que han vuelto a comprar</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* TOP 10 CLIENTES POR VALOR */}
      <section className="ru-panel-card">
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
                  <th className="is-num">Pedidos</th>
                  <th className="is-num">Unidades</th>
                  <th className="is-num">Ingreso real (COP)</th>
                  <th className="is-num">Ticket promedio</th>
                  <th>Última compra</th>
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
                    <td className="is-num">{c.unidades}</td>
                    <td className="is-num">{fmtCop(c.ingresoReal)}</td>
                    <td className="is-num">{fmtCop(c.ticketPromedio)}</td>
                    <td>{c.ultimaCompra}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* FILA INFERIOR: CLIENTES INACTIVOS (+60 DÍAS) + REGISTRADOS SIN COMPRAS */}
      <section className="ru-charts-grid">
        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Clientes inactivos (+60 días sin comprar)</h2>
              <p className="ru-panel-subtitle">Compraron anteriormente · ordenados por valor histórico</p>
            </div>
            {todosInactivos.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodosInactivos}>
                <Eye size={14} />
                <span>Ver todo ({todosInactivos.length})</span>
              </button>
            )}
          </div>

          {clientesInactivos.length === 0 ? (
            <div className="ru-dash-empty-state">No hay clientes inactivos de más de 60 días en este momento.</div>
          ) : (
            <div className="ru-table-wrap">
              <table className="ru-data-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th className="is-num">Pedidos</th>
                    <th className="is-num">Total hist. (COP)</th>
                    <th>Última compra</th>
                    <th className="is-num">Días</th>
                  </tr>
                </thead>
                <tbody>
                  {clientesInactivos.map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.cliente}</strong></td>
                      <td className="is-num">{c.pedidosHistoricos}</td>
                      <td className="is-num">{fmtCop(c.totalHistorico)}</td>
                      <td>{c.ultimaCompra}</td>
                      <td className="is-num"><span className="ru-status-pill is-urgent">{c.diasSinComprar} d</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="ru-panel-card">
          <div className="ru-panel-header">
            <div>
              <h2 className="ru-panel-title">Clientes registrados sin compras</h2>
              <p className="ru-panel-subtitle">Cuentas de rol Cliente activas sin pedidos completados</p>
            </div>
            {todosSinCompras.length > 0 && (
              <button type="button" className="ru-detail-btn" onClick={abrirTodosSinCompras}>
                <Eye size={14} />
                <span>Ver todo ({todosSinCompras.length})</span>
              </button>
            )}
          </div>

          {clientesSinCompras.length === 0 ? (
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
