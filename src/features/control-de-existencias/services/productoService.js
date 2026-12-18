/**
 * Servicio de Productos - Raíz Urbana.
 * Conexión con FastAPI y PostgreSQL (Supabase).
 */

import { obtenerToken } from "../../usuarios/services/authService";

const BASE_API = "http://127.0.0.1:8000/api";
const API_URL = `${BASE_API}/productos`;
const SUBCATEGORIAS_URL = `${BASE_API}/subcategorias`;
const VARIANTES_URL = `${BASE_API}/producto-variantes`;

async function solicitarUrl(
  urlCompleta,
  opciones = {},
  mensajeErrorDefecto = "Ocurrió un error al procesar la solicitud."
) {
  const token = obtenerToken();
  let respuesta;

  try {
    respuesta = await fetch(urlCompleta, {
      ...opciones,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...opciones.headers,
      },
    });
  } catch {
    throw new Error(
      "No se pudo conectar con el backend. Verifica que FastAPI esté funcionando."
    );
  }

  if (!respuesta.ok) {
    let mensaje = mensajeErrorDefecto;

    try {
      const error = await respuesta.json();

      if (typeof error.detail === "string") {
        mensaje = error.detail;
      } else if (Array.isArray(error.detail)) {
        mensaje = error.detail
          .map((item) => item.msg || "Error de validación")
          .join(", ");
      } else if (typeof error.message === "string") {
        mensaje = error.message;
      }
    } catch {
      // Mantener mensaje predeterminado.
    }

    const err = new Error(mensaje);
    err.status = respuesta.status;
    throw err;
  }

  if (respuesta.status === 204) {
    return null;
  }

  const contenido = await respuesta.text();

  if (!contenido) {
    return null;
  }

  try {
    return JSON.parse(contenido);
  } catch {
    throw new Error(
      "El backend devolvió una respuesta que no es JSON válido."
    );
  }
}

async function solicitar(ruta = "", opciones = {}) {
  return solicitarUrl(
    `${API_URL}${ruta}`,
    opciones,
    "Ocurrió un error al procesar el producto."
  );
}

/**
 * GET /api/subcategorias
 */
export async function listarSubcategoriasProductoApi() {
  try {
    const respuesta = await solicitarUrl(SUBCATEGORIAS_URL, { method: "GET" });
    const lista = Array.isArray(respuesta)
      ? respuesta
      : [
          respuesta?.items,
          respuesta?.subcategorias,
          respuesta?.data,
          respuesta?.resultados,
        ].find(Array.isArray) || [];

    return lista
      .map((item) => ({
        id:
          Number(item.id_subcategoria ?? item.idSubcategoria ?? item.id) ||
          null,
        nombre: String(
          item.nombre ?? item.nombre_subcategoria ?? item.subcategoria ?? ""
        ).trim(),
        categoria: String(
          item.categoria ??
            item.nombre_categoria ??
            item.categoria_nombre ??
            item.tipo_categoria ??
            ""
        ).trim(),
        estado: item.estado ?? "Activo",
      }))
      .filter((item) => item.nombre);
  } catch {
    return [];
  }
}

/**
 * GET /api/productos
 */
export async function listarProductosApi(orden = "id") {
  const parametros = new URLSearchParams({ orden });
  return solicitar(`?${parametros.toString()}`);
}

/**
 * GET /api/productos/{id}
 */
export async function consultarProductoApi(id) {
  if (id === undefined || id === null || id === "") {
    throw new Error("Debes indicar el ID del producto.");
  }
  return solicitar(`/${encodeURIComponent(id)}`);
}

/**
 * POST /api/productos
 */
export async function registrarProductoApi(datosProducto) {
  return solicitar("", {
    method: "POST",
    body: JSON.stringify(datosProducto),
  });
}

/**
 * PUT /api/productos/{id}
 */
export async function actualizarProductoApi(id, datosProducto) {
  if (id === undefined || id === null || id === "") {
    throw new Error("Debes indicar el ID del producto.");
  }

  return solicitar(`/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(datosProducto),
  });
}

/**
 * DELETE /api/productos/{id}
 */
export async function eliminarProductoApi(id) {
  if (id === undefined || id === null || id === "") {
    throw new Error("Debes indicar el ID del producto.");
  }

  return solicitar(`/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/**
 * POST /api/producto-variantes
 * Registra variantes adicionales vinculadas a un producto.
 */
export async function registrarVarianteProductoApi(datosVariante) {
  return solicitarUrl(
    VARIANTES_URL,
    {
      method: "POST",
      body: JSON.stringify(datosVariante),
    },
    "No se pudo registrar la variante del producto."
  );
}

/**
 * Antes enviaba el insumo completo por PUT /api/insumos/{id} con el stock
 * cambiado, pero ese endpoint nunca modificó el stock (el backend lo
 * ignoraba). Ahora el PUT solo acepta stockMinimo y fotoInsumo y
 * respondería 422, cortando el guardado del producto; por eso ya no se
 * llama. El descuento real de insumos debe hacerse con un movimiento de
 * inventario en el backend (pendiente para Productos/Producción).
 */
// eslint-disable-next-line no-unused-vars -- se conserva la firma usada por Productos.jsx
export async function descontarStockInsumoApi(insumoActual, cantidadDescontar) {
  return null;
}