/**
 * Utilidades de persistencia local (visitante), fusión con el servidor
 * y ruta de retorno post-autenticación para el Carrito de Compras.
 */

import {
  agregarItemCarrito,
  obtenerCarrito,
} from '../services/carritoService';

export const CLAVE_CARRITO_LOCAL = 'raiz_urbana_carrito';
export const CLAVE_RETORNO_AUTH = 'raiz_urbana_retorno_auth';
export const EVENTO_CARRITO_ACTUALIZADO = 'raiz_urbana_carrito_actualizado';

let promesaSincronizacionActiva = null;

function notificarCambioCarrito() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EVENTO_CARRITO_ACTUALIZADO));
  window.dispatchEvent(new Event('storage'));
}

function normalizarNumeroPositivo(valor, respaldo = 0) {
  const num = Number(valor);
  return Number.isFinite(num) && num >= 0 ? num : respaldo;
}

/**
 * Comprueba que una URL de imagen sea cargable desde el frontend
 * (evita rutas semilla inexistentes como "/img/v1.jpg").
 */
export function esUrlImagenValida(url) {
  if (typeof url !== 'string') return false;
  const limpia = url.trim();
  if (!limpia) return false;
  return /^(https?:\/\/|data:image\/|\/images\/)/i.test(limpia);
}

export function resolverFotoValida(...candidatas) {
  for (const candidata of candidatas) {
    const limpia = String(candidata || '').trim();
    if (esUrlImagenValida(limpia)) return limpia;
  }
  return '';
}

/**
 * Resuelve la mejor imagen disponible para un ítem del carrito o del checkout,
 * consultando como respaldo las variantes cargadas del catálogo.
 */
export function resolverFotoItemCarrito(item, catalogByProduct = []) {
  if (!item) return '';
  const fotoDirecta = resolverFotoValida(item.fotoProducto, item.foto);
  if (fotoDirecta) return fotoDirecta;

  const idProd = Number(item.idProducto ?? item.productId ?? 0);
  const idVari = Number(item.idProductoVari ?? 0);
  const prod = Array.isArray(catalogByProduct)
    ? catalogByProduct.find((p) => Number(p.id) === idProd)
    : null;

  if (!prod || !Array.isArray(prod.variantes)) return '';

  const fotoVariante = prod.variantes.find(
    (v) => Number(v.idProductoVari) === idVari && esUrlImagenValida(v.fotoProducto)
  )?.fotoProducto;
  if (fotoVariante) return fotoVariante;

  const fotoCualquiera = prod.variantes.find((v) =>
    esUrlImagenValida(v.fotoProducto)
  )?.fotoProducto;
  return fotoCualquiera || '';
}

/**
 * Normaliza un ítem guardado en localStorage (soporta formato antiguo de catálogo
 * y formato canónico de Carrito.jsx).
 */
export function normalizarItemLocal(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const idProductoVari = Number(
    raw.idProductoVari ?? raw.id_producto_vari ?? 0
  );
  if (!Number.isInteger(idProductoVari) || idProductoVari <= 0) {
    return null;
  }

  const cantidadRaw = Number(raw.cantidad ?? raw.qty ?? 1);
  const cantidad =
    Number.isFinite(cantidadRaw) && cantidadRaw >= 1
      ? Math.trunc(cantidadRaw)
      : 1;

  const stockRaw = raw.stock ?? raw.stockDisponible;
  const stockNum =
    stockRaw === undefined || stockRaw === null || stockRaw === ''
      ? 99
      : Math.max(0, Math.trunc(normalizarNumeroPositivo(stockRaw, 0)));

  const precio = normalizarNumeroPositivo(raw.precio ?? raw.price ?? 0, 0);
  const idProducto = Number(
    raw.idProducto ?? raw.id_producto ?? raw.productId ?? 0
  );
  const cantidadAcotada =
    stockNum > 0 ? Math.min(cantidad, stockNum) : cantidad;

  return {
    idDetCarrito: `local-${idProductoVari}`,
    idProductoVari,
    idProducto: Number.isFinite(idProducto) && idProducto > 0 ? idProducto : 0,
    nombre: String(raw.nombre ?? raw.name ?? 'Producto').trim() || 'Producto',
    color: String(raw.color ?? 'Único').trim() || 'Único',
    talla: String(raw.talla ?? raw.talle ?? 'Única').trim() || 'Única',
    precio,
    cantidad: cantidadAcotada,
    stock: stockNum,
    subtotal: precio * cantidadAcotada,
    fotoProducto: resolverFotoValida(raw.fotoProducto, raw.foto),
  };
}

