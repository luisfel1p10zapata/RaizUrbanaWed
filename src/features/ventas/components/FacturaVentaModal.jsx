import { useEffect } from "react";
import { createPortal } from "react-dom";

import { Icons } from "../../../components/ui/Icons";
import { formatoMoneda } from "../../../data/dataVentas";

/**
 * Modal de vista previa y descarga directa del Comprobante de Venta en PDF ("Raíz Urbana").
 * Renderizado mediante Portal para preservar el fondo semitransparente sobre cualquier vista.
 */
export default function FacturaVentaModal({ factura, onClose }) {
  useEffect(() => {
    if (!factura) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [factura, onClose]);

  if (!factura) return null;

  const { venta, doc, blobUrl, nombreArchivo } = factura;

  const handleDescargar = () => {
    if (doc && nombreArchivo) {
      doc.save(nombreArchivo);
    }
  };

  const handleAbrirPestana = () => {
    if (blobUrl) {
      window.open(blobUrl, "_blank", "noopener,noreferrer");
    }
  };

  const modalMarkup = (
    <div
      className="ru-v-factura-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Comprobante de venta ${venta?.codigo || ""}`}
      onClick={onClose}
    >
      <div className="ru-v-factura-modal" onClick={(e) => e.stopPropagation()}>
        <header className="ru-v-factura-header">
          <div>
            <span className="ru-v-factura-eyebrow">
              RAÍZ URBANA · COMPROBANTE #{venta?.codigo || ""}
            </span>
            <h2 className="ru-v-factura-title">Comprobante de Venta (PDF)</h2>
          </div>
          <button
            type="button"
            className="ru-v-factura-close"
            onClick={onClose}
            aria-label="Cerrar comprobante"
          >
            <Icons.Close width={18} height={18} />
          </button>
        </header>

        <div className="ru-v-factura-meta">
          <div>
            <span>Cliente</span>
            <strong>{venta?.cliente?.nombre || "Cliente General"}</strong>
          </div>
          <div>
            <span>Fecha</span>
            <strong>{venta?.fecha || "—"}</strong>
          </div>
          <div>
            <span>Método de pago</span>
            <strong>{venta?.metodoPago || "—"}</strong>
          </div>
          <div>
            <span>Total</span>
            <strong>{formatoMoneda(venta?.total || 0)}</strong>
          </div>
        </div>

        <div className="ru-v-factura-preview">
          <iframe
            src={blobUrl}
            title={`Factura venta ${venta?.codigo || ""}`}
            className="ru-v-factura-iframe"
          />
        </div>

        <footer className="ru-v-factura-footer">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cerrar
          </button>
          <div className="ru-v-factura-footer-right">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleAbrirPestana}
            >
              <Icons.Print width={15} height={15} />
              <span>Abrir en pestaña</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleDescargar}
            >
              <Icons.Download width={15} height={15} />
              <span>Descargar PDF</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );

  if (typeof document === "undefined") return modalMarkup;
  return createPortal(modalMarkup, document.body);
}
