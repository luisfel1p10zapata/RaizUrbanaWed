import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
import { obtenerToken } from '../../usuarios/services/authService';
import {
  agregarItemCarrito,
  obtenerCatalogoPublico,
} from '../services/carritoService';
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

/*
 * Clasifica un producto por el nombre de su subcategoría (campo "tipo").
 * En la base de datos, tenis ("Zapato") y bolsos ("Bolso") son subcategorías
 * de Accesorios, por eso se revisan antes que los demás accesorios.
 */
const obtenerCategoriaCatalogo = (tipo) => {
  const t = String(tipo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (['tenis', 'zapat', 'calzado', 'sneaker', 'bota'].some((k) => t.includes(k))) return 'tenis';
  if (['bolso', 'cartera', 'morral', 'mochila', 'billetera', 'rinonera'].some((k) => t.includes(k))) {
    return 'bolsos';
  }
  if (
    ['accesorio', 'pulsera', 'collar', 'cadena', 'reloj', 'manilla', 'cintur', 'bufanda', 'gorra', 'sombrero', 'arete', 'anillo'].some(
      (k) => t.includes(k)
    )
  ) {
    return 'accesorios';
  }
  return 'ropa';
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

const extraerLista = (respuesta) => {
  if (Array.isArray(respuesta)) return respuesta;
  if (!respuesta || typeof respuesta !== 'object') return [];
  const candidata = [
    respuesta.items,
    respuesta.productos,
    respuesta.variantes,
    respuesta.data,
    respuesta.resultados,
    respuesta.registros,
  ].find(Array.isArray);
  return candidata || [];
};

const normalizarFoto = (foto) => {
  if (typeof foto === 'string') return foto.trim();
  if (foto && typeof foto === 'object') {
    return String(
      foto.url ?? foto.url_foto ?? foto.foto ?? foto.ruta ?? foto.imagen ?? ''
    ).trim();
  }
  return '';
};

const normalizarPrecio = (valor) => {
  if (typeof valor === 'number') return Number.isFinite(valor) && valor > 0 ? valor : 0;
  if (typeof valor !== 'string') return 0;
  const limpio = valor.trim().replace(/[^\d.,-]/g, '');
  if (!limpio) return 0;
  const ultimoPunto = limpio.lastIndexOf('.');
  const ultimaComa = limpio.lastIndexOf(',');
  const separadorDecimal = Math.max(ultimoPunto, ultimaComa);
  const normalizado =
    separadorDecimal >= 0 && limpio.length - separadorDecimal - 1 <= 2
      ? limpio.slice(0, separadorDecimal).replace(/[.,]/g, '') + '.' + limpio.slice(separadorDecimal + 1)
      : limpio.replace(/[.,]/g, '');
  const numero = Number(normalizado);
  return Number.isFinite(numero) && numero > 0 ? numero : 0;
};

const formatoPrecio = (valor) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(valor) || 0);

const normalizarPublico = (publico) => {
  const p = String(publico || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (p.includes('nina')) return 'Niña';
  if (p.includes('nino') || p.includes('infantil')) return 'Niño';
  if (p.includes('mujer') || p.includes('dama') || p.includes('femenin')) return 'Mujer';
  if (p.includes('hombre') || p.includes('caballero') || p.includes('masculin')) return 'Hombre';
  return 'Unisex';
};

const obtenerGrupoCategoria = (tipo) => {
  const t = String(tipo || '').toLowerCase();
  if (
    ['accesorio', 'manilla', 'pulsera', 'collar', 'cintur', 'gorra', 'sombrero', 'bufanda', 'bolso', 'cartera', 'reloj'].some((k) =>
      t.includes(k)
    )
  ) {
    return 'ACCESORIO';
  }
  return 'ROPA';
};

const IMAGENES_RESPALDO = {
  Hombre: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=800&q=85',
  Mujer: 'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?auto=format&fit=crop&w=800&q=85',
  Niño: 'https://images.pexels.com/photos/15249960/pexels-photo-15249960.jpeg?auto=compress&cs=tinysrgb&w=800&q=85',
  Niña: 'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=800&q=85',
  Unisex: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=85',
};

const obtenerImagen = (prod) => {
  const galeria = [
    ...(Array.isArray(prod.fotos) ? prod.fotos : []),
    prod.foto,
    prod.imagen,
  ]
    .map(normalizarFoto)
    .filter((url) => /^(https?:\/\/|\/|data:image\/)/i.test(url));

  if (galeria.length > 0) return galeria[0];
  return IMAGENES_RESPALDO[prod.publicoNorm] || IMAGENES_RESPALDO.Unisex;
};

const Catalogo = () => {
  const navigate = useNavigate();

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
        .map((p) => {
          const nombreProdNorm = String(p.nombre || '').trim().toLocaleLowerCase('es');

          const varsEmbebidas = Array.isArray(p.variantes) ? p.variantes : [];
          const varsExternas = listaVariantes.filter((v) => {
            const coincideId =
              v.id_producto != null && String(v.id_producto) === String(p.id);
            const coincideIdCamel =
              v.idProducto != null && String(v.idProducto) === String(p.id);
            const coincideNombre =
              String(v.producto || '').trim().toLocaleLowerCase('es') === nombreProdNorm;
            return coincideId || coincideIdCamel || coincideNombre;
          });

          const todasVariantes =
            varsExternas.length > 0 ? varsExternas : varsEmbebidas;

          const variantesActivas = todasVariantes
            .filter((v) => {
              const est = String(v.estado ?? 'Activo').toLowerCase().trim();
              return est === 'activo' || est === 'true' || est === '1';
            })
            .map((v) => ({
              id: Number(v.id ?? v.id_producto_vari ?? v.idProductoVari ?? 0),
              color: v.color || 'Único',
              talla: v.talla || v.talle || 'Única',
              precio: normalizarPrecio(v.precio),
              stock: Number(v.stock ?? 0),
              foto: normalizarFoto(v.foto),
            }));

          const preciosValidos = variantesActivas
            .map((v) => v.precio)
            .filter((n) => n > 0);
          const precioMin =
            preciosValidos.length > 0
              ? Math.min(...preciosValidos)
              : normalizarPrecio(p.precio);

          const stockTotal = variantesActivas.reduce(
            (acc, v) => acc + Number(v.stock || 0),
            0
          );

          const publicoNorm = normalizarPublico(p.publico);
          const fotosLimpias = [
            ...(Array.isArray(p.fotos) ? p.fotos : []),
            p.foto,
          ]
            .map(normalizarFoto)
            .filter(Boolean);

          return {
            id: p.id,
            nombre: p.nombre,
            tipo: (p.tipo || 'Prenda').toUpperCase(),
            grupoCategoria: obtenerGrupoCategoria(p.tipo),
            categoriaClave: obtenerCategoriaCatalogo(p.tipo),
            publicoNorm,
            precio: precioMin,
            descripcion:
              p.descripcion ||
              'Pieza ligera de confección cuidada con acabados suaves para mayor comodidad.',
            fotos: fotosLimpias,
            foto: fotosLimpias[0] || '',
            variantes: variantesActivas,
            colores: [...new Set(variantesActivas.map((v) => v.color).filter(Boolean))],
            tallas: [...new Set(variantesActivas.map((v) => v.talla).filter(Boolean))],
            stockTotal,
          };
        });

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

  const resolverVariante = (producto, color, talla) => {
    const vars = producto?.variantes || [];
    if (!vars.length) return null;
    return (
      vars.find((v) => v.color === color && v.talla === talla) ||
      vars.find((v) => v.color === color && v.stock > 0) ||
      vars.find((v) => v.color === color) ||
      vars.find((v) => v.stock > 0) ||
      vars[0]
    );
  };

  const abrirDetalle = (producto) => {
    setProductoModal(producto);
    const vari = resolverVariante(producto, producto.colores?.[0], producto.tallas?.[0]);
    setModalColor(vari?.color || producto.colores?.[0] || 'Único');
    setModalTalla(vari?.talla || producto.tallas?.[0] || 'Única');
    setModalCantidad(1);
    setAgregadoOk(false);
  };

  const varianteModal = useMemo(() => {
    if (!productoModal) return null;
    return resolverVariante(productoModal, modalColor, modalTalla);
  }, [productoModal, modalColor, modalTalla]);

  const handleAgregarCarrito = async () => {
    if (!productoModal) return;

    const idVariante = varianteModal?.id || Number(productoModal.id);
    const stockDisponible = varianteModal ? varianteModal.stock : 99;
    const precioUnitario = varianteModal?.precio ?? productoModal.precio;
    const colorSel = varianteModal?.color || modalColor || 'Único';
    const tallaSel = varianteModal?.talla || modalTalla || 'Única';

    if (varianteModal && varianteModal.stock <= 0) return;

    if (obtenerToken() && varianteModal?.id) {
      try {
        await agregarItemCarrito({
          idProductoVari: varianteModal.id,
          cantidad: modalCantidad,
        });
        setAgregadoOk(true);
        setToast({
          titulo: '¡Añadido al carrito!',
          detalle: `${productoModal.nombre} · Talla ${tallaSel} (x${modalCantidad})`,
        });
        setTimeout(() => setAgregadoOk(false), 2000);
      } catch (err) {
        setToast({
          error: true,
          titulo: 'No se pudo agregar',
          detalle: err.message || 'Verifica el inventario disponible.',
        });
      }
      return;
    }

    try {
      const saved = localStorage.getItem('raiz_urbana_carrito');
      const cart = saved ? JSON.parse(saved) : [];
      const idx = cart.findIndex((i) => Number(i.idProductoVari) === Number(idVariante));

      if (idx >= 0) {
        cart[idx].qty = Math.min(stockDisponible, cart[idx].qty + modalCantidad);
      } else {
        cart.push({
          idProductoVari: idVariante,
          productId: String(productoModal.id),
          name: productoModal.nombre,
          color: colorSel,
          talla: tallaSel,
          price: Number(precioUnitario) || 0,
          qty: modalCantidad,
          stock: stockDisponible,
        });
      }

      localStorage.setItem('raiz_urbana_carrito', JSON.stringify(cart));
      window.dispatchEvent(new Event('storage'));
      setAgregadoOk(true);
      setToast({
        titulo: '¡Añadido al carrito!',
        detalle: `${productoModal.nombre} · Talla ${tallaSel} (x${modalCantidad})`,
      });
      setTimeout(() => setAgregadoOk(false), 2000);
    } catch (e) {
      console.error(e);
    }
  };

  const esFavoritoModal = productoModal ? favoritos.includes(productoModal.id) : false;
  const sinStockModal = Boolean(varianteModal && varianteModal.stock <= 0);
  const imagenPrincipalModal = productoModal ? obtenerImagen(productoModal) : '';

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
                <article
                  key={prod.id}
                  className="catalogo-card"
                  onClick={() => abrirDetalle(prod)}
                >
                  <div className="catalogo-card-media">
                    <img
                      src={obtenerImagen(prod)}
                      alt={prod.nombre}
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
                    <span className="catalogo-card-type">{prod.tipo}</span>
                    <h3>{prod.nombre}</h3>
                    <p className="catalogo-card-price">
                      {prod.precio > 0 ? formatoPrecio(prod.precio) : 'Consultar precio'}
                    </p>
                  </div>
                </article>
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
                key={`${productoModal.id}-${varianteModal?.id || 'base'}`}
                src={imagenPrincipalModal}
                alt={productoModal.nombre}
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
                        onClick={() => setModalColor(color)}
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
                        onClick={() => setModalTalla(talla)}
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
          <button type="button" onClick={() => navigate('/carrito')}>
            Ver carrito
          </button>
        </aside>
      )}
    </main>
  );
};

export default Catalogo;