/**
 * Fusiona ítems duplicados por idProductoVari respetando el stock disponible.
 */
function deduplicarItemsLocales(lista) {
  const mapa = new Map();

  for (const entrada of lista) {
    const item = normalizarItemLocal(entrada);
    if (!item) continue;

    if (!mapa.has(item.idProductoVari)) {
      mapa.set(item.idProductoVari, item);
      continue;
    }

    const previo = mapa.get(item.idProductoVari);
    const stockMax = Math.max(previo.stock, item.stock);
    const suma = previo.cantidad + item.cantidad;
    const cantidadFinal = stockMax > 0 ? Math.min(stockMax, suma) : suma;

    mapa.set(item.idProductoVari, {
      ...previo,
      ...item,
      stock: stockMax,
      cantidad: cantidadFinal,
      subtotal: (item.precio || previo.precio) * cantidadFinal,
      fotoProducto: item.fotoProducto || previo.fotoProducto,
    });
  }

  return Array.from(mapa.values());
}

/**
 * Lee el carrito del visitante desde localStorage.
 */
export function leerCarritoLocal() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CLAVE_CARRITO_LOCAL);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return deduplicarItemsLocales(parsed);
  } catch {
    return [];
  }
}

/**
 * Guarda el carrito del visitante en localStorage y notifica a los listeners.
 */
export function guardarCarritoLocal(items = []) {
  if (typeof window === 'undefined') return [];
  const normalizados = deduplicarItemsLocales(Array.isArray(items) ? items : []);
  try {
    if (normalizados.length === 0) {
      window.localStorage.removeItem(CLAVE_CARRITO_LOCAL);
    } else {
      window.localStorage.setItem(
        CLAVE_CARRITO_LOCAL,
        JSON.stringify(normalizados)
      );
    }
    notificarCambioCarrito();
  } catch (error) {
    console.error('No se pudo guardar el carrito local:', error);
  }
  return normalizados;
}

/**
 * Vacía completamente el carrito del visitante en localStorage.
 */
export function vaciarCarritoLocal() {
  if (typeof window === 'undefined') return [];
  try {
    window.localStorage.removeItem(CLAVE_CARRITO_LOCAL);
    notificarCambioCarrito();
  } catch (error) {
    console.error('No se pudo vaciar el carrito local:', error);
  }
  return [];
}

/**
 * Agrega un producto al carrito del visitante respetando el stock máximo.
 */
