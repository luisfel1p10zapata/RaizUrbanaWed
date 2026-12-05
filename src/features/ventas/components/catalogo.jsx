import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Sparkles,
  ShoppingBag,
  X,
  Check,
  Minus,
  Plus,
  Package,
  Gift,
  Truck,
  Heart,
} from 'lucide-react';
import useCarrito from '../../../hooks/useCarrito';
import { obtenerCatalogoPublico } from '../services/carritoService';
import { esUrlImagenValida } from '../utils/carritoStorage';
import {
  extraerLista,
  formatoPrecio,
  mapearProductoCatalogo,
  IMAGENES_RESPALDO,
  obtenerImagen,
  resolverVariante,
} from '../utils/productosCatalogo';
import { listarProductosApi } from '../../control-de-existencias/services/productoService';
import { listarProductoVariantesApi } from '../../control-de-existencias/services/productoVarianteService';
import ProductRail from './ProductRail';
import './Catalogo.css';

const FILTROS_PUBLICO = ['Todos', 'Hombre', 'Mujer', 'Niño', 'Niña'];

// Categorías de la landing (?categoria=<clave> en la URL)
const CATEGORIAS_CATALOGO = {
  ropa: 'Ropa',
  tenis: 'Tenis',
  bolsos: 'Bolsos',
  accesorios: 'Accesorios',
};

const COLOR_PALETTE = {
  Negro: '#17181c',
  Blanco: '#f8f9fa',
  Rojo: '#d63939',
  Azul: '#1971c2',
  Verde: '#2f9e44',
  Gris: '#868e96',
  Beige: '#e3d5ca',
  Marrón: '#78350f',
  Café: '#78350f',
  Dorado: '#d4af37',
  Plateado: '#ced4da',
};

const DESTACADOS_RESPALDO = [
  {
    id: 'demo-1',
    nombre: 'Chaqueta Urbana Classic',
    tipo: 'CHAQUETA',
    grupoCategoria: 'ROPA',
    publicoNorm: 'Hombre',
    precio: 145000,
    descripcion: 'Chaqueta ligera de corte urbano con acabados resistentes para uso diario.',
    fotos: ['https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=800&q=85'],
    foto: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=800&q=85',
    variantes: [],
    colores: ['Negro'],
    tallas: ['S', 'M', 'L'],
    stockTotal: 10,
  },
  {
    id: 'demo-2',
    nombre: 'Vestido Esencial Lino',
    tipo: 'VESTIDO',
    grupoCategoria: 'ROPA',
    publicoNorm: 'Mujer',
    precio: 118000,
    descripcion: 'Vestido fresco de caída suave confeccionado en pequeñas series.',
    fotos: ['https://images.unsplash.com/photo-1539008835657-9e8e9680c956?auto=format&fit=crop&w=800&q=85'],
    foto: 'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?auto=format&fit=crop&w=800&q=85',
    variantes: [],
    colores: ['Beige'],
    tallas: ['S', 'M', 'L'],
    stockTotal: 8,
  },
  {
    id: 'demo-3',
    nombre: 'Conjunto Urbano Kids',
    tipo: 'CONJUNTO',
    grupoCategoria: 'ROPA',
    publicoNorm: 'Niño',
    precio: 89000,
    descripcion: 'Prenda cómoda y resistente pensada para acompañar cada aventura.',
    fotos: ['https://images.pexels.com/photos/15249960/pexels-photo-15249960.jpeg?auto=compress&cs=tinysrgb&w=800&q=85'],
    foto: 'https://images.pexels.com/photos/15249960/pexels-photo-15249960.jpeg?auto=compress&cs=tinysrgb&w=800&q=85',
    variantes: [],
    colores: ['Azul'],
    tallas: ['6', '8', '10'],
    stockTotal: 12,
  },
  {
    id: 'demo-4',
    nombre: 'Sombrero Canela',
    tipo: 'SOMBRERO',
    grupoCategoria: 'ACCESORIO',
    publicoNorm: 'Niña',
    precio: 56000,
    descripcion: 'Sombrero ligero de ala corta con cinta suave y ajuste interior.',
    fotos: ['https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=800&q=85'],
    foto: 'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=800&q=85',
    variantes: [],
    colores: ['Beige'],
    tallas: ['Única'],
    stockTotal: 6,
  },
  {
    id: 'demo-5',
    nombre: 'Camiseta Básica Studio',
    tipo: 'CAMISETA',
    grupoCategoria: 'ROPA',
    publicoNorm: 'Unisex',
    precio: 68000,
    descripcion: 'Algodón suave de alto gramaje con caída relajada.',
    fotos: ['https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=85'],
    foto: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=85',
    variantes: [],
    colores: ['Blanco'],
    tallas: ['S', 'M', 'L', 'XL'],
    stockTotal: 15,
  },
  {
    id: 'demo-6',
    nombre: 'Gorra Clásica Urbana',
    tipo: 'GORRA',
    grupoCategoria: 'ACCESORIO',
    publicoNorm: 'Unisex',
    precio: 48000,
    descripcion: 'Visera curva con ajuste metálico trasero y bordado sutil.',
    fotos: ['https://images.unsplash.com/photo-1588850561407-ed78c282e89b?auto=format&fit=crop&w=800&q=85'],
    foto: 'https://images.unsplash.com/photo-1588850561407-ed78c282e89b?auto=format&fit=crop&w=800&q=85',
    variantes: [],
    colores: ['Negro'],
    tallas: ['Única'],
    stockTotal: 14,
  },
];

