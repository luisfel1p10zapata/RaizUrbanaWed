/**
 * Servicio de reportes (PDF y Excel) del módulo de Compras (Raíz Urbana).
 * Usa las mismas librerías y colores que los reportes de Ventas.
 */

import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

import { obtenerComprasPaginado } from './compraService';

const COLOR_NAVY = [34, 34, 59];       // #22223B
const COLOR_SLATE = [74, 78, 105];     // #4A4E69
const COLOR_MAUVE = [154, 140, 152];   // #9A8C98
const COLOR_SOFT_BG = [247, 243, 241]; // #F7F3F1
const COLOR_BORDER = [234, 217, 207];  // #EAD9CF
const COLOR_MUTED = [125, 120, 138];   // #7D788A

const NOMBRE_NEGOCIO = 'Raíz Urbana';
const FORMATO_MONEDA_EXCEL = '"$"#,##0';

export const MENSAJE_SIN_COMPRAS = 'No hay compras para exportar con los filtros seleccionados';

// Opciones del modal: valor del filtro "tipo" del backend, texto y sufijo del archivo
export const TIPOS_REPORTE = {
  ambas: { etiqueta: 'Ambas', filtroTipo: '', archivo: 'ambas' },
  productos: { etiqueta: 'Productos', filtroTipo: 'Productos', archivo: 'productos' },
  insumos: { etiqueta: 'Insumos', filtroTipo: 'Insumos', archivo: 'insumos' },
};

// Fecha ISO (AAAA-MM-DD) en formato dd/mm/aaaa
const formatoFecha = (valor) => {
  const texto = String(valor || '').slice(0, 10);
  const partes = texto.split('-');
  if (partes.length !== 3) return texto || '—';
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
};

const formatoCOP = (valor) => `$${Math.round(Number(valor) || 0).toLocaleString('es-CO')}`;

const obtenerHoyBogotaISO = () => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

const obtenerFechaHoraGeneracion = () => {
  try {
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toLocaleString('es-CO');
  }
};

const esRegistrada = (compra) => String(compra?.estado || '').toLowerCase() === 'registrada';

const tipoDetalle = (compra, detalle) =>
  detalle?.tipoItem || (compra?.tipoCompra === 'Insumos' ? 'Insumo' : 'Producto');

const subtotalDetalle = (detalle) =>
  Number(detalle?.subtotal ?? (Number(detalle?.cantidad) || 0) * (Number(detalle?.precioUnitario) || 0)) || 0;

const nombreDetalle = (detalle) => {
  const variante = [detalle?.talla, detalle?.color]
    .filter((v) => v && v !== 'No aplica')
    .join(' / ');
  const nombre = detalle?.productoNombre || 'Sin nombre';
  return variante ? `${nombre} (${variante})` : nombre;
};

/**
 * Trae todas las compras que cumplen los filtros de la pantalla y el tipo elegido,
 * recorriendo las páginas del backend (máximo 100 por página).
 */
export async function obtenerComprasParaReporte(filtros = {}, tipoReporte = 'ambas') {
  const tipo = TIPOS_REPORTE[tipoReporte] || TIPOS_REPORTE.ambas;
  const parametros = {
    buscar: filtros.buscar || '',
    estado: filtros.estado || '',
    metodoPago: filtros.metodoPago || '',
    fechaDesde: filtros.fechaDesde || '',
    fechaHasta: filtros.fechaHasta || '',
    tipo: tipo.filtroTipo,
    pageSize: 100,
  };

  const primera = await obtenerComprasPaginado({ ...parametros, page: 1 });
  const compras = Array.isArray(primera?.items) ? [...primera.items] : [];
  const totalPaginas = Math.max(1, Number(primera?.totalPages) || 1);

  for (let pagina = 2; pagina <= totalPaginas; pagina += 1) {
    const siguiente = await obtenerComprasPaginado({ ...parametros, page: pagina });
    if (Array.isArray(siguiente?.items)) compras.push(...siguiente.items);
  }

  return compras;
}