export function agregarItemLocal(datosItem) {
  const nuevo = normalizarItemLocal(datosItem);
  if (!nuevo) {
    return {
      items: leerCarritoLocal(),
      cantidadAgregada: 0,
      stockAlcanzado: false,
      cantidadFinal: 0,
    };
  }

  const actuales = leerCarritoLocal();
  const idx = actuales.findIndex(
    (it) => it.idProductoVari === nuevo.idProductoVari
  );

  if (idx >= 0) {
    const existente = actuales[idx];
    const stockMax = nuevo.stock > 0 ? nuevo.stock : existente.stock;

    if (stockMax <= 0 || existente.cantidad >= stockMax) {
      return {
        items: actuales,
        cantidadAgregada: 0,
        stockAlcanzado: true,
        cantidadFinal: existente.cantidad,
      };
    }

    const cantidadFinal = Math.min(stockMax, existente.cantidad + nuevo.cantidad);
    const cantidadAgregada = cantidadFinal - existente.cantidad;
    const stockAlcanzado = existente.cantidad + nuevo.cantidad > stockMax;

    const actualizados = actuales.map((it, i) =>
      i === idx
        ? {
            ...it,
            nombre: nuevo.nombre || it.nombre,
            color: nuevo.color || it.color,
            talla: nuevo.talla || it.talla,
            precio: nuevo.precio || it.precio,
            idProducto: nuevo.idProducto || it.idProducto,
            fotoProducto: nuevo.fotoProducto || it.fotoProducto,
            stock: stockMax,
            cantidad: cantidadFinal,
            subtotal: (nuevo.precio || it.precio) * cantidadFinal,
          }
        : it
    );

    const guardados = guardarCarritoLocal(actualizados);
    return {
      items: guardados,
      cantidadAgregada,
      stockAlcanzado,
      cantidadFinal,
    };
  }

  if (nuevo.stock <= 0) {
    return {
      items: actuales,
      cantidadAgregada: 0,
      stockAlcanzado: true,
      cantidadFinal: 0,
    };
  }

  const cantidadSolicitada = Math.max(
    1,
    Math.trunc(Number(datosItem?.cantidad ?? datosItem?.qty ?? 1) || 1)
  );
  const cantidadFinal = Math.min(nuevo.stock, cantidadSolicitada);
  const stockAlcanzado = cantidadSolicitada > nuevo.stock;

  const guardados = guardarCarritoLocal([
    ...actuales,
    {
      ...nuevo,
      cantidad: cantidadFinal,
      subtotal: nuevo.precio * cantidadFinal,
    },
  ]);

  return {
    items: guardados,
    cantidadAgregada: cantidadFinal,
    stockAlcanzado,
    cantidadFinal,
  };
}

/**
 * Actualiza la cantidad de una variante en el carrito local validando stock.
 */
export function actualizarCantidadLocal(
  idProductoVari,
  nuevaCantidad,
  stockDisponible = null
) {
  const targetId = Number(idProductoVari);
  const cantNum = Math.trunc(Number(nuevaCantidad));
  const actuales = leerCarritoLocal();

  if (!Number.isInteger(cantNum) || cantNum < 1) {
    return { items: actuales, errorStock: false };
  }

  let errorStock = false;
  let stockMaxAlcanzado = 0;

  const actualizados = actuales.map((it) => {
    if (it.idProductoVari !== targetId) return it;
    const stockMax =
      stockDisponible !== null && stockDisponible !== undefined
        ? Math.max(0, Math.trunc(Number(stockDisponible) || 0))
        : it.stock;

    if (cantNum > stockMax) {
      errorStock = true;
      stockMaxAlcanzado = stockMax;
      return it;
    }

    return {
      ...it,
      stock: stockMax,
      cantidad: cantNum,
      subtotal: it.precio * cantNum,
    };
  });

  if (errorStock) {
    return { items: actuales, errorStock: true, stockMax: stockMaxAlcanzado };
  }

  return {
    items: guardarCarritoLocal(actualizados),
    errorStock: false,
  };
}

/**
 * Cambia la variante (color/talla) de una línea del carrito local.
 * Si la variante destino ya existe en el carrito, fusiona cantidades respetando stock.
 */
