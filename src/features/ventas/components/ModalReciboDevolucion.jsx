import { useEffect, useRef, useState } from 'react';
import { X, Printer } from 'lucide-react';
import Button from '../../../components/ui/Button';
import AppAlert from '../../../components/ui/AppAlert';
import { formatearFecha, formatearMoneda } from '../constants/devolucionesConstants';
import { obtenerReciboDevolucion } from '../../../services/devolucionesService';
import '../styles/devoluciones/ModalReciboDevolucion.css';
import '../styles/devoluciones/ComprobanteDevolucion.css';
// Los mismos estilos del comprobante, como texto, para escribirlos en el iframe de impresión
import estilosComprobante from '../styles/devoluciones/ComprobanteDevolucion.css?raw';

const LOGO = '/images/logo-ru.png';

// Hoja de impresión: tamaño carta con márgenes y solo el comprobante
const ESTILOS_PAGINA = `
  @page { size: letter; margin: 1.5cm; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`;

/*
 * Fecha con hora (solo si el dato la trae). Ej.: "21/11/2026 · 3:45 p. m."
 * Si viene solo la fecha, se muestra como dd/mm/aaaa.
 */
const formatearFechaHora = (valor) => {
  if (!valor) return '';
  const texto = String(valor);
  const tieneHora = /[T ]\d{2}:\d{2}/.test(texto);
  if (!tieneHora) return formatearFecha(texto);

  const fecha = new Date(texto);
  if (Number.isNaN(fecha.getTime())) return formatearFecha(texto);

  const hora = fecha.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
  return `${formatearFecha(texto)} · ${hora}`;
};

// Espera a que carguen las imágenes del documento (el logo) antes de imprimir
const esperarImagenes = (doc) =>
  Promise.all(
    [...doc.images].map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((resolver) => {
            img.onload = resolver;
            img.onerror = resolver;
          })
    )
  );

/**
 * Imprime el comprobante en un iframe oculto que solo contiene su HTML y sus
 * estilos. Así no lo afectan el layout del panel (100dvh, overflow hidden),
 * el modal (position fixed) ni la impresión de otras partes del sistema, y
 * no es una ventana emergente que el navegador pueda bloquear.
 */
