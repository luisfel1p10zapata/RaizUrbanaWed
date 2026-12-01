import { useRef } from 'react';

import './Inicio.css';

import useRevelarAlScroll from '../../../hooks/useRevelarAlScroll';
import HeroInicio from './inicio/HeroInicio';
import CategoriasInicio from './inicio/CategoriasInicio';
import {
  ComoComprar,
  LineasProducto,
  PorQueElegirnos,
  QuienesSomos,
} from './inicio/SeccionesInicio';
import FooterInicio from './inicio/FooterInicio';

/**
 * Landing pública de Raíz Urbana (/inicio).
 * Hero → Nuestras categorías → Quiénes somos → Líneas de producto →
 * Cómo comprar → Por qué elegirnos → Footer.
 */
const Inicio = () => {
  const refPagina = useRef(null);

  // Las secciones con [data-revelar] aparecen al hacer scroll
  useRevelarAlScroll(refPagina);

  return (
    <main className="inicio-page" ref={refPagina}>
      <HeroInicio />

      <CategoriasInicio />

      {/* Va a todo el ancho, por eso queda fuera de .inicio-contenido */}
      <QuienesSomos />

      <div className="inicio-contenido">
        <LineasProducto />
        <ComoComprar />
        <PorQueElegirnos />
      </div>

      <FooterInicio />
    </main>
  );
};

export default Inicio;
