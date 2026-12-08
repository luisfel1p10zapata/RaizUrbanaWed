import React, { useState, useEffect, useMemo } from "react";
import { Icons } from "../../../components/ui/Icons";
import "../styles/ModalsVentas.css";
import DevolucionFormModal from "./DevolucionFormModal";
import { crearClienteRapido, obtenerAuxiliaresVenta } from "../services/ventasService";
import { ESTADO_VENTA_META, formatoMoneda } from "../../../data/dataVentas";
import {
  MIN_LONGITUD_MOTIVO_CANCELACION,
  esMetodoPermitidoPanel,
  esVentaEditable,
  formatearFechaHoraBogota,
  fuePagadaPorMercadoPago,
  normalizarNombre,
  obtenerEtiquetaOrigenVenta,
  obtenerHoyBogotaISO,
  obtenerMotivoBloqueoCancelacion,
  obtenerMotivoBloqueoEdicion,
  obtenerTransicionesValidas,
} from "../utils/ventasRules";

const cx = (...args) => args.flat().filter(Boolean).join(" ");

const MOTIVOS_CANCELACION_RAPIDOS = [
  "Cliente desistió de la compra",
  "Error en el registro de la venta",
  "Producto sin disponibilidad para entregar",
  "Pedido no se pudo entregar",
];

/* ------------------------------------------------------------------ */
/*  PIEZAS COMPARTIDAS                                                */
/* ------------------------------------------------------------------ */
export function Badge({ color, plain, children }) {
  return (
    <span className={cx("ru-v-badge", color && `ru-v-badge-${color}`, plain && "ru-v-badge-plain")}>
      <span className="ru-v-badge-dot" />
      {children}
    </span>
  );
}

