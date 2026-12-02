import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  IdCard,
  Lock,
  Mail,
  MapPin,
  Minus,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  User,
  X,
} from "lucide-react";

import AppAlert from "../../../components/ui/AppAlert";
import useCarrito from "../../../hooks/useCarrito";
import { obtenerToken } from "../../usuarios/services/authService";
import { confirmarCompraCarrito } from "../services/carritoService";
import {
  crearPreferenciaMercadoPago,
  tieneClavePublicaMP,
} from "../services/mercadoPagoService";
import {
  esUrlImagenValida,
  guardarCarritoLocal,
  guardarRetornoAuth,
  resolverFotoItemCarrito,
} from "../utils/carritoStorage";
import {
  esMetodoEfectivo,
  esMetodoMercadoPago,
  normalizarNombre,
  obtenerEstadoPagoDerivado,
} from "../utils/ventasRules";
import ImagenProductoCarrito from "./ImagenProductoCarrito";
import "./Carrito.css";

const STEPS = [
  { id: 1, label: "Productos" },
  { id: 2, label: "Envío y pago" },
  { id: 3, label: "Confirmar" },
];

const formatCOP = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString("es-CO")}`;
const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-CO")}`;

const calcularItemsPorPaginaCheckout = () => {
  if (typeof window === "undefined") return 3;
  const h = window.innerHeight;
  const w = window.innerWidth;
  if (w <= 900) return 4;
  if (h <= 740) return 2;
  if (h <= 880) return 3;
  return 4;
};

const calcularCatalogoPorPagina = () => {
  if (typeof window === "undefined") return 4;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w <= 640) return 2;
  if (h <= 720) return 2;
  return 4;
};

/**
 * Tarjeta visual de producto para el modal rápido de catálogo en el Paso 1.
 */