export function cambiarVarianteLocal(idProductoVariActual, varianteDestino) {
  const actualId = Number(idProductoVariActual);
  const destinoId = Number(
    varianteDestino?.idProductoVari ?? varianteDestino?.id ?? 0
  );
  const actuales = leerCarritoLocal();

  if (!destinoId || actualId === destinoId) {
    return { items: actuales, ajustadoPorStock: false, sinStock: false };
  }

  const stockDestino = Math.max(0, Math.trunc(Number(varianteDestino.stock || 0)));
  if (stockDestino <= 0) {
    return { items: actuales, ajustadoPorStock: false, sinStock: true };
  }

  const origen = actuales.find((it) => it.idProductoVari === actualId);
  if (!origen) {
    return { items: actuales, ajustadoPorStock: false, sinStock: false };
  }

  const duplicado = actuales.find((it) => it.idProductoVari === destinoId);
  const precioDestino = normalizarNumeroPositivo(
    varianteDestino.precio,
    origen.precio
  );
  const fotoDestino = resolverFotoValida(
    varianteDestino.fotoProducto,
    varianteDestino.foto,
    origen.fotoProducto
  );

  let ajustadoPorStock;
  let siguientes;

  if (duplicado) {
    const suma = duplicado.cantidad + origen.cantidad;
    const cantidadFinal = Math.min(stockDestino, suma);
    ajustadoPorStock = suma > stockDestino;

    siguientes = actuales
      .filter((it) => it.idProductoVari !== actualId)
      .map((it) =>
        it.idProductoVari === destinoId
          ? {
              ...it,
              idDetCarrito: `local-${destinoId}`,
              idProductoVari: destinoId,
              idProducto: Number(varianteDestino.idProducto || it.idProducto),
              nombre: varianteDestino.nombre || it.nombre,
              color: varianteDestino.color || it.color,
              talla: varianteDestino.talla || it.talla,
              precio: precioDestino,
              stock: stockDestino,
              cantidad: cantidadFinal,
              subtotal: precioDestino * cantidadFinal,
              fotoProducto: fotoDestino || it.fotoProducto,
            }
          : it
      );
  } else {
    const cantidadFinal = Math.min(stockDestino, origen.cantidad);
    ajustadoPorStock = origen.cantidad > stockDestino;

    siguientes = actuales.map((it) =>
      it.idProductoVari === actualId
        ? {
            ...it,
            idDetCarrito: `local-${destinoId}`,
            idProductoVari: destinoId,
            idProducto: Number(varianteDestino.idProducto || it.idProducto),
            nombre: varianteDestino.nombre || it.nombre,
            color: varianteDestino.color || it.color,
            talla: varianteDestino.talla || it.talla,
            precio: precioDestino,
            stock: stockDestino,
            cantidad: cantidadFinal,
            subtotal: precioDestino * cantidadFinal,
            fotoProducto: fotoDestino || it.fotoProducto,
          }
        : it
    );
  }

  return {
    items: guardarCarritoLocal(siguientes),
    ajustadoPorStock,
    sinStock: false,
  };
}

/**
 * Elimina un producto del carrito local por idProductoVari.
 */
export function eliminarItemLocal(idProductoVari) {
  const targetId = Number(idProductoVari);
  const restantes = leerCarritoLocal().filter(
    (it) => it.idProductoVari !== targetId
  );
  return guardarCarritoLocal(restantes);
}

/**
 * Enriquece los ítems del carrito visitante con el catálogo público real
 * (stock actual, precios, nombres, fotos y idProducto para cambiar talla/color).
 */
export function enriquecerCarritoLocalConCatalogo(
  itemsLocales = [],
  variantesCatalogo = []
) {
  if (!Array.isArray(itemsLocales) || itemsLocales.length === 0) return [];
  if (!Array.isArray(variantesCatalogo) || variantesCatalogo.length === 0) {
    return itemsLocales;
  }

  const porVariante = new Map();
  for (const v of variantesCatalogo) {
    const idVari = Number(v.idProductoVari ?? v.id ?? 0);
    if (idVari > 0) porVariante.set(idVari, v);
  }

  return itemsLocales.map((item) => {
    const real = porVariante.get(item.idProductoVari);
    if (!real) return item;

    const stockReal = Math.max(0, Math.trunc(Number(real.stock ?? item.stock)));
    const precioReal = normalizarNumeroPositivo(real.precio, item.precio);
    const cantidadAjustada =
      stockReal > 0 ? Math.min(item.cantidad, stockReal) : item.cantidad;

    return {
      ...item,
      idProducto: Number(real.idProducto || item.idProducto),
      nombre: real.nombre || item.nombre,
      color: real.color || item.color,
      talla: real.talla || item.talla,
      precio: precioReal,
      stock: stockReal,
      cantidad: cantidadAjustada,
      subtotal: precioReal * cantidadAjustada,
      fotoProducto: resolverFotoValida(real.fotoProducto, item.fotoProducto),
    };
  });
}

