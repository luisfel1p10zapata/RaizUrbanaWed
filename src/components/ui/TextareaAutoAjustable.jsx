import { useCallback, useLayoutEffect, useRef } from 'react';

import '../../styles/TextareaAutoAjustable.css';

/**
 * Textarea que ajusta su altura al texto escrito.
 * - Empieza con la altura de sus `rows` (la misma de antes) y crece hacia abajo
 *   hasta `maxFilas` líneas; a partir de ahí aparece el scroll interno.
 * - Se reduce al borrar texto. Sin el control de redimensionar (resize: none).
 * - Recibe y reenvía las mismas props de un <textarea> (className, maxLength,
 *   value, onChange…), así que conserva su estilo visual y sus validaciones.
 *
 * @param {number} maxFilas  Líneas máximas antes del scroll interno (por defecto 7).
 */
const TextareaAutoAjustable = ({ maxFilas = 7, className = '', value, ...props }) => {
  const refCampo = useRef(null);

  const ajustarAltura = useCallback(() => {
    const campo = refCampo.current;
    if (!campo) return;

    const estilos = window.getComputedStyle(campo);
    const alturaLinea = parseFloat(estilos.lineHeight) || parseFloat(estilos.fontSize) * 1.4;
    const extras =
      parseFloat(estilos.paddingTop) +
      parseFloat(estilos.paddingBottom) +
      parseFloat(estilos.borderTopWidth) +
      parseFloat(estilos.borderBottomWidth);
    const alturaMaxima = alturaLinea * maxFilas + extras;

    // Se reinicia para medir: con height auto el mínimo lo marcan los rows
    campo.style.height = 'auto';
    const alturaContenido = campo.scrollHeight + parseFloat(estilos.borderTopWidth) + parseFloat(estilos.borderBottomWidth);

    campo.style.height = `${Math.min(alturaContenido, alturaMaxima)}px`;
    campo.style.overflowY = alturaContenido > alturaMaxima ? 'auto' : 'hidden';
  }, [maxFilas]);

  // Cada vez que cambia el texto (también al abrir con texto existente)
  useLayoutEffect(() => {
    ajustarAltura();
  }, [value, ajustarAltura]);

  return (
    <textarea
      ref={refCampo}
      className={`textarea-auto ${className}`.trim()}
      value={value}
      {...props}
    />
  );
};

export default TextareaAutoAjustable;
