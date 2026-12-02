/**
 * Servicio de generación de reportes (Excel y PDF) y comprobante/factura PDF
 * para el módulo de Gestión de Ventas (Raíz Urbana).
 */

import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

import { obtenerVentas } from './ventasService';
import { obtenerHoyBogotaISO } from '../utils/ventasRules';

const COLOR_NAVY = [34, 34, 59];       // #22223B
const COLOR_SLATE = [74, 78, 105];     // #4A4E69
const COLOR_MAUVE = [154, 140, 152];   // #9A8C98
const COLOR_SOFT_BG = [247, 243, 241]; // #F7F3F1
const COLOR_BORDER = [234, 217, 207];  // #EAD9CF
const COLOR_MUTED = [125, 120, 138];   // #7D788A

const formatoCOP = (valor) => `$${Math.round(Number(valor) || 0).toLocaleString('es-CO')}`;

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

const describirFiltrosActivos = (filtros = {}) => {
  const partes = [];
  if (filtros.search && filtros.search.trim()) {
    partes.push(`Búsqueda: "${filtros.search.trim()}"`);
  }
  if (filtros.estadoVenta && filtros.estadoVenta !== 'Todos los estados') {
    partes.push(`Estado: ${filtros.estadoVenta}`);
  }
  if (filtros.metodoPago && filtros.metodoPago !== 'Todos los métodos') {
    partes.push(`Método: ${filtros.metodoPago}`);
  }
  if (filtros.fechaDesde || filtros.fechaHasta) {
    partes.push(`Fechas: ${filtros.fechaDesde || 'Inicio'} a ${filtros.fechaHasta || 'Hoy'}`);
  }
  return partes.length > 0 ? partes.join(' · ') : 'Sin filtros adicionales (listado completo)';
};

/**
 * Obtiene la totalidad de ventas que cumplen los filtros activos (recorriendo páginas si supera 100).
 */
export async function obtenerTodasLasVentasFiltradas(filtros = {}) {
  const pageSize = 100;
  const primera = await obtenerVentas({
    search: filtros.search || '',
    estadoVenta: filtros.estadoVenta || '',
    metodoPago: filtros.metodoPago || '',
    fechaDesde: filtros.fechaDesde || '',
    fechaHasta: filtros.fechaHasta || '',
    page: 1,
    pageSize,
  });

  if (Array.isArray(primera)) {
    return primera;
  }

  const items = Array.isArray(primera?.items) ? [...primera.items] : [];
  const totalPages = Math.max(1, Number(primera?.totalPages || 1));

  for (let p = 2; p <= totalPages; p += 1) {
    const siguiente = await obtenerVentas({
      search: filtros.search || '',
      estadoVenta: filtros.estadoVenta || '',
      metodoPago: filtros.metodoPago || '',
      fechaDesde: filtros.fechaDesde || '',
      fechaHasta: filtros.fechaHasta || '',
      page: p,
      pageSize,
    });
    if (Array.isArray(siguiente?.items)) {
      items.push(...siguiente.items);
    }
  }

  return items;
}

/**
 * Exporta a Excel (.xlsx) exactamente los registros filtrados de Ventas.
 */