/**
 * Resumen del reporte. Los montos solo suman compras Registradas; las anuladas se
 * listan pero no suman. Una compra mixta cuenta en productos y en insumos, y su monto
 * se reparte según el subtotal de sus ítems.
 */
export function calcularResumenCompras(compras = []) {
  const resumen = {
    productos: { cantidad: 0, monto: 0 },
    insumos: { cantidad: 0, monto: 0 },
    total: { cantidad: 0, monto: 0 },
    anuladas: 0,
  };

  compras.forEach((compra) => {
    if (!esRegistrada(compra)) {
      resumen.anuladas += 1;
      return;
    }
    const detalles = Array.isArray(compra.detalles) ? compra.detalles : [];
    let tieneProductos = false;
    let tieneInsumos = false;
    detalles.forEach((detalle) => {
      const subtotal = subtotalDetalle(detalle);
      if (tipoDetalle(compra, detalle) === 'Insumo') {
        tieneInsumos = true;
        resumen.insumos.monto += subtotal;
      } else {
        tieneProductos = true;
        resumen.productos.monto += subtotal;
      }
    });
    if (tieneProductos) resumen.productos.cantidad += 1;
    if (tieneInsumos) resumen.insumos.cantidad += 1;
    resumen.total.cantidad += 1;
    resumen.total.monto += Number(compra.total) || 0;
  });

  return resumen;
}

const describirRangoFechas = (compras, filtros = {}) => {
  if (filtros.fechaDesde || filtros.fechaHasta) {
    const desde = filtros.fechaDesde ? formatoFecha(filtros.fechaDesde) : 'Inicio';
    return `${desde} a ${formatoFecha(filtros.fechaHasta || obtenerHoyBogotaISO())}`;
  }
  const fechas = compras.map((c) => String(c.fecha || '')).filter(Boolean).sort();
  if (fechas.length === 0) return 'Todas las fechas';
  return `Todas las fechas (${formatoFecha(fechas[0])} a ${formatoFecha(fechas[fechas.length - 1])})`;
};

const describirFiltros = (filtros = {}) => {
  const partes = [];
  if (filtros.buscar && filtros.buscar.trim()) partes.push(`Búsqueda: "${filtros.buscar.trim()}"`);
  if (filtros.estado) partes.push(`Estado: ${filtros.estado}`);
  if (filtros.metodoPago) partes.push(`Método de pago: ${filtros.metodoPago}`);
  return partes.length > 0 ? partes.join(' · ') : 'Sin filtros adicionales';
};

const filaListado = (compra) => [
  `#${compra.id}`,
  compra.fecha ? formatoFecha(compra.fecha) : '—',
  compra.proveedorNombre || '—',
  compra.tipoCompra || 'Productos',
  compra.empleado || '—',
  compra.metodoPago || '—',
  compra.estado || '—',
];

const validarCompras = (compras) => {
  if (!Array.isArray(compras) || compras.length === 0) {
    throw new Error(MENSAJE_SIN_COMPRAS);
  }
};

/**
 * Genera el Excel con la hoja "Compras" (listado + resumen) y la hoja "Detalle".
 */
