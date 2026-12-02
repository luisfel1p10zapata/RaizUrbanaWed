import { useRef } from 'react';

import './Inicio.css';

import useRevelarAlScroll from '../../../hooks/useRevelarAlScroll';
import HeroInicio from './inicio/HeroInicio';
import CategoriasInicio from './inicio/CategoriasInicio';
import ComoComprar from './inicio/ComoComprar';
import MasVendidos from './inicio/MasVendidos';
import PorQueElegirnos from './inicio/PorQueElegirnos';
import { LineasProducto, QuienesSomos } from './inicio/SeccionesInicio';
import FooterInicio from './inicio/FooterInicio';

/**
 * Landing pública de Raíz Urbana (/inicio).
 * Hero → Nuestras categorías → Quiénes somos → Líneas de producto →
 * Lo más vendido → Cómo comprar → Por qué elegirnos → Footer.
 */
const Inicio = () => {
  const refPagina = useRef(null);

  // Las secciones con [data-revelar] aparecen al hacer scroll
  useRevelarAlScroll(refPagina);

  return (
    <main className="inicio-page" ref={refPagina}>
      <HeroInicio />

      <CategoriasInicio />

      <QuienesSomos />

      {/* Todo el ancho: lleva las mismas ondas de fondo que "Nuestras categorías" */}
      <LineasProducto />

      {/* Carrusel de productos con vista rápida y agregar al carrito */}
      <MasVendidos />

      {/* Todo el ancho, con las mismas ondas: acordeón de pasos + panel visual */}
      <ComoComprar />

      {/* Última sección: fondo de "Quiénes somos", modelo y 4 tarjetas */}
      <PorQueElegirnos />

      <FooterInicio />
    </main>
  );
};

export default Inicio;
