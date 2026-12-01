import { useEffect } from 'react';

/**
 * Hace aparecer con animación los elementos con el atributo [data-revelar]
 * dentro del contenedor cuando entran en pantalla (IntersectionObserver).
 *
 * - Agrega la clase "revelar-activo" al contenedor: solo entonces el CSS oculta
 *   los elementos, así el contenido nunca queda invisible si falla el JS.
 * - Si el usuario prefiere movimiento reducido o el navegador no soporta
 *   IntersectionObserver, todo se muestra de inmediato.
 * - Observa también los elementos que aparecen después (por ejemplo, los
 *   productos que llegan de la API).
 */
const useRevelarAlScroll = (refContenedor) => {
  useEffect(() => {
    const contenedor = refContenedor.current;
    if (!contenedor) return undefined;

    const sinMovimiento =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    if (sinMovimiento || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    contenedor.classList.add('revelar-activo');

    const observador = new IntersectionObserver(
      (entradas) => {
        entradas.forEach((entrada) => {
          if (entrada.isIntersecting) {
            entrada.target.classList.add('is-visible');
            observador.unobserve(entrada.target);
          }
        });
      },
      { threshold: 0.15, rootMargin: '0px 0px -40px 0px' }
    );

    const observarPendientes = () => {
      contenedor
        .querySelectorAll('[data-revelar]:not(.is-visible)')
        .forEach((elemento) => observador.observe(elemento));
    };

    observarPendientes();

    // Elementos que se agregan después del primer render
    const vigilante = new MutationObserver(observarPendientes);
    vigilante.observe(contenedor, { childList: true, subtree: true });

    return () => {
      observador.disconnect();
      vigilante.disconnect();
      contenedor.classList.remove('revelar-activo');
    };
  }, [refContenedor]);
};

export default useRevelarAlScroll;
