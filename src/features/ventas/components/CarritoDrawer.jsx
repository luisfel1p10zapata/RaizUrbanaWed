import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';

import useCarrito from '../../../hooks/useCarrito';
import {
  consultarSesion,
  obtenerToken,
} from '../../usuarios/services/authService';
import {
  guardarCarritoLocal,
  guardarRetornoAuth,
  resolverFotoItemCarrito,
} from '../utils/carritoStorage';
import ImagenProductoCarrito from './ImagenProductoCarrito';
import './CarritoDrawer.css';

const formatCOP = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;

const calcularItemsPorPaginaDrawer = () => {
  if (typeof window === 'undefined') return 3;
  const h = window.innerHeight;
  if (h <= 680) return 2;
  if (h <= 880) return 3;
  return 4;
};

export default function CarritoDrawer() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const {
    drawerAbierto,
    cerrarDrawer,
    items,
    cargando,
    sesionActiva,
    catalogByProduct,
    totalItems,
    subtotal,
    actualizarCantidad,
    cambiarVariante,
    eliminarItem,
    vaciarCarrito,
  } = useCarrito();

  const [aviso, setAviso] = useState(null);
  const [verificandoCheckout, setVerificandoCheckout] = useState(false);
  const [drawerPage, setDrawerPage] = useState(1);
  const [drawerPerPage, setDrawerPerPage] = useState(calcularItemsPorPaginaDrawer);

  useEffect(() => {
    const alRedimensionar = () => setDrawerPerPage(calcularItemsPorPaginaDrawer());
    window.addEventListener('resize', alRedimensionar);
    return () => window.removeEventListener('resize', alRedimensionar);
  }, []);

  const totalDrawerPages = Math.max(1, Math.ceil(items.length / drawerPerPage));
  const safeDrawerPage = Math.min(drawerPage, totalDrawerPages);
  const itemsVisibles = useMemo(() => {
    const inicio = (safeDrawerPage - 1) * drawerPerPage;
    return items.slice(inicio, inicio + drawerPerPage);
  }, [items, safeDrawerPage, drawerPerPage]);

  const handleCerrarDrawer = () => {
    setAviso(null);
    setDrawerPage(1);
    cerrarDrawer();
  };

  // Cerrar el drawer automáticamente al entrar a rutas de checkout o autenticación
  useEffect(() => {
    if (
      drawerAbierto &&
      (pathname === '/carrito' ||
        pathname === '/checkout' ||
        pathname.startsWith('/cuenta/inicio-sesion') ||
        pathname.startsWith('/cuenta/registro'))
    ) {
      cerrarDrawer();
    }
  }, [pathname, drawerAbierto, cerrarDrawer]);

  // Tecla Escape + bloqueo de scroll del documento mientras el drawer está abierto
  useEffect(() => {
    if (!drawerAbierto) return undefined;

    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const alPresionarTecla = (evento) => {
      if (evento.key === 'Escape') {
        setAviso(null);
        cerrarDrawer();
      }
    };

    document.addEventListener('keydown', alPresionarTecla);
    return () => {
      document.body.style.overflow = overflowPrevio;
      document.removeEventListener('keydown', alPresionarTecla);
    };
  }, [drawerAbierto, cerrarDrawer]);

  if (!drawerAbierto) return null;

  const handleQty = async (item, delta) => {
    setAviso(null);
    const res = await actualizarCantidad(item, delta);
    if (res && !res.ok && res.message) {
      setAviso({ tipo: res.type || 'warning', texto: res.message });
    }
  };

  const handleVariant = async (item, field, value) => {
    setAviso(null);
    const res = await cambiarVariante(item, field, value);
    if (res && !res.ok && res.message) {
      setAviso({ tipo: res.type || 'warning', texto: res.message });
    } else if (res?.warning?.message) {
      setAviso({ tipo: 'warning', texto: res.warning.message });
    }
  };

  const handleRemove = async (item) => {
    setAviso(null);
    const res = await eliminarItem(item);
    if (res && !res.ok && res.message) {
      setAviso({ tipo: 'error', texto: res.message });
    }
  };

  const handleVaciar = async () => {
    setAviso(null);
    const res = await vaciarCarrito();
    if (res && !res.ok && res.message) {
      setAviso({ tipo: 'error', texto: res.message });
    }
  };

  const handleFinalizarCompra = async () => {
    if (items.length === 0 || verificandoCheckout) return;

    setAviso(null);
    setVerificandoCheckout(true);

    try {
      let autenticado = sesionActiva && Boolean(obtenerToken());

      if (!autenticado && obtenerToken()) {
        try {
          const usuario = await consultarSesion();
          autenticado = Boolean(usuario);
        } catch {
          autenticado = false;
        }
      }

      if (!autenticado) {
        // Conservar intacto el carrito en localStorage y guardar intención de ir al Checkout
        guardarCarritoLocal(items);
        guardarRetornoAuth('/checkout');
        handleCerrarDrawer();
        navigate('/cuenta/inicio-sesion', {
          state: { desde: '/checkout', motivoCarrito: true },
        });
        return;
      }

      handleCerrarDrawer();
      navigate('/checkout');
    } finally {
      setVerificandoCheckout(false);
    }
  };

  const handleIrAlCatalogo = () => {
    handleCerrarDrawer();
    navigate('/catalogo');
  };

  const drawerMarkup = (
    <div
      className="ru-cart-drawer-backdrop"
      onClick={handleCerrarDrawer}
      role="presentation"
    >
      <aside
        className="ru-cart-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Carrito de compras"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado */}
        <header className="ru-cart-drawer__header">
          <div className="ru-cart-drawer__heading">
            <span className="ru-cart-drawer__eyebrow">Bolsa de compra</span>
            <div className="ru-cart-drawer__title-row">
              <h2 className="ru-cart-drawer__title">Tu Carrito</h2>
              <span className="ru-cart-drawer__count">
                {totalItems} {totalItems === 1 ? 'artículo' : 'artículos'}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="ru-cart-drawer__close"
            onClick={handleCerrarDrawer}
            aria-label="Cerrar carrito"
          >
            <X size={19} />
          </button>
        </header>

        {/* Aviso inline (stock / errores) */}
        {aviso && (
          <div
            className={`ru-cart-drawer__alert ru-cart-drawer__alert--${aviso.tipo}`}
            role="alert"
          >
            <AlertCircle size={16} aria-hidden="true" />
            <span>{aviso.texto}</span>
            <button
              type="button"
              onClick={() => setAviso(null)}
              aria-label="Cerrar aviso"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Lista de productos */}
        <div className="ru-cart-drawer__body">
          {cargando && items.length === 0 ? (
            <div className="ru-cart-drawer__empty">
              <div className="ru-cart-drawer__empty-icon">
                <ShoppingBag size={26} strokeWidth={1.6} />
              </div>
              <p className="ru-cart-drawer__empty-title">Cargando tu bolsa...</p>
            </div>
          ) : items.length === 0 ? (
            <div className="ru-cart-drawer__empty">
              <div className="ru-cart-drawer__empty-icon">
                <ShoppingBag size={28} strokeWidth={1.6} />
              </div>
              <p className="ru-cart-drawer__empty-title">Tu carrito está vacío</p>
              <p className="ru-cart-drawer__empty-text">
                Explora nuestra colección y agrega tus prendas y accesorios favoritos.
              </p>
              <button
                type="button"
                className="ru-cart-drawer__btn ru-cart-drawer__btn--primary"
                onClick={handleIrAlCatalogo}
              >
                <ShoppingBag size={16} />
                Explorar catálogo
              </button>
            </div>
          ) : (
            <>
              <div className="ru-cart-drawer__list">
                {itemsVisibles.map((item) => {
                  const fotoMostrar = resolverFotoItemCarrito(item, catalogByProduct);
                  const prod = catalogByProduct.find((p) => p.id === item.idProducto);
                  const coloresProd = prod
                    ? Array.from(new Set(prod.variantes.map((v) => v.color)))
                    : [];
                  const tallasProd = prod
                    ? Array.from(
                        new Set(
                          prod.variantes
                            .filter((v) => v.color === item.color)
                            .map((v) => v.talla)
                        )
                      )
                    : [];
                  const tieneSelectores = coloresProd.length > 1 || tallasProd.length > 1;
                  const stockDisp = Number(item.stock || 0);
                  const stockBajo = stockDisp <= 3;
                  const cantActual = Number(item.cantidad || 1);
                  const precioUnit = Number(item.precio || 0);

                  return (
                    <article
                      key={item.idDetCarrito || `vari-${item.idProductoVari}`}
                      className="ru-cart-drawer__item"
                    >
                      <div className="ru-cart-drawer__thumb">
                        <ImagenProductoCarrito
                          key={fotoMostrar || `drawer-${item.idProductoVari}`}
                          src={fotoMostrar}
                          alt={item.nombre}
                          iconSize={20}
                        />
                      </div>

                      <div className="ru-cart-drawer__info">
                        <div className="ru-cart-drawer__item-top">
                          <h3 className="ru-cart-drawer__item-name">{item.nombre}</h3>
                          <button
                            type="button"
                            className="ru-cart-drawer__remove"
                            onClick={() => handleRemove(item)}
                            aria-label={`Eliminar ${item.nombre}`}
                            title="Eliminar producto"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>

                        {tieneSelectores ? (
                          <div className="ru-cart-drawer__variants">
                            <label className="ru-cart-drawer__variant-select">
                              <span>Color</span>
                              <select
                                value={item.color}
                                onChange={(e) => handleVariant(item, 'color', e.target.value)}
                              >
                                {coloresProd.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="ru-cart-drawer__variant-select">
                              <span>Talla</span>
                              <select
                                value={item.talla}
                                onChange={(e) => handleVariant(item, 'talla', e.target.value)}
                              >
                                {tallasProd.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        ) : (
                          <p className="ru-cart-drawer__meta">
                            Talla {item.talla} · {item.color}
                          </p>
                        )}

                        <div className="ru-cart-drawer__item-bottom">
                          <div className="ru-cart-drawer__qty-col">
                            <div className="ru-cart-drawer__stepper">
                              <button
                                type="button"
                                onClick={() => handleQty(item, -1)}
                                disabled={cantActual <= 1}
                                aria-label={`Disminuir cantidad de ${item.nombre}`}
                              >
                                <Minus size={13} />
                              </button>
                              <span>{cantActual}</span>
                              <button
                                type="button"
                                onClick={() => handleQty(item, 1)}
                                disabled={cantActual >= stockDisp}
                                aria-label={`Aumentar cantidad de ${item.nombre}`}
                                title={
                                  cantActual >= stockDisp
                                    ? `Stock máximo: ${stockDisp}`
                                    : 'Aumentar cantidad'
                                }
                              >
                                <Plus size={13} />
                              </button>
                            </div>
                            <span className={`ru-cart-drawer__stock${stockBajo ? ' is-low' : ''}`}>
                              Disp. {stockDisp} und.
                            </span>
                          </div>

                          <div className="ru-cart-drawer__pricing">
                            <span className="ru-cart-drawer__unit">
                              {formatCOP(precioUnit)} c/u
                            </span>
                            <strong className="ru-cart-drawer__line-total">
                              {formatCOP(precioUnit * cantActual)}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {totalDrawerPages > 1 && (
                <div className="ru-cart-drawer__pager">
                  <span className="ru-cart-drawer__pager-info">
                    {(safeDrawerPage - 1) * drawerPerPage + 1}–
                    {Math.min(safeDrawerPage * drawerPerPage, items.length)} de {items.length}
                  </span>
                  <div className="ru-cart-drawer__pager-controls">
                    <button
                      type="button"
                      disabled={safeDrawerPage <= 1}
                      onClick={() => setDrawerPage((p) => Math.max(1, p - 1))}
                      aria-label="Artículos anteriores"
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <span>
                      {safeDrawerPage} / {totalDrawerPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeDrawerPage >= totalDrawerPages}
                      onClick={() => setDrawerPage((p) => Math.min(totalDrawerPages, p + 1))}
                      aria-label="Artículos siguientes"
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pie fijo con subtotal y acciones */}
        <footer className="ru-cart-drawer__footer">
          {items.length > 0 && (
            <>
              <div className="ru-cart-drawer__summary">
                <div>
                  <span className="ru-cart-drawer__subtotal-label">Subtotal</span>
                  <span className="ru-cart-drawer__subtotal-sub">
                    {totalItems} {totalItems === 1 ? 'producto' : 'productos'}
                  </span>
                </div>
                <strong className="ru-cart-drawer__subtotal-value">
                  {formatCOP(subtotal)}
                </strong>
              </div>

              {!sesionActiva && (
                <p className="ru-cart-drawer__guest-note">
                  Te pediremos iniciar sesión o registrarte al finalizar la compra. Tus productos se conservarán.
                </p>
              )}
            </>
          )}

          <div className="ru-cart-drawer__actions">
            {items.length > 0 && (
              <button
                type="button"
                className="ru-cart-drawer__btn ru-cart-drawer__btn--primary"
                disabled={verificandoCheckout || cargando}
                onClick={handleFinalizarCompra}
              >
                <span>
                  {verificandoCheckout ? 'Verificando...' : 'Finalizar compra'}
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              className="ru-cart-drawer__btn ru-cart-drawer__btn--secondary"
              onClick={handleCerrarDrawer}
            >
              Seguir comprando
            </button>
          </div>

          {items.length > 0 && (
            <button
              type="button"
              className="ru-cart-drawer__clear"
              onClick={handleVaciar}
            >
              Vaciar carrito
            </button>
          )}
        </footer>
      </aside>
    </div>
  );

  if (typeof document === 'undefined') return drawerMarkup;
  return createPortal(drawerMarkup, document.body);
}