const imprimirEnIframe = async (hoja, titulo) => {
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('tabindex', '-1');
  iframe.className = 'comp-iframe-impresion';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument;
  doc.open();
  doc.write(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <base href="${window.location.origin}/" />
    <title>${titulo}</title>
    <style>${estilosComprobante}${ESTILOS_PAGINA}</style>
  </head>
  <body>${hoja.outerHTML}</body>
</html>`);
  doc.close();

  await esperarImagenes(doc);
  if (doc.fonts?.ready) await doc.fonts.ready;

  const quitar = () => iframe.remove();
  iframe.contentWindow.onafterprint = quitar;
  // Respaldo por si el navegador no dispara afterprint
  window.setTimeout(quitar, 60000);

  iframe.contentWindow.focus();
  iframe.contentWindow.print();
};

export default function ModalReciboDevolucion({
  isOpen,
  onClose,
  devolucionId,
}) {
  const [loading, setLoading] = useState(true);
  const [recibo, setRecibo] = useState(null);
  const [error, setError] = useState(null);
  const [imprimiendo, setImprimiendo] = useState(false);
  const refHoja = useRef(null);

  useEffect(() => {
    if (!isOpen || !devolucionId) return;

    let isMounted = true;
    const fetchRecibo = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await obtenerReciboDevolucion(devolucionId);
        if (isMounted) {
          setRecibo(data);
        }
      } catch (err) {
        if (isMounted) {
          setRecibo(null);
          setError(
            err.response?.data?.detail ||
            err.message ||
            'No fue posible obtener el recibo de la devolución.'
          );
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchRecibo();

    return () => {
      isMounted = false;
    };
  }, [isOpen, devolucionId]);

  if (!isOpen) return null;

  // Solo imprime con los datos ya cargados (el comprobante está en pantalla)
  const handlePrint = async () => {
    if (!recibo || loading || !refHoja.current || imprimiendo) return;

    setImprimiendo(true);
    try {
      await imprimirEnIframe(
        refHoja.current,
        `Comprobante de devolución ${recibo.codigo_recibo || ''}`.trim()
      );
    } catch {
      setError('No fue posible abrir la impresión del comprobante. Inténtalo de nuevo.');
    } finally {
      setImprimiendo(false);
    }
  };

  const res = recibo?.resolucion;
  const prod = recibo?.producto;
  const cliente = recibo?.cliente;
  const venta = recibo?.venta;
  const motivo = recibo?.motivo;

  const documento = [cliente?.tipo_documento, cliente?.numero_documento].filter(Boolean).join(' ');
  const variante = [prod?.talla && `Talla ${prod.talla}`, prod?.color].filter(Boolean).join(' · ');
  const fechaComprobante = res?.fecha_realizacion || recibo?.fecha_devolucion;
  const cambio = res?.producto_cambio;
  const varianteCambio = [cambio?.talla && `Talla ${cambio.talla}`, cambio?.color].filter(Boolean).join(' · ');

  // Texto de la diferencia en los cambios de producto
  const textoDiferencia = (() => {
    if (!res || res.categoria !== 'Cambio' || res.diferencia_cambio === undefined || res.diferencia_cambio === null) {
      return null;
    }
    const dif = Number(res.diferencia_cambio || 0);
    if (dif > 0) return `El cliente pagó ${formatearMoneda(dif)}`;
    if (dif < 0) return `Se devolvió ${formatearMoneda(Math.abs(dif))} al cliente`;
    return 'Sin diferencia';
  })();

  return (
    <div className="ru-modal-overlay" onClick={onClose}>
      <div
        className="ru-modal dev-recibo-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="comp-titulo"
      >
        {/* Header del modal */}
        <div className="ru-modal-header">
          <div>
            <span className="ru-modal-eyebrow">COMPROBANTE OFICIAL</span>
            <h2 className="ru-modal-title">Recibo de Devolución</h2>
          </div>
          <button
            type="button"
            className="ru-modal-close"
            onClick={onClose}
            aria-label="Cerrar modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="ru-modal-body dev-recibo-body">
          {error && (
            <AppAlert
              type="error"
              message={error}
              onClose={() => setError(null)}
            />
          )}

          {loading ? (
            <div className="dev-recibo-cargando">Cargando recibo oficial...</div>
          ) : recibo ? (
            /* Comprobante: el mismo HTML se usa en pantalla y en la impresión */
            <article ref={refHoja} className="comprobante-devolucion">
              {/* 1. Encabezado */}
              <header className="comp-encabezado">
                <div className="comp-marca">
                  <img className="comp-logo" src={LOGO} alt="Raíz Urbana" />
                  <div>
                    <p className="comp-marca-nombre">Raíz Urbana</p>
                    <h1 id="comp-titulo" className="comp-titulo">Comprobante de devolución</h1>
                  </div>
                </div>

                <dl className="comp-encabezado-datos">
                  {recibo.codigo_recibo && (
                    <div>
                      <dt>N.º de devolución</dt>
                      <dd className="comp-codigo">{recibo.codigo_recibo}</dd>
                    </div>
                  )}
                  {fechaComprobante && (
                    <div>
                      <dt>{res?.fecha_realizacion ? 'Fecha de la resolución' : 'Fecha'}</dt>
                      <dd>{formatearFechaHora(fechaComprobante)}</dd>
                    </div>
                  )}
                  {res?.fecha_realizacion && recibo.fecha_devolucion && (
                    <div>
                      <dt>Fecha de la devolución</dt>
                      <dd>{formatearFecha(recibo.fecha_devolucion)}</dd>
                    </div>
                  )}
                </dl>
              </header>

              {/* 2. Cliente y venta asociada */}
              <section className="comp-dos-columnas">
                <div className="comp-bloque">
                  <h2 className="comp-subtitulo">Cliente</h2>
                  <dl className="comp-lista">
                    {cliente?.nombre && (
                      <div><dt>Nombre</dt><dd>{cliente.nombre}</dd></div>
                    )}
                    {documento && (
                      <div><dt>Documento</dt><dd>{documento}</dd></div>
                    )}
                    {cliente?.correo && (
                      <div><dt>Correo</dt><dd>{cliente.correo}</dd></div>
                    )}
                    {cliente?.telefono && (
                      <div><dt>Teléfono</dt><dd>{cliente.telefono}</dd></div>
                    )}
                  </dl>
                </div>

                <div className="comp-bloque">
                  <h2 className="comp-subtitulo">Venta asociada</h2>
                  <dl className="comp-lista">
                    {venta?.codigo_venta && (
                      <div><dt>N.º de venta</dt><dd>{venta.codigo_venta}</dd></div>
                    )}
                    {venta?.fecha && (
                      <div><dt>Fecha de la venta</dt><dd>{formatearFecha(venta.fecha)}</dd></div>
                    )}
                    {venta?.metodo_pago && (
                      <div><dt>Método de pago</dt><dd>{venta.metodo_pago}</dd></div>
                    )}
                  </dl>
                </div>
              </section>

              {/* 3. Productos devueltos */}
              <section>
                <h2 className="comp-subtitulo">Productos devueltos</h2>
                <table className="comp-tabla">
                  <thead>
                    <tr>
                      <th scope="col">Producto</th>
                      <th scope="col">Talla / color</th>
                      <th scope="col" className="comp-num">Cant.</th>
                      <th scope="col" className="comp-num">Precio unitario</th>
                      <th scope="col" className="comp-num">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{prod?.nombre || '—'}</td>
                      <td>{variante || '—'}</td>
                      <td className="comp-num">{recibo.cantidad}</td>
                      <td className="comp-num">
                        {prod?.precio_unitario !== undefined && prod?.precio_unitario !== null
                          ? formatearMoneda(prod.precio_unitario)
                          : '—'}
                      </td>
                      <td className="comp-num comp-fuerte">
                        {prod?.subtotal_devuelto !== undefined && prod?.subtotal_devuelto !== null
                          ? formatearMoneda(prod.subtotal_devuelto)
                          : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </section>

              {/* 4. Motivo de la devolución */}
              {(motivo?.nombre || recibo.observaciones) && (
                <section className="comp-bloque">
                  <h2 className="comp-subtitulo">Motivo de la devolución</h2>
                  {motivo?.nombre && <p className="comp-texto">{motivo.nombre}</p>}
                  {recibo.observaciones && (
                    <p className="comp-texto comp-texto-suave">{recibo.observaciones}</p>
                  )}
                </section>
              )}

              {/* 5. Resolución */}
              {res && (
                <section className="comp-resolucion">
                  <h2 className="comp-subtitulo">Resolución</h2>
                  <p className="comp-texto">
                    <strong>{res.tipo || '—'}</strong>
                    {res.categoria ? ` (${res.categoria})` : ''}
                  </p>

                  {res.categoria === 'Reembolso' &&
                    res.monto_reembolso !== undefined &&
                    res.monto_reembolso !== null && (
                      <p className="comp-monto">
                        <span>Monto reembolsado</span>
                        <strong>{formatearMoneda(res.monto_reembolso)}</strong>
                      </p>
                    )}

                  {res.categoria === 'Cambio' && res.producto_cambio && (
                    <p className="comp-texto">
                      Producto entregado: <strong>{cambio.nombre}</strong>
                      {varianteCambio && ` (${varianteCambio})`}
                      {cambio.precio_actual !== undefined &&
                        cambio.precio_actual !== null &&
                        ` · ${formatearMoneda(cambio.precio_actual)}`}
                    </p>
                  )}

                  {res.categoria === 'Cambio' && !res.producto_cambio && (
                    <p className="comp-texto">Reposición del mismo producto.</p>
                  )}

                  {textoDiferencia && (
                    <p className="comp-texto">Diferencia: <strong>{textoDiferencia}</strong></p>
                  )}

                  {/* 6. Notas de resolución */}
                  {res.detalle && (
                    <div className="comp-notas">
                      <h3 className="comp-subtitulo-menor">Notas de resolución</h3>
                      <p className="comp-texto">{res.detalle}</p>
                    </div>
                  )}
                </section>
              )}

              {/* 7. Pie: firmas, quién gestionó y cierre */}
              <footer className="comp-pie">
                <div className="comp-firmas">
                  <div className="comp-firma">
                    <span className="comp-firma-linea" />
                    <span className="comp-firma-nombre">Firma del cliente</span>
                    {cliente?.nombre && <span className="comp-firma-sub">{cliente.nombre}</span>}
                  </div>
                  <div className="comp-firma">
                    <span className="comp-firma-linea" />
                    <span className="comp-firma-nombre">Firma de quien atiende</span>
                    {recibo.atendido_por && (
                      <span className="comp-firma-sub">{recibo.atendido_por}</span>
                    )}
                  </div>
                </div>

                {recibo.atendido_por && (
                  <p className="comp-gestion">
                    Resolución gestionada por <strong>{recibo.atendido_por}</strong>.
                  </p>
                )}
                <p className="comp-cierre">
                  Gracias por confiar en Raíz Urbana. Conserva este comprobante como soporte de tu devolución.
                </p>
              </footer>
            </article>
          ) : null}
        </div>

        {/* Botones (solo en pantalla: no forman parte del comprobante impreso) */}
        <div className="dev-recibo-footer">
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            variant="primary"
            onClick={handlePrint}
            disabled={!recibo || loading || imprimiendo}
          >
            <Printer size={16} />
            {imprimiendo ? 'Preparando...' : 'Imprimir'}
          </Button>
        </div>
      </div>
    </div>
  );
}
