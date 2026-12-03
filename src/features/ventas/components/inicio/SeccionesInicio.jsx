import {
  Gem,
  Heart,
  Shirt,
} from 'lucide-react';

import useIdioma from '../../../../hooks/useIdioma';
import Destellos from './Destellos';
import HighlightCard from './HighlightCard';
import OndasFondo from './OndasFondo';

/* ---------------------------------------------------------
   1. Quiénes somos
--------------------------------------------------------- */

// Imagen en public/: se usa con ruta absoluta (respetar mayúsculas del nombre)
const MODELO_QUIENES = '/images/landing/Quienes-Somos.png';

/*
 * Decoración detrás de la modelo. Coordenadas en la caja de la modelo
 * (viewBox 612×1000: 0 = borde izquierdo de su silueta, 1000 = sus pies).
 * Lo que sale de la caja se ve gracias a overflow: visible.
 */
const ARCO_IZQUIERDO = 'M 144 69 C 40 120 -40 240 -29 340 S 10 500 60 560';
const CURVA_DERECHA = 'M 470 470 C 560 380 700 300 760 330 S 762 392 735 405';

const DESTELLOS_QUIENES = [
  { x: 144, y: 69, r: 20 },
  { x: -6, y: 448, r: 16 },
  { x: 735, y: 405, r: 10 },
  { x: 862, y: 231, r: 14 },
];

const TARJETAS_QUIENES = [
  { clave: 'proposito', Icono: Shirt },
  { clave: 'calidad', Icono: Gem },
  { clave: 'cercania', Icono: Heart },
];

export const QuienesSomos = () => {
  const { t } = useIdioma();

  return (
    <section className="inicio-quienes" aria-labelledby="inicio-quienes-titulo">
      {/* Texto (izquierda): aparece escalonado */}
      <div className="inicio-quienes-texto">
        <span className="inicio-etiqueta" data-revelar>
          {t('quienesSomos.etiqueta')}
        </span>

        <h2
          id="inicio-quienes-titulo"
          className="inicio-quienes-titulo"
          data-revelar
          style={{ '--retraso-revelar': '0.1s' }}
        >
          {t('quienesSomos.tituloLinea1')}{' '}
          <em>{t('quienesSomos.tituloDestacado')}</em>
        </h2>

        <span
          className="inicio-quienes-divisor"
          data-revelar="linea"
          style={{ '--retraso-revelar': '0.3s' }}
          aria-hidden="true"
        />

        <p data-revelar style={{ '--retraso-revelar': '0.4s' }}>
          {t('quienesSomos.parrafo1')}
        </p>
        <p data-revelar style={{ '--retraso-revelar': '0.52s' }}>
          {t('quienesSomos.parrafo2')}
        </p>
      </div>

      {/* Modelo (centro) con su decoración detrás */}
      <div className="inicio-quienes-figura">
        <div className="inicio-quienes-escena">
          {/* Óvalo inclinado: aparece primero con escala */}
          <span className="inicio-quienes-ovalo" data-revelar="escala" aria-hidden="true" />

          {/* Arco, curva y destellos: se dibujan al entrar en pantalla */}
          <svg
            className="inicio-quienes-decoracion"
            viewBox="0 0 612 1000"
            preserveAspectRatio="xMidYMax meet"
            data-revelar="trazo"
            aria-hidden="true"
            focusable="false"
          >
            <path className="hero-linea inicio-quienes-curva" pathLength="1" d={ARCO_IZQUIERDO} />
            <path
              className="hero-linea inicio-quienes-curva inicio-quienes-curva--derecha"
              pathLength="1"
              d={CURVA_DERECHA}
            />
            <g className="hero-destellos">
              <Destellos lista={DESTELLOS_QUIENES} clase="inicio-quienes-destello" />
            </g>
          </svg>

          {/* Modelo completa (fondo transparente): entra después del óvalo */}
          <div
            className="inicio-quienes-visual"
            data-revelar="zoom"
            style={{ '--retraso-revelar': '0.3s' }}
          >
            <img
              className="inicio-quienes-imagen"
              src={MODELO_QUIENES}
              alt={t('quienesSomos.altModelo')}
              loading="lazy"
              decoding="async"
            />
          </div>
        </div>
      </div>

      {/* Tarjetas (derecha): entran una por una desde la derecha y luego flotan */}
      <ul className="inicio-quienes-tarjetas">
        {TARJETAS_QUIENES.map(({ clave, Icono }, indice) => (
          <li
            key={clave}
            className="inicio-quienes-tarjeta-pos"
            data-revelar="derecha"
            style={{
              '--retraso-revelar': `${0.3 + indice * 0.15}s`,
              '--dur-flota': `${7 + indice * 0.9}s`,
            }}
          >
            <div className="inicio-quienes-tarjeta-flota">
              <article className="inicio-glass inicio-quienes-tarjeta">
                <span
                  className="inicio-icono-circulo inicio-icono-circulo--suave"
                  aria-hidden="true"
                >
                  <Icono size={24} strokeWidth={1.5} />
                </span>
                <div>
                  <h3>{t(`quienesSomos.tarjetas.${clave}.titulo`)}</h3>
                  <p>{t(`quienesSomos.tarjetas.${clave}.texto`)}</p>
                </div>
              </article>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
};

/* ---------------------------------------------------------
   2. Dos líneas de producto
--------------------------------------------------------- */
export const LineasProducto = () => {
  const { t } = useIdioma();

  // Mismo filtro por URL que "Nuestras categorías" (/catalogo?categoria=<clave>)
  const lineas = [
    // Fotos en public/ (ruta absoluta, nombres en minúscula)
    {
      clave: 'seleccionada',
      Icono: Shirt,
      categoria: 'ropa',
      imagen: '/images/landing/linea-moda-seleccionada.png',
    },
    {
      clave: 'hechoAMano',
      Icono: Gem,
      categoria: 'accesorios',
      imagen: '/images/landing/linea-hecho-a-mano.png',
    },
  ];

  return (
    <section
      className="inicio-seccion inicio-seccion--ondas inicio-lineas"
      aria-labelledby="inicio-lineas-titulo"
    >
      <OndasFondo />

      <div className="inicio-ondas-contenido">
        <div className="inicio-seccion-encabezado" data-revelar>
          <span className="inicio-etiqueta">{t('lineas.etiqueta')}</span>
          <h2 id="inicio-lineas-titulo" className="inicio-seccion-titulo">
            {t('lineas.titulo')}
          </h2>
        </div>

        <ul className="inicio-lineas-grid">
          {lineas.map(({ clave, Icono, categoria, imagen }, indice) => {
            const titulo = t(`lineas.${clave}.titulo`);

            return (
              <li
                key={clave}
                className={`inicio-lineas-item inicio-lineas-item--${indice + 1}`}
                data-revelar
              >
                <HighlightCard
                  to={`/catalogo?categoria=${categoria}`}
                  ariaLabel={`${t('categorias.verColeccion')}: ${titulo}`}
                  Icono={Icono}
                  titulo={titulo}
                  texto={t(`lineas.${clave}.texto`)}
                  accion={t('categorias.verColeccion')}
                  imagen={imagen}
                  altImagen={t(`lineas.${clave}.altImagen`)}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};
