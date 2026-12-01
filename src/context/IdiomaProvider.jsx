import { useCallback, useEffect, useMemo, useState } from 'react';

import IdiomaContext from './IdiomaContext';
import {
  IDIOMA_POR_DEFECTO,
  IDIOMAS_DISPONIBLES,
  traducciones,
} from '../i18n/traducciones';

const CLAVE_ALMACENAMIENTO = 'raiz_urbana_idioma';

// Lee el idioma guardado; si no hay o el navegador bloquea el almacenamiento, usa español
const leerIdiomaGuardado = () => {
  try {
    const guardado = localStorage.getItem(CLAVE_ALMACENAMIENTO);
    return IDIOMAS_DISPONIBLES.includes(guardado) ? guardado : IDIOMA_POR_DEFECTO;
  } catch {
    return IDIOMA_POR_DEFECTO;
  }
};

// Busca una clave con puntos (por ejemplo 'hero.tarjetas.calidad.titulo') dentro de un objeto
const buscarClave = (objeto, clave) =>
  clave.split('.').reduce(
    (actual, parte) => (actual && typeof actual === 'object' ? actual[parte] : undefined),
    objeto
  );

/**
 * Proveedor del idioma. Expone:
 * - idioma: 'es' | 'en'
 * - cambiarIdioma(nuevo)
 * - t(clave): devuelve el texto (o lista) traducido, con respaldo en español
 */
const IdiomaProvider = ({ children }) => {
  const [idioma, setIdioma] = useState(leerIdiomaGuardado);

  // Mantiene el atributo lang del documento y guarda la preferencia
  useEffect(() => {
    document.documentElement.setAttribute('lang', idioma);

    try {
      localStorage.setItem(CLAVE_ALMACENAMIENTO, idioma);
    } catch {
      // Si el almacenamiento está bloqueado, el idioma solo dura la visita actual
    }
  }, [idioma]);

  const cambiarIdioma = useCallback((nuevo) => {
    if (IDIOMAS_DISPONIBLES.includes(nuevo)) {
      setIdioma(nuevo);
    }
  }, []);

  const t = useCallback(
    (clave) => {
      const valor = buscarClave(traducciones[idioma], clave);
      if (valor !== undefined) return valor;

      const respaldo = buscarClave(traducciones[IDIOMA_POR_DEFECTO], clave);
      return respaldo !== undefined ? respaldo : clave;
    },
    [idioma]
  );

  const valor = useMemo(
    () => ({ idioma, cambiarIdioma, t }),
    [idioma, cambiarIdioma, t]
  );

  return (
    <IdiomaContext.Provider value={valor}>
      {children}
    </IdiomaContext.Provider>
  );
};

export default IdiomaProvider;