export function exportarVentasExcel(ventas = []) {
  if (!Array.isArray(ventas) || ventas.length === 0) {
    throw new Error('No hay registros filtrados para exportar.');
  }

  const filas = ventas.map((v) => ({
    'Código': v.codigo || String(v.id || ''),
    'Cliente': v.cliente?.nombre || 'Sin cliente',
    'Correo': v.cliente?.email || '—',
    'Fecha': v.fecha || '—',
    'Método de Pago': v.metodoPago || '—',
    'Total': Math.round(Number(v.total) || 0),
    'Estado Venta': v.estadoVenta || '—',
    'Estado Pago': v.estadoPago || '—',
  }));

  const hoja = XLSX.utils.json_to_sheet(filas);

  // Formato moneda COP en la columna F (Total)
  const rango = XLSX.utils.decode_range(hoja['!ref'] || 'A1');
  for (let r = 1; r <= rango.e.r; r += 1) {
    const celdaRef = XLSX.utils.encode_cell({ r, c: 5 });
    if (hoja[celdaRef]) {
      hoja[celdaRef].t = 'n';
      hoja[celdaRef].z = '"$"#,##0';
    }
  }

  hoja['!cols'] = [
    { wch: 11 }, // Código
    { wch: 28 }, // Cliente
    { wch: 30 }, // Correo
    { wch: 13 }, // Fecha
    { wch: 18 }, // Método de Pago
    { wch: 16 }, // Total
    { wch: 15 }, // Estado Venta
    { wch: 14 }, // Estado Pago
  ];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, 'Ventas');

  const fechaArchivo = obtenerHoyBogotaISO();
  const nombreArchivo = `RaizUrbana_Reporte_Ventas_${fechaArchivo}.xlsx`;
  XLSX.writeFile(libro, nombreArchivo);

  return { nombreArchivo, cantidad: ventas.length };
}

/**
 * Exporta a PDF paginado exactamente los registros filtrados de Ventas con totales.
 */
export function exportarVentasPDF(ventas = [], filtros = {}) {
  if (!Array.isArray(ventas) || ventas.length === 0) {
    throw new Error('No hay registros filtrados para exportar.');
  }

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  const montoTotal = ventas.reduce((acc, v) => acc + (Number(v.total) || 0), 0);
  const fechaGen = obtenerFechaHoraGeneracion();
  const filtrosTxt = describirFiltrosActivos(filtros);

  // Franja superior de identidad
  doc.setFillColor(...COLOR_NAVY);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setFillColor(...COLOR_MAUVE);
  doc.rect(0, 24, pageWidth, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('Raíz Urbana - Reporte de Ventas', marginX, 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(234, 217, 207);
  doc.text(`Generado el: ${fechaGen}`, marginX, 18.5);
  doc.text('Gestión Administrativa · Ventas', pageWidth - marginX, 18.5, { align: 'right' });

  // Caja de resumen y filtros activos
  doc.setFillColor(...COLOR_SOFT_BG);
  doc.setDrawColor(...COLOR_BORDER);
  doc.roundedRect(marginX, 30, pageWidth - marginX * 2, 18, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_NAVY);
  doc.text(`Ventas en el reporte: ${ventas.length}`, marginX + 4, 37);
  doc.text(`Monto total acumulado: ${formatoCOP(montoTotal)}`, marginX + 68, 37);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_SLATE);
  const filtrosRecortados = doc.splitTextToSize(`Filtros: ${filtrosTxt}`, pageWidth - marginX * 2 - 8);
  doc.text(filtrosRecortados[0] || '', marginX + 4, 43.5);

  // Tabla paginada con todas las columnas solicitadas
  autoTable(doc, {
    startY: 53,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [[
      'Código',
      'Cliente',
      'Correo',
      'Fecha',
      'Método de Pago',
      'Total',
      'Estado Venta',
      'Estado Pago',
    ]],
    body: ventas.map((v) => [
      v.codigo || String(v.id || ''),
      v.cliente?.nombre || 'Sin cliente',
      v.cliente?.email || '—',
      v.fecha || '—',
      v.metodoPago || '—',
      formatoCOP(v.total),
      v.estadoVenta || '—',
      v.estadoPago || '—',
    ]),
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
    alternateRowStyles: {
      fillColor: [250, 247, 245],
    },
    columnStyles: {
      0: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 44 },
      2: { cellWidth: 56 },
      3: { cellWidth: 24, halign: 'center' },
      4: { cellWidth: 32 },
      5: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 28, halign: 'center' },
      7: { cellWidth: 26, halign: 'center' },
    },
    didDrawPage: (data) => {
      const totalPaginas = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...COLOR_MUTED);
      doc.text(
        'Raíz Urbana · Reporte generado desde Gestión de Ventas',
        marginX,
        pageHeight - 7
      );
      doc.text(
        `Página ${data.pageNumber} de ${totalPaginas}`,
        pageWidth - marginX,
        pageHeight - 7,
        { align: 'right' }
      );
    },
  });

  // Asegurar conteo final exacto "Página X de Y" en todas las páginas
  const totalPaginas = doc.getNumberOfPages();
  for (let i = 1; i <= totalPaginas; i += 1) {
    doc.setPage(i);
    doc.setFillColor(255, 255, 255);
    doc.rect(pageWidth - marginX - 35, pageHeight - 11, 36, 6, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`Página ${i} de ${totalPaginas}`, pageWidth - marginX, pageHeight - 7, {
      align: 'right',
    });
  }

  const fechaArchivo = obtenerHoyBogotaISO();
  const nombreArchivo = `RaizUrbana_Reporte_Ventas_${fechaArchivo}.pdf`;
  doc.save(nombreArchivo);

  return { nombreArchivo, cantidad: ventas.length };
}

