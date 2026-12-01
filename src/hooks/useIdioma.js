import { useContext } from 'react';

import IdiomaContext from '../context/IdiomaContext';
import { traducciones } from '../i18n/traducciones';

// Respaldo por si algún componente se usa fuera de IdiomaProvider: queda en español
const valorRespaldo = {
  idioma: 'es',
  cambiarIdioma: () => {},
  t: (clave) =>
    clave
      .split('.')
      .reduce(
        (actual, parte) => (actual && typeof actual === 'object' ? actual[parte] : undefined),
        traducciones.es
      ) ?? clave,
};

/**
 * Hook para leer y cambiar el idioma de la parte pública.
 * Uso: const { t, idioma, cambiarIdioma } = useIdioma();
 */
const useIdioma = () => useContext(IdiomaContext) || valorRespaldo;

export default useIdioma;
