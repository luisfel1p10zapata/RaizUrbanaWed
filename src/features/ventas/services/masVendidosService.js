import { obtenerCatalogoPublico, obtenerVariantesPublicas } from './carritoService';
import { extraerLista, mapearProductoCatalogo } from '../utils/productosCatalogo';

/*
 * IDs de los productos de "Lo más vendido" en la landing, en el orden en que se muestran:
 *   6 Pantalon beige (Hombre · Ropa) · 7 Collar minimalista oro (Mujer · Accesorio)
 *   8 Reloj con correa (Hombre · Accesorio) · 13 Vestido rojo (Mujer · Ropa)
 * (El 13 reemplazó a la 9 "Camisa oversize blanca", que estaba agotada.)
 *
 * PENDIENTE: no existe un endpoint PÚBLICO de más vendidos (el del dashboard es
 * del panel administrativo). Cuando exista, reemplaza esta constante por esa
 * consulta dentro de obtenerMasVendidos() y conserva el mismo formato de salida.
 */
export const IDS_MAS_VENDIDOS = [6, 7, 8, 13];

// Cantidad de productos que siempre muestra la sección
export const CANTIDAD_MAS_VENDIDOS = 4;

// Solo se muestran productos activos
const estaActivo = (producto) => {
  const estado = String(producto?.estado ?? 'Activo').toLowerCase().trim();
  return estado === 'activo' || estado === 'true' || estado === '1';
};

const tieneStock = (producto) => Number(producto?.stockTotal || 0) > 0;

/**
 * Devuelve los productos de "Lo más vendido" con el mismo formato del catálogo.
 * Usa solo los servicios públicos del catálogo (no requieren sesión).
 *
 * Validación en tiempo de ejecución: si algún producto de IDS_MAS_VENDIDOS ya no
 * existe, quedó inactivo o se agotó, no se muestra y su lugar se completa
 * automáticamente con otros productos activos y con stock del catálogo (en el
 * orden del catálogo), para que la sección siempre tenga CANTIDAD_MAS_VENDIDOS.
 */
export async function obtenerMasVendidos(ids = IDS_MAS_VENDIDOS) {
  const [respuestaProductos, respuestaVariantes] = await Promise.all([
    obtenerCatalogoPublico(),
    obtenerVariantesPublicas(),
  ]);

  const variantes = extraerLista(respuestaVariantes);
  const disponibles = extraerLista(respuestaProductos)
    .filter(estaActivo)
    .map((producto) => mapearProductoCatalogo(producto, variantes))
    .filter(tieneStock);

  // 1. Los elegidos, en su orden, si siguen activos y con stock
  const elegidos = ids
    .map((id) => disponibles.find((producto) => String(producto.id) === String(id)))
    .filter(Boolean);

  // 2. Si falta alguno, se completa con otros productos disponibles
  const relleno = disponibles.filter(
    (producto) => !elegidos.some((elegido) => elegido.id === producto.id)
  );

  return [...elegidos, ...relleno].slice(0, CANTIDAD_MAS_VENDIDOS);
}