/**
 * Construye el Comprobante / Factura de Venta en PDF con membrete de "Raíz Urbana".
 * Retorna { doc, blobUrl, nombreArchivo } para vista previa y descarga directa.
 */
export function construirFacturaVentaPDF(venta) {
  if (!venta) {
    throw new Error('No se encontraron los datos de la venta para generar la factura.');
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const contentWidth = pageWidth - marginX * 2;

  const codigo = venta.codigo || String(venta.id || '000').padStart(3, '0');
  const fechaGen = obtenerFechaHoraGeneracion();
  const items = Array.isArray(venta.items) ? venta.items : [];
  const subtotalCalculado = items.reduce(
    (acc, it) => acc + (Number(it.subtotal) || Number(it.producto?.precio || 0) * Number(it.cantidad || 1)),
    0
  );
  const totalFinal = Number(venta.total || subtotalCalculado || 0);

  // Membrete superior Raíz Urbana
  doc.setFillColor(...COLOR_NAVY);
  doc.rect(0, 0, pageWidth, 34, 'F');
  doc.setFillColor(...COLOR_MAUVE);
  doc.rect(0, 34, pageWidth, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('RAÍZ URBANA', marginX, 15);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(234, 217, 207);
  doc.text('Moda Urbana, Artesanías & Accesorios · Medellín, Colombia', marginX, 22);
  doc.text('Comprobante oficial de venta', marginX, 28);

  // Caja derecha en membrete: N° de comprobante
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(234, 217, 207);
  doc.text('COMPROBANTE DE VENTA', pageWidth - marginX, 13, { align: 'right' });
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text(`N.° ${codigo}`, pageWidth - marginX, 22, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(234, 217, 207);
  doc.text(`Emitido: ${fechaGen}`, pageWidth - marginX, 28, { align: 'right' });

  // Bloque de información (Cliente + Datos de Venta)
  const yInfo = 43;
  const colGap = 6;
  const halfW = (contentWidth - colGap) / 2;

  doc.setFillColor(...COLOR_SOFT_BG);
  doc.setDrawColor(...COLOR_BORDER);
  doc.roundedRect(marginX, yInfo, halfW, 34, 2.5, 2.5, 'FD');
  doc.roundedRect(marginX + halfW + colGap, yInfo, halfW, 34, 2.5, 2.5, 'FD');

  // Columna izquierda: Datos del cliente
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_MAUVE);
  doc.text('DATOS DEL CLIENTE', marginX + 4, yInfo + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLOR_NAVY);
  doc.text(venta.cliente?.nombre || 'Cliente General', marginX + 4, yInfo + 14.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_SLATE);
  doc.text(`Correo: ${venta.cliente?.email || 'No registrado'}`, marginX + 4, yInfo + 21);
  if (venta.cliente?.rol) {
    doc.text(`Perfil: ${venta.cliente.rol}`, marginX + 4, yInfo + 27);
  }

  // Columna derecha: Datos del pago y estado
  const rightX = marginX + halfW + colGap + 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_MAUVE);
  doc.text('INFORMACIÓN DE LA VENTA', rightX, yInfo + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_NAVY);
  doc.text(`Fecha de venta: ${venta.fecha || '—'}`, rightX, yInfo + 14);
  doc.text(`Método de pago: ${venta.metodoPago || '—'}`, rightX, yInfo + 20);
  doc.text(
    `Estado: ${venta.estadoVenta || '—'} · Pago: ${venta.estadoPago || '—'}`,
    rightX,
    yInfo + 26
  );
  if (venta.fechaEntrega) {
    doc.setFontSize(8.5);
    doc.setTextColor(...COLOR_SLATE);
    doc.text(`Fecha de entrega: ${venta.fechaEntrega}`, rightX, yInfo + 31.5);
  }

  // Tabla detallada de productos
  autoTable(doc, {
    startY: yInfo + 42,
    margin: { left: marginX, right: marginX, bottom: 24 },
    head: [['Producto', 'Talla', 'Color', 'Cant.', 'Precio Unit.', 'Subtotal']],
    body:
      items.length > 0
        ? items.map((it) => {
            const precioUnit = Number(it.producto?.precio || 0);
            const cant = Number(it.cantidad || 1);
            const sub = Number(it.subtotal || precioUnit * cant);
            return [
              it.producto?.nombre || 'Producto',
              it.talla || 'Única',
              it.color || 'Único',
              String(cant),
              formatoCOP(precioUnit),
              formatoCOP(sub),
            ];
          })
        : [['Sin ítems detallados registrados', '—', '—', '—', '—', formatoCOP(totalFinal)]],
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 3.5,
      textColor: COLOR_NAVY,
      lineColor: COLOR_BORDER,
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: COLOR_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.8,
    },
    alternateRowStyles: {
      fillColor: [250, 247, 245],
    },
    columnStyles: {
      0: { cellWidth: 68 },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 24, halign: 'center' },
      3: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
    },
  });

  // Totales debajo de la tabla (si queda poco espacio al final, continuar en nueva página)
  let finalY = (doc.lastAutoTable?.finalY || 130) + 8;
  if (finalY + 32 > pageHeight - 22) {
    doc.addPage();
    finalY = 20;
  }
  const totalsW = 74;
  const totalsX = pageWidth - marginX - totalsW;

  doc.setFillColor(...COLOR_SOFT_BG);
  doc.setDrawColor(...COLOR_BORDER);
  doc.roundedRect(totalsX, finalY, totalsW, 24, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_SLATE);
  doc.text('Subtotal:', totalsX + 5, finalY + 8);
  doc.text(formatoCOP(subtotalCalculado || totalFinal), totalsX + totalsW - 5, finalY + 8, {
    align: 'right',
  });

  doc.setDrawColor(...COLOR_BORDER);
  doc.line(totalsX + 4, finalY + 11.5, totalsX + totalsW - 4, finalY + 11.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...COLOR_NAVY);
  doc.text('TOTAL:', totalsX + 5, finalY + 19);
  doc.text(formatoCOP(totalFinal), totalsX + totalsW - 5, finalY + 19, {
    align: 'right',
  });

  // Referencia de pasarela si fue pagada con Mercado Pago
  if (venta.mpPaymentId || venta.mpStatus) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLOR_SLATE);
    const refMp = `Referencia Mercado Pago: ${venta.mpPaymentId ? `#${venta.mpPaymentId}` : 'N/A'}${
      venta.mpStatus ? ` (${venta.mpStatus})` : ''
    }`;
    doc.text(refMp, marginX, finalY + 8);
  }

  // Pie de página con sello de marca
  doc.setDrawColor(...COLOR_BORDER);
  doc.line(marginX, pageHeight - 20, pageWidth - marginX, pageHeight - 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text(
    '¡Gracias por tu compra en Raíz Urbana! · Comprobante de venta generado electrónicamente.',
    pageWidth / 2,
    pageHeight - 13,
    { align: 'center' }
  );

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const nombreArchivo = `RaizUrbana_Comprobante_Venta_${codigo}.pdf`;

  return { doc, blobUrl, nombreArchivo };
}