function TarjetaCatalogoCheckout({ producto, cantidadPorVariante, onAgregar }) {
  const primeraDisponible = useMemo(
    () => producto.variantes.find((v) => Number(v.stock || 0) > 0) || producto.variantes[0] || null,
    [producto.variantes]
  );

  const [colorSel, setColorSel] = useState(() => primeraDisponible?.color || "");
  const [tallaSel, setTallaSel] = useState(() => primeraDisponible?.talla || "");
  const [recienAgregado, setRecienAgregado] = useState(false);

  const colores = useMemo(
    () => Array.from(new Set(producto.variantes.map((v) => v.color))),
    [producto.variantes]
  );

  const tallasParaColor = useMemo(() => {
    const filtradas = producto.variantes.filter((v) => !colorSel || v.color === colorSel);
    return Array.from(new Set(filtradas.map((v) => v.talla)));
  }, [producto.variantes, colorSel]);

  const varianteSel = useMemo(
    () =>
      producto.variantes.find((v) => v.color === colorSel && v.talla === tallaSel) ||
      producto.variantes.find((v) => v.color === colorSel) ||
      producto.variantes[0] ||
      null,
    [producto.variantes, colorSel, tallaSel]
  );

  const fotoMostrar = useMemo(() => {
    if (esUrlImagenValida(varianteSel?.fotoProducto)) return varianteSel.fotoProducto;
    const otraFoto = producto.variantes.find((v) => esUrlImagenValida(v.fotoProducto))?.fotoProducto;
    return otraFoto || "";
  }, [producto.variantes, varianteSel]);

  const yaEnOrdenVariante = varianteSel
    ? cantidadPorVariante.get(varianteSel.idProductoVari) || 0
    : 0;
  const totalEnOrdenProducto = useMemo(
    () =>
      producto.variantes.reduce(
        (acc, v) => acc + (cantidadPorVariante.get(v.idProductoVari) || 0),
        0
      ),
    [producto.variantes, cantidadPorVariante]
  );

  const stockVariante = Number(varianteSel?.stock || 0);
  const stockRestante = Math.max(0, stockVariante - yaEnOrdenVariante);

  const cambiarColor = (nuevoColor) => {
    setColorSel(nuevoColor);
    const primeraTalla =
      producto.variantes.find((v) => v.color === nuevoColor && Number(v.stock || 0) > 0)?.talla ||
      producto.variantes.find((v) => v.color === nuevoColor)?.talla ||
      "";
    if (primeraTalla) setTallaSel(primeraTalla);
  };

  const handleAgregar = async () => {
    if (!varianteSel || stockRestante < 1) return;
    const ok = await onAgregar(varianteSel, fotoMostrar);
    if (ok) {
      setRecienAgregado(true);
      window.setTimeout(() => setRecienAgregado(false), 900);
    }
  };

  return (
    <article className="catalog-picker-card">
      <div className="catalog-picker-card__media">
        <ImagenProductoCarrito
          key={fotoMostrar || `prod-${producto.id}`}
          src={fotoMostrar}
          alt={producto.name}
          iconSize={24}
        />
        {totalEnOrdenProducto > 0 && (
          <span className="catalog-picker-card__badge">
            En bolsa: {totalEnOrdenProducto}
          </span>
        )}
      </div>

      <div className="catalog-picker-card__body">
        <div className="catalog-picker-card__top">
          <span className="catalog-picker-card__name" title={producto.name}>
            {producto.name}
          </span>
          <span className="catalog-picker-card__price">
            {money(varianteSel?.precio ?? producto.price)}
          </span>
        </div>

        <div className="catalog-picker-card__controls">
          <label className="catalog-picker-card__select">
            <span>Color</span>
            <select
              value={varianteSel?.color || colorSel}
              onChange={(e) => cambiarColor(e.target.value)}
            >
              {colores.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="catalog-picker-card__select">
            <span>Talla</span>
            <select
              value={varianteSel?.talla || tallaSel}
              onChange={(e) => setTallaSel(e.target.value)}
            >
              {tallasParaColor.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="catalog-picker-card__footer">
          <span className="catalog-picker-card__stock">
            {stockVariante <= 0 ? "Agotado" : `Disp.: ${stockRestante} und.`}
          </span>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={handleAgregar}
            disabled={!varianteSel || stockRestante < 1}
          >
            {recienAgregado ? (
              <>
                <Check size={13} />
                Agregado
              </>
            ) : stockVariante <= 0 ? (
              "Agotado"
            ) : stockRestante < 1 ? (
              "Máx."
            ) : (
              <>
                <Plus size={13} />
                Agregar
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Vista dedicada de Checkout (/checkout y /carrito).
 * Contención limpia sin scroll en escritorio, paginación adaptativa y 3 pasos claros:
 *   1. Resumen y ajuste rápido de productos (+ modal opcional para añadir del catálogo).
 *   2. Datos del cliente/envío precargados automáticamente + método de pago.
 *   3. Confirmación final e integración directa con Mercado Pago / Efectivo.
 */
export default function Carrito() {
  const navigate = useNavigate();
  const location = useLocation();

  const {
    items: cart,
    cargando,
    sesionActiva,
    usuarioActual,
    catalogByProduct,
    paymentMethods,
    totalItems,
    subtotal,
    total,
    recargarCarrito,
    agregarProducto,
    actualizarCantidad,
    cambiarVariante,
    eliminarItem,
    abrirDrawer,
  } = useCarrito();

  const [step, setStep] = useState(1);
  const [paymentMethodId, setPaymentMethodId] = useState(null);
  const [itemsPage, setItemsPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(calcularItemsPorPaginaCheckout);
  const [confirmPage, setConfirmPage] = useState(1);

  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogPerPage, setCatalogPerPage] = useState(calcularCatalogoPorPagina);

  const [procesando, setProcesando] = useState(false);
  const [procesandoMP, setProcesandoMP] = useState(false);
  const [errorCheckout, setErrorCheckout] = useState("");
  const [alertMessage, setAlertMessage] = useState(null);
  const [ordenPendienteMP, setOrdenPendienteMP] = useState(null);
  const [ordenConfirmada, setOrdenConfirmada] = useState(null);
  const [inicializado, setInicializado] = useState(false);

  const resumenSyncPrevioRef = useRef(location.state?.resumenSync || null);
  const mpRetornoRef = useRef(
    (() => {
      const params = new URLSearchParams(location.search);
      const mpStatus = params.get("mp_status") || params.get("status");
      if (!mpStatus) return null;
      return {
        mpStatus: mpStatus.toLowerCase(),
        ventaId: params.get("venta_id") || params.get("external_reference") || "",
      };
    })()
  );

  const closeAlert = useCallback(() => setAlertMessage(null), []);

  // Ajustar ítems por página según alto de pantalla para mantener vista libre de scroll
  useEffect(() => {
    const alRedimensionar = () => {
      setItemsPerPage(calcularItemsPorPaginaCheckout());
      setCatalogPerPage(calcularCatalogoPorPagina());
    };
    window.addEventListener("resize", alRedimensionar);
    return () => window.removeEventListener("resize", alRedimensionar);
  }, []);

  // Cerrar modal de catálogo extra con tecla Escape
  useEffect(() => {
    if (!showCatalogModal) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setShowCatalogModal(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showCatalogModal]);

  // Sincronización inicial al entrar al Checkout
  useEffect(() => {
    let activo = true;

    const inicializarCheckout = async () => {
      try {
        const res = await recargarCarrito({ forzarCatalogo: true });
        if (!activo) return;

        const resumenPrevio = resumenSyncPrevioRef.current;
        resumenSyncPrevioRef.current = null;

        const ajustados = [
          ...(resumenPrevio?.ajustadosPorStock || []),
          ...(res?.resultadoSync?.ajustadosPorStock || []),
        ];
        const agotados = [
          ...(resumenPrevio?.agotados || []),
          ...(res?.resultadoSync?.agotados || []),
        ];

        const avisosStock = [];
        if (ajustados.length > 0) {
          avisosStock.push(
            `Se ajustó al stock máximo disponible: ${[...new Set(ajustados)].join(", ")}.`
          );
        }
        if (agotados.length > 0) {
          avisosStock.push(
            `Sin existencias disponibles al sincronizar: ${[...new Set(agotados)].join(", ")}.`
          );
        }
        if (avisosStock.length > 0) {
          setAlertMessage({
            type: "warning",
            title: "Carrito sincronizado con ajustes de stock",
            message: avisosStock.join(" "),
          });
        }

        // Retorno limpio desde Mercado Pago
        if (mpRetornoRef.current) {
          const { mpStatus, ventaId } = mpRetornoRef.current;
          mpRetornoRef.current = null;
          navigate(location.pathname, { replace: true, state: null });

          const codigoRef = ventaId ? String(ventaId).padStart(3, "0") : "";
          const refOrden = codigoRef ? ` #${codigoRef}` : "";

          if (mpStatus === "approved") {
            setOrdenPendienteMP(null);
            setOrdenConfirmada({
              codigo: codigoRef || ventaId || "—",
              metodoPago: "Mercado Pago",
              aprobadaMP: true,
              mensaje: `Mercado Pago aprobó tu pago para la orden${refOrden}. El estado de tu pedido se actualiza automáticamente.`,
            });
            setAlertMessage({
              type: "success",
              title: "Pago aprobado en Mercado Pago",
              message: `Mercado Pago aprobó tu pago para la orden${refOrden}.`,
            });
          } else if (mpStatus === "pending" || mpStatus === "in_process") {
            if (ventaId) setOrdenPendienteMP({ idVenta: Number(ventaId), codigo: codigoRef });
            setAlertMessage({
              type: "info",
              title: "Pago pendiente en Mercado Pago",
              message: `Tu pago para la orden${refOrden} quedó pendiente de confirmación en Mercado Pago.`,
            });
          } else {
            if (ventaId) setOrdenPendienteMP({ idVenta: Number(ventaId), codigo: codigoRef });
            setAlertMessage({
              type: "warning",
              title: "Pago no completado",
              message: `No se completó el pago en Mercado Pago para la orden${refOrden}. Tu pedido quedó guardado como Pendiente y puedes reintentarlo ahora.`,
            });
          }
        } else if (location.search.includes("checkout=1") || location.state?.abrirCheckout) {
          navigate(location.pathname, { replace: true, state: null });
        }
      } catch (error) {
        if (!activo) return;
        setAlertMessage({
          type: "error",
          title: "Error de conexión",
          message: error.message || "No se pudo cargar la información del checkout.",
        });
      } finally {
        if (activo) setInicializado(true);
      }
    };

    inicializarCheckout();
    return () => {
      activo = false;
    };
  }, [recargarCarrito, navigate, location.pathname, location.search, location.state?.abrirCheckout]);

  const selectedPaymentMethod = useMemo(() => {
    if (!Array.isArray(paymentMethods) || paymentMethods.length === 0) return null;
    if (paymentMethodId) {
      const match = paymentMethods.find((m) => m.id === paymentMethodId);
      if (match) return match;
    }
    return (
      paymentMethods.find((m) => esMetodoMercadoPago(m.nombre)) ||
      paymentMethods[0]
    );
  }, [paymentMethods, paymentMethodId]);

  const esMercadoPagoSel = esMetodoMercadoPago(selectedPaymentMethod?.nombre);
  const estadoPagoDerivado = obtenerEstadoPagoDerivado("Pendiente");

  // Paginación sin scroll para Paso 1 (productos)
  const totalItemsPages = Math.max(1, Math.ceil(cart.length / itemsPerPage));
  const safeItemsPage = Math.min(itemsPage, totalItemsPages);
  const cartVisible = useMemo(() => {
    const start = (safeItemsPage - 1) * itemsPerPage;
    return cart.slice(start, start + itemsPerPage);
  }, [cart, safeItemsPage, itemsPerPage]);

  // Paginación sin scroll para Paso 3 (confirmación)
  const confirmPerPage = Math.max(3, itemsPerPage);
  const totalConfirmPages = Math.max(1, Math.ceil(cart.length / confirmPerPage));
  const safeConfirmPage = Math.min(confirmPage, totalConfirmPages);
  const confirmVisible = useMemo(() => {
    const start = (safeConfirmPage - 1) * confirmPerPage;
    return cart.slice(start, start + confirmPerPage);
  }, [cart, safeConfirmPage, confirmPerPage]);

  // Paginación sin scroll para el modal de catálogo extra
  const cantidadEnCarritoPorVariante = useMemo(() => {
    const mapa = new Map();
    for (const it of cart) {
      const prev = mapa.get(it.idProductoVari) || 0;
      mapa.set(it.idProductoVari, prev + Number(it.cantidad || 0));
    }
    return mapa;
  }, [cart]);

  const productosCatalogoFiltrados = useMemo(() => {
    const q = normalizarNombre(catalogSearch);
    if (!q) return catalogByProduct;
    return catalogByProduct.filter((prod) => {
      const colores = prod.variantes.map((v) => v.color).join(" ");
      const tallas = prod.variantes.map((v) => v.talla).join(" ");
      return normalizarNombre(`${prod.name} ${colores} ${tallas}`).includes(q);
    });
  }, [catalogByProduct, catalogSearch]);

  const totalCatalogPages = Math.max(
    1,
    Math.ceil(productosCatalogoFiltrados.length / catalogPerPage)
  );
  const safeCatalogPage = Math.min(catalogPage, totalCatalogPages);
  const catalogoVisible = useMemo(() => {
    const start = (safeCatalogPage - 1) * catalogPerPage;
    return productosCatalogoFiltrados.slice(start, start + catalogPerPage);
  }, [productosCatalogoFiltrados, safeCatalogPage, catalogPerPage]);

  /* ---------------------------- Acciones ---------------------------- */
  const handleQty = async (item, delta) => {
    setErrorCheckout("");
    const res = await actualizarCantidad(item, delta);
    if (res && !res.ok && res.message) {
      setAlertMessage({
        type: res.type || "warning",
        title: res.title || "Stock máximo alcanzado",
        message: res.message,
      });
    }
  };

  const handleVariant = async (item, field, value) => {
    setErrorCheckout("");
    const res = await cambiarVariante(item, field, value);
    if (res && !res.ok && res.message) {
      setAlertMessage({
        type: res.type || "warning",
        title: res.title || "Variante no disponible",
        message: res.message,
      });
    } else if (res?.warning) {
      setAlertMessage(res.warning);
    }
  };

  const handleRemove = async (item) => {
    setErrorCheckout("");
    const res = await eliminarItem(item);
    if (res && !res.ok && res.message) {
      setAlertMessage({
        type: "error",
        title: res.title || "Error al eliminar",
        message: res.message,
      });
    }
  };

  const handleAgregarDesdeCatalogo = async (variante, fotoResuelta) => {
    if (!variante) return false;
    setErrorCheckout("");
    const res = await agregarProducto({
      idProductoVari: variante.idProductoVari,
      idProducto: variante.idProducto,
      nombre: variante.nombre,
      color: variante.color,
      talla: variante.talla,
      precio: Number(variante.precio || 0),
      cantidad: 1,
      stock: Number(variante.stock || 0),
      fotoProducto: esUrlImagenValida(fotoResuelta)
        ? fotoResuelta
        : (esUrlImagenValida(variante.fotoProducto) ? variante.fotoProducto : ""),
    });
    if (!res?.ok) {
      setAlertMessage({
        type: "warning",
        title: res?.titulo || "No se pudo agregar",
        message: res?.detalle || "Verifica el stock disponible.",
      });
      return false;
    }
    return true;
  };

  const irAAutenticacion = (rutaAuth) => {
    if (cart.length > 0) {
      guardarCarritoLocal(cart);
    }
    guardarRetornoAuth("/checkout");
    navigate(rutaAuth, {
      state: { desde: "/checkout", motivoCarrito: true },
    });
  };

  const abrirCheckoutMercadoPago = async (ventaId, codigoVenta = "") => {
    if (!tieneClavePublicaMP()) {
      console.info(
        "Aviso: VITE_MP_PUBLIC_KEY no está definida en el .env raíz del frontend; continuando con Checkout Pro vía backend."
      );
    }

    const preferencia = await crearPreferenciaMercadoPago({
      ventaId,
      returnPath: "/carrito",
    });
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
      message: `Se generó el enlace de pago para tu orden #${preferencia.codigoVenta || codigoVenta || ventaId}. Completa el pago en la ventana de Mercado Pago.`,
    });

    return preferencia;
  };

  const confirmarVenta = async () => {
    if (procesando || procesandoMP || !selectedPaymentMethod || cart.length === 0) return;
    setProcesando(true);
    setErrorCheckout("");

    try {
      const resp = await confirmarCompraCarrito({
        idMetodoPago: selectedPaymentMethod.id,
        clienteId: usuarioActual?.id,
        items: cart.map((it) => ({
          idProductoVari: it.idProductoVari,
          cantidad: Number(it.cantidad || 1),
        })),
      });

      const ventaId = resp?.idVenta ?? resp?.id_venta;
      const codigoVenta = resp?.codigo || String(ventaId || "");

      setStep(1);
      if (esMercadoPagoSel && ventaId) {
        setOrdenPendienteMP({ idVenta: Number(ventaId), codigo: codigoVenta });
        setOrdenConfirmada(null);
      } else {
        setOrdenPendienteMP(null);
        setOrdenConfirmada({
          codigo: codigoVenta,
          metodoPago: selectedPaymentMethod.nombre,
          aprobadaMP: false,
          mensaje:
            resp?.mensaje ||
            `Tu pedido #${codigoVenta} fue registrado en estado Pendiente. Coordinaremos el pago y la entrega contigo.`,
        });
      }

      await recargarCarrito({ silencioso: true, forzarCatalogo: true });
      setAlertMessage({
        type: "success",
        title: "¡Compra confirmada!",
        message: resp?.mensaje || `Orden #${codigoVenta} registrada correctamente.`,
      });
    } catch (err) {
      setErrorCheckout(err.message || "No se pudo confirmar la compra en la base de datos.");
    } finally {
      setProcesando(false);
    }
  };

  const confirmarYPagarMP = async () => {
    if (procesando || procesandoMP || !selectedPaymentMethod || cart.length === 0) return;
    setProcesandoMP(true);
    setErrorCheckout("");

    try {
      const resp = await confirmarCompraCarrito({
        idMetodoPago: selectedPaymentMethod.id,
        clienteId: usuarioActual?.id,
        items: cart.map((it) => ({
          idProductoVari: it.idProductoVari,
          cantidad: Number(it.cantidad || 1),
        })),
      });

      const ventaId = resp?.idVenta ?? resp?.id_venta;
      const codigoVenta = resp?.codigo || String(ventaId || "");

      setStep(1);
      setOrdenConfirmada(null);
      if (ventaId) {
        setOrdenPendienteMP({ idVenta: Number(ventaId), codigo: codigoVenta });
      }
      await recargarCarrito({ silencioso: true, forzarCatalogo: true });

      try {
        await abrirCheckoutMercadoPago(ventaId, codigoVenta);
      } catch (mpError) {
        setAlertMessage({
          type: "warning",
          title: "Orden registrada, pero falló Mercado Pago",
          message: `Tu orden #${codigoVenta} se guardó como Pendiente. Error de Mercado Pago: ${mpError.message}`,
        });
      }
    } catch (err) {
      setErrorCheckout(err.message || "No se pudo registrar la compra para pagar con Mercado Pago.");
    } finally {
      setProcesandoMP(false);
    }
  };

  const reintentarPagoMP = async () => {
    if (!ordenPendienteMP?.idVenta || procesandoMP) return;
    setProcesandoMP(true);
    try {
      await abrirCheckoutMercadoPago(ordenPendienteMP.idVenta, ordenPendienteMP.codigo);
    } catch (err) {
      setAlertMessage({
        type: "error",
        title: "No se pudo abrir Mercado Pago",
        message: err.message || "No fue posible generar el enlace de pago.",
      });
    } finally {
      setProcesandoMP(false);
    }
  };

  const autenticado = sesionActiva && Boolean(obtenerToken());
  const cargandoInicial = !inicializado && cargando;

  const catalogModalMarkup = showCatalogModal ? (
    <div
      className="checkout-catalog-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Agregar productos del catálogo"
      onClick={() => setShowCatalogModal(false)}
    >
      <div className="checkout-catalog-modal" onClick={(e) => e.stopPropagation()}>
        <div className="checkout-catalog-modal__header">
          <div>
            <span className="checkout-catalog-modal__eyebrow">Catálogo en vivo</span>
            <h3>Agregar más productos</h3>
          </div>
          <button
            type="button"
            className="checkout-catalog-modal__close"
            onClick={() => setShowCatalogModal(false)}
            aria-label="Cerrar catálogo"
          >
            <X size={18} />
          </button>
        </div>

        <div className="checkout-catalog-modal__search">
          <Search size={15} />
          <input
            type="text"
            placeholder="Buscar producto por nombre, color o talla..."
            value={catalogSearch}
            onChange={(e) => {
              setCatalogSearch(e.target.value);
              setCatalogPage(1);
            }}
          />
          {catalogSearch && (
            <button
              type="button"
              className="checkout-catalog-modal__clear"
              onClick={() => {
                setCatalogSearch("");
                setCatalogPage(1);
              }}
              aria-label="Limpiar búsqueda"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="checkout-catalog-modal__body">
          {catalogoVisible.length === 0 ? (
            <p className="checkout-catalog-modal__empty">
              No se encontraron productos con ese criterio.
            </p>
          ) : (
            <div className="catalog-picker-grid">
              {catalogoVisible.map((prod) => (
                <TarjetaCatalogoCheckout
                  key={prod.id}
                  producto={prod}
                  cantidadPorVariante={cantidadEnCarritoPorVariante}
                  onAgregar={handleAgregarDesdeCatalogo}
                />
              ))}
            </div>
          )}
        </div>

        <div className="checkout-catalog-modal__footer">
          {totalCatalogPages > 1 ? (
            <div className="checkout-pager">
              <button
                type="button"
                className="checkout-pager__btn"
                disabled={safeCatalogPage <= 1}
                onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                aria-label="Página anterior del catálogo"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="checkout-pager__info">
                Página {safeCatalogPage} de {totalCatalogPages}
              </span>
              <button
                type="button"
                className="checkout-pager__btn"
                disabled={safeCatalogPage >= totalCatalogPages}
                onClick={() => setCatalogPage((p) => Math.min(totalCatalogPages, p + 1))}
                aria-label="Página siguiente del catálogo"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          ) : (
            <span className="checkout-pager__info">
              {productosCatalogoFiltrados.length} productos disponibles
            </span>
          )}

          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setShowCatalogModal(false)}
          >
            Listo ({totalItems} en bolsa)
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="carrito-module">
      <div className="cart-page checkout-page">
        {/* Encabezado compacto */}
        <header className="checkout-header">
          <div>
            <span className="eyebrow">Checkout · Cierre de compra</span>
            <div className="checkout-header__title-row">
              <h1 className="page-title">Finalizar Compra</h1>
              {autenticado && cart.length > 0 && (
                <span className="checkout-header__pill">
                  {totalItems} {totalItems === 1 ? "artículo" : "artículos"}
                </span>
              )}
            </div>
            <p className="cart-count">
              {cargandoInicial
                ? "Preparando tu pedido..."
                : autenticado
                  ? `Hola, ${usuarioActual?.nombre || "cliente"} · Completa tu compra en 3 pasos sencillos.`
                  : "Inicia sesión o regístrate para confirmar tu pedido con total seguridad."}
            </p>
          </div>
          <button
            type="button"
            className="btn btn--secondary btn--sm checkout-back-btn"
            onClick={() => navigate("/catalogo")}
          >
            <ArrowLeft size={15} />
            Volver al catálogo
          </button>
        </header>

        {/* Banner de orden pendiente con Mercado Pago */}
        {autenticado && ordenPendienteMP && (
          <div className="mp-pending-banner">
            <div className="mp-pending-banner__text">
              <strong>Orden #{ordenPendienteMP.codigo} pendiente de pago con Mercado Pago</strong>
              <span>Si cerraste la ventana o el pago no finalizó, puedes retomarlo ahora mismo.</span>
            </div>
            <div className="mp-pending-banner__actions">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={procesandoMP}
                onClick={reintentarPagoMP}
              >
                <CreditCard size={14} />
                {procesandoMP ? "Abriendo..." : "Pagar con Mercado Pago"}
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setOrdenPendienteMP(null)}
              >
                Ocultar
              </button>
            </div>
          </div>
        )}

        {/* Confirmación exitosa */}
        {ordenConfirmada && (
          <section className="checkout-success-card" aria-live="polite">
            <div className="checkout-success-card__icon">
              <CheckCircle2 size={28} />
            </div>
            <div className="checkout-success-card__content">
              <span className="eyebrow">
                {ordenConfirmada.aprobadaMP ? "Pago confirmado" : "Pedido registrado"}
              </span>
              <h2>Orden #{ordenConfirmada.codigo} confirmada</h2>
              <p>{ordenConfirmada.mensaje}</p>
              <div className="checkout-success-card__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => navigate("/catalogo")}
                >
                  <ShoppingBag size={14} />
                  Seguir comprando
                </button>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => navigate("/inicio")}
                >
                  Volver al inicio
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Cuerpo principal */}
        {cargandoInicial ? (
          <div className="empty-cart">Cargando resumen de tu pedido...</div>
        ) : !autenticado ? (
          <section className="checkout-auth-gate">
            <div className="checkout-auth-gate__icon">
              <Lock size={26} />
            </div>
            <h2>Inicia sesión para finalizar tu compra</h2>
            <p>
              {cart.length > 0
                ? `Tienes ${totalItems} ${totalItems === 1 ? "producto" : "productos"} (${formatCOP(total)}) guardados en tu bolsa. Al ingresar o registrarte los fusionaremos automáticamente.`
                : "Inicia sesión o crea tu cuenta para gestionar tus pedidos y pagar con Mercado Pago o Efectivo."}
            </p>
            <div className="checkout-auth-gate__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => irAAutenticacion("/cuenta/inicio-sesion")}
              >
                Iniciar sesión y pagar
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => irAAutenticacion("/cuenta/registro")}
              >
                Crear cuenta nueva
              </button>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                className="btn btn--text"
                onClick={abrirDrawer}
              >
                Revisar o editar mi bolsa ({totalItems})
              </button>
            )}
          </section>
        ) : cart.length === 0 ? (
          !ordenConfirmada && (
            <div className="empty-cart checkout-empty">
              <div className="checkout-auth-gate__icon">
                <ShoppingBag size={26} strokeWidth={1.6} />
              </div>
              <h2>Tu carrito está vacío</h2>
              <p>Agrega prendas o accesorios desde el catálogo para iniciar tu checkout.</p>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => navigate("/catalogo")}
              >
                <ShoppingBag size={16} />
                Explorar catálogo
              </button>
            </div>
          )
        ) : (
          <div className="cart-layout checkout-layout">
            <section className="checkout-main-card">
              {/* Stepper superior */}
              <nav className="stepper checkout-stepper" aria-label="Pasos del checkout">
                {STEPS.map((s, idx) => {
                  const completado = s.id < step;
                  const activo = s.id === step;
                  return (
                    <React.Fragment key={s.id}>
                      <button
                        type="button"
                        className={
                          "step checkout-step-btn " +
                          (completado ? "step--done" : activo ? "step--active" : "")
                        }
                        onClick={() => {
                          if (completado && !procesando && !procesandoMP) {
                            setErrorCheckout("");
                            setStep(s.id);
                          }
                        }}
                        disabled={!completado}
                      >
                        <span className="step__circle">
                          {completado ? <Check size={13} strokeWidth={3} /> : s.id}
                        </span>
                        <span className="step__label">{s.label}</span>
                      </button>
                      {idx < STEPS.length - 1 && (
                        <div
                          className={
                            "step-connector " + (completado ? "step-connector--done" : "")
                          }
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </nav>

              <div className="checkout-step-body">
                {errorCheckout && (
                  <div className="checkout-error-banner" role="alert">
                    {errorCheckout}
                  </div>
                )}

                {/* ============ PASO 1: PRODUCTOS ============ */}
                {step === 1 && (
                  <div className="checkout-step-panel">
                    <div className="checkout-step-head checkout-step-head--row">
                      <div>
                        <h2>1. Resumen de tus productos</h2>
                        <p>Verifica tallas, colores y cantidades antes de pasar a envío y pago.</p>
                      </div>
                      {catalogByProduct.length > 0 && (
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm checkout-add-more-btn"
                          onClick={() => {
                            setCatalogSearch("");
                            setCatalogPage(1);
                            setShowCatalogModal(true);
                          }}
                        >
                          <Plus size={14} />
                          Agregar del catálogo
                        </button>
                      )}
                    </div>

                    <div className="checkout-items-list">
                      {cartVisible.map((item) => {
                        const prod = catalogByProduct.find((p) => p.id === item.idProducto);
                        const coloresProd = prod
                          ? Array.from(new Set(prod.variantes.map((v) => v.color)))
                          : [item.color];
                        const tallasProd = prod
                          ? Array.from(
                              new Set(
                                prod.variantes
                                  .filter((v) => v.color === item.color)
                                  .map((v) => v.talla)
                              )
                            )
                          : [item.talla];
                        const fotoMostrar = resolverFotoItemCarrito(item, catalogByProduct);
                        const stockBajo = Number(item.stock || 0) <= 3;

                        return (
                          <div className="cart-card checkout-item-card" key={item.idDetCarrito}>
                            <div className="cart-card__icon" style={{ overflow: "hidden" }}>
                              <ImagenProductoCarrito
                                key={fotoMostrar || `co-${item.idProductoVari}`}
                                src={fotoMostrar}
                                alt={item.nombre}
                                iconSize={20}
                              />
                            </div>

                            <div className="cart-card__body">
                              <div className="checkout-item-card__head">
                                <span className="cart-card__name">{item.nombre}</span>
                                <span
                                  className={`checkout-stock-pill${stockBajo ? " is-low" : ""}`}
                                >
                                  Disp. {item.stock} und.
                                </span>
                              </div>

                              <div className="checkout-item-card__controls">
                                <div className="cart-card__options">
                                  <label className="select-field">
                                    Color:
                                    <select
                                      value={item.color}
                                      onChange={(e) => handleVariant(item, "color", e.target.value)}
                                    >
                                      {coloresProd.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                      ))}
                                    </select>
                                  </label>
                                  <label className="select-field">
                                    Talla:
                                    <select
                                      value={item.talla}
                                      onChange={(e) => handleVariant(item, "talla", e.target.value)}
                                    >
                                      {tallasProd.map((t) => (
                                        <option key={t} value={t}>{t}</option>
                                      ))}
                                    </select>
                                  </label>
                                </div>

                                <div className="qty-stepper">
                                  <button
                                    type="button"
                                    onClick={() => handleQty(item, -1)}
                                    disabled={item.cantidad <= 1}
                                    aria-label="Disminuir cantidad"
                                  >
                                    <Minus size={13} />
                                  </button>
                                  <span>{item.cantidad}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleQty(item, 1)}
                                    disabled={item.cantidad >= item.stock}
                                    aria-label="Aumentar cantidad"
                                    title={
                                      item.cantidad >= item.stock
                                        ? `Stock máximo: ${item.stock}`
                                        : "Aumentar cantidad"
                                    }
                                  >
                                    <Plus size={13} />
                                  </button>
                                </div>
                              </div>
                            </div>

                            <div className="cart-card__pricing">
                              <span className="unit-price">{formatCOP(item.precio)} c/u</span>
                              <span className="line-total">
                                {formatCOP(Number(item.precio) * Number(item.cantidad))}
                              </span>
                            </div>

                            <button
                              type="button"
                              className="icon-btn icon-btn--danger cart-card__trash"
                              onClick={() => handleRemove(item)}
                              aria-label={`Eliminar ${item.nombre}`}
                              title="Eliminar producto"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {totalItemsPages > 1 && (
                      <div className="checkout-pager checkout-pager--inline">
                        <span className="checkout-pager__info">
                          Mostrando {(safeItemsPage - 1) * itemsPerPage + 1}–
                          {Math.min(safeItemsPage * itemsPerPage, cart.length)} de {cart.length} productos
                        </span>
                        <div className="checkout-pager__controls">
                          <button
                            type="button"
                            className="checkout-pager__btn"
                            disabled={safeItemsPage <= 1}
                            onClick={() => setItemsPage((p) => Math.max(1, p - 1))}
                            aria-label="Productos anteriores"
                          >
                            <ChevronLeft size={15} />
                          </button>
                          <span className="checkout-pager__badge">
                            {safeItemsPage} / {totalItemsPages}
                          </span>
                          <button
                            type="button"
                            className="checkout-pager__btn"
                            disabled={safeItemsPage >= totalItemsPages}
                            onClick={() => setItemsPage((p) => Math.min(totalItemsPages, p + 1))}
                            aria-label="Siguientes productos"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* ============ PASO 2: DATOS DEL CLIENTE / ENVÍO + MÉTODO DE PAGO ============ */}
                {step === 2 && (
                  <div className="checkout-step-panel">
                    <div className="checkout-step-head">
                      <h2>2. Datos de envío y método de pago</h2>
                      <p>Tus datos de cliente se cargan automáticamente desde tu cuenta autenticada.</p>
                    </div>

                    <div className="checkout-customer-card">
                      <div className="checkout-customer-card__top">
                        <div className="checkout-customer-card__id">
                          <span className="checkout-customer-avatar">
                            <User size={16} />
                          </span>
                          <div>
                            <strong className="client-row__name">
                              {usuarioActual?.nombre || "Cliente"}
                            </strong>
                            <span className="checkout-verified-pill">
                              <ShieldCheck size={12} /> Cuenta verificada
                            </span>
                          </div>
                        </div>
                        <Link to="/cuenta/perfil" className="checkout-profile-link">
                          Editar en Mi perfil
                        </Link>
                      </div>

                      <div className="checkout-customer-grid">
                        <div className="checkout-customer-field">
                          <span className="checkout-field-icon">
                            <Mail size={14} aria-hidden="true" />
                          </span>
                          <div>
                            <span>Correo</span>
                            <strong>{usuarioActual?.email || "No registrado"}</strong>
                          </div>
                        </div>

                        <div className="checkout-customer-field">
                          <span className="checkout-field-icon">
                            <IdCard size={14} aria-hidden="true" />
                          </span>
                          <div>
                            <span>Documento</span>
                            <strong>
                              {usuarioActual?.documento
                                ? `${usuarioActual.tipoDoc ? `${usuarioActual.tipoDoc} ` : ""}${usuarioActual.documento}`
                                : "No registrado"}
                            </strong>
                          </div>
                        </div>

                        <div className="checkout-customer-field">
                          <span className="checkout-field-icon">
                            <Phone size={14} aria-hidden="true" />
                          </span>
                          <div>
                            <span>Teléfono</span>
                            <strong>{usuarioActual?.telefono || "No registrado"}</strong>
                          </div>
                        </div>

                        <div className="checkout-customer-field">
                          <span className="checkout-field-icon">
                            <MapPin size={14} aria-hidden="true" />
                          </span>
                          <div>
                            <span>Dirección de entrega</span>
                            <strong>{usuarioActual?.direccion || "Por coordinar en entrega"}</strong>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="section-label checkout-section-compact">
                      Método de pago *
                      <div className="section-line" />
                    </div>

                    {paymentMethods.length === 0 ? (
                      <p style={{ color: "var(--danger)", fontSize: 13 }} role="alert">
                        No hay métodos de pago permitidos activos (Mercado Pago o Efectivo).
                      </p>
                    ) : (
                      <div className="payment-methods">
                        {paymentMethods.map((m) => {
                          const esMP = esMetodoMercadoPago(m.nombre);
                          const activo = selectedPaymentMethod?.id === m.id;
                          return (
                            <button
                              type="button"
                              key={m.id}
                              className={
                                "payment-method " +
                                (esMP ? "payment-method--mp " : "payment-method--cash ") +
                                (activo ? "payment-method--active" : "")
                              }
                              onClick={() => setPaymentMethodId(m.id)}
                            >
                              <span className="payment-method__icon">
                                {esMP ? <CreditCard size={17} /> : <Banknote size={17} />}
                              </span>
                              <div className="payment-method__copy">
                                <span className="payment-method__name">{m.nombre}</span>
                                <span className="payment-method__sub">
                                  {esMP
                                    ? "Tarjetas, PSE, Nequi · Checkout Pro"
                                    : "Pago contra entrega o en tienda"}
                                </span>
                              </div>
                              <span className="payment-method__check" aria-hidden="true">
                                {activo && <Check size={13} strokeWidth={3} />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {selectedPaymentMethod && (
                      <div
                        className={
                          "payment-info-box " +
                          (esMercadoPagoSel ? "payment-info-box--mp" : "payment-info-box--cash")
                        }
                      >
                        <CheckCircle2 size={16} className="payment-info-icon" />
                        {esMetodoEfectivo(selectedPaymentMethod.nombre) ? (
                          <span className="payment-info-message">
                            Tu compra en Efectivo se registra en estado <strong>Pendiente</strong> hasta confirmar pago y entrega.
                          </span>
                        ) : (
                          <span className="payment-info-message">
                            Tu compra con Mercado Pago se registra como <strong>Pendiente</strong> y pasa automáticamente a <strong>Procesando (Pagado)</strong> al confirmarse en la pasarela.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* ============ PASO 3: CONFIRMACIÓN Y PAGO ============ */}
                {step === 3 && (
                  <div className="checkout-step-panel">
                    <div className="checkout-step-head">
                      <h2>3. Confirmación del pedido</h2>
                      <p>Revisa los detalles antes de confirmar y proceder al pago.</p>
                    </div>

                    <div className="checkout-confirm-client">
                      <span className="checkout-customer-avatar">
                        <User size={15} />
                      </span>
                      <div className="client-row__info">
                        <span className="client-row__name">{usuarioActual?.nombre || "Cliente"}</span>
                        <span className="client-row__email">
                          {usuarioActual?.email}
                          {usuarioActual?.telefono ? ` · ${usuarioActual.telefono}` : ""}
                          {usuarioActual?.direccion ? ` · ${usuarioActual.direccion}` : ""}
                        </span>
                      </div>
                      <span
                        className={`checkout-method-pill ${esMercadoPagoSel ? "is-mp" : "is-cash"}`}
                      >
                        {esMercadoPagoSel ? <CreditCard size={13} /> : <Banknote size={13} />}
                        {selectedPaymentMethod?.nombre}
                      </span>
                    </div>

                    <div className="added-products checkout-confirm-list">
                      {confirmVisible.map((item) => {
                        const fotoResuelta = resolverFotoItemCarrito(item, catalogByProduct);
                        return (
                          <div className="added-product-row" key={item.idDetCarrito}>
                            <span className="added-product-row__thumb">
                              <ImagenProductoCarrito
                                key={fotoResuelta || `confirm-${item.idProductoVari}`}
                                src={fotoResuelta}
                                alt={item.nombre}
                                iconSize={16}
                              />
                            </span>
                            <span className="added-product-row__info">
                              <span className="added-product-row__name">{item.nombre}</span>
                              <span className="added-product-row__meta">
                                Talla {item.talla} · {item.color} · x{item.cantidad}
                              </span>
                            </span>
                            <span className="added-product-row__price">
                              {money(Number(item.precio) * Number(item.cantidad))}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {totalConfirmPages > 1 && (
                      <div className="checkout-pager checkout-pager--inline">
                        <span className="checkout-pager__info">
                          Productos {(safeConfirmPage - 1) * confirmPerPage + 1}–
                          {Math.min(safeConfirmPage * confirmPerPage, cart.length)} de {cart.length}
                        </span>
                        <div className="checkout-pager__controls">
                          <button
                            type="button"
                            className="checkout-pager__btn"
                            disabled={safeConfirmPage <= 1}
                            onClick={() => setConfirmPage((p) => Math.max(1, p - 1))}
                            aria-label="Página anterior"
                          >
                            <ChevronLeft size={15} />
                          </button>
                          <span className="checkout-pager__badge">
                            {safeConfirmPage} / {totalConfirmPages}
                          </span>
                          <button
                            type="button"
                            className="checkout-pager__btn"
                            disabled={safeConfirmPage >= totalConfirmPages}
                            onClick={() => setConfirmPage((p) => Math.min(totalConfirmPages, p + 1))}
                            aria-label="Página siguiente"
                          >
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="checkout-confirm-meta-grid">
                      <div className="kv-row">
                        <span>Estado inicial</span>
                        <span className="badge">Pendiente</span>
                      </div>
                      <div className="kv-row">
                        <span>Estado de pago</span>
                        <span className="badge">{estadoPagoDerivado}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Barra inferior fija de acciones */}
              <div className="checkout-step-footer">
                {step === 1 ? (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    onClick={() => navigate("/catalogo")}
                  >
                    <ShoppingBag size={15} />
                    Seguir comprando
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={procesando || procesandoMP}
                    onClick={() => {
                      setErrorCheckout("");
                      setStep((s) => Math.max(1, s - 1));
                    }}
                  >
                    <ArrowLeft size={15} />
                    Atrás
                  </button>
                )}

                {step === 1 && (
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={cart.length === 0}
                    onClick={() => {
                      setErrorCheckout("");
                      setStep(2);
                    }}
                  >
                    Continuar a envío y pago
                    <ArrowRight size={15} />
                  </button>
                )}

                {step === 2 && (
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={!selectedPaymentMethod}
                    onClick={() => {
                      setErrorCheckout("");
                      setConfirmPage(1);
                      setStep(3);
                    }}
                  >
                    Revisar y confirmar
                    <ArrowRight size={15} />
                  </button>
                )}

                {step === 3 && esMercadoPagoSel && (
                  <div className="checkout-final-actions">
                    <button
                      type="button"
                      className="btn btn--secondary"
                      disabled={procesando || procesandoMP}
                      onClick={confirmarVenta}
                    >
                      {procesando ? "Guardando..." : "Guardar pedido"}
                    </button>
                    <button
                      type="button"
                      className="btn btn--primary"
                      disabled={procesando || procesandoMP}
                      onClick={confirmarYPagarMP}
                    >
                      <CreditCard size={15} />
                      {procesandoMP ? "Abriendo Mercado Pago..." : "Pagar con Mercado Pago"}
                    </button>
                  </div>
                )}

                {step === 3 && !esMercadoPagoSel && (
                  <button
                    type="button"
                    className="btn btn--primary"
                    disabled={procesando || procesandoMP || !selectedPaymentMethod}
                    onClick={confirmarVenta}
                  >
                    <CheckCircle2 size={15} />
                    {procesando ? "Confirmando..." : "Confirmar compra"}
                  </button>
                )}
              </div>
            </section>

            {/* Columna derecha: Resumen del pedido con acento visual de Raíz Urbana */}
            <aside className="summary-card checkout-summary">
              <div className="checkout-summary__head">
                <h2 className="summary-title">Resumen del pedido</h2>
                <span className="checkout-summary__step-tag">Paso {step} de 3</span>
              </div>

              <div className="summary-row">
                <span>
                  Productos ({totalItems} {totalItems === 1 ? "artículo" : "artículos"})
                </span>
                <strong>{formatCOP(subtotal)}</strong>
              </div>

              {selectedPaymentMethod && (
                <div className="summary-row">
                  <span>Método de pago</span>
                  <span
                    className={`checkout-method-pill ${esMercadoPagoSel ? "is-mp" : "is-cash"}`}
                  >
                    {selectedPaymentMethod.nombre}
                  </span>
                </div>
              )}

              <div className="summary-row">
                <span>Envío / entrega</span>
                <span>Por coordinar</span>
              </div>

              <div className="checkout-summary__total-box">
                <span>Total a pagar</span>
                <span className="summary-total-value">{formatCOP(total)}</span>
              </div>

              {usuarioActual?.direccion && (
                <div className="checkout-summary__address">
                  <MapPin size={14} aria-hidden="true" />
                  <div>
                    <span>Entrega para {usuarioActual.nombre}</span>
                    <strong>{usuarioActual.direccion}</strong>
                  </div>
                </div>
              )}

              <div className="checkout-trust-list">
                <div className="checkout-trust-item">
                  <ShieldCheck size={15} aria-hidden="true" />
                  <span>Stock verificado en tiempo real</span>
                </div>
                <div className="checkout-trust-item">
                  <CreditCard size={15} aria-hidden="true" />
                  <span>Pago seguro con Mercado Pago o Efectivo</span>
                </div>
              </div>
            </aside>
          </div>
        )}
      </div>

      {catalogModalMarkup &&
        (typeof document !== "undefined"
          ? createPortal(catalogModalMarkup, document.body)
          : catalogModalMarkup)}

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
