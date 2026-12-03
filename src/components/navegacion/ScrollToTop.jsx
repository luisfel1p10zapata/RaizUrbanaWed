import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * Lleva la página al inicio en cada cambio de ruta (pathname).
 * - No actúa con el botón atrás/adelante del navegador (navegación POP),
 *   para que el navegador recupere la posición donde estaba el usuario.
 * - No actúa en los enlaces con ancla (#): esos llevan a su sección.
 * Se monta una sola vez dentro del BrowserRouter.
 */
const ScrollToTop = () => {
  const { pathname, hash } = useLocation();
  const tipoNavegacion = useNavigationType();

  useEffect(() => {
    if (tipoNavegacion === 'POP' || hash) return;

    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, hash, tipoNavegacion]);

  return null;
};

export default ScrollToTop;
