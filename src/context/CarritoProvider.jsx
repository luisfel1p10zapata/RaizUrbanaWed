import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import CarritoContext from './CarritoContext';
import {
  EVENTO_SESION_ACTUALIZADA,
  consultarSesion,
  eliminarToken,
  obtenerToken,
} from '../features/usuarios/services/authService';
import {
  actualizarItemCarrito,
  agregarItemCarrito,
  eliminarItemCarrito,
  obtenerAuxiliaresCheckout,
  obtenerCarrito,
  obtenerCatalogoPublico,
  obtenerVariantesPublicas,
  vaciarCarritoApi,
} from '../features/ventas/services/carritoService';
import {
  CLAVE_CARRITO_LOCAL,
  actualizarCantidadLocal,
  agregarItemLocal,
  cambiarVarianteLocal,
  eliminarItemLocal,
  enriquecerCarritoLocalConCatalogo,
  esUrlImagenValida,
  guardarCarritoLocal,
  leerCarritoLocal,
  sincronizarCarritoLocalConServidor,
  vaciarCarritoLocal,
} from '../features/ventas/utils/carritoStorage';
import { esMetodoMercadoPago } from '../features/ventas/utils/ventasRules';

function normalizarFotoPublica(foto) {
  if (typeof foto === 'string') return foto.trim();
  if (foto && typeof foto === 'object') {
    return String(
      foto.url ?? foto.url_foto ?? foto.foto ?? foto.ruta ?? foto.imagen ?? ''
    ).trim();
  }
  return '';
}

function esRegistroActivo(estado) {
  const est = String(estado ?? 'Activo').toLowerCase().trim();
  return est === 'activo' || est === 'true' || est === '1';
}

async function cargarVariantesPublicasNormalizadas() {
  const [resVariantes, resProductos] = await Promise.allSettled([
    obtenerVariantesPublicas(),
    obtenerCatalogoPublico(),
  ]);

  const listaVariantes =
    resVariantes.status === 'fulfilled' && Array.isArray(resVariantes.value)
      ? resVariantes.value
      : [];
  const listaProductos =
    resProductos.status === 'fulfilled' && Array.isArray(resProductos.value)
      ? resProductos.value
      : [];

  const productosPorId = new Map();
  for (const prod of listaProductos) {
    const idProd = Number(prod.id ?? prod.id_producto ?? prod.idProducto ?? 0);
    if (!idProd) continue;
    const galeria = [
      ...(Array.isArray(prod.fotos) ? prod.fotos : []),
      prod.foto,
      prod.imagen,
      prod.fotoProducto,
    ]
      .map(normalizarFotoPublica)
      .filter((url) => esUrlImagenValida(url));

    productosPorId.set(idProd, {
      nombre: prod.nombre || prod.name || 'Producto',
      foto: galeria[0] || '',
      activo: esRegistroActivo(prod.estado),
    });
  }

  return listaVariantes
    .filter((v) => esRegistroActivo(v.estado))
    .map((v) => {
      const idProductoVari = Number(v.id ?? v.idProductoVari ?? v.id_producto_vari ?? 0);
      const idProducto = Number(v.idProducto ?? v.id_producto ?? 0);
      const infoProd = productosPorId.get(idProducto);
      if (infoProd && !infoProd.activo) return null;

      const fotoVari = normalizarFotoPublica(v.foto ?? v.fotoProducto ?? v.foto_producto);
      return {
        idProductoVari,
        idProducto,
        nombre: v.productoNombre || v.nombre || infoProd?.nombre || 'Producto',
        color: v.colorNombre || v.color || 'Único',
        talla: v.tallaNombre || v.talla || 'Única',
        precio: Number(v.precio || 0),
        stock: Math.max(0, Math.trunc(Number(v.stock || 0))),
        fotoProducto: esUrlImagenValida(fotoVari) ? fotoVari : (infoProd?.foto || ''),
      };
    })
    .filter((v) => v && v.idProductoVari > 0);
}

