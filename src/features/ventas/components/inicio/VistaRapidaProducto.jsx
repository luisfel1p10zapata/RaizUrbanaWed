import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Minus, Plus, ShoppingBag, X } from 'lucide-react';

import { esUrlImagenValida } from '../../utils/carritoStorage';
import { formatoPrecio, obtenerImagen } from '../../utils/productosCatalogo';
import { rellenarTexto as rellenar } from '../../utils/rellenarTexto';

// Duración de la animación de salida (debe coincidir con el CSS)
const DURACION_SALIDA = 220;

const SELECTOR_ENFOCABLES =
  'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Vista rápida de un producto de la landing (modal; hoja inferior en móvil).
 * - Se cierra con X, Escape o clic fuera, con animación de salida.
 * - Bloquea el scroll del fondo y atrapa el foco; al cerrar, el foco vuelve
 *   al elemento que la abrió (lo maneja el componente padre).
 * - Si el producto tiene varias opciones, el usuario debe elegir color y talla
 *   antes de agregar (no se elige una variante por defecto).
 *
 * @param {object}   producto     Producto con el formato del catálogo.
 * @param {Function} onCerrar     Se llama cuando termina la animación de salida.
 * @param {Function} onAgregar    (producto, variante, cantidad) => Promise.
 * @param {string}   estado       'inactivo' | 'cargando' | 'agregado' para este producto.
 * @param {Element}  contenedor   Elemento donde se monta el modal (la página de la landing).
 * @param {Function} t            Traducciones.
 */