export function exportarComprasExcel(compras = [], filtros = {}, tipoReporte = 'ambas') {
  validarCompras(compras);
  const tipo = TIPOS_REPORTE[tipoReporte] || TIPOS_REPORTE.ambas;
  const resumen = calcularResumenCompras(compras);

  // Hoja "Compras": encabezado del reporte, listado y resumen al final
  const encabezadoReporte = [
    [NOMBRE_NEGOCIO],
    ['Reporte de compras'],
    [`Tipo: ${tipo.etiqueta}`],
    [`Rango de fechas: ${describirRangoFechas(compras, filtros)}`],
    [`Filtros: ${describirFiltros(filtros)}`],
    [`Generado el: ${obtenerFechaHoraGeneracion()}`],
    [],
  ];
  const columnas = ['ID', 'Fecha', 'Proveedor', 'Tipo', 'Empleado', 'Método de pago', 'Estado', 'Total'];
  const filasListado = compras.map((compra) => [...filaListado(compra), Number(compra.total) || 0]);
  const filasResumen = [
    [],
    ['Resumen (los montos solo suman compras Registradas)'],
    ['Concepto', 'Cantidad', 'Monto'],
    ['Compras de productos', resumen.productos.cantidad, resumen.productos.monto],
    ['Compras de insumos', resumen.insumos.cantidad, resumen.insumos.monto],
    ['Total', resumen.total.cantidad, resumen.total.monto],
    ['Anuladas (no suman)', resumen.anuladas, ''],
  ];

  const hojaCompras = XLSX.utils.aoa_to_sheet([
    ...encabezadoReporte,
    columnas,
    ...filasListado,
    ...filasResumen,
  ]);

  // Formato moneda: columna Total del listado y columna Monto del resumen
  const filaInicioListado = encabezadoReporte.length + 1;
  for (let i = 0; i < filasListado.length; i += 1) {
    const celda = hojaCompras[XLSX.utils.encode_cell({ r: filaInicioListado + i, c: 7 })];
    if (celda) celda.z = FORMATO_MONEDA_EXCEL;
  }
  const filaInicioResumen = filaInicioListado + filasListado.length + 3;
  for (let i = 0; i < 3; i += 1) {
    const celda = hojaCompras[XLSX.utils.encode_cell({ r: filaInicioResumen + i, c: 2 })];
    if (celda) celda.z = FORMATO_MONEDA_EXCEL;
  }

  hojaCompras['!cols'] = [
    { wch: 24 }, // ID / Concepto
    { wch: 12 }, // Fecha / Cantidad
    { wch: 30 }, // Proveedor / Monto
    { wch: 12 }, // Tipo
    { wch: 26 }, // Empleado
    { wch: 18 }, // Método de pago
    { wch: 12 }, // Estado
    { wch: 16 }, // Total
  ];

  // Hoja "Detalle": ítems de cada compra
  const filasDetalle = [];
  compras.forEach((compra) => {
    (compra.detalles || []).forEach((detalle) => {
      filasDetalle.push([
        `#${compra.id}`,
        nombreDetalle(detalle),
        Number(detalle.cantidad) || 0,
        Number(detalle.precioUnitario) || 0,
        subtotalDetalle(detalle),
      ]);
    });
  });
  const hojaDetalle = XLSX.utils.aoa_to_sheet([
    ['ID de compra', 'Producto o insumo', 'Cantidad', 'Precio unitario', 'Subtotal'],
    ...filasDetalle,
  ]);
  for (let i = 1; i <= filasDetalle.length; i += 1) {
    [3, 4].forEach((c) => {
      const celda = hojaDetalle[XLSX.utils.encode_cell({ r: i, c })];
      if (celda) celda.z = FORMATO_MONEDA_EXCEL;
    });
  }
  hojaDetalle['!cols'] = [{ wch: 13 }, { wch: 40 }, { wch: 10 }, { wch: 16 }, { wch: 16 }];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hojaCompras, 'Compras');
  XLSX.utils.book_append_sheet(libro, hojaDetalle, 'Detalle');

  const nombreArchivo = `compras_${tipo.archivo}_${obtenerHoyBogotaISO()}.xlsx`;
  XLSX.writeFile(libro, nombreArchivo);

  return { nombreArchivo, cantidad: compras.length };
}

/**
 * Genera el PDF horizontal con el listado y el resumen al final.
 */