function esErrorDeRedOAuth(error) {
  if (!error) return false;
  if (error.status === 401 || error.status === 403 || error.status >= 500) {
    return true;
  }
  const msg = String(error.message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('no se pudo conectar') ||
    msg.includes('iniciar sesión') ||
    msg.includes('sesión')
  );
}

function extraerStockDesdeErrorBackend(mensaje = '') {
  const matchDisp = String(mensaje).match(/disponible:\s*(\d+)/i);
  const matchActual = String(mensaje).match(/ya tienes\s*(\d+)/i);
  if (!matchDisp) return null;
  const disponible = Number(matchDisp[1]);
  const yaTienes = matchActual ? Number(matchActual[1]) : 0;
  if (!Number.isFinite(disponible) || !Number.isFinite(yaTienes)) return null;
  return { disponible, yaTienes };
}

/**
 * Fusiona los productos guardados como visitante en localStorage con el carrito
 * persistido en el backend del usuario recién autenticado, respetando siempre el
 * stock máximo disponible y sin perder ítems ante errores temporales.
 *
 * Protegido con promesa única contra dobles ejecuciones (ej. React StrictMode).
 */
export async function sincronizarCarritoLocalConServidor(
  variantesCatalogo = []
) {
  if (promesaSincronizacionActiva) {
    return promesaSincronizacionActiva;
  }

  promesaSincronizacionActiva = (async () => {
    const itemsLocales = leerCarritoLocal();
    if (itemsLocales.length === 0) {
      return {
        sincronizados: 0,
        ajustadosPorStock: [],
        agotados: [],
        carrito: null,
      };
    }

    // 1. Leer el carrito actual en BD para calcular el stock restante real sin pisar ni fallar
    let carritoServidor = await obtenerCarrito();
    const existentesPorVariante = new Map();
    for (const it of carritoServidor?.items || []) {
      existentesPorVariante.set(Number(it.idProductoVari), {
        cantidad: Number(it.cantidad || 0),
        stock: Number(it.stock || 0),
      });
    }

    const stockPorCatalogo = new Map();
    for (const v of Array.isArray(variantesCatalogo) ? variantesCatalogo : []) {
      const vid = Number(v.idProductoVari ?? v.id ?? 0);
      if (vid > 0) stockPorCatalogo.set(vid, Number(v.stock || 0));
    }

    let sincronizados = 0;
    const ajustadosPorStock = [];
    const agotados = [];
    const pendientesPorErrorTemporal = [];

    for (const itemLocal of itemsLocales) {
      const idVari = Number(itemLocal.idProductoVari);
      const cantLocal = Number(itemLocal.cantidad || 0);
      if (idVari <= 0 || cantLocal <= 0) continue;

      const existente = existentesPorVariante.get(idVari);
      const cantEnBD = existente ? existente.cantidad : 0;
      const stockConocido = stockPorCatalogo.has(idVari)
        ? stockPorCatalogo.get(idVari)
        : existente
          ? existente.stock
          : null;

      let delta = cantLocal;

      if (stockConocido !== null) {
        if (stockConocido <= 0) {
          agotados.push(itemLocal.nombre);
          continue;
        }
        const totalDeseado = cantEnBD + cantLocal;
        const totalPermitido = Math.min(stockConocido, totalDeseado);
        if (totalDeseado > stockConocido) {
          ajustadosPorStock.push(itemLocal.nombre);
        }
        delta = totalPermitido - cantEnBD;
      }

      if (delta <= 0) {
        continue;
      }

      try {
        carritoServidor = await agregarItemCarrito({
          idProductoVari: idVari,
          cantidad: delta,
        });
        sincronizados += 1;
        existentesPorVariante.set(idVari, {
          cantidad: cantEnBD + delta,
          stock: stockConocido ?? cantEnBD + delta,
        });
      } catch (err) {
        if (esErrorDeRedOAuth(err)) {
          pendientesPorErrorTemporal.push(itemLocal);
          continue;
        }

        // Si el stock cambió en BD, intentar ajustar al máximo realmente disponible
        const infoStock = extraerStockDesdeErrorBackend(err.message);
        if (infoStock) {
          const faltante = Math.max(0, infoStock.disponible - infoStock.yaTienes);
          if (faltante > 0) {
            try {
              carritoServidor = await agregarItemCarrito({
                idProductoVari: idVari,
                cantidad: faltante,
              });
              sincronizados += 1;
              ajustadosPorStock.push(itemLocal.nombre);
              continue;
            } catch (errReintento) {
              if (esErrorDeRedOAuth(errReintento)) {
                pendientesPorErrorTemporal.push(itemLocal);
              }
            }
          } else {
            ajustadosPorStock.push(itemLocal.nombre);
          }
        } else {
          // Producto inactivo o agotado en inventario
          agotados.push(itemLocal.nombre);
        }
      }
    }

    // 2. Solo limpiar localStorage si no quedaron ítems pendientes por fallo temporal
    if (pendientesPorErrorTemporal.length > 0) {
      guardarCarritoLocal(pendientesPorErrorTemporal);
    } else {
      vaciarCarritoLocal();
    }

    return {
      sincronizados,
      ajustadosPorStock,
      agotados,
      carrito: carritoServidor,
    };
  })().finally(() => {
    promesaSincronizacionActiva = null;
  });

  return promesaSincronizacionActiva;
}

