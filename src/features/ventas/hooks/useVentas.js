import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { PAGE_SIZE } from "../../../data/dataVentas";
import {
  obtenerVentas,
  obtenerMetricasVentas,
  crearVenta,
  actualizarVenta,
  cambiarEstadoVenta,
  eliminarVenta,
} from "../services/ventasService";
import {
  crearPreferenciaMercadoPago,
  tieneClavePublicaMP,
} from "../services/mercadoPagoService";
import { consultarSesion } from "../../usuarios/services/authService";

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
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // { type: "create" | "view" | "edit" | "status", ventaId? }
  const [cancelTarget, setCancelTarget] = useState(null);
  const [alertMessage, setAlertMessage] = useState(null);
  const [puedeCancelarVentas, setPuedeCancelarVentas] = useState(false);

  const requestSeqRef = useRef(0);

  useEffect(() => {
    let activo = true;
    consultarSesion()
      .then((usuario) => {
        if (!activo) return;
        const permisos = Array.isArray(usuario?.permisos) ? usuario.permisos : [];
        setPuedeCancelarVentas(
          permisos.includes("Ventas") || permisos.includes("Acceso Total")
        );
      })
      .catch(() => {
        if (activo) setPuedeCancelarVentas(false);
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

  // Cierre de alerta toast estable
  const closeAlert = useCallback(() => setAlertMessage(null), []);

  /* ---------------- Cargar datos del Backend ---------------- */
  const cargarDatos = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    setLoading(true);
    try {
      // Cargar lista de ventas y métricas en paralelo (Promise.all)
      const [respuestaVentas, respuestaMetricas] = await Promise.all([
        obtenerVentas({
          search: debouncedSearch,
          estadoVenta: estadoFilter,
          page,
          pageSize,
        }),
        obtenerMetricasVentas().catch(() => null),
      ]);

      if (seq !== requestSeqRef.current) return;

      if (respuestaVentas && Array.isArray(respuestaVentas.items)) {
        setVentas(respuestaVentas.items);
        setTotalRecords(respuestaVentas.total ?? respuestaVentas.items.length);
        setTotalPagesBackend(respuestaVentas.totalPages || Math.ceil((respuestaVentas.total || 1) / pageSize));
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
  }, [debouncedSearch, estadoFilter, page, pageSize]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargarDatos();
  }, [cargarDatos]);

  // Detectar retorno desde Checkout Pro de Mercado Pago (/ventas?mp_status=...&venta_id=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const mpStatus = (params.get("mp_status") || params.get("status") || "").toLowerCase();
    const ventaIdParam = params.get("venta_id") || params.get("external_reference") || "";

    if (!mpStatus) return;

    let activo = true;
    const etiquetaVenta = ventaIdParam ? ` (Venta #${ventaIdParam})` : "";
    let alertaRetorno = null;
    if (mpStatus === "approved") {
      alertaRetorno = {
        type: "success",
        title: "Pago aprobado en Mercado Pago",
        message: `El cobro de prueba${etiquetaVenta} fue aprobado. El estado se sincroniza en PostgreSQL al recibir la confirmación del webhook.`,
      };
    } else if (mpStatus === "pending" || mpStatus === "in_process") {
      alertaRetorno = {
        type: "warning",
        title: "Pago pendiente en Mercado Pago",
        message: `El pago${etiquetaVenta} quedó pendiente de acreditación.`,
      };
    } else if (mpStatus === "failure" || mpStatus === "rejected") {
      alertaRetorno = {
        type: "error",
        title: "Pago no completado",
        message: `El intento de pago${etiquetaVenta} fue rechazado o cancelado en Mercado Pago.`,
      };
    }

    window.history.replaceState({}, "", window.location.pathname);

    Promise.resolve().then(() => {
      if (!activo) return;
      if (alertaRetorno) setAlertMessage(alertaRetorno);
      cargarDatos();
    });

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

    // Cálculo local si no hay KPIs del backend
    const hoy = new Date();
    const ventasDelMes = ventas.filter((v) => {
      const f = new Date(`${v.fecha}T00:00:00`);
      return f.getMonth() === hoy.getMonth() && f.getFullYear() === hoy.getFullYear();
    }).length;

    const montoTotal = ventas
      .filter((v) => v.estadoVenta !== "Cancelada")
      .reduce((s, v) => s + (Number(v.total) || 0), 0);

    const ventasPendientes = ventas.filter((v) => v.estadoVenta === "Pendiente").length;

    return {
      ventasTotales: totalRecords || ventas.length,
      ventasDelMes,
      montoTotal,
      ventasPendientes,
    };
  }, [metricasData, ventas, totalRecords]);

  /* ---------------- Paginación ---------------- */
  const totalPages = Math.max(1, totalPagesBackend);
  const safePage = Math.min(Math.max(1, page), totalPages);

  const showingFrom = totalRecords === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const showingTo = Math.min(safePage * pageSize, totalRecords);

  // Handlers para búsqueda y filtro
  const handleSearchChange = useCallback((value) => {
    setSearch(value);
    setPage(1);
  }, []);

  const handleEstadoChange = useCallback((value) => {
    setEstadoFilter(value);
    setPage(1);
  }, []);

  /* ---------------- Venta activa (para modales) ---------------- */
  const activeVenta = useMemo(() => {
    if (!modal?.ventaId) return null;
    return ventas.find((v) => v.id === modal.ventaId) || null;
  }, [ventas, modal]);

  /* ---------------- Acciones Asíncronas (Backend) ---------------- */
  const abrirCheckoutMercadoPago = useCallback(async (ventaId, codigoVenta = "") => {
    if (!tieneClavePublicaMP()) {
      console.info(
        "Aviso: VITE_MP_PUBLIC_KEY no está definida en el .env raíz del frontend; continuando con Checkout Pro vía backend."
      );
    }

    const preferencia = await crearPreferenciaMercadoPago({ ventaId });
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

    return preferencia;
  }, []);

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
    if (!venta?.id) return;
    await abrirCheckoutMercadoPago(venta.id, venta.codigo);
  }, [abrirCheckoutMercadoPago]);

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
      await cargarDatos();
      setAlertMessage({
        type: "info",
        title: "Información",
        message: `Los cambios de la venta "${updated.codigo}" se actualizaron en la base de datos.`,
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
      await cambiarEstadoVenta(updated.id, updated.estadoVenta, updated.idEstadoComp);
      setModal(null);
      await cargarDatos();
      setAlertMessage({
        type: "warning",
        title: "Estado Actualizado",
        message: `El estado de la venta "${updated.codigo}" cambió a "${updated.estadoVenta}" en la base de datos.`,
      });
    } catch (error) {
      setAlertMessage({
        type: "error",
        title: "Error al cambiar estado",
        message: error.message || "No se pudo cambiar el estado de la venta.",
      });
    }
  }, [cargarDatos]);

  const confirmCancel = useCallback(async () => {
    if (!cancelTarget) return;
    const codigo = cancelTarget.codigo;
    try {
      if (!puedeCancelarVentas) {
        throw new Error(
          "No tienes permiso para cancelar ventas (requiere permiso 'Ventas' o 'Acceso Total')."
        );
      }

      await eliminarVenta(cancelTarget.id);
      setCancelTarget(null);
      await cargarDatos();
      setAlertMessage({
        type: "warning",
        title: "Venta Cancelada",
        message: `La venta "${codigo}" fue cancelada exitosamente y sus existencias fueron reintegradas al inventario.`,
      });
    } catch (error) {
      setCancelTarget(null);
      setAlertMessage({
        type: "error",
        title: "No se pudo cancelar",
        message: error.message || "No se pudo cancelar la venta en la base de datos.",
      });
    }
  }, [cancelTarget, cargarDatos, puedeCancelarVentas]);

  return {
    ventas,
    loading,
    backendConectado,
    puedeCancelarVentas,
    metricas,
    search,
    estadoFilter,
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
    alertMessage,
    setAlertMessage,
    closeAlert,
    setSearch: handleSearchChange,
    setEstadoFilter: handleEstadoChange,
    setPage,
    setModal,
    setCancelTarget,
    setDeleteTarget: setCancelTarget,
    handleCreate,
    handleCreateAndPayMP,
    handlePayWithMP,
    handleSave,
    handleChangeStatus,
    confirmCancel,
    confirmDelete: confirmCancel,
    cargarDatos,
  };
}