export function exportarComprasPDF(compras = [], filtros = {}, tipoReporte = 'ambas') {
  validarCompras(compras);
  const tipo = TIPOS_REPORTE[tipoReporte] || TIPOS_REPORTE.ambas;
  const resumen = calcularResumenCompras(compras);

  // Horizontal: las 8 columnas no caben en vertical
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  // Franja superior de identidad (igual que Ventas)
  doc.setFillColor(...COLOR_NAVY);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(...COLOR_MAUVE);
  doc.rect(0, 24, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(`${NOMBRE_NEGOCIO} - Reporte de compras`, marginX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(234, 217, 207);
  doc.text(`Generado el: ${obtenerFechaHoraGeneracion()}`, marginX, 18.5);
  doc.text('Gestión Administrativa · Compras', pageWidth - marginX, 18.5, { align: 'right' });

  // Caja con tipo, rango de fechas y filtros
  doc.setFillColor(...COLOR_SOFT_BG);
  doc.setDrawColor(...COLOR_BORDER);
  doc.roundedRect(marginX, 30, pageWidth - marginX * 2, 18, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_NAVY);
  doc.text(`Tipo: ${tipo.etiqueta}`, marginX + 4, 37);
  doc.text(`Compras en el reporte: ${compras.length}`, marginX + 50, 37);
  doc.text(`Rango de fechas: ${describirRangoFechas(compras, filtros)}`, marginX + 110, 37);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_SLATE);
  const filtrosTexto = doc.splitTextToSize(`Filtros: ${describirFiltros(filtros)}`, pageWidth - marginX * 2 - 8);
  doc.text(filtrosTexto[0] || '', marginX + 4, 43.5);

  const estiloTabla = {
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 3,
      textColor: COLOR_NAVY,
      lineColor: COLOR_BORDER,
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    alternateRowStyles: { fillColor: [250, 247, 245] },
  };

  autoTable(doc, {
    ...estiloTabla,
    startY: 53,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [['ID', 'Fecha', 'Proveedor', 'Tipo', 'Empleado', 'Método de pago', 'Estado', 'Total']],
    body: compras.map((compra) => [...filaListado(compra), formatoCOP(compra.total)]),
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 24, halign: 'center' },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 24, halign: 'center' },
      4: { cellWidth: 'auto' },
      5: { cellWidth: 36 },
      6: { cellWidth: 26, halign: 'center' },
      7: { cellWidth: 34, halign: 'right', fontStyle: 'bold' },
    },
  });

  // Resumen al final (si no cabe, en una página nueva)
  let y = (doc.lastAutoTable?.finalY || 60) + 8;
  if (y + 45 > pageHeight - 16) {
    doc.addPage();
    y = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLOR_NAVY);
  doc.text('Resumen', marginX, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_SLATE);
  doc.text('Los montos solo suman compras Registradas; las anuladas se listan pero no suman.', marginX + 22, y);

  autoTable(doc, {
    ...estiloTabla,
    startY: y + 3,
    margin: { left: marginX, right: marginX, bottom: 16 },
    tableWidth: 140,
    head: [['Concepto', 'Cantidad', 'Monto']],
    body: [
      ['Compras de productos', String(resumen.productos.cantidad), formatoCOP(resumen.productos.monto)],
      ['Compras de insumos', String(resumen.insumos.cantidad), formatoCOP(resumen.insumos.monto)],
      ['Total', String(resumen.total.cantidad), formatoCOP(resumen.total.monto)],
      ['Anuladas (no suman)', String(resumen.anuladas), '—'],
    ],
    columnStyles: {
      1: { halign: 'center' },
      2: { halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === 2) data.cell.styles.fontStyle = 'bold';
    },
  });

  // Pie de página con "Página X de Y" en todas las páginas
  const totalPaginas = doc.getNumberOfPages();
  for (let i = 1; i <= totalPaginas; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`${NOMBRE_NEGOCIO} · Reporte generado desde Gestión de Compras`, marginX, pageHeight - 7);
    doc.text(`Página ${i} de ${totalPaginas}`, pageWidth - marginX, pageHeight - 7, { align: 'right' });
  }

  const nombreArchivo = `compras_${tipo.archivo}_${obtenerHoyBogotaISO()}.pdf`;
  doc.save(nombreArchivo);

  return { nombreArchivo, cantidad: compras.length };
}