/* ------------------------------------------------------------------ */
/*  Ruta de retorno post-autenticación (sessionStorage)               */
/* ------------------------------------------------------------------ */

export function esRutaCheckout(ruta) {
  if (typeof ruta !== 'string') return false;
  const limpia = ruta.trim();
  return limpia.startsWith('/carrito') || limpia.startsWith('/checkout');
}

export function esRutaInternaSegura(ruta) {
  if (typeof ruta !== 'string') return false;
  const limpia = ruta.trim();
  if (!limpia.startsWith('/') || limpia.startsWith('//')) return false;
  if (
    limpia.startsWith('/cuenta/inicio-sesion') ||
    limpia.startsWith('/cuenta/registro') ||
    limpia.startsWith('/iniciar-sesion') ||
    limpia.startsWith('/registro')
  ) {
    return false;
  }
  return true;
}

export function guardarRetornoAuth(ruta) {
  if (typeof window === 'undefined') return;
  if (!esRutaInternaSegura(ruta)) return;
  try {
    window.sessionStorage.setItem(CLAVE_RETORNO_AUTH, ruta.trim());
  } catch {
    // Ignorar restricciones de sessionStorage
  }
}

export function obtenerRetornoAuth() {
  if (typeof window === 'undefined') return '';
  try {
    const ruta = window.sessionStorage.getItem(CLAVE_RETORNO_AUTH) || '';
    return esRutaInternaSegura(ruta) ? ruta.trim() : '';
  } catch {
    return '';
  }
}

export function consumirRetornoAuth() {
  const ruta = obtenerRetornoAuth();
  limpiarRetornoAuth();
  return ruta;
}

export function limpiarRetornoAuth() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(CLAVE_RETORNO_AUTH);
  } catch {
    // Ignorar restricciones de sessionStorage
  }
}
