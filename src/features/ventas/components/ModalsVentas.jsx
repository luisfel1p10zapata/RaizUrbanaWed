import React, { useState, useEffect, useMemo } from "react";
import { Icons } from "../../../components/ui/Icons";
import "../styles/ModalsVentas.css";
import { listarMotivos, crearDevolucion } from "../../../services/devolucionesService";
import { obtenerAuxiliaresVenta } from "../services/ventasService";
import {
  ESTADO_VENTA_META,
  ESTADO_PAGO_META,
  formatoMoneda,
} from "../../../data/dataVentas";
import {
  esMetodoEfectivo,
  esMetodoMercadoPago,
  esMetodoPermitidoPanel,
  esVentaDevolvible,
  esVentaEditable,
  fuePagadaPorMercadoPago,
  normalizarNombre,
  obtenerEstadoPagoDerivado,
  obtenerHoyBogotaISO,
  obtenerTransicionesValidas,
  tienePagoMPIniciadoOAprobado,
} from "../utils/ventasRules";

const cx = (...args) => args.flat().filter(Boolean).join(" ");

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

const ProductosLista = ({
  items = [],
  onRemove,
  onUpdateQty,
  onStepQty,
  stockPorVariante,
  editable = false,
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
                title="Eliminar producto"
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
/*  MODAL: REGISTRAR VENTA (Sincronizado con PostgreSQL / Supabase)   */
/* ------------------------------------------------------------------ */
export function RegistrarVentaModal({ onClose, onGuardar, onGuardarYPagarMP }) {
  const [paso, setPaso] = useState(1);

  // Auxiliares maestros 100% reales desde PostgreSQL / Supabase (sin datos mock)
  const [listaClientes, setListaClientes] = useState([]);
  const [listaMetodosPago, setListaMetodosPago] = useState([]);
  const [listaVariantes, setListaVariantes] = useState([]);
  const [listaEstados, setListaEstados] = useState([]);
  const [cargandoAux, setCargandoAux] = useState(true);
  const [errorAux, setErrorAux] = useState("");

  const [clienteSel, setClienteSel] = useState(null);
  const [busqueda, setBusqueda] = useState("");
  const [items, setItems] = useState([]);
  const [metodoPagoSel, setMetodoPagoSel] = useState(null);
  const [procesandoMP, setProcesandoMP] = useState(false);
  const [errorMP, setErrorMP] = useState("");
  const [prodId, setProdId] = useState("");
  const [cantidadInput, setCantidadInput] = useState("1");
  const [cantidadTocada, setCantidadTocada] = useState(false);
  const [talla, setTalla] = useState("");
  const [color, setColor] = useState("");
  const [errorItem, setErrorItem] = useState(null);

  // Cargar clientes activos, métodos de pago permitidos, estados y variantes activas desde la BD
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

  // Agrupar catálogo real de productos desde las variantes de la BD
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

  // Producto seleccionado actualmente
  const prodSel = useMemo(() => {
    if (productosUnicos.length === 0) return null;
    return productosUnicos.find((p) => p.id === Number(prodId)) || productosUnicos[0];
  }, [productosUnicos, prodId]);

  // Tallas disponibles para el producto seleccionado
  const tallasDisponibles = useMemo(() => {
    if (!prodSel) return [];
    return Array.from(new Set(prodSel.variantes.map((v) => v.talla)));
  }, [prodSel]);

  // Colores disponibles para la talla seleccionada
  const coloresDisponibles = useMemo(() => {
    if (!prodSel) return [];
    const filtrados = prodSel.variantes.filter((v) => !talla || v.talla === talla);
    return Array.from(new Set(filtrados.map((v) => v.color)));
  }, [prodSel, talla]);

  // Variante específica que concuerda con producto, talla y color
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
  const estadoPago = obtenerEstadoPagoDerivado("Pendiente");

  const clientesFiltrados = useMemo(() => {
    const q = normalizarNombre(busqueda);
    if (!q) return listaClientes;
    return listaClientes.filter((cl) =>
      normalizarNombre(`${cl.nombre || ""} ${cl.email || ""} ${cl.documento || ""} ${cl.rol || ""}`).includes(q)
    );
  }, [listaClientes, busqueda]);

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
    const estPendiente = listaEstados.find(
      (e) => normalizarNombre(e.nombre) === "pendiente"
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
      idEstadoComp: estPendiente?.id,
      estadoVenta: estPendiente?.nombre || "Pendiente",
      items: itemsLimpios,
      total,
    };
  };

  const confirmar = () => {
    onGuardar(construirPayloadVenta());
  };

  const confirmarYPagarMP = async () => {
    if (!onGuardarYPagarMP || procesandoMP) return;
    setProcesandoMP(true);
    setErrorMP("");
    try {
      await onGuardarYPagarMP(construirPayloadVenta());
    } catch (err) {
      setErrorMP(err.message || "No se pudo iniciar el pago con Mercado Pago.");
    } finally {
      setProcesandoMP(false);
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
      eyebrow="NUEVA ORDEN"
      title="Registrar Venta"
      onClose={onClose}
      closeOnOverlay={false}
      subheader={stepper}
      footer={
        <>
          {paso > 1 ? (
            <button type="button" className="btn btn-outline" disabled={procesandoMP} onClick={() => setPaso(paso - 1)}>
              Atrás
            </button>
          ) : (
            <button type="button" className="btn btn-outline" disabled={procesandoMP} onClick={onClose}>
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
            <>
              {onGuardarYPagarMP && esMetodoMercadoPago(nombreMetodoPago) && (
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={procesandoMP}
                  onClick={confirmarYPagarMP}
                >
                  <Icons.Card width={16} height={16} />
                  <span>{procesandoMP ? "Abriendo Mercado Pago..." : "Pagar con Mercado Pago"}</span>
                </button>
              )}
              <button type="button" className="btn btn-primary" disabled={procesandoMP} onClick={confirmar}>
                Confirmar venta
              </button>
            </>
          )}
        </>
      }
    >
      {paso === 1 && (
        <>
          <p className="ru-v-hint">Selecciona el cliente para esta venta.</p>
          <TextInput
            icon={<Icons.Search width={15} height={15} />}
            placeholder="Buscar cliente por nombre, email o documento..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
          <div className="ru-v-client-list">
            {clientesFiltrados.map((cl) => {
              const estaSel = clienteSel?.id === cl.id;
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
                        {cl.rol && (
                          <span className="ru-v-badge ru-v-badge-plain" style={{ fontSize: "11px", padding: "1px 6px" }}>
                            {cl.rol}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="ru-v-client-email">
                      {cl.email} {cl.documento ? `· CC: ${cl.documento}` : ""}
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
          <p className="ru-v-hint">Selecciona el método de pago para esta venta (Efectivo o Mercado Pago).</p>
          <div className="ru-v-field-label">MÉTODO DE PAGO *</div>
          {listaMetodosPago.length === 0 ? (
            <span className="ru-v-field-error" role="alert">
              No hay métodos de pago permitidos activos (Efectivo o Mercado Pago) en el sistema.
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
          <div className="ru-v-info-box">
            <span className="ru-v-info-icon"><Icons.Check width={16} height={16} /></span>
            {esMetodoEfectivo(nombreMetodoPago) ? (
              <span>La venta en Efectivo se registra en estado <strong>Pendiente</strong> hasta confirmar pago y entrega.</span>
            ) : (
              <span>La venta con Mercado Pago se registra en estado <strong>Pendiente</strong> y pasará automáticamente a <strong>Procesando (Pagado)</strong> cuando se confirme el pago.</span>
            )}
          </div>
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
            <span>Estado inicial</span>
            <Badge color={ESTADO_VENTA_META.Pendiente.color}>Pendiente</Badge>
          </div>
          <div className="ru-v-kv">
            <span>Estado pago</span>
            <Badge color={ESTADO_PAGO_META[estadoPago]}>{estadoPago}</Badge>
          </div>
          {errorMP && (
            <p className="ru-v-hint" style={{ color: "#ef4444", marginTop: "10px" }}>
              {errorMP}
            </p>
          )}
        </>
      )}
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: VER VENTA (incluye el recibo)                              */
/* ------------------------------------------------------------------ */
export function VerVentaModal({ venta, onClose, onEdit, onPagarMP }) {
  const [procesandoMP, setProcesandoMP] = useState(false);
  const [errorMP, setErrorMP] = useState("");

  const puedeEditar = Boolean(onEdit) && esVentaEditable(venta);
  const puedeCobrarMP =
    Boolean(onPagarMP) &&
    normalizarNombre(venta.estadoVenta) === "pendiente" &&
    venta.estadoPago !== "Pagado" &&
    esMetodoMercadoPago(venta.metodoPago);

  const iniciarCobroMP = async () => {
    if (!onPagarMP || procesandoMP) return;
    setProcesandoMP(true);
    setErrorMP("");
    try {
      await onPagarMP(venta);
    } catch (err) {
      setErrorMP(err.message || "No se pudo generar el enlace de pago en Mercado Pago.");
    } finally {
      setProcesandoMP(false);
    }
  };

  return (
    <ModalShell
      eyebrow={`DETALLE ${venta.codigo}`}
      title="Consultar Venta"
      onClose={onClose}
      maxWidth="480px"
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

      <Section>Método de pago y estado</Section>
      <div className="ru-v-kv plain"><span>Método de pago</span><strong>{venta.metodoPago}</strong></div>
      <div className="ru-v-kv plain">
        <span>Estado venta</span>
        <Badge color={ESTADO_VENTA_META[venta.estadoVenta]?.color}>{venta.estadoVenta}</Badge>
      </div>
      <div className="ru-v-kv plain">
        <span>Estado pago</span>
        <Badge color={ESTADO_PAGO_META[venta.estadoPago]}>{venta.estadoPago}</Badge>
      </div>

      <Section>Historial</Section>
      <div className="ru-v-timeline">
        {(venta.historial || []).map((h, i) => (
          <div key={i} className={cx("ru-v-timeline-item", h.color || "blue")}>
            <div className="ru-v-timeline-icon">
              {h.accion === "Creado" ? <Icons.Plus width={13} height={13} /> : <Icons.Pencil width={13} height={13} />}
            </div>
            <div><strong>{h.accion}</strong><small>{h.fecha}</small></div>
          </div>
        ))}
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
      {puedeCobrarMP && (
        <div style={{ marginTop: "10px" }}>
          <button
            type="button"
            className="btn btn-primary ru-v-block"
            disabled={procesandoMP}
            onClick={iniciarCobroMP}
          >
            <Icons.Card width={17} height={17} />
            <span>
              {procesandoMP
                ? "Generando enlace en Mercado Pago..."
                : "Cobrar con Mercado Pago (Prueba)"}
            </span>
          </button>
          {errorMP && (
            <p className="ru-v-hint" style={{ color: "#ef4444", marginTop: "6px" }}>
              {errorMP}
            </p>
          )}
        </div>
      )}
      {venta.fechaEntrega && (
        <div className="ru-v-kv plain">
          <span>Entrega</span>
          <strong>Entregada el {venta.fechaEntrega}</strong>
        </div>
      )}
      {(venta.mpPaymentId || venta.mpStatus || venta.mpPreferenceId) && (
        <div className="ru-v-kv plain">
          <span>Referencia Mercado Pago</span>
          <strong>
            {venta.mpPaymentId ? `Pago #${venta.mpPaymentId}` : "Preferencia generada"}
            {venta.mpStatus ? ` (${venta.mpStatus})` : ""}
          </strong>
        </div>
      )}

      <Section>Recibo</Section>
      <div className="ru-v-recibo">
        <div className="ru-v-recibo-title">Recibo de venta</div>
        <div className="ru-v-recibo-sub">Artesanías &amp; Accesorios</div>
        <div className="ru-v-recibo-sub">Fecha: {venta.fecha}</div>

        <div className="ru-v-recibo-block">
          <div className="ru-v-recibo-label">Cliente</div>
          <div className="ru-v-recibo-line"><strong>{venta.cliente?.nombre}</strong></div>
          <div className="ru-v-recibo-line"><span className="ru-v-muted">{venta.cliente?.email}</span></div>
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
          <span>Pago: <strong>{venta.estadoPago}</strong></span>
        </div>
        <div className="ru-v-recibo-footer">Código: <strong>{venta.codigo}</strong> · ¡Gracias por su compra!</div>
      </div>

      <button type="button" className="btn btn-outline ru-v-block" onClick={() => window.print()}>
        <Icons.Print width={17} height={17} />
        <span>Imprimir / Descargar</span>
      </button>
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: EDITAR VENTA (Solo en estado Pendiente)                    */
/* ------------------------------------------------------------------ */
export function EditarVentaModal({ venta, onClose, onSave }) {
  const [estadoVenta, setEstadoVenta] = useState(venta.estadoVenta);
  const [metodoPago, setMetodoPago] = useState(venta.metodoPago);

  const [listaMetodosPago, setListaMetodosPago] = useState(() =>
    venta.metodoPago ? [{ id: venta.idMetodoPago || venta.metodoPago, nombre: venta.metodoPago }] : []
  );
  const [listaEstados, setListaEstados] = useState(() =>
    venta.estadoVenta ? [{ id: venta.idEstadoComp || venta.estadoVenta, nombre: venta.estadoVenta }] : []
  );

  const bloqueaMetodoPago = tienePagoMPIniciadoOAprobado(venta);
  const estadoPagoDerivado = obtenerEstadoPagoDerivado(estadoVenta);

  const opcionesEstado = useMemo(() => {
    const validas = obtenerTransicionesValidas(venta, metodoPago);
    return [venta.estadoVenta, ...validas];
  }, [venta, metodoPago]);

  // Cargar métodos de pago permitidos activos (Efectivo y Mercado Pago) y estados válidos
  useEffect(() => {
    let montado = true;
    obtenerAuxiliaresVenta()
      .then((data) => {
        if (!montado || !data) return;
        const permitidos = (Array.isArray(data.metodosPago) ? data.metodosPago : []).filter((m) =>
          esMetodoPermitidoPanel(m?.nombre)
        );
        if (permitidos.length > 0) {
          const existeActual = permitidos.some(
            (m) => normalizarNombre(m.nombre) === normalizarNombre(venta.metodoPago)
          );
          const metodos =
            venta.metodoPago && !existeActual
              ? [
                  ...permitidos,
                  {
                    id: venta.idMetodoPago || `actual-${venta.metodoPago}`,
                    nombre: venta.metodoPago,
                    inactivo: true,
                  },
                ]
              : permitidos;
          setListaMetodosPago(metodos);
        }
        if (Array.isArray(data.estados) && data.estados.length > 0) {
          setListaEstados(data.estados);
        }
      })
      .catch((err) => {
        console.warn("Usando catálogos de respaldo para EditarVentaModal:", err.message);
      });
    return () => {
      montado = false;
    };
  }, [venta.metodoPago, venta.idMetodoPago]);

  const handleCambioMetodo = (nuevoMetodo) => {
    setMetodoPago(nuevoMetodo);
    const permitidas = [venta.estadoVenta, ...obtenerTransicionesValidas(venta, nuevoMetodo)];
    if (!permitidas.includes(estadoVenta)) {
      setEstadoVenta(venta.estadoVenta);
    }
  };

  const cambioMetodo = normalizarNombre(metodoPago) !== normalizarNombre(venta.metodoPago);
  const cambioEstado = normalizarNombre(estadoVenta) !== normalizarNombre(venta.estadoVenta);
  const hayCambios = cambioMetodo || cambioEstado;

  const handleGuardar = () => {
    if (!hayCambios) return;
    const mpObj = listaMetodosPago.find((m) => m.nombre === metodoPago);
    const estObj = listaEstados.find((e) => normalizarNombre(e.nombre) === normalizarNombre(estadoVenta));
    onSave({
      ...venta,
      ...(cambioEstado
        ? {
            idEstadoComp: typeof estObj?.id === "number" ? estObj.id : undefined,
            estadoVenta,
          }
        : {}),
      ...(cambioMetodo
        ? {
            idMetodoPago: typeof mpObj?.id === "number" ? mpObj.id : undefined,
            metodoPago,
          }
        : {}),
    });
  };

  return (
    <ModalShell
      eyebrow={`EDITANDO ${venta.codigo}`}
      title="Editar Venta"
      onClose={onClose}
      maxWidth="500px"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleGuardar}
            disabled={!hayCambios}
          >
            Guardar cambios
          </button>
        </>
      }
    >
      <Section>Cliente</Section>
      <div className="ru-v-readonly">
        {venta.cliente?.nombre} <span className="ru-v-muted">—</span> {venta.cliente?.email}
      </div>

      <Section>Productos</Section>
      <div className="ru-v-summary">
        <ProductosLista items={venta.items || []} />
        <div className="ru-v-product-row total"><span>Total</span><span>{formatoMoneda(venta.total)}</span></div>
      </div>

      <div className="ru-form-grid ru-v-form-top">
        <Field label="ESTADO VENTA" required>
          <select className="ru-form-input" value={estadoVenta} onChange={(e) => setEstadoVenta(e.target.value)}>
            {opcionesEstado.map((nombreEst) => (
              <option key={nombreEst} value={nombreEst}>{nombreEst}</option>
            ))}
          </select>
        </Field>
        <Field label="ESTADO PAGO (SOLO LECTURA)">
          <div className="ru-v-readonly" style={{ display: "flex", alignItems: "center", minHeight: "38px" }}>
            <Badge plain color={ESTADO_PAGO_META[estadoPagoDerivado]}>{estadoPagoDerivado}</Badge>
          </div>
        </Field>
        <Field label="MÉTODO DE PAGO" required full>
          <select
            className="ru-form-input"
            value={metodoPago}
            onChange={(e) => handleCambioMetodo(e.target.value)}
            disabled={bloqueaMetodoPago}
          >
            {listaMetodosPago.map((m) => (
              <option key={m.id || m.nombre} value={m.nombre}>
                {m.nombre}{m.nroCuenta ? ` (${m.nroCuenta})` : ""}{m.inactivo ? " — actual" : ""}
              </option>
            ))}
          </select>
          {bloqueaMetodoPago && (
            <span className="ru-v-hint" style={{ display: "block", marginTop: "6px" }}>
              No se puede cambiar el método de pago porque la venta ya tiene un cobro de Mercado Pago iniciado o aprobado.
            </span>
          )}
        </Field>
      </div>
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: CAMBIAR ESTADO (Solo transiciones válidas)                 */
/* ------------------------------------------------------------------ */
export function CambiarEstadoModal({ venta, onClose, onSave }) {
  const transicionesValidas = useMemo(() => obtenerTransicionesValidas(venta), [venta]);
  const [seleccion, setSeleccion] = useState(() => transicionesValidas[0] || "");
  const [listaEstados, setListaEstados] = useState([]);

  useEffect(() => {
    let montado = true;
    obtenerAuxiliaresVenta()
      .then((data) => {
        if (!montado || !data) return;
        if (Array.isArray(data.estados) && data.estados.length > 0) {
          setListaEstados(data.estados);
        }
      })
      .catch(() => {});
    return () => {
      montado = false;
    };
  }, []);

  const opcionesVisibles = useMemo(
    () =>
      transicionesValidas.map((nombre) => {
        const match = listaEstados.find(
          (e) => normalizarNombre(e.nombre) === normalizarNombre(nombre)
        );
        return { id: match?.id ?? nombre, nombre };
      }),
    [transicionesValidas, listaEstados]
  );

  const esMPPendiente =
    normalizarNombre(venta.estadoVenta) === "pendiente" &&
    esMetodoMercadoPago(venta.metodoPago);
  const esMPProcesando =
    normalizarNombre(venta.estadoVenta) === "procesando" &&
    fuePagadaPorMercadoPago(venta);

  const handleAplicar = () => {
    if (!seleccion || !transicionesValidas.includes(seleccion)) return;
    const estObj = listaEstados.find(
      (e) => normalizarNombre(e.nombre) === normalizarNombre(seleccion)
    );
    onSave({
      ...venta,
      idEstadoComp: typeof estObj?.id === "number" ? estObj.id : undefined,
      estadoVenta: seleccion,
    });
  };

  return (
    <ModalShell
      eyebrow={`VENTA ${venta.codigo}`}
      title="Cambiar Estado"
      onClose={onClose}
      maxWidth="460px"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>Cancelar</button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleAplicar}
            disabled={!seleccion || opcionesVisibles.length === 0}
          >
            Aplicar
          </button>
        </>
      }
    >
      <div className="ru-v-kv plain" style={{ marginBottom: "12px" }}>
        <span>Estado actual</span>
        <Badge color={ESTADO_VENTA_META[venta.estadoVenta]?.color || "gray"}>{venta.estadoVenta}</Badge>
      </div>

      {opcionesVisibles.length === 0 ? (
        <div className="ru-v-info-box">
          <span className="ru-v-info-icon"><Icons.Info width={16} height={16} /></span>
          <span>
            La venta está en estado final <strong>{venta.estadoVenta}</strong> y no admite cambios de estado.
          </span>
        </div>
      ) : (
        <div className="ru-v-status-list">
          {opcionesVisibles.map((est) => {
            const key = est.nombre;
            const data = ESTADO_VENTA_META[key] || {
              color: "blue",
              desc: `Transición hacia ${key}`,
            };
            return (
              <div
                key={est.id || key}
                className={cx("ru-v-status-row", seleccion === key && "selected")}
                onClick={() => setSeleccion(key)}
              >
                <span className="ru-v-status-main">
                  <span className={cx("ru-v-status-dot", data.color)} />
                  <span className="ru-v-status-name">{key}</span>
                  <span className="ru-v-status-desc">{data.desc}</span>
                </span>
                {seleccion === key && <span className="ru-v-status-check"><Icons.Check width={10} height={10} /></span>}
              </div>
            );
          })}
        </div>
      )}

      {esMPPendiente && (
        <p className="ru-v-hint" style={{ marginTop: "12px" }}>
          En ventas con Mercado Pago, el paso a <strong>Procesando</strong> ocurre automáticamente cuando se aprueba el pago (webhook).
        </p>
      )}
      {esMPProcesando && (
        <p className="ru-v-hint" style={{ marginTop: "12px" }}>
          Esta venta fue pagada por Mercado Pago y no puede cancelarse directamente; requiere gestionar un reembolso.
        </p>
      )}
    </ModalShell>
  );
}

/* ------------------------------------------------------------------ */
/*  MODAL: REGISTRAR DEVOLUCIÓN DE UNA VENTA (Solo Completadas)       */
/* ------------------------------------------------------------------ */
export function RegistrarDevolucionModal({ venta, onClose, onDevolucionExitosa }) {
  const [motivos, setMotivos] = useState([]);
  const items = useMemo(() => venta?.items || [], [venta?.items]);
  const [selectedItemIdx, setSelectedItemIdx] = useState(() => {
    const primeroConDisp = items.findIndex((it) => {
      const vend = Number(it.cantidad || 0);
      const dev = Number(it.cantidadDevuelta ?? it.cantidad_devuelta ?? 0);
      return vend - dev > 0;
    });
    return primeroConDisp >= 0 ? primeroConDisp : 0;
  });
  const [cantidad, setCantidad] = useState(1);
  const [idMotivo, setIdMotivo] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [reintegraStock, setReintegraStock] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const ventaEsCompletada = esVentaDevolvible(venta);
  const selectedItem = items[selectedItemIdx] || items[0] || null;
  const idDetVentaSel = Number(selectedItem?.idDetVenta ?? selectedItem?.id_det_venta ?? 0);
  const faltaIdDetVenta = !selectedItem || !Number.isInteger(idDetVentaSel) || idDetVentaSel <= 0;
  const cantidadVendida = selectedItem ? Number(selectedItem.cantidad || 0) : 0;
  const cantidadYaDevuelta = selectedItem
    ? Number(selectedItem.cantidadDevuelta ?? selectedItem.cantidad_devuelta ?? 0)
    : 0;
  const maxCantidad = Math.max(0, cantidadVendida - cantidadYaDevuelta);

  useEffect(() => {
    listarMotivos()
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setMotivos(data);
          setIdMotivo(data[0].id_motivo || data[0].id || "");
        } else {
          const fallback = [
            { id_motivo: 1, nombre: "Talla incorrecta" },
            { id_motivo: 2, nombre: "Defecto de fábrica" },
            { id_motivo: 3, nombre: "Cambio de producto" },
            { id_motivo: 4, nombre: "Insatisfacción con el producto" },
          ];
          setMotivos(fallback);
          setIdMotivo(1);
        }
      })
      .catch(() => {
        const fallback = [
          { id_motivo: 1, nombre: "Talla incorrecta" },
          { id_motivo: 2, nombre: "Defecto de fábrica" },
          { id_motivo: 3, nombre: "Cambio de producto" },
          { id_motivo: 4, nombre: "Insatisfacción con el producto" },
        ];
        setMotivos(fallback);
        setIdMotivo(1);
      });
  }, []);

  const handleSubmit = async () => {
    if (!ventaEsCompletada) {
      setErrorMsg("Solo se pueden registrar devoluciones sobre ventas en estado Completada.");
      return;
    }
    if (!selectedItem) {
      setErrorMsg("No hay productos disponibles para devolver en esta venta.");
      return;
    }
    if (faltaIdDetVenta) {
      setErrorMsg("No se puede registrar la devolución porque falta el identificador del detalle de venta (id_det_venta).");
      return;
    }
    if (maxCantidad <= 0) {
      setErrorMsg("Todas las unidades de este producto ya fueron devueltas.");
      return;
    }
    const cantNum = Number(cantidad);
    if (!Number.isInteger(cantNum) || cantNum < 1 || cantNum > maxCantidad) {
      setErrorMsg(`La cantidad debe ser un entero entre 1 y ${maxCantidad}.`);
      return;
    }
    if (!idMotivo) {
      setErrorMsg("Selecciona un motivo de devolución.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");

    try {
      const payload = {
        id_det_venta: idDetVentaSel,
        cantidad: cantNum,
        fecha_devolucion: obtenerHoyBogotaISO(),
        id_motivo: Number(idMotivo),
        observaciones: observaciones?.trim() || null,
        reintegra_stock: Boolean(reintegraStock),
      };

      await crearDevolucion(payload);
      if (onDevolucionExitosa) {
        onDevolucionExitosa({
          venta,
          item: selectedItem,
          cantidad: cantNum,
        });
      }
      onClose();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || err.message || "Error al procesar la devolución.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell
      eyebrow={`DEVOLUCIÓN · ${venta?.codigo || "VENTA"}`}
      title="Registrar Devolución"
      onClose={onClose}
      maxWidth="580px"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={submitting}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={submitting || !ventaEsCompletada || !selectedItem || faltaIdDetVenta || maxCantidad <= 0}
          >
            {submitting ? "Procesando..." : "Confirmar devolución"}
          </button>
        </>
      }
    >
      <div style={{ marginBottom: "16px" }}>
        <p className="ru-v-hint">
          Registra la devolución de uno de los productos de esta venta completada. El stock podrá reintegrarse automáticamente al inventario.
        </p>

        <ClienteBox cliente={venta?.cliente} />
      </div>

      {faltaIdDetVenta && (
        <div style={{
          padding: "10px 14px",
          background: "rgba(209, 73, 91, 0.12)",
          border: "1px solid var(--negative)",
          borderRadius: "8px",
          color: "var(--negative)",
          fontSize: "13px",
          marginBottom: "16px"
        }}>
          No se encontró el identificador del detalle de venta (`id_det_venta`) para el producto seleccionado.
        </div>
      )}

      {!faltaIdDetVenta && maxCantidad <= 0 && (
        <div style={{
          padding: "10px 14px",
          background: "rgba(217, 119, 6, 0.12)",
          border: "1px solid var(--warn-amber, #d97706)",
          borderRadius: "8px",
          color: "var(--warn-amber, #d97706)",
          fontSize: "13px",
          marginBottom: "16px"
        }}>
          Ya se devolvieron todas las unidades compradas de este producto ({cantidadYaDevuelta} de {cantidadVendida}).
        </div>
      )}

      {errorMsg && (
        <div style={{
          padding: "10px 14px",
          background: "rgba(209, 73, 91, 0.12)",
          border: "1px solid var(--negative)",
          borderRadius: "8px",
          color: "var(--negative)",
          fontSize: "13px",
          marginBottom: "16px"
        }}>
          {errorMsg}
        </div>
      )}

      <div className="ru-form-grid">
        <Field label="PRODUCTO A DEVOLVER" required full>
          <select
            className="ru-form-input"
            value={selectedItemIdx}
            onChange={(e) => {
              const idx = Number(e.target.value);
              setSelectedItemIdx(idx);
              setErrorMsg("");
              const item = items[idx];
              if (item) {
                const disp = Math.max(
                  0,
                  Number(item.cantidad || 0) - Number(item.cantidadDevuelta ?? item.cantidad_devuelta ?? 0)
                );
                setCantidad(disp > 0 ? Math.min(Math.max(1, cantidad), disp) : 0);
              }
            }}
          >
            {items.map((it, idx) => {
              const vend = Number(it.cantidad || 0);
              const dev = Number(it.cantidadDevuelta ?? it.cantidad_devuelta ?? 0);
              const disp = Math.max(0, vend - dev);
              return (
                <option key={it.idDetVenta ?? it.id_det_venta ?? idx} value={idx}>
                  {it.producto?.nombre} · Talla {it.talla} · {it.color} (Vendidas: {vend} · Devueltas: {dev} · Disp.: {disp})
                </option>
              );
            })}
          </select>
        </Field>

        <Field label="CANTIDAD A DEVOLVER" required>
          <input
            className="ru-form-input"
            type="number"
            min="1"
            max={Math.max(1, maxCantidad)}
            disabled={maxCantidad <= 0 || faltaIdDetVenta}
            value={maxCantidad <= 0 ? 0 : cantidad}
            onChange={(e) => {
              const val = Math.trunc(Number(e.target.value));
              setCantidad(Number.isFinite(val) ? Math.max(1, Math.min(maxCantidad, val)) : 1);
            }}
          />
          <span style={{ fontSize: "11.5px", color: "var(--muted-text)", marginTop: "4px", display: "block" }}>
            Disponible a devolver: {maxCantidad} unid. (vendidas: {cantidadVendida}, ya devueltas: {cantidadYaDevuelta})
          </span>
        </Field>

        <Field label="MOTIVO DE DEVOLUCIÓN" required>
          <select
            className="ru-form-input"
            value={idMotivo}
            onChange={(e) => setIdMotivo(e.target.value)}
          >
            {motivos.map((m) => (
              <option key={m.id_motivo || m.id} value={m.id_motivo || m.id}>
                {m.nombre || m.descripcion}
              </option>
            ))}
          </select>
        </Field>

        <Field label="OBSERVACIONES / JUSTIFICACIÓN" full>
          <textarea
            className="ru-form-input"
            style={{ height: "70px", resize: "vertical" }}
            placeholder="Describe el motivo detallado de la devolución..."
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
          />
        </Field>

        <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", gap: "8px", marginTop: "4px" }}>
          <input
            type="checkbox"
            id="chk-reintegra"
            checked={reintegraStock}
            onChange={(e) => setReintegraStock(e.target.checked)}
            style={{ cursor: "pointer", width: "16px", height: "16px" }}
          />
          <label htmlFor="chk-reintegra" style={{ fontSize: "13px", cursor: "pointer", color: "var(--primary)" }}>
            Reintegrar unidades devueltas automáticamente al inventario
          </label>
        </div>
      </div>
    </ModalShell>
  );
}