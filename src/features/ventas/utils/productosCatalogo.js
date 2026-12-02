/*
 * Reglas para convertir los productos de la API al formato que usan el
 * catálogo público (/catalogo) y la landing ("Lo más vendido").
 * Se movieron tal cual desde catalogo.jsx para compartirlas sin duplicarlas.
 */

/*
 * Clasifica un producto por el nombre de su subcategoría (campo "tipo").
 * En la base de datos, tenis ("Zapato") y bolsos ("Bolso") son subcategorías
 * de Accesorios, por eso se revisan antes que los demás accesorios.
 */
export const obtenerCategoriaCatalogo = (tipo) => {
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

export const extraerLista = (respuesta) => {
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

export const normalizarFoto = (foto) => {
  if (typeof foto === 'string') return foto.trim();
  if (foto && typeof foto === 'object') {
    return String(
      foto.url ?? foto.url_foto ?? foto.foto ?? foto.ruta ?? foto.imagen ?? ''
    ).trim();
  }
  return '';
};

export const normalizarPrecio = (valor) => {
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

export const formatoPrecio = (valor) =>
  new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Number(valor) || 0);

export const normalizarPublico = (publico) => {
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

export const obtenerGrupoCategoria = (tipo) => {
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

export const IMAGENES_RESPALDO = {
  Hombre: 'https://images.unsplash.com/photo-1551028719-00167b16eac5?auto=format&fit=crop&w=800&q=85',
  Mujer: 'https://images.unsplash.com/photo-1539008835657-9e8e9680c956?auto=format&fit=crop&w=800&q=85',
  Niño: 'https://images.pexels.com/photos/15249960/pexels-photo-15249960.jpeg?auto=compress&cs=tinysrgb&w=800&q=85',
  Niña: 'https://images.unsplash.com/photo-1519238263530-99bdd11df2ea?auto=format&fit=crop&w=800&q=85',
  Unisex: 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?auto=format&fit=crop&w=800&q=85',
};

export const obtenerImagen = (prod) => {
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

/*
 * Convierte un producto de la API (con sus variantes activas) al formato
 * del catálogo: precio mínimo, colores, tallas, fotos y stock total.
 */
export const mapearProductoCatalogo = (p, listaVariantes = []) => {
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
};

/*
 * Elige la variante según color y talla; si no existe, la primera con stock.
 */
export const resolverVariante = (producto, color, talla) => {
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