const VistaRapidaProducto = ({ producto, onCerrar, onAgregar, estado, contenedor, t }) => {
  const refDialogo = useRef(null);
  const refCerrar = useRef(null);
  const [saliendo, setSaliendo] = useState(false);

  const colores = producto.colores;
  const tallas = producto.tallas;

  // Si solo hay una opción, queda elegida; si hay varias, el usuario decide
  const [color, setColor] = useState(colores.length === 1 ? colores[0] : '');
  const [talla, setTalla] = useState(tallas.length === 1 ? tallas[0] : '');
  const [cantidad, setCantidad] = useState(1);
  const [fotoActiva, setFotoActiva] = useState(0);

  // Variante que coincide exactamente con la selección
  const variante = useMemo(
    () => producto.variantes.find((v) => v.color === color && v.talla === talla) || null,
    [producto.variantes, color, talla]
  );

  const stock = variante ? Number(variante.stock || 0) : 0;
  const agotado = producto.stockTotal <= 0 || (variante && stock <= 0);
  const precio = variante?.precio || producto.precio;

  // Galería: fotos del producto + foto válida de la variante elegida, sin repetir
  const galeria = useMemo(() => {
    const fotos = [
      ...(producto.fotos || []),
      esUrlImagenValida(variante?.foto) ? variante.foto : null,
    ].filter((foto) => foto && /^(https?:\/\/|\/|data:image\/)/i.test(foto));
    const unicas = [...new Set(fotos)];
    return unicas.length > 0 ? unicas : [obtenerImagen(producto)];
  }, [producto, variante]);

  const cerrar = useCallback(() => {
    setSaliendo(true);
    window.setTimeout(onCerrar, DURACION_SALIDA);
  }, [onCerrar]);

  // Bloquea el scroll del fondo y lleva el foco al botón de cerrar
  useEffect(() => {
    const overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    refCerrar.current?.focus();

    return () => {
      document.body.style.overflow = overflowPrevio;
    };
  }, []);

  // Escape cierra; Tab queda atrapado dentro del diálogo
  const alTeclear = (evento) => {
    if (evento.key === 'Escape') {
      evento.stopPropagation();
      cerrar();
      return;
    }

    if (evento.key !== 'Tab') return;

    const enfocables = [...refDialogo.current.querySelectorAll(SELECTOR_ENFOCABLES)];
    if (enfocables.length === 0) return;

    const primero = enfocables[0];
    const ultimo = enfocables[enfocables.length - 1];

    if (evento.shiftKey && document.activeElement === primero) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && document.activeElement === ultimo) {
      evento.preventDefault();
      primero.focus();
    }
  };

  // Tallas sin stock para el color elegido
  const tallaSinStock = (opcion) => {
    const coincidencias = producto.variantes.filter(
      (v) => v.talla === opcion && (!color || v.color === color)
    );
    return coincidencias.length > 0 && coincidencias.every((v) => Number(v.stock || 0) <= 0);
  };

  const puedeAgregar = Boolean(variante) && !agotado && estado !== 'cargando';
  const idTitulo = `vista-rapida-titulo-${producto.id}`;

  const etiquetaBoton = (() => {
    if (agotado) return t('masVendidos.agotado');
    if (estado === 'cargando') return t('masVendidos.agregando');
    if (estado === 'agregado') return t('masVendidos.agregado');
    return t('masVendidos.modal.agregarCarrito');
  })();

  const IconoBoton =
    estado === 'cargando' ? Loader2 : estado === 'agregado' ? Check : ShoppingBag;

  const modal = (
    <div
      className={`mv-modal-capa${saliendo ? ' is-saliendo' : ''}`}
      onMouseDown={(evento) => {
        // Clic fuera del diálogo (en el fondo) lo cierra
        if (evento.target === evento.currentTarget) cerrar();
      }}
    >
      <div
        ref={refDialogo}
        className="mv-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        onKeyDown={alTeclear}
      >
        <button
          ref={refCerrar}
          type="button"
          className="mv-modal-cerrar"
          onClick={cerrar}
          aria-label={t('masVendidos.modal.cerrar')}
        >
          <X size={20} aria-hidden="true" />
        </button>

        {/* Galería */}
        <div className="mv-modal-media">
          <img
            key={galeria[fotoActiva]}
            className={`mv-modal-imagen${agotado ? ' is-agotado' : ''}`}
            src={galeria[fotoActiva] || galeria[0]}
            alt={rellenar(t('masVendidos.modal.imagen'), {
              numero: fotoActiva + 1,
              nombre: producto.nombre,
            })}
          />

          {galeria.length > 1 && (
            <div className="mv-modal-miniaturas">
              {galeria.map((foto, indice) => (
                <button
                  key={foto}
                  type="button"
                  className={`mv-modal-miniatura${indice === fotoActiva ? ' is-activa' : ''}`}
                  onClick={() => setFotoActiva(indice)}
                  aria-label={rellenar(t('masVendidos.modal.imagen'), {
                    numero: indice + 1,
                    nombre: producto.nombre,
                  })}
                  aria-pressed={indice === fotoActiva}
                >
                  <img src={foto} alt="" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Información */}
        <div className="mv-modal-cuerpo">
          <span className="mv-modal-badge">
            {t(`masVendidos.publicos.${producto.publicoNorm}`)} ·{' '}
            {t(`masVendidos.grupos.${producto.grupoCategoria}`)}
          </span>
          <span className="mv-modal-subcategoria">{producto.tipo}</span>

          <h2 id={idTitulo} className="mv-modal-nombre">
            {producto.nombre}
          </h2>

          <p className="mv-modal-precio">{formatoPrecio(precio)}</p>

          {producto.descripcion && (
            <p className="mv-modal-descripcion">{producto.descripcion}</p>
          )}

          {colores.length > 0 && (
            <fieldset className="mv-modal-grupo">
              <legend>{t('masVendidos.modal.color')}</legend>
              <div className="mv-modal-opciones">
                {colores.map((opcion) => (
                  <button
                    key={opcion}
                    type="button"
                    className={`mv-chip${color === opcion ? ' is-activo' : ''}`}
                    aria-pressed={color === opcion}
                    onClick={() => {
                      setColor(opcion);
                      setCantidad(1);
                    }}
                  >
                    {opcion}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {tallas.length > 0 && (
            <fieldset className="mv-modal-grupo">
              <legend>{t('masVendidos.modal.talla')}</legend>
              <div className="mv-modal-opciones">
                {tallas.map((opcion) => (
                  <button
                    key={opcion}
                    type="button"
                    className={`mv-chip${talla === opcion ? ' is-activo' : ''}`}
                    aria-pressed={talla === opcion}
                    disabled={tallaSinStock(opcion)}
                    onClick={() => {
                      setTalla(opcion);
                      setCantidad(1);
                    }}
                  >
                    {opcion}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <div className="mv-modal-grupo">
            <span className="mv-modal-etiqueta">{t('masVendidos.modal.cantidad')}</span>
            <div className="mv-modal-cantidad-fila">
              <div className="mv-cantidad">
                <button
                  type="button"
                  onClick={() => setCantidad((valor) => Math.max(1, valor - 1))}
                  disabled={cantidad <= 1 || agotado}
                  aria-label={t('masVendidos.modal.menos')}
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <output aria-live="polite">{cantidad}</output>
                <button
                  type="button"
                  onClick={() => setCantidad((valor) => Math.min(stock || 1, valor + 1))}
                  disabled={!variante || agotado || cantidad >= stock}
                  aria-label={t('masVendidos.modal.mas')}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>

              {variante && !agotado && (
                <span className="mv-modal-stock">
                  {rellenar(t('masVendidos.modal.disponibles'), { stock })}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            className={`ru-boton ru-boton--oscuro mv-modal-agregar${
              estado === 'agregado' ? ' is-agregado' : ''
            }`}
            onClick={() => onAgregar(producto, variante, cantidad)}
            disabled={!puedeAgregar}
            aria-live="polite"
          >
            <IconoBoton
              size={18}
              aria-hidden="true"
              className={estado === 'cargando' ? 'mv-girar' : undefined}
            />
            <span>{etiquetaBoton}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, contenedor || document.body);
};

export default VistaRapidaProducto;