export default function CarritoProvider({ children }) {
  const [drawerAbierto, setDrawerAbierto] = useState(false);
  const [items, setItems] = useState(() => (obtenerToken() ? [] : leerCarritoLocal()));
  const [cargando, setCargando] = useState(false);
  const [sesionActiva, setSesionActiva] = useState(false);
  const [usuarioActual, setUsuarioActual] = useState(null);
  const [variantesCatalogo, setVariantesCatalogo] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);

  const requestSeqRef = useRef(0);
  const variantesPublicasCargadasRef = useRef(false);
  const variantesCatalogoRef = useRef([]);

  const recargarCarrito = useCallback(
    async ({ silencioso = false, forzarCatalogo = false } = {}) => {
      const seq = ++requestSeqRef.current;
      if (!silencioso) setCargando(true);

      try {
        let usuarioSesion = null;

        if (obtenerToken()) {
          try {
            usuarioSesion = await consultarSesion();
          } catch (errorSesion) {
            if (errorSesion?.status === 401) {
              eliminarToken();
              usuarioSesion = null;
            } else {
              throw errorSesion;
            }
          }
        }

        if (seq !== requestSeqRef.current) return null;

        // Modo visitante: 100 % operativo con localStorage y catálogo público
        if (!usuarioSesion) {
          setSesionActiva(false);
          setUsuarioActual(null);
          setPaymentMethods([]);

          const itemsLocales = leerCarritoLocal();
          let variantes = variantesCatalogoRef.current;

          if (forzarCatalogo || !variantesPublicasCargadasRef.current || variantes.length === 0) {
            variantes = await cargarVariantesPublicasNormalizadas().catch(() => variantes);
            if (seq !== requestSeqRef.current) return null;
            variantesPublicasCargadasRef.current = true;
            variantesCatalogoRef.current = variantes;
            setVariantesCatalogo(variantes);
          }

          const enriquecidos = enriquecerCarritoLocalConCatalogo(itemsLocales, variantes);
          if (enriquecidos.length > 0 && JSON.stringify(enriquecidos) !== JSON.stringify(itemsLocales)) {
            guardarCarritoLocal(enriquecidos);
          }
          setItems(enriquecidos);

          return {
            items: enriquecidos,
            sesionActiva: false,
            usuarioActual: null,
            paymentMethods: [],
            resultadoSync: null,
          };
        }

        // Modo autenticado: perfil real, métodos de pago permitidos, stock real y fusión de localStorage
        setSesionActiva(true);

        const auxRes = await obtenerAuxiliaresCheckout();
        if (seq !== requestSeqRef.current) return null;

        const prods = Array.isArray(auxRes?.productos) ? auxRes.productos : [];
        const resultadoSync = await sincronizarCarritoLocalConServidor(prods);
        if (seq !== requestSeqRef.current) return null;

        const carritoRes = resultadoSync?.carrito || (await obtenerCarrito());
        if (seq !== requestSeqRef.current) return null;

        const itemsFinales = Array.isArray(carritoRes?.items) ? carritoRes.items : [];
        const usuario = {
          id: auxRes?.usuarioActual?.id ?? usuarioSesion.id,
          nombre:
            auxRes?.usuarioActual?.nombre ||
            [usuarioSesion.nombres, usuarioSesion.apellidos]
              .filter(Boolean)
              .join(' ')
              .trim() ||
            usuarioSesion.correo ||
            'Cliente',
          email: auxRes?.usuarioActual?.email || usuarioSesion.correo || '',
          documento: auxRes?.usuarioActual?.documento || usuarioSesion.numeroDoc || '',
          tipoDoc: usuarioSesion.tipoDoc || '',
          telefono: usuarioSesion.telefono || '',
          direccion: usuarioSesion.direccion || '',
          rol: auxRes?.usuarioActual?.rol || usuarioSesion.rol || 'Cliente',
        };

        const mpsPermitidos = (Array.isArray(auxRes?.metodosPago) ? auxRes.metodosPago : []).filter(
          // La tienda online solo cobra con Mercado Pago (la venta se crea al aprobarse el pago)
          (m) => esMetodoMercadoPago(m?.nombre)
        );

        variantesPublicasCargadasRef.current = false;
        variantesCatalogoRef.current = prods;
        setItems(itemsFinales);
        setUsuarioActual(usuario);
        setPaymentMethods(mpsPermitidos);
        setVariantesCatalogo(prods);

        return {
          items: itemsFinales,
          sesionActiva: true,
          usuarioActual: usuario,
          paymentMethods: mpsPermitidos,
          resultadoSync,
        };
      } catch (error) {
        if (seq !== requestSeqRef.current) return null;
        if (error?.status === 401) {
          eliminarToken();
          setSesionActiva(false);
          setUsuarioActual(null);
          setPaymentMethods([]);
          const locales = leerCarritoLocal();
          setItems(locales);
          return {
            items: locales,
            sesionActiva: false,
            usuarioActual: null,
            paymentMethods: [],
            resultadoSync: null,
          };
        }
        throw error;
      } finally {
        if (seq === requestSeqRef.current) {
          setCargando(false);
        }
      }
    },
    []
  );

  // Carga inicial silenciosa para mostrar el badge real desde cualquier ruta
  useEffect(() => {
    let activo = true;
    Promise.resolve().then(() => {
      if (activo) {
        recargarCarrito({ silencioso: true }).catch(() => {});
      }
    });
    return () => {
      activo = false;
    };
    // Solo al montar el provider raíz
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-sincronizar al iniciar o cerrar sesión en cualquier vista
  useEffect(() => {
    const alCambiarSesion = () => {
      recargarCarrito({ silencioso: true, forzarCatalogo: true }).catch(() => {});
    };

    const alCambiarStorage = (evento) => {
      if (evento && evento.key && evento.key !== CLAVE_CARRITO_LOCAL) return;
      if (!obtenerToken()) {
        setItems(leerCarritoLocal());
      }
    };

    window.addEventListener(EVENTO_SESION_ACTUALIZADA, alCambiarSesion);
    window.addEventListener('storage', alCambiarStorage);
    return () => {
      window.removeEventListener(EVENTO_SESION_ACTUALIZADA, alCambiarSesion);
      window.removeEventListener('storage', alCambiarStorage);
    };
  }, [recargarCarrito]);

  const abrirDrawer = useCallback(() => {
    setDrawerAbierto(true);
    recargarCarrito({ silencioso: true }).catch(() => {});
  }, [recargarCarrito]);

  const cerrarDrawer = useCallback(() => {
    setDrawerAbierto(false);
  }, []);

  const toggleDrawer = useCallback(() => {
    setDrawerAbierto((prev) => {
      const siguiente = !prev;
      if (siguiente) {
        recargarCarrito({ silencioso: true }).catch(() => {});
      }
      return siguiente;
    });
  }, [recargarCarrito]);

  const catalogByProduct = useMemo(() => {
    const mapa = new Map();
    for (const v of variantesCatalogo) {
      if (!mapa.has(v.idProducto)) {
        mapa.set(v.idProducto, {
          id: v.idProducto,
          name: v.nombre,
          price: v.precio,
          variantes: [],
        });
      }
      mapa.get(v.idProducto).variantes.push(v);
    }
    return Array.from(mapa.values());
  }, [variantesCatalogo]);

  const totalItems = useMemo(
    () => items.reduce((sum, i) => sum + Number(i.cantidad || 0), 0),
    [items]
  );

  const subtotal = useMemo(
    () => items.reduce((sum, i) => sum + Number(i.cantidad || 0) * Number(i.precio || 0), 0),
    [items]
  );

  const agregarProducto = useCallback(async (datosItem) => {
    const idVariante = Number(datosItem?.idProductoVari || 0);
    const cantidad = Math.max(1, Math.trunc(Number(datosItem?.cantidad ?? 1) || 1));

    if (!Number.isInteger(idVariante) || idVariante <= 0) {
      return {
        ok: false,
        titulo: 'Producto no disponible',
        detalle: 'Esta pieza no tiene una variante activa en inventario para agregar al carrito.',
      };
    }

    if (obtenerToken()) {
      try {
        const res = await agregarItemCarrito({
          idProductoVari: idVariante,
          cantidad,
        });
        const nuevos = Array.isArray(res?.items) ? res.items : [];
        setItems(nuevos);
        setSesionActiva(true);
        return {
          ok: true,
          cantidadAgregada: cantidad,
          stockAlcanzado: false,
          items: nuevos,
        };
      } catch (err) {
        if (err?.status === 401) {
          eliminarToken();
          setSesionActiva(false);
        } else {
          return {
            ok: false,
            titulo: 'No se pudo agregar',
            detalle: err.message || 'Verifica el inventario disponible.',
          };
        }
      }
    }

    const resultado = agregarItemLocal({
      ...datosItem,
      idProductoVari: idVariante,
      cantidad,
    });
    setItems(resultado.items);

    if (resultado.cantidadAgregada <= 0) {
      return {
        ok: false,
        stockAlcanzado: true,
        titulo: 'Stock máximo alcanzado',
        detalle: `Ya tienes el máximo disponible (${datosItem.stock ?? 0} und.) de ${datosItem.nombre || 'este producto'} en tu carrito.`,
      };
    }

    return {
      ok: true,
      cantidadAgregada: resultado.cantidadAgregada,
      cantidadFinal: resultado.cantidadFinal,
      stockAlcanzado: resultado.stockAlcanzado,
      items: resultado.items,
    };
  }, []);

  const actualizarCantidad = useCallback(
    async (item, delta) => {
      const nuevaCantidad = Number(item.cantidad) + delta;
      if (nuevaCantidad < 1) return { ok: true };

      const stockMax = Number(item.stock || 0);
      if (nuevaCantidad > stockMax) {
        return {
          ok: false,
          type: 'warning',
          title: 'Stock máximo alcanzado',
          message: `Solo hay ${stockMax} unidad(es) disponibles de "${item.nombre}" (${item.color} / ${item.talla}).`,
        };
      }

      if (!sesionActiva || !obtenerToken()) {
        const resultado = actualizarCantidadLocal(item.idProductoVari, nuevaCantidad, stockMax);
        if (resultado.errorStock) {
          return {
            ok: false,
            type: 'warning',
            title: 'Stock máximo alcanzado',
            message: `Solo hay ${resultado.stockMax} unidad(es) disponibles de "${item.nombre}" (${item.color} / ${item.talla}).`,
          };
        }
        setItems(resultado.items);
        return { ok: true, items: resultado.items };
      }

      try {
        const res = await actualizarItemCarrito(item.idDetCarrito, { cantidad: nuevaCantidad });
        const nuevos = Array.isArray(res?.items) ? res.items : [];
        setItems(nuevos);
        return { ok: true, items: nuevos };
      } catch (err) {
        if (err?.status === 401) {
          eliminarToken();
          setSesionActiva(false);
          const actualizados = guardarCarritoLocal(
            items.map((it) =>
              it.idProductoVari === item.idProductoVari
                ? { ...it, cantidad: nuevaCantidad, subtotal: Number(it.precio) * nuevaCantidad }
                : it
            )
          );
          setItems(actualizados);
          return { ok: true, items: actualizados };
        }
        return {
          ok: false,
          type: 'error',
          title: 'No se pudo actualizar',
          message: err.message || 'No se pudo actualizar la cantidad en la base de datos.',
        };
      }
    },
    [sesionActiva, items]
  );

  const cambiarVariante = useCallback(
    async (item, field, value) => {
      const prod = catalogByProduct.find((p) => p.id === item.idProducto);
      if (!prod) return { ok: true };

      const targetColor = field === 'color' ? value : item.color;
      const targetTalla = field === 'talla' ? value : item.talla;

      const varianteDestino =
        prod.variantes.find((v) => v.color === targetColor && v.talla === targetTalla) ||
        prod.variantes.find((v) => (field === 'color' ? v.color === value : v.talla === value));

      if (!varianteDestino || varianteDestino.idProductoVari === item.idProductoVari) {
        return { ok: true };
      }

      if (!sesionActiva || !obtenerToken()) {
        const resultado = cambiarVarianteLocal(item.idProductoVari, varianteDestino);
        if (resultado.sinStock) {
          return {
            ok: false,
            type: 'warning',
            title: 'Variante sin stock',
            message: `La variante ${varianteDestino.color} / ${varianteDestino.talla} está agotada.`,
          };
        }
        setItems(resultado.items);
        if (resultado.ajustadoPorStock) {
          return {
            ok: true,
            warning: {
              type: 'warning',
              title: 'Cantidad ajustada al stock',
              message: `La cantidad se ajustó al stock máximo disponible (${varianteDestino.stock} und.) para ${varianteDestino.color} / ${varianteDestino.talla}.`,
            },
          };
        }
        return { ok: true, items: resultado.items };
      }

      try {
        const res = await actualizarItemCarrito(item.idDetCarrito, {
          idProductoVari: varianteDestino.idProductoVari,
          cantidad: Math.min(Number(item.cantidad), Math.max(1, Number(varianteDestino.stock || 1))),
        });
        const nuevos = Array.isArray(res?.items) ? res.items : [];
        setItems(nuevos);
        return { ok: true, items: nuevos };
      } catch (err) {
        return {
          ok: false,
          type: 'warning',
          title: 'Variante no disponible',
          message: err.message || 'No se pudo cambiar la variante seleccionada.',
        };
      }
    },
    [catalogByProduct, sesionActiva]
  );

  const eliminarItem = useCallback(
    async (item) => {
      if (!sesionActiva || !obtenerToken()) {
        const restantes = eliminarItemLocal(item.idProductoVari);
        setItems(restantes);
        return { ok: true, items: restantes };
      }

      try {
        const res = await eliminarItemCarrito(item.idDetCarrito);
        const nuevos = Array.isArray(res?.items) ? res.items : [];
        setItems(nuevos);
        return { ok: true, items: nuevos };
      } catch (err) {
        return {
          ok: false,
          type: 'error',
          title: 'Error al eliminar',
          message: err.message || 'No se pudo quitar el producto del carrito.',
        };
      }
    },
    [sesionActiva]
  );

  const vaciarCarrito = useCallback(async () => {
    if (!sesionActiva || !obtenerToken()) {
      const vacio = vaciarCarritoLocal();
      setItems(vacio);
      return { ok: true, items: vacio };
    }

    try {
      const res = await vaciarCarritoApi();
      const nuevos = Array.isArray(res?.items) ? res.items : [];
      setItems(nuevos);
      return { ok: true, items: nuevos };
    } catch (err) {
      return {
        ok: false,
        type: 'error',
        title: 'Error al vaciar',
        message: err.message || 'No se pudo vaciar el carrito.',
      };
    }
  }, [sesionActiva]);

  const valor = useMemo(
    () => ({
      drawerAbierto,
      abrirDrawer,
      cerrarDrawer,
      toggleDrawer,
      items,
      cargando,
      sesionActiva,
      usuarioActual,
      variantesCatalogo,
      catalogByProduct,
      paymentMethods,
      totalItems,
      subtotal,
      total: subtotal,
      recargarCarrito,
      agregarProducto,
      actualizarCantidad,
      cambiarVariante,
      eliminarItem,
      vaciarCarrito,
    }),
    [
      drawerAbierto,
      abrirDrawer,
      cerrarDrawer,
      toggleDrawer,
      items,
      cargando,
      sesionActiva,
      usuarioActual,
      variantesCatalogo,
      catalogByProduct,
      paymentMethods,
      totalItems,
      subtotal,
      recargarCarrito,
      agregarProducto,
      actualizarCantidad,
      cambiarVariante,
      eliminarItem,
      vaciarCarrito,
    ]
  );

  return (
    <CarritoContext.Provider value={valor}>
      {children}
    </CarritoContext.Provider>
  );
}
