import { useState, useEffect, useCallback, useRef } from "react";

import { Icons } from "../../../components/ui/Icons";
import KpiGlobal from "../../../components/ui/KpiGlobal";
import FiltrarBuscarGlobal from "../../../components/ui/FiltrarBuscarGlobal";
import TableGlobal from "../../../components/ui/TableGlobal";
import AppAlert from "../../../components/ui/AppAlert";

import { useVentas } from "../hooks/useVentas";
import {
  Badge,
  RegistrarVentaModal,
  VerVentaModal,
  EditarVentaModal,
  ConfirmarAvanceEstadoModal,
  CancelarVentaModal,
  RegistrarDevolucionModal,
} from "./ModalsVentas";
import FacturaVentaModal from "./FacturaVentaModal";
import { ESTADO_VENTA_META, ESTADO_PAGO_META, formatoMoneda } from "../../../data/dataVentas";
import {
  esVentaDevolvible,
  esVentaEditable,
  obtenerAccionRapidaEstado,
  obtenerMotivoBloqueoCancelacion,
  obtenerMotivoBloqueoEdicion,
} from "../utils/ventasRules";

import "../styles/Ventas.css";

const MAX_PAGE_SIZE = 9;

const calcularPageSizeInicial = () => {
  if (typeof window === "undefined") return MAX_PAGE_SIZE;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= 768) return 6;
  const rowH = h <= 780 ? 44 : 50;
  const overhead = h <= 780 ? 316 : 408;
  return Math.max(4, Math.min(MAX_PAGE_SIZE, Math.floor((h - overhead) / rowH)));
};