/**
 * Resuelve la imagen de un producto según el color seleccionado.
 * Prioriza la foto específica de la variante de ese color; si no existe, usa la foto principal del producto.
 */
function obtenerImagenPorColor(producto, colorSeleccionado) {
  if (!producto) return '';

  if (colorSeleccionado && Array.isArray(producto.variantes)) {
    const variantesDelColor = producto.variantes.filter(
      (v) =>
        String(v.color || '').trim().toLowerCase() ===
        String(colorSeleccionado).trim().toLowerCase()
    );
    const conFotoValida = variantesDelColor.find((v) => esUrlImagenValida(v.foto));
    if (conFotoValida) {
      return conFotoValida.foto;
    }
  }

  return obtenerImagen(producto);
}

/**
 * Tarjeta individual de producto con selector de color interactivo en la galería.
 */
function TarjetaCatalogo({ prod, onAbrirDetalle }) {
  const coloresDisponibles = useMemo(
    () => (Array.isArray(prod.colores) ? prod.colores.filter(Boolean) : []),
    [prod.colores]
  );

  const [colorActivo, setColorActivo] = useState(
    () => coloresDisponibles[0] || ''
  );

  const varianteColor = useMemo(() => {
    if (!colorActivo) return null;
    return resolverVariante(prod, colorActivo, prod.tallas?.[0]);
  }, [prod, colorActivo]);

  const imagenTarjeta = useMemo(
    () => obtenerImagenPorColor(prod, colorActivo),
    [prod, colorActivo]
  );

  const precioTarjeta = varianteColor?.precio ?? prod.precio;

  return (
    <article
      className="catalogo-card"
      onClick={() => onAbrirDetalle(prod, colorActivo)}
    >
      <div className="catalogo-card-media">
        <img
          key={`${prod.id}-${colorActivo || 'base'}`}
          src={imagenTarjeta}
          alt={`${prod.nombre}${colorActivo ? ` - ${colorActivo}` : ''}`}
          loading="lazy"
          onError={(e) => {
            const respaldo =
              IMAGENES_RESPALDO[prod.publicoNorm] || IMAGENES_RESPALDO.Unisex;
            if (e.currentTarget.src !== respaldo) {
              e.currentTarget.src = respaldo;
            }
          }}
        />
        <span className="catalogo-card-badge">
          {prod.publicoNorm.toUpperCase()} · {prod.grupoCategoria}
        </span>
      </div>

      <div className="catalogo-card-meta">
        <div className="catalogo-card-top-row">
          <span className="catalogo-card-type">{prod.tipo}</span>

          {coloresDisponibles.length > 1 && (
            <div
              className="catalogo-card-swatches"
              role="group"
              aria-label={`Colores disponibles para ${prod.nombre}`}
              onClick={(e) => e.stopPropagation()}
            >
              {coloresDisponibles.map((color) => {
                const seleccionado = colorActivo === color;
                return (
                  <button
                    key={color}
                    type="button"
                    title={color}
                    aria-label={`Ver en color ${color}`}
                    aria-pressed={seleccionado}
                    className={`catalogo-card-swatch ${
                      seleccionado ? 'selected' : ''
                    }`}
                    style={{
                      backgroundColor: COLOR_PALETTE[color] || '#495057',
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setColorActivo(color);
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>

        <h3>{prod.nombre}</h3>
        <p className="catalogo-card-price">
          {precioTarjeta > 0 ? formatoPrecio(precioTarjeta) : 'Consultar precio'}
        </p>
      </div>
    </article>
  );
}

const Catalogo = () => {
  const { agregarProducto, abrirDrawer } = useCarrito();

  const [productosBase, setProductosBase] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtroActivo, setFiltroActivo] = useState('Todos');

  // Filtro por categoría que llega desde la landing (?categoria=ropa|tenis|bolsos|accesorios)
  const [parametrosUrl, setParametrosUrl] = useSearchParams();
  const categoriaParam = parametrosUrl.get('categoria');
  const categoriaActiva = Object.hasOwn(CATEGORIAS_CATALOGO, categoriaParam ?? '')
    ? categoriaParam
    : null;
  const refFiltros = useRef(null);

  const quitarCategoria = () => {
    const siguientes = new URLSearchParams(parametrosUrl);
    siguientes.delete('categoria');
    setParametrosUrl(siguientes, { replace: true });
  };

  // Favoritos persistentes
  const [favoritos, setFavoritos] = useState(() => {
    try {
      const saved = localStorage.getItem('raiz_urbana_favoritos');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleFavorito = (id) => {
    setFavoritos((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        localStorage.setItem('raiz_urbana_favoritos', JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  // Modal de detalle de producto
  const [productoModal, setProductoModal] = useState(null);
  const [modalColor, setModalColor] = useState('');
  const [modalTalla, setModalTalla] = useState('');
  const [modalCantidad, setModalCantidad] = useState(1);
  const [agregadoOk, setAgregadoOk] = useState(false);

  // Notificación flotante
  const [toast, setToast] = useState(null);

  useEffect(() => {
    let activo = true;

    const cargarProductosReales = async () => {
      const [resPublico, resProductos, resVariantes] = await Promise.allSettled([
        obtenerCatalogoPublico(),
        listarProductosApi(),
        listarProductoVariantesApi(),
      ]);

      const productosDesdePublico =
        resPublico.status === 'fulfilled' ? extraerLista(resPublico.value) : [];
      const productosDesdeApi =
        resProductos.status === 'fulfilled' ? extraerLista(resProductos.value) : [];
      const variantesDesdeApi =
        resVariantes.status === 'fulfilled' ? extraerLista(resVariantes.value) : [];

      const listaProductos =
        productosDesdeApi.length > 0 ? productosDesdeApi : productosDesdePublico;
      const listaVariantes = variantesDesdeApi;

      if (!activo) return;

      const mapeados = listaProductos
        .filter((p) => {
          const est = String(p.estado ?? 'Activo').toLowerCase().trim();
          return est === 'activo' || est === 'true' || est === '1';
        })
        .map((p) => mapearProductoCatalogo(p, listaVariantes));

      setProductosBase(mapeados);
      setCargando(false);
    };

    cargarProductosReales().catch((err) => {
      console.error('Error cargando productos de Supabase:', err);
      if (activo) {
        setProductosBase([]);
        setCargando(false);
      }
    });

    return () => {
      activo = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // Cerrar modal con Escape y bloquear scroll de fondo
  useEffect(() => {
    if (!productoModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e) => {
      if (e.key === 'Escape') setProductoModal(null);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [productoModal]);

  const productosFiltrados = useMemo(() => {
    const porPublico =
      filtroActivo === 'Todos'
        ? productosBase
        : productosBase.filter(
            (p) => p.publicoNorm === filtroActivo || p.publicoNorm === 'Unisex'
          );

    if (!categoriaActiva) return porPublico;
    return porPublico.filter((p) => p.categoriaClave === categoriaActiva);
  }, [productosBase, filtroActivo, categoriaActiva]);

  // Al llegar con una categoría, baja hasta los filtros para mostrar el resultado
  useEffect(() => {
    if (!categoriaActiva || cargando) return;
    refFiltros.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [categoriaActiva, cargando]);

  // Productos para el riel colgante superior
  const itemsRiel = useMemo(() => {
    const base = productosBase.length > 0 ? productosBase.slice(0, 7) : DESTACADOS_RESPALDO;
    return base.map((p) => ({
      ...p,
      imagenRender: obtenerImagen(p),
    }));
  }, [productosBase]);

  const abrirDetalle = (producto, colorInicial = null) => {
    setProductoModal(producto);
    const colorElegido = colorInicial || producto.colores?.[0];
    const vari = resolverVariante(producto, colorElegido, producto.tallas?.[0]);
    setModalColor(vari?.color || colorElegido || 'Único');
    setModalTalla(vari?.talla || producto.tallas?.[0] || 'Única');
    setModalCantidad(1);
    setAgregadoOk(false);
  };

  const varianteModal = useMemo(() => {
    if (!productoModal) return null;
    return resolverVariante(productoModal, modalColor, modalTalla);
  }, [productoModal, modalColor, modalTalla]);

  // Al cambiar de color en el modal, cambia también la imagen a la de esa variante/color
  const imagenPrincipalModal = useMemo(() => {
    if (!productoModal) return '';
    if (esUrlImagenValida(varianteModal?.foto)) {
      return varianteModal.foto;
    }
    return obtenerImagenPorColor(productoModal, modalColor);
  }, [productoModal, varianteModal, modalColor]);

  const handleAgregarCarrito = async () => {
    if (!productoModal) return;

    const idVariante = Number(varianteModal?.id || 0);
    const stockDisponible = varianteModal ? Number(varianteModal.stock || 0) : 0;
    const precioUnitario = varianteModal?.precio ?? productoModal.precio;
    const colorSel = varianteModal?.color || modalColor || 'Único';
    const tallaSel = varianteModal?.talla || modalTalla || 'Única';
    const fotoSel = imagenPrincipalModal || obtenerImagen(productoModal);

    if (varianteModal && varianteModal.stock <= 0) return;

    const resultado = await agregarProducto({
      idProductoVari: idVariante,
      idProducto: Number(productoModal.id) || 0,
      nombre: productoModal.nombre,
      color: colorSel,
      talla: tallaSel,
      precio: Number(precioUnitario) || 0,
      cantidad: modalCantidad,
      stock: stockDisponible,
      fotoProducto: fotoSel,
    });

    if (!resultado?.ok) {
      setToast({
        error: true,
        titulo: resultado?.titulo || 'No se pudo agregar',
        detalle: resultado?.detalle || 'Verifica el inventario disponible.',
      });
      return;
    }

    setAgregadoOk(true);
    setToast({
      titulo: '¡Añadido al carrito!',
      detalle: resultado.stockAlcanzado
        ? `${productoModal.nombre} · Se ajustó al stock máximo disponible (${resultado.cantidadFinal} und.)`
        : `${productoModal.nombre} · Talla ${tallaSel} (x${resultado.cantidadAgregada})`,
    });
    setTimeout(() => setAgregadoOk(false), 2000);
  };

  const esFavoritoModal = productoModal ? favoritos.includes(productoModal.id) : false;
  const sinStockModal = Boolean(varianteModal && varianteModal.stock <= 0);

  return (
    <main className="catalogo-page">
      {/* RIEL INTERACTIVO COLGANTE DE PRODUCTOS */}
      <ProductRail
        items={itemsRiel}
        eyebrow="COLECCIÓN DESTACADA · RAÍZ URBANA"
        autoplay={true}
        interval={2600}
        onSelectProduct={(prod) => abrirDetalle(prod)}
      />

      {/* BARRA DE FILTROS */}
      <div className="catalogo-filter-bar" ref={refFiltros}>
        <div className="catalogo-container catalogo-filter-inner">
          <div className="catalogo-pills" role="tablist" aria-label="Filtrar por público">
            {FILTROS_PUBLICO.map((filtro) => (
              <button
                key={filtro}
                type="button"
                role="tab"
                aria-selected={filtroActivo === filtro}
                className={`catalogo-pill ${filtroActivo === filtro ? 'active' : ''}`}
                onClick={() => setFiltroActivo(filtro)}
              >
                {filtro}
              </button>
            ))}
          </div>

          {categoriaActiva && (
            <button
              type="button"
              className="catalogo-pill active catalogo-pill-categoria"
              onClick={quitarCategoria}
              aria-label={`Quitar el filtro de categoría ${CATEGORIAS_CATALOGO[categoriaActiva]}`}
            >
              {CATEGORIAS_CATALOGO[categoriaActiva]}
              <X size={14} aria-hidden="true" />
            </button>
          )}

          <span className="catalogo-count">
            {productosFiltrados.length}{' '}
            {productosFiltrados.length === 1 ? 'PIEZA' : 'PIEZAS'}
          </span>
        </div>
      </div>

      {/* LISTADO DE PRODUCTOS */}
      <section className="catalogo-section">
        <div className="catalogo-container">
          <div className="catalogo-section-header">
            <span className="catalogo-selection-label">
              SELECCIÓN / {filtroActivo.toUpperCase()}
              {categoriaActiva && ` · ${CATEGORIAS_CATALOGO[categoriaActiva].toUpperCase()}`}
            </span>
            <h2>Ropa y accesorios</h2>
          </div>

          {cargando ? (
            <div className="catalogo-empty">
              <Package size={36} />
              <p>Cargando piezas de la colección...</p>
            </div>
          ) : productosFiltrados.length > 0 ? (
            <div className="catalogo-grid">
              {productosFiltrados.map((prod) => (
                <TarjetaCatalogo
                  key={prod.id}
                  prod={prod}
                  onAbrirDetalle={abrirDetalle}
                />
              ))}
            </div>
          ) : (
            <div className="catalogo-empty">
              <Package size={36} />
              <h3>Sin piezas disponibles en esta categoría</h3>
              <p>
                Aún no hay productos activos registrados para {filtroActivo}
                {categoriaActiva && ` en ${CATEGORIAS_CATALOGO[categoriaActiva]}`}.
              </p>
              <button
                type="button"
                className="catalogo-btn-primary"
                onClick={() => {
                  setFiltroActivo('Todos');
                  if (categoriaActiva) quitarCategoria();
                }}
              >
                Ver todas las piezas
              </button>
            </div>
          )}
        </div>
      </section>

      {/* NOTA ARTESANAL INFERIOR */}
      <footer className="catalogo-artisan-note">
        <div className="catalogo-container catalogo-artisan-inner">
          <div className="catalogo-artisan-left">
            <div className="catalogo-artisan-icon">
              <Sparkles size={18} />
            </div>
            <div>
              <h3>Cada pieza es ligeramente distinta.</h3>
              <p>Esa es la belleza de lo hecho a mano.</p>
            </div>
          </div>

          <span className="catalogo-artisan-tag">
            RAÍZ URBANA · EDICIÓN 2026
          </span>
        </div>
      </footer>

      {/* MODAL DETALLE DE PRODUCTO */}
      {productoModal && (
        <div
          className="catalogo-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProductoModal(null);
          }}
          role="dialog"
          aria-modal="true"
          aria-label={productoModal.nombre}
        >
          <div className="catalogo-modal">
            <button
              type="button"
              className="catalogo-modal-close"
              onClick={() => setProductoModal(null)}
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>

            <div className="catalogo-modal-media">
              <img
                key={`${productoModal.id}-${modalColor || 'base'}`}
                src={imagenPrincipalModal}
                alt={`${productoModal.nombre}${modalColor ? ` - ${modalColor}` : ''}`}
                onError={(e) => {
                  const respaldo =
                    IMAGENES_RESPALDO[productoModal.publicoNorm] || IMAGENES_RESPALDO.Unisex;
                  if (e.currentTarget.src !== respaldo) {
                    e.currentTarget.src = respaldo;
                  }
                }}
              />
            </div>

            <div className="catalogo-modal-body">
              <div className="catalogo-modal-top">
                <div className="catalogo-modal-tags">
                  <span className="catalogo-modal-pill">
                    {productoModal.publicoNorm.toUpperCase()} · {productoModal.grupoCategoria}
                  </span>
                  <span className="catalogo-modal-subtag">{productoModal.tipo}</span>
                </div>

                <h2>{productoModal.nombre}</h2>
                <p className="catalogo-modal-price">
                  {formatoPrecio(varianteModal?.precio ?? productoModal.precio)}
                </p>
                <p className="catalogo-modal-desc">{productoModal.descripcion}</p>
              </div>

              {/* 3 TARJETAS DE BENEFICIOS */}
              <div className="catalogo-modal-perks">
                <div className="catalogo-perk-card">
                  <Package size={16} />
                  <span>Diseño local en pequeñas series</span>
                </div>
                <div className="catalogo-perk-card">
                  <Gift size={16} />
                  <span>Empaque de regalo incluido</span>
                </div>
                <div className="catalogo-perk-card">
                  <Truck size={16} />
                  <span>Envíos a toda Colombia</span>
                </div>
              </div>

              {/* COLORES (SI TIENE MÁS DE UNO) */}
              {productoModal.colores.length > 1 && (
                <div className="catalogo-modal-group">
                  <span className="catalogo-field-label">COLOR</span>
                  <div className="catalogo-modal-options">
                    {productoModal.colores.map((color) => (
                      <button
                        key={color}
                        type="button"
                        className={`catalogo-chip ${modalColor === color ? 'selected' : ''}`}
                        onClick={() => {
                          setModalColor(color);
                          setModalCantidad(1);
                        }}
                      >
                        <span
                          className="catalogo-dot"
                          style={{ backgroundColor: COLOR_PALETTE[color] || '#495057' }}
                        />
                        {color}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* FILA TALLA (IZQUIERDA) + CANTIDAD (DERECHA) */}
              <div className="catalogo-modal-selectors">
                <div className="catalogo-modal-group">
                  <span className="catalogo-field-label">TALLA</span>
                  <div className="catalogo-modal-options">
                    {(productoModal.tallas.length > 0 ? productoModal.tallas : ['Única']).map((talla) => (
                      <button
                        key={talla}
                        type="button"
                        className={`catalogo-size ${modalTalla === talla ? 'selected' : ''}`}
                        onClick={() => {
                          setModalTalla(talla);
                          setModalCantidad(1);
                        }}
                      >
                        {talla}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="catalogo-modal-group catalogo-qty-group">
                  <span className="catalogo-field-label">CANTIDAD</span>
                  <div className="catalogo-qty">
                    <button
                      type="button"
                      onClick={() => setModalCantidad((q) => Math.max(1, q - 1))}
                      disabled={modalCantidad <= 1}
                      aria-label="Restar cantidad"
                    >
                      <Minus size={14} />
                    </button>
                    <span>{modalCantidad}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setModalCantidad((q) =>
                          Math.min(varianteModal?.stock || 99, q + 1)
                        )
                      }
                      disabled={sinStockModal || (varianteModal && modalCantidad >= varianteModal.stock)}
                      aria-label="Sumar cantidad"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>
              </div>

              {/* BARRA INFERIOR: BOTÓN AGREGAR + CORAZÓN */}
              <div className="catalogo-modal-actions">
                <button
                  type="button"
                  className="catalogo-btn-primary catalogo-btn-add"
                  onClick={handleAgregarCarrito}
                  disabled={sinStockModal}
                >
                  {agregadoOk ? (
                    <>
                      <Check size={16} /> Añadido · {modalCantidad}
                    </>
                  ) : sinStockModal ? (
                    'Agotado'
                  ) : (
                    <>
                      <ShoppingBag size={16} /> Agregar · {modalCantidad}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className={`catalogo-btn-fav ${esFavoritoModal ? 'active' : ''}`}
                  onClick={() => toggleFavorito(productoModal.id)}
                  aria-label={esFavoritoModal ? 'Quitar de favoritos' : 'Guardar en favoritos'}
                >
                  <Heart
                    size={18}
                    fill={esFavoritoModal ? 'currentColor' : 'none'}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOAST */}
      {toast && (
        <aside className="catalogo-toast" role="status">
          <div>
            <strong>{toast.titulo}</strong>
            <p>{toast.detalle}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setToast(null);
              abrirDrawer();
            }}
          >
            Ver carrito
          </button>
        </aside>
      )}
    </main>
  );
};

export default Catalogo;