function ModalShell({ eyebrow, title, onClose, children, footer, subheader, maxWidth, closeOnOverlay = true }) {
  return (
    <div className="ru-modal-overlay" onClick={closeOnOverlay ? onClose : undefined}>
      <div className="ru-modal" style={maxWidth ? { maxWidth } : undefined} onClick={(e) => e.stopPropagation()}>
        <div className="ru-modal-header">
          {eyebrow && <div className="ru-modal-eyebrow">{eyebrow}</div>}
          <h2 className="ru-modal-title">{title}</h2>
          <button type="button" className="ru-modal-close" onClick={onClose} aria-label="Cerrar modal">
            <Icons.Close width={18} height={18} />
          </button>
        </div>
        {subheader}
        <div className="ru-modal-body">{children}</div>
        {footer && <div className="ru-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

function Field({ label, required, full, children }) {
  return (
    <div className={cx("ru-form-field", full && "full")}>
      <label className="ru-form-label">
        {label}
        {required && <span className="req"> *</span>}
      </label>
      {children}
    </div>
  );
}

function TextInput({ icon, ...props }) {
  return (
    <div className="ru-form-input-wrap">
      {icon && <span className="leading">{icon}</span>}
      <input className={cx("ru-form-input", icon && "with-icon")} {...props} />
    </div>
  );
}

const Section = ({ children }) => <div className="ru-v-section">{children}</div>;

const ClienteBox = ({ cliente }) => (
  <div className="ru-v-summary-box">
    <div className="ru-v-avatar"><Icons.User width={16} height={16} /></div>
    <div>
      <span className="ru-v-client-name">
        {cliente?.nombre} {cliente?.rol ? `(${cliente.rol})` : ""}
      </span>
      <span className="ru-v-client-email">
        {cliente?.email} {cliente?.documento ? `· CC: ${cliente.documento}` : ""}
      </span>
    </div>
  </div>
);

const validarCantidadTexto = (texto, stockMax) => {
  const limpio = String(texto ?? "").trim();
  if (stockMax <= 0) return "Sin stock disponible para esta variante.";
  if (!limpio) return "Ingresa una cantidad.";
  if (!/^\d+$/.test(limpio)) return "Usa solo números enteros positivos.";
  const num = Number(limpio);
  if (!Number.isSafeInteger(num) || num < 1) return "La cantidad debe ser mayor a 0.";
  if (num > stockMax) return `Supera el stock disponible (máx. ${stockMax}).`;
  return "";
};

const resolverColorEvento = (evento) => {
  const acc = normalizarNombre(evento?.accion);
  const estNuevo = normalizarNombre(evento?.estadoNuevo ?? evento?.estado_nuevo);
  if (acc.includes("cancel") || estNuevo === "cancelada") return "red";
  if (acc.includes("complet") || acc.includes("confirm") || acc.includes("aprob") || estNuevo === "completada") {
    return "green";
  }
  if (acc.includes("registr") || acc.includes("cread")) return "green";
  if (acc.includes("pendiente") || acc.includes("notific")) return "amber";
  return "blue";
};

const resolverIconoEvento = (evento) => {
  const acc = normalizarNombre(evento?.accion);
  if (acc.includes("cancel")) return <Icons.Ban width={13} height={13} />;
  if (acc.includes("complet") || acc.includes("confirm") || acc.includes("aprob")) {
    return <Icons.Check width={13} height={13} />;
  }
  if (acc.includes("mercado pago") || acc.includes("cobro") || acc.includes("sincroniz")) {
    return <Icons.Card width={13} height={13} />;
  }
  if (acc.includes("registr") || acc.includes("cread")) {
    return <Icons.Plus width={13} height={13} />;
  }
  return <Icons.Pencil width={13} height={13} />;
};

const ProductosLista = ({
  items = [],
  onRemove,
  onUpdateQty,
  onStepQty,
  stockPorVariante,
  editable = false,
  minItems = 0,
}) =>
  items.map((it, idx) => {
    const precioUnit = Number(it.producto?.precio || 0);
    const stockMax =
      stockPorVariante?.get(it.idProductoVari) ??
      it.stockMax ??
      Math.max(1, Number(it.cantidad || 1));
    const textoActual =
      it.cantidadTexto !== undefined ? String(it.cantidadTexto) : String(it.cantidad ?? "");
    const cantNum = /^\d+$/.test(textoActual.trim()) ? Number(textoActual.trim()) : 0;
    const errorLinea = editable ? (it.errorCantidad || "") : "";
    const puedeQuitar = Boolean(onRemove) && items.length > minItems;

    if (!editable) {
      return (
        <div key={it.idProductoVari ?? idx} className="ru-v-product-row">
          <div className="ru-v-product-left">
            <div className="ru-v-avatar"><Icons.Box width={16} height={16} /></div>
            <div>
              <span className="ru-v-product-name">{it.producto?.nombre}</span>
              <span className="ru-v-product-meta">Talla {it.talla} · {it.color} · x{it.cantidad}</span>
            </div>
          </div>
          <span className="ru-v-product-price">{formatoMoneda(it.subtotal)}</span>
        </div>
      );
    }

    return (
      <div key={it.idProductoVari ?? idx} className="ru-v-product-item-wrap">
        <div className="ru-v-product-row">
          <div className="ru-v-product-left" style={{ flex: 1 }}>
            <div className="ru-v-avatar"><Icons.Box width={16} height={16} /></div>
            <div style={{ minWidth: 0 }}>
              <span className="ru-v-product-name">{it.producto?.nombre}</span>
              <span className="ru-v-product-meta">
                Talla {it.talla} · {it.color} · {formatoMoneda(precioUnit)} c/u · Máx. {stockMax}
              </span>
            </div>
          </div>

          <div className="ru-v-product-right">
            {onUpdateQty && (
              <div className={cx("ru-v-qty-control", errorLinea && "is-invalid")}>
                <button
                  type="button"
                  className="ru-v-qty-btn"
                  onClick={() => onStepQty && onStepQty(idx, -1)}
                  disabled={cantNum <= 1}
                  aria-label={`Disminuir cantidad de ${it.producto?.nombre}`}
                  title="Disminuir cantidad"
                >
                  −
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  className="ru-v-qty-input"
                  value={textoActual}
                  onChange={(e) => onUpdateQty(idx, e.target.value)}
                  onPaste={(e) => {
                    const pegado = e.clipboardData.getData("text");
                    if (pegado !== undefined) {
                      e.preventDefault();
                      onUpdateQty(idx, pegado.trim());
                    }
                  }}
                  aria-label={`Cantidad de ${it.producto?.nombre}`}
                  aria-invalid={Boolean(errorLinea)}
                />
                <button
                  type="button"
                  className="ru-v-qty-btn"
                  onClick={() => onStepQty && onStepQty(idx, 1)}
                  disabled={stockMax > 0 && cantNum >= stockMax}
                  aria-label={`Aumentar cantidad de ${it.producto?.nombre}`}
                  title={cantNum >= stockMax ? `Stock máximo (${stockMax})` : "Aumentar cantidad"}
                >
                  +
                </button>
              </div>
            )}

            <span className="ru-v-product-price">{formatoMoneda(it.subtotal)}</span>

            {onRemove && (
              <button
                type="button"
                className="ru-v-remove-btn"
                onClick={() => onRemove(idx)}
                disabled={!puedeQuitar}
                title={puedeQuitar ? "Eliminar producto" : "Debe conservar al menos un producto"}
                aria-label={`Eliminar ${it.producto?.nombre}`}
              >
                <Icons.Trash width={14} height={14} />
              </button>
            )}
          </div>
        </div>
        {errorLinea && (
          <div className="ru-v-product-item-error" role="alert">
            {errorLinea}
          </div>
        )}
      </div>
    );
  });

/* ------------------------------------------------------------------ */
/*  MODAL: REGISTRAR VENTA (Flujo administrativo interno)             */
/* ------------------------------------------------------------------ */
/**
 * Registro de venta en tienda física: la venta ya está pagada (Efectivo) y entregada,
 * por eso se crea directamente en estado Completada. Las ventas con Mercado Pago
 * se crean solas cuando el cliente paga en la tienda online.
 */
export function RegistrarVentaModal({ onClose, onGuardar }) {
  const [paso, setPaso] = useState(1);

  const [listaClientes, setListaClientes] = useState([]);
  const [listaMetodosPago, setListaMetodosPago] = useState([]);
  const [listaVariantes, setListaVariantes] = useState([]);
  const [listaEstados, setListaEstados] = useState([]);
  const [cargandoAux, setCargandoAux] = useState(true);
  const [errorAux, setErrorAux] = useState("");

  const [clienteSel, setClienteSel] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [mostrarClienteRapido, setMostrarClienteRapido] = useState(false);
  const [clienteRapidoForm, setClienteRapidoForm] = useState({
    nombres: "",
    apellidos: "",
    documento: "",
    telefono: "",
  });
  const [guardandoClienteRapido, setGuardandoClienteRapido] = useState(false);
  const [errorClienteRapido, setErrorClienteRapido] = useState("");
  const [items, setItems] = useState([]);
  const [metodoPagoSel, setMetodoPagoSel] = useState(null);
  const [observaciones, setObservaciones] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [prodId, setProdId] = useState("");
  const [cantidadInput, setCantidadInput] = useState("1");
  const [cantidadTocada, setCantidadTocada] = useState(false);
  const [talla, setTalla] = useState("");
  const [color, setColor] = useState("");
  const [errorItem, setErrorItem] = useState(null);

  useEffect(() => {
    let montado = true;
    obtenerAuxiliaresVenta()
      .then((data) => {
        if (!montado || !data) return;
        setListaClientes(Array.isArray(data.clientes) ? data.clientes : []);
        const mps = (Array.isArray(data.metodosPago) ? data.metodosPago : []).filter((m) =>
          esMetodoPermitidoPanel(typeof m === "string" ? m : m?.nombre)
        );
        setListaMetodosPago(mps);
        if (mps.length > 0) {
          setMetodoPagoSel(mps[0]);
        }
        const prods = Array.isArray(data.productos) ? data.productos : [];
        setListaVariantes(prods);
        if (prods.length > 0) {
          const primer = prods[0];
          setProdId(primer.idProducto);
          setTalla(primer.talla);
          setColor(primer.color);
        }
        setListaEstados(Array.isArray(data.estados) ? data.estados : []);
        setErrorAux("");
      })
      .catch((err) => {
        if (montado) {
          setErrorAux(err.message || "No se pudieron cargar los catálogos desde PostgreSQL.");
        }
      })
      .finally(() => {
        if (montado) setCargandoAux(false);
      });
    return () => {
      montado = false;
    };
  }, []);

  const productosUnicos = useMemo(() => {
    const mapa = new Map();
    for (const v of listaVariantes) {
      if (!mapa.has(v.idProducto)) {
        mapa.set(v.idProducto, {
          id: v.idProducto,
          nombre: v.nombre,
          precio: v.precio,
          variantes: [],
        });
      }
      mapa.get(v.idProducto).variantes.push(v);
    }
    return Array.from(mapa.values());
  }, [listaVariantes]);

  const prodSel = useMemo(() => {
    if (productosUnicos.length === 0) return null;
    return productosUnicos.find((p) => p.id === Number(prodId)) || productosUnicos[0];
  }, [productosUnicos, prodId]);

  const tallasDisponibles = useMemo(() => {
    if (!prodSel) return [];
    return Array.from(new Set(prodSel.variantes.map((v) => v.talla)));
  }, [prodSel]);

  const coloresDisponibles = useMemo(() => {
    if (!prodSel) return [];
    const filtrados = prodSel.variantes.filter((v) => !talla || v.talla === talla);
    return Array.from(new Set(filtrados.map((v) => v.color)));
  }, [prodSel, talla]);

  const varianteSel = useMemo(() => {
    if (!prodSel) return null;
    return (
      prodSel.variantes.find((v) => v.talla === talla && v.color === color) ||
      prodSel.variantes.find((v) => v.talla === talla) ||
      prodSel.variantes[0] ||
      null
    );
  }, [prodSel, talla, color]);

  const stockPorVariante = useMemo(() => {
    const mapa = new Map();
    for (const v of listaVariantes) {
      mapa.set(v.idProductoVari, Number(v.stock || 0));
    }
    return mapa;
  }, [listaVariantes]);

  const stockDisponible = varianteSel?.stock ?? 0;
  const cantidadYaAgregada = useMemo(() => {
    if (!varianteSel) return 0;
    return items
      .filter((it) => it.idProductoVari === varianteSel.idProductoVari)
      .reduce((acc, it) => acc + Math.max(0, Number(it.cantidad || 0)), 0);
  }, [items, varianteSel]);
  const stockRestante = Math.max(0, stockDisponible - cantidadYaAgregada);
  const precioUnitario = varianteSel?.precio ?? prodSel?.precio ?? 0;

  const errorCantidadAgregar = useMemo(
    () => validarCantidadTexto(cantidadInput, stockRestante),
    [cantidadInput, stockRestante]
  );

  const hayErroresEnItems = useMemo(
    () =>
      items.some(
        (it) =>
          Boolean(it.errorCantidad) ||
          !Number.isInteger(Number(it.cantidad)) ||
          Number(it.cantidad) < 1
      ),
    [items]
  );

  const totalUnidades = useMemo(
    () => items.reduce((acc, it) => acc + Math.max(0, Number(it.cantidad || 0)), 0),
    [items]
  );

  const handleCambioProducto = (nuevoId) => {
    const idNum = Number(nuevoId);
    setProdId(idNum);
    setErrorItem(null);
    setCantidadInput("1");
    setCantidadTocada(false);
    const p = productosUnicos.find((x) => x.id === idNum);
    if (p && p.variantes.length > 0) {
      const primeraTalla = p.variantes[0].talla;
      setTalla(primeraTalla);
      const coloresParaTalla = p.variantes
        .filter((v) => v.talla === primeraTalla)
        .map((v) => v.color);
      setColor(coloresParaTalla[0] || p.variantes[0].color);
    }
  };

  const handleCambioTalla = (nuevaTalla) => {
    setTalla(nuevaTalla);
    setErrorItem(null);
    if (prodSel) {
      const match = prodSel.variantes.find((v) => v.talla === nuevaTalla);
      if (match) {
        setColor(match.color);
      }
    }
  };

  const total = items.reduce((s, it) => s + (Number(it.subtotal) || 0), 0);
  const nombreMetodoPago = typeof metodoPagoSel === "string" ? metodoPagoSel : (metodoPagoSel?.nombre || "");

  const clientesFiltrados = useMemo(() => {
    const q = normalizarNombre(busqueda);
    if (!q) return listaClientes;
    return listaClientes.filter((cl) => {
      const esGeneral =
        Boolean(cl.esClienteGeneral) ||
        String(cl.email || "").trim().toLowerCase() === "cliente.general@raizurbana.local";
      const extra = esGeneral ? "ventas fisicas mostrador sin acceso web" : "";
      return normalizarNombre(
        `${cl.nombre || ""} ${cl.email || ""} ${cl.documento || ""} ${cl.rol || ""} ${extra}`
      ).includes(q);
    });
  }, [listaClientes, busqueda]);

  const handleRegistrarClienteRapido = async (e) => {
    e.preventDefault();
    if (guardandoClienteRapido) return;
    const nombresLimpio = clienteRapidoForm.nombres.trim();
    if (nombresLimpio.length < 2) {
      setErrorClienteRapido("Ingresa al menos el nombre del cliente (mínimo 2 caracteres).");
      return;
    }
    setGuardandoClienteRapido(true);
    setErrorClienteRapido("");
    try {
      const nuevoCliente = await crearClienteRapido(clienteRapidoForm);
      setListaClientes((prev) => [nuevoCliente, ...prev]);
      setClienteSel(nuevoCliente);
      setBusqueda("");
      setClienteRapidoForm({ nombres: "", apellidos: "", documento: "", telefono: "" });
      setMostrarClienteRapido(false);
    } catch (err) {
      setErrorClienteRapido(err.message || "No se pudo registrar el cliente rápido.");
    } finally {
      setGuardandoClienteRapido(false);
    }
  };

  const ajustarCantidadAgregar = (delta) => {
    setCantidadTocada(true);
    setErrorItem(null);
    const actual = /^\d+$/.test(cantidadInput.trim()) ? Number(cantidadInput.trim()) : 0;
    const limite = Math.max(1, stockRestante);
    const siguiente = Math.min(limite, Math.max(1, (actual || 0) + delta));
    setCantidadInput(String(siguiente));
  };

  const agregar = () => {
    setCantidadTocada(true);
    if (!varianteSel) {
      setErrorItem("Selecciona una variante de producto válida.");
      return;
    }
    const errCant = validarCantidadTexto(cantidadInput, stockRestante);
    if (errCant) {
      setErrorItem(errCant);
      return;
    }
    const cantidadNum = Number(cantidadInput.trim());
    setErrorItem(null);
    setItems((prev) => {
      const idxExistente = prev.findIndex((it) => it.idProductoVari === varianteSel.idProductoVari);
      if (idxExistente >= 0) {
        return prev.map((it, idx) => {
          if (idx !== idxExistente) return it;
          const nuevaCant = Number(it.cantidad || 0) + cantidadNum;
          const maxStock = stockPorVariante.get(it.idProductoVari) ?? stockDisponible;
          const errLinea = validarCantidadTexto(String(nuevaCant), maxStock);
          return {
            ...it,
            cantidad: nuevaCant,
            cantidadTexto: String(nuevaCant),
            stockMax: maxStock,
            subtotal: precioUnitario * nuevaCant,
            errorCantidad: errLinea,
          };
        });
      }
      return [
        ...prev,
        {
          idProductoVari: varianteSel.idProductoVari,
          producto: {
            id: prodSel.id,
            nombre: prodSel.nombre,
            precio: precioUnitario,
          },
          cantidad: cantidadNum,
          cantidadTexto: String(cantidadNum),
          stockMax: stockDisponible,
          talla: varianteSel.talla,
          color: varianteSel.color,
          subtotal: precioUnitario * cantidadNum,
          errorCantidad: "",
        },
      ];
    });
    setCantidadInput("1");
    setCantidadTocada(false);
  };

  const actualizarCantidadItem = (idxObjetivo, valorTexto) => {
    setErrorItem(null);
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== idxObjetivo) return it;
        const maxStock = stockPorVariante.get(it.idProductoVari) ?? it.stockMax ?? 0;
        const precio = Number(it.producto?.precio || 0);
        const errLinea = validarCantidadTexto(valorTexto, maxStock);
        const limpio = String(valorTexto ?? "").trim();
        const esEntero = /^\d+$/.test(limpio);
        const cantParseada = esEntero ? Number(limpio) : 0;
        const cantEfectiva = !errLinea ? cantParseada : Math.min(Math.max(0, cantParseada), maxStock);

        return {
          ...it,
          cantidadTexto: valorTexto,
          cantidad: !errLinea ? cantParseada : cantEfectiva,
          subtotal: !errLinea ? precio * cantParseada : precio * cantEfectiva,
          stockMax: maxStock,
          errorCantidad: errLinea,
        };
      })
    );
  };

  const stepCantidadItem = (idxObjetivo, delta) => {
    setErrorItem(null);
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== idxObjetivo) return it;
        const maxStock = stockPorVariante.get(it.idProductoVari) ?? it.stockMax ?? 1;
        const precio = Number(it.producto?.precio || 0);
        const raw = String(it.cantidadTexto ?? it.cantidad ?? "").trim();
        const base = /^\d+$/.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
        const siguiente = Math.min(Math.max(1, maxStock), Math.max(1, base + delta));
        const errLinea = validarCantidadTexto(String(siguiente), maxStock);

        return {
          ...it,
          cantidad: siguiente,
          cantidadTexto: String(siguiente),
          subtotal: precio * siguiente,
          stockMax: maxStock,
          errorCantidad: errLinea,
        };
      })
    );
  };

  const quitarItem = (idx) => {
    setErrorItem(null);
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const construirPayloadVenta = () => {
    const idMetodoPago = typeof metodoPagoSel === "object" && metodoPagoSel?.id ? metodoPagoSel.id : undefined;
    const estCompletada = listaEstados.find(
      (e) => normalizarNombre(e.nombre) === "completada"
    );
    const itemsLimpios = items.map((it) => ({
      idProductoVari: it.idProductoVari,
      producto: it.producto,
      cantidad: Number(it.cantidad),
      talla: it.talla,
      color: it.color,
      subtotal: Number(it.subtotal),
    }));
    return {
      clienteId: clienteSel?.id,
      cliente: clienteSel,
      idMetodoPago,
      metodoPago: nombreMetodoPago,
      idEstadoComp: estCompletada?.id,
      estadoVenta: estCompletada?.nombre || "Completada",
      observaciones: observaciones.trim() || undefined,
      items: itemsLimpios,
      total,
    };
  };

  const confirmar = async () => {
    if (guardando) return;
    setGuardando(true);
    try {
      await onGuardar(construirPayloadVenta());
    } finally {
      setGuardando(false);
    }
  };

  const pasos = ["Cliente", "Productos", "Pago", "Confirmar"];

  const stepper = (
    <div className="ru-v-stepper">
      {pasos.map((label, idx) => {
        const num = idx + 1;
        return (
          <React.Fragment key={num}>
            <div className="ru-v-step">
              <div className={cx("ru-v-step-circle", paso > num ? "done" : paso === num && "active")}>
                {paso > num ? <Icons.Check width={12} height={12} /> : num}
              </div>
              <span className={cx("ru-v-step-label", paso >= num && "on")}>{label}</span>
            </div>
            {idx < pasos.length - 1 && <div className={cx("ru-v-step-line", paso > num && "filled")} />}
          </React.Fragment>
        );
      })}
    </div>
  );

  return (
    <ModalShell
      eyebrow="NUEVA ORDEN · VENTAS ADMINISTRATIVO"
      title="Registrar Venta"
      onClose={onClose}
      closeOnOverlay={false}
      subheader={stepper}
      footer={
        <>
          {paso > 1 ? (
            <button type="button" className="btn btn-outline" disabled={guardando} onClick={() => setPaso(paso - 1)}>
              Atrás
            </button>
          ) : (
            <button type="button" className="btn btn-outline" disabled={guardando} onClick={onClose}>
              Cancelar
            </button>
          )}
          {paso < 4 ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                (paso === 1 && !clienteSel) ||
                (paso === 2 && (items.length === 0 || hayErroresEnItems)) ||
                (paso === 3 && !metodoPagoSel)
              }
              onClick={() => setPaso(paso + 1)}
            >
              Siguiente
            </button>
          ) : (
            <button type="button" className="btn btn-primary" disabled={guardando} onClick={confirmar}>
              {guardando ? "Registrando..." : "Confirmar venta pagada"}
            </button>
          )}
        </>
      }
    >
      {paso === 1 && (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "10px" }}>
            <p className="ru-v-hint" style={{ margin: 0 }}>
              Selecciona el cliente para esta venta o registra uno nuevo de mostrador.
            </p>
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: "6px 10px", fontSize: "12px", whiteSpace: "nowrap" }}
              onClick={() => {
                setMostrarClienteRapido((prev) => !prev);
                setErrorClienteRapido("");
              }}
            >
              <Icons.Plus width={14} height={14} />
              <span>{mostrarClienteRapido ? "Cerrar registro" : "Nuevo cliente rápido"}</span>
            </button>
          </div>

          {mostrarClienteRapido && (
            <form
              onSubmit={handleRegistrarClienteRapido}
              className="ru-v-add-box"
              style={{ marginBottom: "12px" }}
            >
              <div className="ru-v-add-title">REGISTRO RÁPIDO DE CLIENTE (SIN CUENTA)</div>
              <div className="ru-form-grid">
                <Field label="NOMBRES" required>
                  <input
                    className="ru-form-input"
                    type="text"
                    maxLength={100}
                    placeholder="Ej: Laura Sofía"
                    value={clienteRapidoForm.nombres}
                    onChange={(e) =>
                      setClienteRapidoForm((prev) => ({ ...prev, nombres: e.target.value }))
                    }
                    required
                  />
                </Field>
                <Field label="APELLIDOS">
                  <input
                    className="ru-form-input"
                    type="text"
                    maxLength={100}
                    placeholder="Ej: Gómez Pérez"
                    value={clienteRapidoForm.apellidos}
                    onChange={(e) =>
                      setClienteRapidoForm((prev) => ({ ...prev, apellidos: e.target.value }))
                    }
                  />
                </Field>
                <Field label="DOCUMENTO">
                  <input
                    className="ru-form-input"
                    type="text"
                    maxLength={30}
                    placeholder="Cédula o documento"
                    value={clienteRapidoForm.documento}
                    onChange={(e) =>
                      setClienteRapidoForm((prev) => ({ ...prev, documento: e.target.value }))
                    }
                  />
                </Field>
                <Field label="TELÉFONO">
                  <input
                    className="ru-form-input"
                    type="tel"
                    maxLength={20}
                    placeholder="Ej: 3001234567"
                    value={clienteRapidoForm.telefono}
                    onChange={(e) =>
                      setClienteRapidoForm((prev) => ({ ...prev, telefono: e.target.value }))
                    }
                  />
                </Field>
              </div>
              {errorClienteRapido && (
                <p className="ru-v-field-error" role="alert" style={{ marginTop: "8px" }}>
                  {errorClienteRapido}
                </p>
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "10px" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "6px 12px", fontSize: "12px" }}
                  disabled={guardandoClienteRapido}
                  onClick={() => {
                    setMostrarClienteRapido(false);
                    setErrorClienteRapido("");
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: "6px 12px", fontSize: "12px" }}
                  disabled={guardandoClienteRapido}
                >
                  {guardandoClienteRapido ? "Guardando..." : "Guardar y seleccionar"}
                </button>
              </div>
            </form>
          )}

          <TextInput
            icon={<Icons.Search width={15} height={15} />}
            placeholder="Buscar cliente por nombre, documento o correo..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <div className="ru-v-client-list">
            {clientesFiltrados.map((cl) => {
              const estaSel = clienteSel?.id === cl.id;
              const esGeneral =
                Boolean(cl.esClienteGeneral) ||
                String(cl.email || "").trim().toLowerCase() === "cliente.general@raizurbana.local";
              return (
                <div
                  key={cl.id}
                  className={cx("ru-v-client-row", estaSel && "selected")}
                  onClick={() => setClienteSel(cl)}
                >
                  <div className="ru-v-avatar"><Icons.User width={16} height={16} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                      <span className="ru-v-client-name">{cl.nombre}</span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                        {estaSel && (
                          <span className="ru-v-client-selected-tag">
                            <Icons.Check width={12} height={12} /> Seleccionado
                          </span>
                        )}
                        {esGeneral ? (
                          <span className="ru-v-badge ru-v-badge-green" style={{ fontSize: "11px", padding: "1px 7px" }}>
                            Ventas físicas
                          </span>
                        ) : (
                          cl.rol && (
                            <span className="ru-v-badge ru-v-badge-plain" style={{ fontSize: "11px", padding: "1px 6px" }}>
                              {cl.rol}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                    <span className="ru-v-client-email">
                      {esGeneral
                        ? "Sin acceso web · Cliente para ventas presenciales / mostrador"
                        : [
                            cl.email || "Sin correo registrado",
                            cl.documento ? `Doc: ${cl.documento}` : null,
                            cl.telefono ? `Tel: ${cl.telefono}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                    </span>
                  </div>
                </div>
              );
            })}
            {cargandoAux && <p className="ru-v-hint">Cargando clientes desde PostgreSQL...</p>}
            {!cargandoAux && errorAux && <p className="ru-v-field-error" role="alert">{errorAux}</p>}
            {!cargandoAux && !errorAux && clientesFiltrados.length === 0 && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                <p className="ru-v-hint" style={{ margin: 0 }}>No se encontraron clientes con ese criterio.</p>
                {busqueda && (
                  <button type="button" className="btn btn-outline" style={{ padding: "6px 10px", fontSize: "12px" }} onClick={() => setBusqueda("")}>
                    Limpiar
                  </button>
                )}
              </div>
            )}
          </div>
          {!cargandoAux && !errorAux && !clienteSel && listaClientes.length > 0 && (
            <span className="ru-v-muted" style={{ display: "block", marginTop: "10px" }}>
              * Selecciona un cliente de la lista para habilitar el siguiente paso.
            </span>
          )}
        </>
      )}

      {paso === 2 && (
        <>
          <p className="ru-v-hint">Agrega los productos y ajusta sus cantidades si lo necesitas.</p>
          <div className="ru-v-add-box">
            <div className="ru-v-add-title">AGREGAR PRODUCTO</div>
            <div className="ru-form-grid">
              <Field label="PRODUCTO" required>
                <select
                  className="ru-form-input"
                  value={prodSel?.id || ""}
                  onChange={(e) => handleCambioProducto(e.target.value)}
                  disabled={cargandoAux || productosUnicos.length === 0}
                >
                  {productosUnicos.length === 0 && (
                    <option value="">{cargandoAux ? "Cargando productos..." : "Sin productos disponibles"}</option>
                  )}
                  {productosUnicos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre} — {formatoMoneda(p.precio)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="CANTIDAD" required>
                <div className={cx("ru-v-qty-control full", (cantidadTocada || cantidadInput !== "1") && errorCantidadAgregar && "is-invalid")}>
                  <button
                    type="button"
                    className="ru-v-qty-btn"
                    onClick={() => ajustarCantidadAgregar(-1)}
                    disabled={stockRestante < 1 || (Number(cantidadInput) || 0) <= 1}
                    aria-label="Disminuir cantidad a agregar"
                  >
                    −
                  </button>
                  <input
                    className="ru-v-qty-input"
                    type="text"
                    inputMode="numeric"
                    value={cantidadInput}
                    disabled={stockRestante < 1}
                    onBlur={() => setCantidadTocada(true)}
                    onChange={(e) => {
                      setCantidadTocada(true);
                      setErrorItem(null);
                      setCantidadInput(e.target.value);
                    }}
                    onPaste={(e) => {
                      const pegado = e.clipboardData.getData("text");
                      if (pegado !== undefined) {
                        e.preventDefault();
                        setCantidadTocada(true);
                        setErrorItem(null);
                        setCantidadInput(pegado.trim());
                      }
                    }}
                    aria-invalid={Boolean((cantidadTocada || cantidadInput !== "1") && errorCantidadAgregar)}
                  />
                  <button
                    type="button"
                    className="ru-v-qty-btn"
                    onClick={() => ajustarCantidadAgregar(1)}
                    disabled={stockRestante < 1 || (Number(cantidadInput) || 0) >= stockRestante}
                    aria-label="Aumentar cantidad a agregar"
                  >
                    +
                  </button>
                </div>
                {(cantidadTocada || cantidadInput !== "1") && errorCantidadAgregar && (
                  <span className="ru-v-field-error" role="alert">
                    {errorCantidadAgregar}
                  </span>
                )}
              </Field>
              <Field label="TALLA" required>
                <select className="ru-form-input" value={talla} onChange={(e) => handleCambioTalla(e.target.value)}>
                  {tallasDisponibles.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="COLOR" required>
                <select
                  className="ru-form-input"
                  value={color}
                  onChange={(e) => {
                    setErrorItem(null);
                    setColor(e.target.value);
                  }}
                >
                  {coloresDisponibles.map((co) => (
                    <option key={co} value={co}>{co}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className={cx("ru-v-stock-bar", stockRestante < 1 && "is-empty")}>
              <span>
                Stock disponible: <strong>{stockRestante} und.</strong>
                {cantidadYaAgregada > 0 ? ` (${cantidadYaAgregada} en la orden)` : ""}
              </span>
              <span>
                Precio unitario: <strong>{formatoMoneda(precioUnitario)}</strong>
              </span>
            </div>

            {errorItem && errorItem !== errorCantidadAgregar && (
              <span className="ru-v-field-error" role="alert" style={{ marginBottom: "10px" }}>
                {errorItem}
              </span>
            )}

            <button
              type="button"
              className="btn btn-primary ru-v-block"
              onClick={agregar}
              disabled={stockRestante < 1 || !varianteSel || Boolean(errorCantidadAgregar)}
            >
              <Icons.Plus width={17} height={17} />
              <span>{stockRestante < 1 ? "Agotado (Sin Stock)" : "Agregar producto"}</span>
            </button>
          </div>
          {items.length > 0 ? (
            <>
              <div className="ru-v-summary">
                <ProductosLista
                  items={items}
                  editable
                  stockPorVariante={stockPorVariante}
                  onUpdateQty={actualizarCantidadItem}
                  onStepQty={stepCantidadItem}
                  onRemove={quitarItem}
                />
              </div>
              <div className="ru-v-box-total">
                <span>
                  Total ({items.length} {items.length === 1 ? "producto" : "productos"} · {totalUnidades} und.)
                </span>
                <span>{formatoMoneda(total)}</span>
              </div>
              {hayErroresEnItems && (
                <span className="ru-v-field-error" role="alert" style={{ marginTop: "8px" }}>
                  Corrige las cantidades marcadas en rojo antes de continuar.
                </span>
              )}
            </>
          ) : (
            <span className="ru-v-muted" style={{ display: "block", marginTop: "12px" }}>
              * Agrega al menos un producto para continuar al paso de pago.
            </span>
          )}
        </>
      )}

      {paso === 3 && (
        <>
          <p className="ru-v-hint">Las ventas en tienda física se registran ya pagadas en Efectivo.</p>
          <div className="ru-v-field-label">MÉTODO DE PAGO *</div>
          {listaMetodosPago.length === 0 ? (
            <span className="ru-v-field-error" role="alert">
              El método Efectivo no está activo o no está habilitado para ventas.
            </span>
          ) : (
            <div className="ru-v-payment-grid">
              {listaMetodosPago.map((m) => {
                const nom = typeof m === "string" ? m : m.nombre;
                const idMp = typeof m === "string" ? m : m.id;
                const nroC = typeof m === "object" ? (m.nroCuenta || m.nro_cuenta) : null;
                const isSel = (typeof metodoPagoSel === "object" && metodoPagoSel?.id ? metodoPagoSel.id === idMp : nombreMetodoPago === nom);
                return (
                  <button
                    key={idMp}
                    type="button"
                    className={cx("ru-v-payment-card", isSel && "selected")}
                    onClick={() => setMetodoPagoSel(m)}
                  >
                    <Icons.Card width={16} height={16} />
                    <span>{nom}</span>
                    {nroC && <small style={{ fontSize: "11px", opacity: 0.8, display: "block" }}>{nroC}</small>}
                  </button>
                );
              })}
            </div>
          )}
          <div className="ru-v-info-box" style={{ marginBottom: "14px" }}>
            <span className="ru-v-info-icon"><Icons.Check width={16} height={16} /></span>
            <span>
              La venta se registra <strong>pagada y entregada</strong>: queda <strong>Completada</strong> y
              descuenta el stock. Las ventas con Mercado Pago se crean solas cuando el cliente paga en la tienda online.
            </span>
          </div>
          <Field label="OBSERVACIONES (OPCIONAL)" full>
            <textarea
              className="ru-form-input"
              rows={3}
              maxLength={500}
              placeholder="Ej: Recoge en tienda, nota especial de entrega o referencia interna..."
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value.slice(0, 500))}
            />
            <span className="ru-v-muted" style={{ display: "block", marginTop: "4px", textAlign: "right" }}>
              {observaciones.length}/500
            </span>
          </Field>
        </>
      )}

      {paso === 4 && (
        <>
          <p className="ru-v-hint">Revisa el resumen antes de confirmar la venta.</p>
          <Section>Cliente</Section>
          <ClienteBox cliente={clienteSel} />
          <Section>Productos</Section>
          <div className="ru-v-summary"><ProductosLista items={items} /></div>
          <div className="ru-v-box-total"><span>Total</span><span>{formatoMoneda(total)}</span></div>
          <Section>Pago</Section>
          <div className="ru-v-kv"><span>Método</span><strong>{nombreMetodoPago}</strong></div>
          <div className="ru-v-kv">
            <span>Estado</span>
            <Badge color={ESTADO_VENTA_META.Completada.color}>Completada</Badge>
          </div>
          {observaciones.trim() && (
            <div className="ru-v-readonly" style={{ marginTop: "8px" }}>
              <strong>Observaciones:</strong> {observaciones.trim()}
            </div>
          )}
        </>
      )}
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: VER VENTA (auditoría real, cobro/sync MP y recibo @print)  */
/* ------------------------------------------------------------------ */
export function VerVentaModal({
  venta,
  usuarioActual = null,
  mpSandbox = false,
  onClose,
  onEdit,
}) {
  const puedeEditar = Boolean(onEdit) && esVentaEditable(venta, usuarioActual);
  const motivoNoEditable =
    normalizarNombre(venta?.estadoVenta) === "procesando" && !puedeEditar
      ? obtenerMotivoBloqueoEdicion(venta, usuarioActual)
      : "";

  return (
    <ModalShell
      eyebrow={`DETALLE ${venta.codigo}`}
      title="Consultar Venta"
      onClose={onClose}
      maxWidth="520px"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cerrar</button>
          {puedeEditar && (
            <button type="button" className="btn btn-primary" onClick={onEdit}>Editar venta</button>
          )}
        </>
      }
    >
      <Section>Cliente</Section>
      <ClienteBox cliente={venta.cliente} />

      <Section>Productos</Section>
      <div className="ru-v-summary">
        <ProductosLista items={venta.items || []} />
        <div className="ru-v-product-row total"><span>Total</span><span>{formatoMoneda(venta.total)}</span></div>
      </div>

      <Section>Pago, estado y origen</Section>
      <div className="ru-v-kv plain">
        <span>Origen de registro</span>
        <strong>{obtenerEtiquetaOrigenVenta(venta)}</strong>
      </div>
      <div className="ru-v-kv plain">
        <span>Registrada por</span>
        <strong>
          {venta.empleado
            ? `${venta.empleado.nombre}${venta.empleado.cargo ? ` (${venta.empleado.cargo})` : ""}`
            : "Tienda online (autoservicio)"}
        </strong>
      </div>
      <div className="ru-v-kv plain"><span>Método de pago</span><strong>{venta.metodoPago}</strong></div>
      <div className="ru-v-kv plain">
        <span>Estado venta</span>
        <Badge color={ESTADO_VENTA_META[venta.estadoVenta]?.color}>{venta.estadoVenta}</Badge>
      </div>
      {venta.fechaEntrega && (
        <div className="ru-v-kv plain">
          <span>{venta.estadoVenta === "Completada" ? "Entrega" : "Entrega programada"}</span>
          <strong>
            {venta.estadoVenta === "Completada" ? `Entregada el ${venta.fechaEntrega}` : venta.fechaEntrega}
          </strong>
        </div>
      )}
      {venta.mpPaymentId && (
        <div className="ru-v-kv plain">
          <span>Pago Mercado Pago</span>
          <strong>
            #{venta.mpPaymentId}
            {mpSandbox ? " (prueba)" : ""}
          </strong>
        </div>
      )}

      {venta.motivoCancelacion && (
        <div className="ru-v-cancel-reason-box" style={{ marginTop: "12px" }}>
          <span className="ru-v-cancel-reason-label">MOTIVO DE CANCELACIÓN</span>
          <p>{venta.motivoCancelacion}</p>
        </div>
      )}

      {venta.observaciones && (
        <div className="ru-v-readonly" style={{ marginTop: "10px", whiteSpace: "pre-line" }}>
          <strong style={{ display: "block", marginBottom: "4px", fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
            Observaciones
          </strong>
          {venta.observaciones}
        </div>
      )}

      {motivoNoEditable && (
        <div className="ru-v-info-box" style={{ marginTop: "10px" }}>
          <span className="ru-v-info-icon" style={{ color: "var(--secondary)" }}>
            <Icons.Info width={15} height={15} />
          </span>
          <span>{motivoNoEditable}</span>
        </div>
      )}

      <Section>Historial de auditoría</Section>
      <div className="ru-v-timeline">
        {(venta.historial || []).map((h, i) => {
          const color = resolverColorEvento(h);
          const fechaTexto = formatearFechaHoraBogota(h.fechaHora ?? h.fecha_hora, h.fecha);
          const estAnt = h.estadoAnterior ?? h.estado_anterior;
          const estNuevo = h.estadoNuevo ?? h.estado_nuevo;
          const resp = h.usuarioResponsable ?? h.usuario_responsable;
          return (
            <div key={h.id ?? i} className={cx("ru-v-timeline-item", color)}>
              <div className="ru-v-timeline-icon">{resolverIconoEvento(h)}</div>
              <div className="ru-v-timeline-content">
                <div className="ru-v-timeline-head">
                  <strong>{h.accion}</strong>
                  <small>{fechaTexto}</small>
                </div>
                {estAnt && estNuevo && estAnt !== estNuevo && (
                  <div className="ru-v-timeline-transition">
                    {estAnt} → {estNuevo}
                  </div>
                )}
                {h.detalle && <p className="ru-v-timeline-detail">{h.detalle}</p>}
                {h.motivo && (
                  <p className="ru-v-timeline-motivo">
                    <strong>Motivo:</strong> {h.motivo}
                  </p>
                )}
                {resp && <small className="ru-v-timeline-user">Responsable: {resp}</small>}
              </div>
            </div>
          );
        })}
      </div>

      {venta.fotoComprobante && (
        <>
          <Section>Comprobante de pago</Section>
          <div className="ru-v-info-box" style={{ flexDirection: "column", alignItems: "flex-start", gap: "10px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span className="ru-v-info-icon"><Icons.Check width={16} height={16} /></span>
              <span>
                Comprobante registrado:{" "}
                <a href={venta.fotoComprobante} target="_blank" rel="noreferrer" style={{ color: "inherit", fontWeight: 600 }}>
                  Ver comprobante
                </a>
              </span>
            </div>
            <a href={venta.fotoComprobante} target="_blank" rel="noreferrer" style={{ display: "block" }}>
              <img
                src={venta.fotoComprobante}
                alt={`Comprobante ${venta.codigo}`}
                style={{ maxWidth: "100%", maxHeight: "150px", objectFit: "cover", borderRadius: "8px", display: "block" }}
              />
            </a>
          </div>
        </>
      )}

      <Section>Recibo</Section>
      <div className="ru-v-recibo">
        <div className="ru-v-recibo-brand">RAÍZ URBANA</div>
        <div className="ru-v-recibo-title">Recibo de venta</div>
        <div className="ru-v-recibo-sub">Moda Urbana, Artesanías &amp; Accesorios</div>
        <div className="ru-v-recibo-sub">Fecha: {venta.fecha} · Código #{venta.codigo}</div>

        <div className="ru-v-recibo-block">
          <div className="ru-v-recibo-label">Cliente</div>
          <div className="ru-v-recibo-line"><strong>{venta.cliente?.nombre}</strong></div>
          <div className="ru-v-recibo-line">
            <span className="ru-v-muted">
              {venta.cliente?.email || (venta.cliente?.documento ? `Doc: ${venta.cliente.documento}` : "Venta en mostrador")}
            </span>
          </div>
          {venta.empleado && (
            <div className="ru-v-recibo-line">
              <span className="ru-v-muted">Atendido por: {venta.empleado.nombre}</span>
            </div>
          )}
        </div>

        <div className="ru-v-recibo-block">
          <div className="ru-v-recibo-label">Detalle</div>
          {(venta.items || []).map((it, idx) => (
            <div key={idx} className="ru-v-recibo-line">
              <span>{it.producto?.nombre} <span className="ru-v-muted">({it.talla}, {it.color}) x{it.cantidad}</span></span>
              <strong>{formatoMoneda(it.subtotal)}</strong>
            </div>
          ))}
        </div>

        <div className="ru-v-recibo-total"><span>TOTAL</span><span>{formatoMoneda(venta.total)}</span></div>
        <div className="ru-v-recibo-meta">
          <span>Método: <strong>{venta.metodoPago}</strong></span>
          <span>Estado: <strong>{venta.estadoVenta}</strong></span>
        </div>
        {venta.mpPaymentId && (
          <div className="ru-v-recibo-sub" style={{ marginTop: "6px" }}>
            Ref. Mercado Pago: #{venta.mpPaymentId}
          </div>
        )}
        <div className="ru-v-recibo-footer">Código: <strong>{venta.codigo}</strong> · ¡Gracias por su compra!</div>
      </div>

      <button type="button" className="btn btn-outline ru-v-block ru-v-no-print" onClick={() => window.print()}>
        <Icons.Print width={17} height={17} />
        <span>Imprimir recibo</span>
      </button>
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: EDITAR VENTA                                               */
/*  Solo ventas en Procesando (ya pagadas, pendientes de entrega).    */
/*  Edita únicamente las notas y la fecha de entrega.                 */
/* ------------------------------------------------------------------ */
export function EditarVentaModal({ venta, usuarioActual = null, onClose, onSave }) {
  const motivoBloqueo = obtenerMotivoBloqueoEdicion(venta, usuarioActual);
  const bloqueada = Boolean(motivoBloqueo);
  const hoy = obtenerHoyBogotaISO();

  const fechaOriginal = String(venta.fechaEntrega || "").slice(0, 10);
  const obsOriginal = String(venta.observaciones || "");
  const [fechaEntrega, setFechaEntrega] = useState(fechaOriginal);
  const [observaciones, setObservaciones] = useState(obsOriginal);
  const [guardando, setGuardando] = useState(false);

  // Se permite conservar una fecha ya guardada aunque sea anterior a hoy
  const errorFecha =
    fechaEntrega && fechaEntrega !== fechaOriginal && fechaEntrega < hoy
      ? "La fecha de entrega no puede ser anterior a hoy."
      : "";
  const hayCambios = fechaEntrega !== fechaOriginal || observaciones.trim() !== obsOriginal.trim();

  const guardar = async () => {
    if (bloqueada || guardando || errorFecha || !hayCambios) return;
    setGuardando(true);
    try {
      await onSave({
        ...venta,
        fechaEntrega: fechaEntrega || null,
        observaciones: observaciones.trim(),
      });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <ModalShell
      eyebrow={`EDITAR ${venta.codigo}`}
      title="Editar Venta"
      onClose={onClose}
      maxWidth="520px"
      footer={
        <>
          <button type="button" className="btn btn-outline" disabled={guardando} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={bloqueada || guardando || Boolean(errorFecha) || !hayCambios}
            onClick={guardar}
          >
            {guardando ? "Guardando..." : "Guardar cambios"}
          </button>
        </>
      }
    >
      {bloqueada ? (
        <div className="ru-v-info-box">
          <span className="ru-v-info-icon"><Icons.Info width={15} height={15} /></span>
          <span>{motivoBloqueo}</span>
        </div>
      ) : (
        <div className="ru-v-info-box">
          <span className="ru-v-info-icon"><Icons.Info width={15} height={15} /></span>
          <span>
            Esta venta ya está <strong>pagada</strong>: los productos, cantidades y método de pago no se
            modifican. Solo puedes cambiar la fecha de entrega y las notas.
          </span>
        </div>
      )}

      <Section>Cliente</Section>
      <ClienteBox cliente={venta.cliente} />

      <Section>Productos</Section>
      <div className="ru-v-summary">
        <ProductosLista items={venta.items || []} />
        <div className="ru-v-product-row total"><span>Total</span><span>{formatoMoneda(venta.total)}</span></div>
      </div>
      <div className="ru-v-kv plain"><span>Método de pago</span><strong>{venta.metodoPago}</strong></div>

      <Section>Entrega</Section>
      <Field label="FECHA DE ENTREGA" full>
        <input
          type="date"
          className="ru-form-input"
          min={hoy}
          value={fechaEntrega}
          disabled={bloqueada}
          onChange={(e) => setFechaEntrega(e.target.value)}
        />
        {errorFecha && <span className="ru-v-field-error" role="alert">{errorFecha}</span>}
      </Field>
      <Field label="NOTAS (OPCIONAL)" full>
        <textarea
          className="ru-form-input"
          rows={3}
          maxLength={500}
          disabled={bloqueada}
          placeholder="Ej: Entregar en portería, llamar antes de llegar..."
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value.slice(0, 500))}
        />
        <span className="ru-v-muted" style={{ display: "block", marginTop: "4px", textAlign: "right" }}>
          {observaciones.length}/500
        </span>
      </Field>
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
export function ConfirmarAvanceEstadoModal({ venta, accionRapida, onClose, onConfirm }) {
  const opciones = useMemo(() => accionRapida?.estadosDestino || [], [accionRapida]);
  const [seleccion, setSeleccion] = useState(
    () => accionRapida?.estadoPorDefecto || opciones[0] || ""
  );
  const [procesando, setProcesando] = useState(false);

  const handleConfirmar = async () => {
    if (!seleccion || procesando) return;
    setProcesando(true);
    try {
      await onConfirm({
        ...venta,
        estadoVenta: seleccion,
      });
    } finally {
      setProcesando(false);
    }
  };

  return (
    <ModalShell
      eyebrow={`VENTA ${venta.codigo} · AVANZAR ESTADO`}
      title={opciones.length === 1 ? "Confirmar entrega y cierre" : "Avanzar estado de la venta"}
      onClose={onClose}
      maxWidth="460px"
      footer={
        <>
          <button type="button" className="btn btn-outline" disabled={procesando} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!seleccion || procesando}
            onClick={handleConfirmar}
          >
            {procesando
              ? "Aplicando..."
              : seleccion === "Completada"
              ? "Sí, completar venta"
              : `Sí, pasar a ${seleccion}`}
          </button>
        </>
      }
    >
      <div className="ru-v-kv plain" style={{ marginBottom: "8px" }}>
        <span>Cliente</span>
        <strong>{venta.cliente?.nombre}</strong>
      </div>
      <div className="ru-v-kv plain" style={{ marginBottom: "8px" }}>
        <span>Total · Método</span>
        <strong>{formatoMoneda(venta.total)} · {venta.metodoPago}</strong>
      </div>
      <div className="ru-v-kv plain" style={{ marginBottom: "14px" }}>
        <span>Estado actual</span>
        <Badge color={ESTADO_VENTA_META[venta.estadoVenta]?.color || "gray"}>{venta.estadoVenta}</Badge>
      </div>

      {opciones.length === 1 ? (
        <div className="ru-v-info-box">
          <span className="ru-v-info-icon"><Icons.CheckCircle width={18} height={18} /></span>
          <span>
            Confirma que el pedido <strong>#{venta.codigo}</strong> (ya pagado) fue entregado: pasará a <strong>Completada</strong>
            {venta.fechaEntrega ? "" : <> con fecha de entrega <strong>{obtenerHoyBogotaISO()}</strong></>}. Esta acción quedará registrada en el historial de auditoría.
          </span>
        </div>
      ) : (
        <div className="ru-v-status-list">
          {opciones.map((key) => {
            const data = ESTADO_VENTA_META[key] || {
              color: "green",
              desc: `Avanzar a ${key}`,
            };
            return (
              <div
                key={key}
                className={cx("ru-v-status-row", seleccion === key && "selected")}
                onClick={() => setSeleccion(key)}
              >
                <span className="ru-v-status-main">
                  <span className={cx("ru-v-status-dot", data.color)} />
                  <span className="ru-v-status-name">{key}</span>
                  <span className="ru-v-status-desc">{data.desc}</span>
                </span>
                {seleccion === key && (
                  <span className="ru-v-status-check"><Icons.Check width={10} height={10} /></span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: CANCELACIÓN / ANULACIÓN CON MOTIVO OBLIGATORIO             */
/*  - Procesando: cancelar con motivo (devuelve el stock).            */
/*  - Completada: solo anulación de Administrador, Efectivo, mismo día.*/
/*  - Pagada con Mercado Pago: aviso de reembolso.                    */
/* ------------------------------------------------------------------ */
export function CancelarVentaModal({
  venta,
  puedeCancelarVentas = false,
  usuarioActual = null,
  onClose,
  onConfirm,
}) {
  const [motivo, setMotivo] = useState("");
  const [errorMotivo, setErrorMotivo] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const bloqueoCancelacion = obtenerMotivoBloqueoCancelacion(venta, puedeCancelarVentas, usuarioActual);
  const estaBloqueada = Boolean(bloqueoCancelacion);
  const esAnulacion = normalizarNombre(venta.estadoVenta) === "completada";
  const pagadaConMP = fuePagadaPorMercadoPago(venta);
  const verbo = esAnulacion ? "anular" : "cancelar";

  const motivoLimpio = motivo.replace(/\s+/g, " ").trim();
  const motivoValido = motivoLimpio.length >= MIN_LONGITUD_MOTIVO_CANCELACION && motivoLimpio.length <= 300;

  const handleConfirmar = async () => {
    if (estaBloqueada || submitting) return;
    if (motivoLimpio.length < MIN_LONGITUD_MOTIVO_CANCELACION) {
      setErrorMotivo(
        `Ingresa un motivo obligatorio de al menos ${MIN_LONGITUD_MOTIVO_CANCELACION} caracteres.`
      );
      return;
    }
    setSubmitting(true);
    setErrorMotivo("");
    try {
      await onConfirm(motivoLimpio);
    } catch (err) {
      setErrorMotivo(err.message || `No se pudo ${verbo} la venta.`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      eyebrow={`VENTA ${venta.codigo} · ${esAnulacion ? "ANULACIÓN ADMINISTRATIVA" : "CANCELACIÓN AUDITADA"}`}
      title={estaBloqueada ? "Cancelación restringida" : esAnulacion ? "¿Anular Venta?" : "¿Cancelar Venta?"}
      onClose={onClose}
      closeOnOverlay={!submitting}
      maxWidth="500px"
      footer={
        estaBloqueada ? (
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Entendido
          </button>
        ) : (
          <>
            <button type="button" className="btn btn-outline" disabled={submitting} onClick={onClose}>
              No, conservar
            </button>
            <button
              type="button"
              className="btn btn-destructive"
              disabled={!motivoValido || submitting}
              onClick={handleConfirmar}
            >
              {submitting
                ? esAnulacion ? "Anulando..." : "Cancelando..."
                : esAnulacion ? "Sí, anular venta" : "Sí, cancelar venta"}
            </button>
          </>
        )
      }
    >
      <div className="ru-v-kv plain" style={{ marginBottom: "8px" }}>
        <span>Cliente</span>
        <strong>{venta.cliente?.nombre}</strong>
      </div>
      <div className="ru-v-kv plain" style={{ marginBottom: "14px" }}>
        <span>Total · Método · Estado</span>
        <strong>{formatoMoneda(venta.total)} · {venta.metodoPago} · {venta.estadoVenta}</strong>
      </div>

      {estaBloqueada ? (
        <div className="ru-v-warning-box" style={{ flexDirection: "column", alignItems: "flex-start", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
            <Icons.Ban width={16} height={16} />
            <span>No es posible cancelar esta venta</span>
          </div>
          <p style={{ margin: 0 }}>{bloqueoCancelacion}</p>
        </div>
      ) : (
        <>
          {pagadaConMP && (
            <div className="ru-v-warning-box" style={{ marginBottom: "14px" }}>
              <span>
                <strong>Recuerda hacer el reembolso en Mercado Pago.</strong>{" "}
                {venta.mpPaymentId
                  ? `Busca el pago #${venta.mpPaymentId} en tu panel de Mercado Pago y emite el reembolso al cliente.`
                  : "Esta venta se pagó con Mercado Pago: emite el reembolso desde tu panel de Mercado Pago."}
              </span>
            </div>
          )}

          {esAnulacion && (
            <div className="ru-v-info-box" style={{ marginBottom: "14px" }}>
              <span className="ru-v-info-icon"><Icons.Info width={15} height={15} /></span>
              <span>
                Anulación administrativa: solo se permite el mismo día de la venta en efectivo. Quedará
                registrada en el historial con tu nombre.
              </span>
            </div>
          )}

          <p className="ru-v-hint" style={{ marginBottom: "10px" }}>
            Al {verbo} la venta <strong>#{venta.codigo}</strong> se reintegrarán las existencias al inventario y el motivo quedará guardado en las observaciones y el historial de auditoría.
          </p>

          <div className="ru-v-quick-chips">
            {MOTIVOS_CANCELACION_RAPIDOS.map((chip) => (
              <button
                key={chip}
                type="button"
                className={cx("ru-v-chip", motivo === chip && "is-active")}
                onClick={() => {
                  setMotivo(chip);
                  setErrorMotivo("");
                }}
              >
                {chip}
              </button>
            ))}
          </div>

          <Field label={esAnulacion ? "MOTIVO DE ANULACIÓN" : "MOTIVO DE CANCELACIÓN"} required full>
            <textarea
              className={cx("ru-form-input", errorMotivo && "is-invalid")}
              rows={3}
              maxLength={300}
              placeholder={`Explica claramente por qué se va a ${verbo} esta venta (mínimo 5 caracteres)...`}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value.slice(0, 300));
                if (errorMotivo) setErrorMotivo("");
              }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "4px" }}>
              <span className="ru-v-field-error" style={{ margin: 0 }}>
                {errorMotivo}
              </span>
              <span className="ru-v-muted">{motivo.length}/300</span>
            </div>
          </Field>
        </>
      )}
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL LEGADO: CAMBIAR ESTADO (mantenido por compatibilidad)       */
/* ------------------------------------------------------------------ */
export function CambiarEstadoModal({ venta, onClose, onSave }) {
  const transicionesValidas = useMemo(
    () => obtenerTransicionesValidas(venta).filter((e) => normalizarNombre(e) !== "cancelada"),
    [venta]
  );
  const accionRapida = useMemo(
    () =>
      transicionesValidas.length > 0
        ? {
            estadosDestino: transicionesValidas,
            estadoPorDefecto: transicionesValidas.includes("Completada")
              ? "Completada"
              : transicionesValidas[0],
          }
        : null,
    [transicionesValidas]
  );

  if (!accionRapida) {
    return (
      <ModalShell eyebrow={`VENTA ${venta.codigo}`} title="Estado de la venta" onClose={onClose} maxWidth="440px">
        <div className="ru-v-info-box">
          <span className="ru-v-info-icon"><Icons.Info width={16} height={16} /></span>
          <span>La venta está en estado <strong>{venta.estadoVenta}</strong> y no admite avances manuales.</span>
        </div>
      </ModalShell>
    );
  }

  return (
    <ConfirmarAvanceEstadoModal
      venta={venta}
      accionRapida={accionRapida}
      onClose={onClose}
      onConfirm={onSave}
    />
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: REGISTRAR DEVOLUCIÓN (Unificado con módulo Devoluciones)   */
/* ------------------------------------------------------------------ */
export function RegistrarDevolucionModal({ venta, onClose, onDevolucionExitosa }) {
  return (
    <DevolucionFormModal
      isOpen
      mode="registrar"
      venta={venta}
      onClose={onClose}
      onSuccess={onDevolucionExitosa}
    />
  );
}