export default function Ventas() {
  const tableSlotRef = useRef(null);
  const [pageSize, setPageSize] = useState(calcularPageSizeInicial);

  const {
    loading,
    metricas,
    usuarioActual,
    puedeCancelarVentas,
    mpSandbox,
    exportando,
    cargandoFacturaId,
    verificandoMPId,
    facturaActiva,
    search,
    estadoFilter,
    metodoPagoFilter,
    fechaDesde,
    fechaHasta,
    filtroFechasError,
    metodosPago,
    safePage,
    totalPages,
    pageItems,
    showingFrom,
    showingTo,
    totalRecords,
    modal,
    activeVenta,
    cancelTarget,
    setCancelTarget,
    avanceTarget,
    setAvanceTarget,
    alertMessage,
    setAlertMessage,
    closeAlert,
    setSearch,
    setEstadoFilter,
    setMetodoPagoFilter,
    setFechaDesde,
    setFechaHasta,
    limpiarFiltros,
    setPage,
    setModal,
    handleCreate,
    handleCreateAndPayMP,
    handlePayWithMP,
    handleVerificarPagoMP,
    handleSave,
    handleChangeStatus,
    confirmCancel,
    handleExportarExcel,
    handleExportarPDF,
    handleAbrirFactura,
    cerrarFactura,
    cargarDatos,
  } = useVentas(pageSize);

  const hayFiltrosActivos = Boolean(
    (estadoFilter && estadoFilter !== "Todos los estados") ||
    (metodoPagoFilter && metodoPagoFilter !== "Todos los métodos") ||
    fechaDesde ||
    fechaHasta
  );
  const hayContextoFiltro = Boolean(search.trim() || hayFiltrosActivos);

  // Adaptar registros por página (máx. 9) y altura idéntica por fila sin scroll ni recortes
  const recalcularFilas = useCallback(() => {
    const slot = tableSlotRef.current;
    if (!slot) return;

    if (window.innerWidth <= 768) {
      slot.style.removeProperty("--ru-row-h");
      setPageSize((prev) => (prev === 6 ? prev : 6));
      return;
    }

    const slotHeight = Math.floor(slot.getBoundingClientRect().height);
    if (!slotHeight || slotHeight < 180) return;

    const cardEl = slot.querySelector(".produccion-table-card");
    const listHeadEl = slot.querySelector(".produccion-table-header");
    const theadEl = slot.querySelector("thead");
    const paginationEl = slot.querySelector(".produccion-pagination");
    const wrapperEl = slot.querySelector(".produccion-table-wrapper");
    const tableEl = slot.querySelector(".produccion-table");

    const cardStyle = cardEl ? window.getComputedStyle(cardEl) : null;
    const cardBorders = cardStyle
      ? Math.ceil(parseFloat(cardStyle.borderTopWidth) || 0) + Math.ceil(parseFloat(cardStyle.borderBottomWidth) || 0)
      : 2;
    const listHeadH = listHeadEl ? Math.ceil(listHeadEl.getBoundingClientRect().height) : 44;
    const theadH = theadEl ? Math.ceil(theadEl.getBoundingClientRect().height) : 38;
    const paginationH = paginationEl ? Math.ceil(paginationEl.getBoundingClientRect().height) : 48;

    const minRowH = window.innerHeight <= 780 ? 44 : 50;
    const availableBodyH = Math.floor(slotHeight - cardBorders - listHeadH - theadH - paginationH - 2);
    if (availableBodyH < 160) return;

    const filas = Math.max(4, Math.min(MAX_PAGE_SIZE, Math.floor(availableBodyH / minRowH)));
    let idealRowH = Math.max(42, Math.min(72, Math.floor(availableBodyH / filas)));

    slot.style.setProperty("--ru-row-h", `${idealRowH}px`);

    if (wrapperEl && tableEl) {
      let guard = 0;
      while (guard < 16 && idealRowH > 40 && tableEl.getBoundingClientRect().height > wrapperEl.clientHeight + 0.5) {
        idealRowH -= 1;
        slot.style.setProperty("--ru-row-h", `${idealRowH}px`);
        guard += 1;
      }
    }

    setPageSize((prev) => {
      if (prev === filas) return prev;
      setPage(1);
      return filas;
    });
  }, [setPage]);

  useEffect(() => {
    const slot = tableSlotRef.current;
    if (!slot || typeof ResizeObserver === "undefined") return;

    let timeoutId = null;
    const schedule = (delay = 80) => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(recalcularFilas, delay);
    };

    const observer = new ResizeObserver(() => schedule(80));
    observer.observe(slot);
    schedule(40);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => schedule(30));
    }

    return () => {
      clearTimeout(timeoutId);
      observer.disconnect();
    };
  }, [recalcularFilas]);

  useEffect(() => {
    if (!loading) {
      const id = requestAnimationFrame(recalcularFilas);
      return () => cancelAnimationFrame(id);
    }
  }, [loading, pageItems.length, recalcularFilas]);

  const kpis = [
    {
      icon: <Icons.Ventas width={18} height={18} />,
      title: "Ventas activas",
      value: metricas.ventasTotales,
      label: hayContextoFiltro ? "en el filtro" : "sin canceladas",
    },
    {
      icon: <Icons.Clock width={18} height={18} />,
      title: "Ventas del mes",
      value: metricas.ventasDelMes,
      label: hayContextoFiltro ? "del mes (filtro)" : "activas este mes",
    },
    {
      icon: <Icons.Dollar width={18} height={18} />,
      title: "Ingresos cobrados",
      value: formatoMoneda(metricas.montoTotal),
      label: hayContextoFiltro ? "pagado en filtro" : "pagado acumulado",
    },
    {
      icon: <Icons.Info width={18} height={18} />,
      title: "Ventas pendientes",
      value: metricas.ventasPendientes,
      label: hayContextoFiltro ? "pendientes en filtro" : "por cobrar",
    },
  ];

  const columns = [
    {
      header: "Código",
      className: "ru-v-col-codigo",
      render: (v) => <span className="ru-v-code-pill">{v.codigo}</span>,
    },
    {
      header: "Cliente",
      className: "ru-v-col-cliente",
      render: (v) => (
        <div className="ru-v-client-cell">
          <span className="ru-v-client-name" title={v.cliente?.nombre}>
            {v.cliente?.nombre}
          </span>
          <span className="ru-v-client-email" title={v.cliente?.email}>
            <span className="ru-v-inline-code">{v.codigo} · </span>
            <span className="ru-v-inline-status">{v.estadoVenta} · </span>
            {v.cliente?.email}
          </span>
        </div>
      ),
    },
    {
      header: "Fecha",
      className: "ru-v-col-fecha",
      render: (v) => <span className="ru-v-cell-date">{v.fecha}</span>,
    },
    {
      header: "Método de pago",
      className: "ru-v-col-metodo",
      render: (v) => (
        <span className="ru-v-method-pill" title={v.metodoPago || "—"}>
          {v.metodoPago || "—"}
        </span>
      ),
    },
    {
      header: "Total",
      className: "ru-v-col-total",
      render: (v) => <span className="ru-v-cell-total">{formatoMoneda(v.total)}</span>,
    },
    {
      header: "Estado venta",
      className: "ru-v-col-estado-venta",
      render: (v) => {
        const accionRapida = obtenerAccionRapidaEstado(v);
        if (!accionRapida) {
          return (
            <Badge color={ESTADO_VENTA_META[v.estadoVenta]?.color || "gray"}>
              {v.estadoVenta}
            </Badge>
          );
        }
        return (
          <button
            type="button"
            className="ru-v-badge-btn"
            onClick={() => setAvanceTarget({ venta: v, accionRapida })}
            title={accionRapida.titulo}
          >
            <Badge color={ESTADO_VENTA_META[v.estadoVenta]?.color || "gray"}>
              {v.estadoVenta}
            </Badge>
          </button>
        );
      },
    },
    {
      header: "Estado pago",
      className: "ru-v-col-estado-pago",
      render: (v) => <Badge plain color={ESTADO_PAGO_META[v.estadoPago]}>{v.estadoPago}</Badge>,
    },
    {
      header: "Acciones",
      className: "ru-v-col-acciones",
      render: (v) => {
        const motivoBloqueoEdicion = obtenerMotivoBloqueoEdicion(v, usuarioActual);
        const editable = !motivoBloqueoEdicion;
        const devolvible = esVentaDevolvible(v);
        const estaCancelada = v.estadoVenta === "Cancelada";
        const estaCompletada = v.estadoVenta === "Completada";
        const bloqueoCancel = obtenerMotivoBloqueoCancelacion(v, puedeCancelarVentas);
        const puedeCancelar = !bloqueoCancel;
        const tieneFactura = !estaCancelada && (v.estadoPago === "Pagado" || estaCompletada);
        const generandoFactura = cargandoFacturaId === v.id;

        return (
          <div className="ru-actions">
            <button
              type="button"
              className="ru-icon-btn view"
              onClick={() => setModal({ type: "view", ventaId: v.id })}
              title="Ver detalle y auditoría de la venta"
            >
              <Icons.Eye width={15} height={15} />
            </button>

            <button
              type="button"
              className={`ru-icon-btn edit ${!editable ? "disabled" : ""}`}
              disabled={!editable}
              onClick={() => {
                if (!editable) return;
                setModal({ type: "edit", ventaId: v.id });
              }}
              title={
                editable
                  ? "Editar venta pendiente (método, productos y observaciones)"
                  : motivoBloqueoEdicion ||
                    "Solo se pueden editar ventas en estado Pendiente creadas desde el panel administrativo"
              }
            >
              <Icons.Pencil width={15} height={15} />
            </button>

            <button
              type="button"
              className={`ru-icon-btn devolucion ${!devolvible ? "disabled" : ""}`}
              disabled={!devolvible}
              onClick={() => {
                if (!devolvible) return;
                setModal({ type: "devolucion", ventaId: v.id });
              }}
              title={
                devolvible
                  ? "Registrar devolución"
                  : "Solo se permiten devoluciones sobre ventas Completadas"
              }
            >
              <Icons.Return width={15} height={15} />
            </button>

            <button
              type="button"
              className={`ru-icon-btn cancel ${!puedeCancelar ? "disabled" : ""}`}
              disabled={!puedeCancelar}
              onClick={() => {
                if (!puedeCancelar) return;
                setCancelTarget(v);
              }}
              title={bloqueoCancel || "Cancelar venta (requiere motivo obligatorio)"}
            >
              <Icons.Ban width={15} height={15} />
            </button>

            <button
              type="button"
              className={`ru-icon-btn factura ${!tieneFactura ? "disabled" : ""}`}
              disabled={!tieneFactura || generandoFactura}
              onClick={() => {
                if (!tieneFactura || generandoFactura) return;
                handleAbrirFactura(v);
              }}
              title={
                !tieneFactura
                  ? estaCancelada
                    ? "No disponible para ventas canceladas"
                    : "Disponible solo para ventas pagadas o completadas"
                  : generandoFactura
                  ? "Generando comprobante PDF..."
                  : "Ver / descargar factura PDF"
              }
            >
              <Icons.Receipt width={15} height={15} />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="ru-root ru-list-view ru-ventas-root">
      <div className="ru-list-page ru-ventas-page">
        {/* Encabezado */}
        <div className="ru-v-header">
          <div className="ru-v-header-info">
            <div className="ru-eyebrow">MÓDULO</div>
            <h1 className="ru-v-title">Gestión de Ventas</h1>
          </div>
        </div>

        {/* KPIs reales y filtrables */}
        <KpiGlobal kpis={kpis} />

        {/* Barra global de búsqueda + filtros en línea + botón crear */}
        <FiltrarBuscarGlobal
          searchPlaceholder="Buscar por código, cliente, correo, fecha, total, estado, método u observación..."
          searchValue={search}
          onSearchChange={setSearch}
          filters={
            <>
              <div className="ru-filter-group">
                <label htmlFor="ventas-filtro-estado" className="ru-filter-label">
                  Estado:
                </label>
                <select
                  id="ventas-filtro-estado"
                  className="ru-filter-select"
                  value={estadoFilter}
                  onChange={(e) => setEstadoFilter(e.target.value)}
                >
                  <option value="Todos los estados">Todos los estados</option>
                  {Object.keys(ESTADO_VENTA_META).map((est) => (
                    <option key={est} value={est}>
                      {est}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ru-filter-group">
                <label htmlFor="ventas-filtro-metodo" className="ru-filter-label">
                  Método de pago:
                </label>
                <select
                  id="ventas-filtro-metodo"
                  className="ru-filter-select"
                  value={metodoPagoFilter}
                  onChange={(e) => setMetodoPagoFilter(e.target.value)}
                >
                  <option value="Todos los métodos">Todos los métodos</option>
                  {metodosPago.map((mp) => (
                    <option key={mp} value={mp}>
                      {mp}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ru-filter-group ru-filter-dates">
                <label htmlFor="ventas-fecha-desde" className="ru-filter-label">
                  Fecha desde:
                </label>
                <input
                  id="ventas-fecha-desde"
                  type="date"
                  className="ru-filter-date"
                  value={fechaDesde}
                  onChange={(e) => setFechaDesde(e.target.value)}
                />
                <label htmlFor="ventas-fecha-hasta" className="ru-filter-label">
                  hasta:
                </label>
                <input
                  id="ventas-fecha-hasta"
                  type="date"
                  className="ru-filter-date"
                  value={fechaHasta}
                  onChange={(e) => setFechaHasta(e.target.value)}
                />
              </div>

              {hayFiltrosActivos && (
                <button
                  type="button"
                  className="ru-clear-filters"
                  onClick={limpiarFiltros}
                >
                  Limpiar filtros
                </button>
              )}

              {filtroFechasError && (
                <span className="ru-filter-error">
                  ⚠️ {filtroFechasError}
                </span>
              )}
            </>
          }
          action={
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setModal({ type: "create" })}
            >
              <Icons.Plus width={16} height={16} />
              <span>REGISTRAR VENTA</span>
            </button>
          }
        />

        {/* Tabla Adaptativa */}
        <div className="ru-v-table-slot" ref={tableSlotRef}>
          <TableGlobal
            title="Listado de Ventas"
            totalCount={totalRecords}
            pageInfoTop={`Página ${safePage} de ${totalPages}`}
            headerActions={
              <div className="ru-v-export-group">
                <button
                  type="button"
                  className="ru-v-export-btn ru-v-export-btn--excel"
                  onClick={handleExportarExcel}
                  disabled={loading || totalRecords === 0 || Boolean(exportando)}
                  title={
                    totalRecords === 0
                      ? "No hay ventas filtradas para exportar"
                      : "Exportar listado filtrado a Excel (.xlsx)"
                  }
                >
                  <Icons.Excel width={14} height={14} className="ru-v-export-icon--excel" />
                  <span>{exportando === "excel" ? "Exportando..." : "Excel"}</span>
                </button>
                <button
                  type="button"
                  className="ru-v-export-btn ru-v-export-btn--pdf"
                  onClick={handleExportarPDF}
                  disabled={loading || totalRecords === 0 || Boolean(exportando)}
                  title={
                    totalRecords === 0
                      ? "No hay ventas filtradas para exportar"
                      : "Exportar listado filtrado a PDF"
                  }
                >
                  <Icons.Pdf width={14} height={14} className="ru-v-export-icon--pdf" />
                  <span>{exportando === "pdf" ? "Exportando..." : "PDF"}</span>
                </button>
              </div>
            }
            columns={columns}
            data={pageItems}
            paginationText={`Mostrando ${showingFrom}–${showingTo} de ${totalRecords} registros`}
            currentPage={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
          />
        </div>
      </div>

      {/* Modales */}
      {modal?.type === "create" && (
        <RegistrarVentaModal
          mpSandbox={mpSandbox}
          onClose={() => setModal(null)}
          onGuardar={handleCreate}
          onGuardarYPagarMP={handleCreateAndPayMP}
        />
      )}

      {modal?.type === "view" && activeVenta && (
        <VerVentaModal
          venta={activeVenta}
          usuarioActual={usuarioActual}
          mpSandbox={mpSandbox}
          verificandoMP={verificandoMPId === activeVenta.id}
          onClose={() => setModal(null)}
          onEdit={
            esVentaEditable(activeVenta, usuarioActual)
              ? () => setModal({ type: "edit", ventaId: activeVenta.id })
              : undefined
          }
          onPagarMP={handlePayWithMP}
          onVerificarMP={handleVerificarPagoMP}
        />
      )}

      {modal?.type === "edit" && activeVenta && esVentaEditable(activeVenta, usuarioActual) && (
        <EditarVentaModal
          venta={activeVenta}
          usuarioActual={usuarioActual}
          onClose={() => setModal(null)}
          onSave={handleSave}
        />
      )}

      {avanceTarget && (
        <ConfirmarAvanceEstadoModal
          venta={avanceTarget.venta}
          accionRapida={avanceTarget.accionRapida}
          onClose={() => setAvanceTarget(null)}
          onConfirm={handleChangeStatus}
        />
      )}

      {cancelTarget && (
        <CancelarVentaModal
          venta={cancelTarget}
          puedeCancelarVentas={puedeCancelarVentas}
          verificandoMP={verificandoMPId === cancelTarget.id}
          onClose={() => setCancelTarget(null)}
          onConfirm={confirmCancel}
          onVerificarMP={handleVerificarPagoMP}
        />
      )}

      {modal?.type === "devolucion" && activeVenta && esVentaDevolvible(activeVenta) && (
        <RegistrarDevolucionModal
          venta={activeVenta}
          onClose={() => setModal(null)}
          onDevolucionExitosa={({ venta, cantidad }) => {
            setAlertMessage({
              type: "success",
              title: "Devolución exitosa",
              message: `Se registraron ${cantidad} unidad(es) en devolución para la venta "${venta.codigo}". El inventario fue actualizado.`,
            });
            cargarDatos();
          }}
        />
      )}

      {facturaActiva && (
        <FacturaVentaModal factura={facturaActiva} onClose={cerrarFactura} />
      )}

      {/* Toast flotante temporal */}
      {alertMessage && (
        <AppAlert
          type={alertMessage.type}
          title={alertMessage.title}
          message={alertMessage.message}
          onClose={closeAlert}
        />
      )}
    </div>
  );
}
