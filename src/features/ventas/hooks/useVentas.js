import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { PAGE_SIZE } from "../../../data/dataVentas";
import {
  obtenerVentas,
  obtenerVentaPorId,
  obtenerMetricasVentas,
  obtenerAuxiliaresVenta,
  crearVenta,
  actualizarVenta,
  cambiarEstadoVenta,
  cancelarVenta,
} from "../services/ventasService";
import {
  construirFacturaVentaPDF,
  exportarVentasExcel,
  exportarVentasPDF,
  obtenerTodasLasVentasFiltradas,
} from "../services/ventasReportesService";
import {
  crearPreferenciaMercadoPago,
  obtenerConfigMercadoPago,
  tieneClavePublicaMP,
  verificarEstadoMercadoPago,
} from "../services/mercadoPagoService";
import { consultarSesion } from "../../usuarios/services/authService";
import {
  esRolEditorVentas,
  normalizarNombre,
  obtenerHoyBogotaISO,
} from "../utils/ventasRules";

export function useVentas(pageSize = PAGE_SIZE) {
  const [ventas, setVentas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [metricasData, setMetricasData] = useState(null);
  const [totalRecords, setTotalRecords] = useState(0);
  const [totalPagesBackend, setTotalPagesBackend] = useState(1);
  const [backendConectado, setBackendConectado] = useState(true);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [estadoFilter, setEstadoFilter] = useState("Todos los estados");
  const [metodoPagoFilter, setMetodoPagoFilter] = useState("Todos los métodos");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [metodosPago, setMetodosPago] = useState(["Efectivo", "Mercado Pago"]);
  const [mpSandbox, setMpSandbox] = useState(false);
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // { type: "create" | "view" | "edit" | "devolucion", ventaId? }
  const [ventaDetalle, setVentaDetalle] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [avanceTarget, setAvanceTarget] = useState(null);
  const [alertMessage, setAlertMessage] = useState(null);
  const [usuarioActual, setUsuarioActual] = useState(null);
  const [puedeCancelarVentas, setPuedeCancelarVentas] = useState(false);
  const [exportando, setExportando] = useState("");
  const [cargandoFacturaId, setCargandoFacturaId] = useState(null);
  const [cobrandoMPId, setCobrandoMPId] = useState(null);
  const [verificandoMPId, setVerificandoMPId] = useState(null);
  const [facturaActiva, setFacturaActiva] = useState(null);

  const requestSeqRef = useRef(0);
  const facturaUrlRef = useRef("");

  useEffect(() => {
    return () => {
      if (facturaUrlRef.current) {
        URL.revokeObjectURL(facturaUrlRef.current);
        facturaUrlRef.current = "";
      }
    };
  }, []);

  useEffect(() => {
    let activo = true;
    consultarSesion()
      .then((usuario) => {
        if (!activo) return;
        setUsuarioActual(usuario || null);
        const permisos = Array.isArray(usuario?.permisos) ? usuario.permisos : [];
        setPuedeCancelarVentas(
          permisos.includes("Ventas") || permisos.includes("Acceso Total")
        );
      })
      .catch(() => {
        if (activo) {
          setUsuarioActual(null);
          setPuedeCancelarVentas(false);
        }
      });
    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    let activo = true;
    obtenerAuxiliaresVenta()
      .then((aux) => {
        if (!activo || !aux) return;
        const lista = aux.metodosPago || aux.metodos_pago || [];
        if (Array.isArray(lista) && lista.length > 0) {
          const nombres = lista
            .map((m) => (typeof m === "string" ? m : m?.nombre))
            .filter(Boolean);
          if (nombres.length > 0) {
            setMetodosPago(Array.from(new Set(nombres)));
          }
        }
        if (typeof aux.mpSandbox === "boolean") {
          setMpSandbox(aux.mpSandbox);
        } else if (typeof aux.mp_sandbox === "boolean") {
          setMpSandbox(aux.mp_sandbox);
        } else {
          obtenerConfigMercadoPago()
            .then((cfg) => {
              if (activo && typeof cfg?.sandbox === "boolean") {
                setMpSandbox(cfg.sandbox);
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        obtenerConfigMercadoPago()
          .then((cfg) => {
            if (activo && typeof cfg?.sandbox === "boolean") {
              setMpSandbox(cfg.sandbox);
            }
          })
          .catch(() => {});
      });
    return () => {
      activo = false;
    };
  }, []);

  // Debounce para optimizar búsqueda en tiempo real
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 200);
    return () => clearTimeout(handler);
  }, [search]);

  const closeAlert = useCallback(() => setAlertMessage(null), []);

  const filtroFechasError =
    fechaDesde && fechaHasta && fechaDesde > fechaHasta
      ? 'La fecha "desde" no puede ser mayor que "hasta".'
      : "";

  const filtrosActivosObj = useMemo(
    () => ({
      search: debouncedSearch,
      estadoVenta: estadoFilter,
      metodoPago: metodoPagoFilter,
      fechaDesde: filtroFechasError ? "" : fechaDesde,
      fechaHasta: filtroFechasError ? "" : fechaHasta,
    }),
    [debouncedSearch, estadoFilter, metodoPagoFilter, fechaDesde, fechaHasta, filtroFechasError]
  );

  /* ---------------- Cargar datos del Backend ---------------- */
  const cargarDatos = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    try {
      const [respuestaVentas, respuestaMetricas] = await Promise.all([
        obtenerVentas({
          ...filtrosActivosObj,
          page,
          pageSize,
        }),
        obtenerMetricasVentas(filtrosActivosObj).catch(() => null),
      ]);

      if (seq !== requestSeqRef.current) return;

      if (respuestaVentas && Array.isArray(respuestaVentas.items)) {
        setVentas(respuestaVentas.items);
        setTotalRecords(respuestaVentas.total ?? respuestaVentas.items.length);
        setTotalPagesBackend(
          respuestaVentas.totalPages || Math.ceil((respuestaVentas.total || 1) / pageSize)
        );
        setBackendConectado(true);
      } else if (Array.isArray(respuestaVentas)) {
        setVentas(respuestaVentas);
        setTotalRecords(respuestaVentas.length);
        setTotalPagesBackend(Math.max(1, Math.ceil(respuestaVentas.length / pageSize)));
        setBackendConectado(true);
      }

      if (respuestaMetricas) {
        setMetricasData(respuestaMetricas);
      }
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      console.error("Error al conectar con la base de datos de ventas:", error.message);
      setBackendConectado(false);
      setVentas([]);
      setTotalRecords(0);
      setTotalPagesBackend(1);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [filtrosActivosObj, page, pageSize]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarDatos();
  }, [cargarDatos]);

  // Refrescar detalle completo cuando se abre el modal de consulta o edición
  useEffect(() => {
    if (!modal?.ventaId || !["view", "edit"].includes(modal.type)) {
      return undefined;
    }
    let activo = true;
    obtenerVentaPorId(modal.ventaId)
      .then((det) => {
        if (activo && det) setVentaDetalle(det);
      })
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, [modal?.type, modal?.ventaId]);

  // Detectar retorno desde Checkout Pro de Mercado Pago (/ventas?mp_status=...&venta_id=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const mpStatus = (params.get("mp_status") || params.get("status") || "").toLowerCase();
    const ventaIdParam = params.get("venta_id") || params.get("external_reference") || "";

    if (!mpStatus) return;

    let activo = true;
    window.history.replaceState({}, "", window.location.pathname);

    const sincronizarRetorno = async () => {
      const etiquetaVenta = ventaIdParam ? ` (Venta #${ventaIdParam})` : "";
      const ventaIdNum = Number(ventaIdParam);

      if (Number.isInteger(ventaIdNum) && ventaIdNum > 0 && (mpStatus === "approved" || mpStatus === "pending" || mpStatus === "in_process")) {
        try {
          const syncRes = await verificarEstadoMercadoPago(ventaIdNum);
          if (!activo) return;
          if (typeof syncRes?.sandbox === "boolean") {
            setMpSandbox(syncRes.sandbox);
          }
          setAlertMessage({
            type: syncRes?.actualizado ? "success" : mpStatus === "approved" ? "info" : "warning",
            title: syncRes?.actualizado
              ? "Pago confirmado en Mercado Pago"
              : "Estado verificado en Mercado Pago",
            message: syncRes?.mensaje || `Se verificó el estado de pago${etiquetaVenta}.`,
          });
          await cargarDatos();
          return;
        } catch {
          // Si falla la sincronización inmediata, mostramos el aviso de retorno estándar y recargamos
        }
      }

      if (!activo) return;
      if (mpStatus === "approved") {
        setAlertMessage({
          type: "success",
          title: "Pago aprobado en Mercado Pago",
          message: `El cobro${etiquetaVenta} fue aprobado. Usa "Verificar estado en Mercado Pago" si aún no refleja el cambio.`,
        });
      } else if (mpStatus === "pending" || mpStatus === "in_process") {
        setAlertMessage({
          type: "warning",
          title: "Pago pendiente en Mercado Pago",
          message: `El pago${etiquetaVenta} quedó pendiente de acreditación.`,
        });
      } else if (mpStatus === "failure" || mpStatus === "rejected") {
        setAlertMessage({
          type: "error",
          title: "Pago no completado",
          message: `El intento de pago${etiquetaVenta} fue rechazado o cancelado en Mercado Pago.`,
        });
      }
      await cargarDatos();
    };

    sincronizarRetorno();
    return () => {
      activo = false;
    };
  }, [cargarDatos]);

  /* ---------------- KPIs ---------------- */
  const metricas = useMemo(() => {
    if (metricasData) {
      return {
        ventasTotales: metricasData.ventasTotales ?? metricasData.ventas_totales ?? 0,
        ventasDelMes: metricasData.ventasDelMes ?? metricasData.ventas_del_mes ?? 0,
        montoTotal: metricasData.montoTotal ?? metricasData.monto_total ?? 0,
        ventasPendientes: metricasData.ventasPendientes ?? metricasData.ventas_pendientes ?? 0,
      };
    }

    // Respaldo local alineado con backend (America/Bogota, sin Canceladas y solo cobrado)
    const hoyIso = obtenerHoyBogotaISO();
    const anioMesHoy = hoyIso.slice(0, 7);
    const activas = ventas.filter((v) => normalizarNombre(v.estadoVenta) !== "cancelada");
    const ventasDelMes = activas.filter((v) => String(v.fecha || "").slice(0, 7) === anioMesHoy).length;
    const montoTotal = ventas
      .filter((v) => {
        const est = normalizarNombre(v.estadoVenta);
        return est === "procesando" || est === "completada";
      })
      .reduce((s, v) => s + (Number(v.total) || 0), 0);
    const ventasPendientes = ventas.filter((v) => normalizarNombre(v.estadoVenta) === "pendiente").length;

    return {
      ventasTotales: activas.length,
      ventasDelMes,
      montoTotal,
      ventasPendientes,
    };
  }, [metricasData, ventas]);

  /* ---------------- Paginación ---------------- */
  const totalPages = Math.max(1, totalPagesBackend);
  const safePage = Math.min(Math.max(1, page), totalPages);

  const showingFrom = totalRecords === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const showingTo = Math.min(safePage * pageSize, totalRecords);

  const handleSearchChange = useCallback((value) => {
    setSearch(value);
    setPage(1);
  }, []);

  const handleEstadoChange = useCallback((value) => {
    setEstadoFilter(value);
    setPage(1);
  }, []);

  const handleMetodoPagoChange = useCallback((value) => {
    setMetodoPagoFilter(value);
    setPage(1);
  }, []);

  const handleFechaDesdeChange = useCallback((value) => {
    setFechaDesde(value);
    setPage(1);
  }, []);

  const handleFechaHastaChange = useCallback((value) => {
    setFechaHasta(value);
    setPage(1);
  }, []);

  const limpiarFiltros = useCallback(() => {
    setEstadoFilter("Todos los estados");
    setMetodoPagoFilter("Todos los métodos");
    setFechaDesde("");
    setFechaHasta("");
    setPage(1);
  }, []);

  /* ---------------- Venta activa (para modales) ---------------- */
  const activeVenta = useMemo(() => {
    if (!modal?.ventaId) return null;
    if (ventaDetalle && ventaDetalle.id === modal.ventaId) {
      return ventaDetalle;
    }
    return ventas.find((v) => v.id === modal.ventaId) || null;
  }, [ventas, modal, ventaDetalle]);

  /* ---------------- Acciones Asíncronas (Backend) ---------------- */
  const abrirCheckoutMercadoPago = useCallback(async (ventaId, codigoVenta = "") => {
    if (!tieneClavePublicaMP()) {
      console.info(
        "Aviso: VITE_MP_PUBLIC_KEY no está definida en el frontend; continuando con Checkout Pro vía backend."
      );
    }

    const preferencia = await crearPreferenciaMercadoPago({ ventaId });
    if (typeof preferencia.sandbox === "boolean") {
      setMpSandbox(preferencia.sandbox);
    }
    const urlDestino = preferencia.checkoutUrl;

    const nuevaVentana = window.open(urlDestino, "_blank", "noopener,noreferrer");
    if (!nuevaVentana) {
      window.location.assign(urlDestino);
    }

    setAlertMessage({
      type: "info",
      title: preferencia.sandbox
        ? "Mercado Pago (Modo Prueba)"
        : "Checkout de Mercado Pago",
      message: `Se generó el enlace de cobro para la venta "${preferencia.codigoVenta || codigoVenta || ventaId}". Completa el pago en la ventana de Mercado Pago.`,
    });

    await cargarDatos();
    if (modal?.ventaId === ventaId) {
      obtenerVentaPorId(ventaId)
        .then((det) => det && setVentaDetalle(det))
        .catch(() => {});
    }

    return preferencia;
  }, [cargarDatos, modal]);

  const handleCreateAndPayMP = useCallback(async (nueva) => {
    const ventaRegistrada = await crearVenta(nueva);
    setModal(null);
    await cargarDatos();

    try {
      await abrirCheckoutMercadoPago(ventaRegistrada.id, ventaRegistrada.codigo);
    } catch (mpError) {
      setAlertMessage({
        type: "warning",
        title: "Venta registrada, pero falló Mercado Pago",
        message: `La venta "${ventaRegistrada.codigo || ventaRegistrada.id}" se guardó como Pendiente. Error de Mercado Pago: ${mpError.message}`,
      });
    }
  }, [cargarDatos, abrirCheckoutMercadoPago]);

  const handlePayWithMP = useCallback(async (venta) => {
    if (!venta?.id || cobrandoMPId) return;
    setCobrandoMPId(venta.id);
    try {
      await abrirCheckoutMercadoPago(venta.id, venta.codigo);
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error en Mercado Pago",
        message: error.message || "No se pudo generar el enlace de cobro en Mercado Pago.",
      });
      throw error;
    } finally {
      setCobrandoMPId(null);
    }
  }, [abrirCheckoutMercadoPago, cobrandoMPId]);

  const handleVerificarPagoMP = useCallback(async (venta) => {
    if (!venta?.id || verificandoMPId) return null;
    setVerificandoMPId(venta.id);
    try {
      const resp = await verificarEstadoMercadoPago(venta.id);
      if (typeof resp?.sandbox === "boolean") {
        setMpSandbox(resp.sandbox);
      }
      await cargarDatos();
      if (modal?.ventaId === venta.id) {
        const det = await obtenerVentaPorId(venta.id).catch(() => null);
        if (det) setVentaDetalle(det);
      }
      setAlertMessage({
        type: resp?.actualizado ? "success" : "info",
        title: resp?.actualizado
          ? "Pago aprobado y sincronizado"
          : "Estado en Mercado Pago",
        message: resp?.mensaje || "Se consultó el estado del pago en Mercado Pago.",
      });
      return resp;
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "No se pudo verificar en Mercado Pago",
        message: error.message || "Error al consultar el estado del pago en Mercado Pago.",
      });
      return null;
    } finally {
      setVerificandoMPId(null);
    }
  }, [cargarDatos, modal, verificandoMPId]);

  const handleCreate = useCallback(async (nueva) => {
    try {
      const ventaRegistrada = await crearVenta(nueva);
      setModal(null);
      await cargarDatos();
      setAlertMessage({
        type: "success",
        title: "¡Éxito!",
        message: `La venta "${ventaRegistrada.codigo || "Nueva"}" fue registrada correctamente en la base de datos.`,
      });
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error al registrar",
        message: error.message || "No se pudo registrar la venta en la base de datos.",
      });
    }
  }, [cargarDatos]);

  const handleSave = useCallback(async (updated) => {
    try {
      await actualizarVenta(updated.id, updated);
      setModal(null);
      setVentaDetalle(null);
      await cargarDatos();
      setAlertMessage({
        type: "success",
        title: "Venta actualizada",
        message: `Los cambios de la venta "${updated.codigo}" se guardaron correctamente y el stock fue sincronizado.`,
      });
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error al actualizar",
        message: error.message || "No se pudieron actualizar los datos de la venta.",
      });
    }
  }, [cargarDatos]);

  const handleChangeStatus = useCallback(async (updated) => {
    try {
      await cambiarEstadoVenta(updated.id, updated.estadoVenta, {
        idEstadoComp: updated.idEstadoComp,
        motivo: updated.motivo,
      });
      setModal(null);
      setAvanceTarget(null);
      setVentaDetalle(null);
      await cargarDatos();
      setAlertMessage({
        type: normalizarNombre(updated.estadoVenta) === "completada" ? "success" : "info",
        title: "Estado actualizado",
        message: `La venta "${updated.codigo}" pasó al estado "${updated.estadoVenta}".`,
      });
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error al cambiar estado",
        message: error.message || "No se pudo cambiar el estado de la venta.",
      });
    }
  }, [cargarDatos]);

  const confirmCancel = useCallback(
    async (motivoCancelacion) => {
      if (!cancelTarget) return;
      const codigo = cancelTarget.codigo;
      try {
        if (!puedeCancelarVentas) {
          throw new Error(
            "No tienes permiso para cancelar ventas (requiere permiso 'Ventas' o 'Acceso Total')."
          );
        }

        await cancelarVenta(cancelTarget.id, motivoCancelacion);
        setCancelTarget(null);
        setVentaDetalle(null);
        await cargarDatos();
        setAlertMessage({
          type: "warning",
          title: "Venta cancelada",
          message: `La venta "${codigo}" fue cancelada con motivo auditado y sus existencias se reintegraron al inventario.`,
        });
      } catch (error) {
        setAlertMessage({
          type: "error",
          title: "No se pudo cancelar",
          message: error.message || "No se pudo cancelar la venta en la base de datos.",
        });
        throw error;
      }
    },
    [cancelTarget, cargarDatos, puedeCancelarVentas]
  );

  const handleExportarExcel = useCallback(async () => {
    if (exportando || totalRecords === 0) return;
    setExportando("excel");
    try {
      const todas = await obtenerTodasLasVentasFiltradas(filtrosActivosObj);
      if (todas.length === 0) {
        setAlertMessage({
          type: "warning",
          title: "Sin datos para exportar",
          message: "No hay ventas que coincidan con los filtros actuales.",
        });
        return;
      }
      const { cantidad } = exportarVentasExcel(todas);
      setAlertMessage({
        type: "success",
        title: "Reporte Excel generado",
        message: `Se exportaron ${cantidad} venta(s) en formato Excel (.xlsx).`,
      });
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error al exportar Excel",
        message: error.message || "No se pudo generar el archivo Excel.",
      });
    } finally {
      setExportando("");
    }
  }, [exportando, totalRecords, filtrosActivosObj]);

  const handleExportarPDF = useCallback(async () => {
    if (exportando || totalRecords === 0) return;
    setExportando("pdf");
    try {
      const todas = await obtenerTodasLasVentasFiltradas(filtrosActivosObj);
      if (todas.length === 0) {
        setAlertMessage({
          type: "warning",
          title: "Sin datos para exportar",
          message: "No hay ventas que coincidan con los filtros actuales.",
        });
        return;
      }
      const { cantidad } = exportarVentasPDF(todas, filtrosActivosObj);
      setAlertMessage({
        type: "success",
        title: "Reporte PDF generado",
        message: `Se exportaron ${cantidad} venta(s) en el reporte PDF.`,
      });
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error al exportar PDF",
        message: error.message || "No se pudo generar el archivo PDF.",
      });
    } finally {
      setExportando("");
    }
  }, [exportando, totalRecords, filtrosActivosObj]);

  const cerrarFactura = useCallback(() => {
    if (facturaUrlRef.current) {
      URL.revokeObjectURL(facturaUrlRef.current);
      facturaUrlRef.current = "";
    }
    setFacturaActiva(null);
  }, []);

  const handleAbrirFactura = useCallback(async (venta) => {
    if (!venta?.id || cargandoFacturaId) return;
    setCargandoFacturaId(venta.id);
    try {
      const detalle = await obtenerVentaPorId(venta.id).catch(() => venta);
      const pdfData = construirFacturaVentaPDF(detalle || venta);

      if (facturaUrlRef.current) {
        URL.revokeObjectURL(facturaUrlRef.current);
      }
      facturaUrlRef.current = pdfData.blobUrl;

      setFacturaActiva({
        venta: detalle || venta,
        ...pdfData,
      });
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error al generar comprobante",
        message: error.message || "No fue posible construir el comprobante PDF de la venta.",
      });
    } finally {
      setCargandoFacturaId(null);
    }
  }, [cargandoFacturaId]);

  return {
    ventas,
    loading,
    backendConectado,
    usuarioActual,
    esEditorVentas: esRolEditorVentas(usuarioActual),
    puedeCancelarVentas,
    mpSandbox,
    exportando,
    cargandoFacturaId,
    cobrandoMPId,
    verificandoMPId,
    facturaActiva,
    metricas,
    search,
    estadoFilter,
    metodoPagoFilter,
    fechaDesde,
    fechaHasta,
    filtroFechasError,
    metodosPago,
    safePage,
    totalPages,
    pageItems: ventas,
    showingFrom,
    showingTo,
    totalRecords,
    modal,
    activeVenta,
    cancelTarget,
    deleteTarget: cancelTarget,
    avanceTarget,
    alertMessage,
    setAlertMessage,
    closeAlert,
    setSearch: handleSearchChange,
    setEstadoFilter: handleEstadoChange,
    setMetodoPagoFilter: handleMetodoPagoChange,
    setFechaDesde: handleFechaDesdeChange,
    setFechaHasta: handleFechaHastaChange,
    limpiarFiltros,
    setPage,
    setModal,
    setCancelTarget,
    setDeleteTarget: setCancelTarget,
    setAvanceTarget,
    handleCreate,
    handleCreateAndPayMP,
    handlePayWithMP,
    handleVerificarPagoMP,
    handleSave,
    handleChangeStatus,
    confirmCancel,
    confirmDelete: confirmCancel,
    handleExportarExcel,
    handleExportarPDF,
    handleAbrirFactura,
    cerrarFactura,
    cargarDatos,
  };
}
