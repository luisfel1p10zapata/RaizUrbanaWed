import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  CreditCard,
  Gem,
  Heart,
  HeartHandshake,
  Info,
  PackageCheck,
  PenTool,
  Scissors,
  Search,
  ShieldCheck,
  Shirt,
  ShoppingCart,
} from 'lucide-react';

import useIdioma from '../../../../hooks/useIdioma';
import Destellos from './Destellos';

const ICONOS_PASOS = [Search, ShoppingCart, CreditCard, PackageCheck];
const ICONOS_POR_QUE = [BadgeCheck, PenTool, HeartHandshake, ShieldCheck];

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

  const lineas = [
    { clave: 'seleccionada', Icono: Shirt },
    { clave: 'hechoAMano', Icono: Scissors },
  ];

  return (
    <section className="inicio-seccion inicio-lineas" aria-labelledby="inicio-lineas-titulo">
      <div className="inicio-seccion-encabezado" data-revelar>
        <span className="inicio-etiqueta">{t('lineas.etiqueta')}</span>
        <h2 id="inicio-lineas-titulo" className="inicio-seccion-titulo">
          {t('lineas.titulo')}
        </h2>
      </div>

      <div className="inicio-lineas-grid">
        {lineas.map(({ clave, Icono }, indice) => (
          <article
            key={clave}
            className={`inicio-glass inicio-linea inicio-linea--${clave}`}
            data-revelar
            style={{ '--retraso-revelar': `${indice * 0.12}s` }}
          >
            <span className="inicio-icono-circulo" aria-hidden="true">
              <Icono size={26} strokeWidth={1.5} />
            </span>

            <h3>{t(`lineas.${clave}.titulo`)}</h3>
            <p>{t(`lineas.${clave}.texto`)}</p>

            <ul className="inicio-chips">
              {t(`lineas.${clave}.etiquetas`).map((etiqueta) => (
                <li key={etiqueta}>{etiqueta}</li>
              ))}
            </ul>

            <Link to="/catalogo" className="inicio-enlace-flecha">
              {t('lineas.explorar')}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
};

/* ---------------------------------------------------------
   3. Cómo comprar
--------------------------------------------------------- */
export const ComoComprar = () => {
  const { t } = useIdioma();
  const pasos = t('comoComprar.pasos');

  return (
    <section className="inicio-seccion inicio-pasos-seccion" aria-labelledby="inicio-pasos-titulo">
      <div className="inicio-seccion-encabezado" data-revelar>
        <span className="inicio-etiqueta">{t('comoComprar.etiqueta')}</span>
        <h2 id="inicio-pasos-titulo" className="inicio-seccion-titulo">
          {t('comoComprar.titulo')}
        </h2>
      </div>

      <ol className="inicio-pasos">
        {pasos.map((paso, indice) => {
          const Icono = ICONOS_PASOS[indice];

          return (
            <li
              key={paso.titulo}
              className="inicio-paso"
              data-revelar
              style={{ '--retraso-revelar': `${indice * 0.1}s` }}
            >
              <span className="inicio-paso-numero">
                {t('comoComprar.paso')} {indice + 1}
              </span>
              <span className="inicio-icono-circulo" aria-hidden="true">
                <Icono size={24} strokeWidth={1.6} />
              </span>
              <h3>{paso.titulo}</h3>
              <p>{paso.texto}</p>
            </li>
          );
        })}
      </ol>

      <p className="inicio-pasos-nota" data-revelar>
        <Info size={16} aria-hidden="true" />
        {t('comoComprar.nota')}
      </p>
    </section>
  );
};

/* ---------------------------------------------------------
   5. Por qué elegirnos
--------------------------------------------------------- */
export const PorQueElegirnos = () => {
  const { t } = useIdioma();
  const items = t('porQue.items');

  return (
    <section className="inicio-seccion inicio-porque" aria-labelledby="inicio-porque-titulo">
      <div className="inicio-seccion-encabezado" data-revelar>
        <span className="inicio-etiqueta">{t('porQue.etiqueta')}</span>
        <h2 id="inicio-porque-titulo" className="inicio-seccion-titulo">
          {t('porQue.titulo')}
        </h2>
      </div>

      <ul className="inicio-porque-grid">
        {items.map((item, indice) => {
          const Icono = ICONOS_POR_QUE[indice];

          return (
            <li
              key={item.titulo}
              className="inicio-glass inicio-porque-item"
              data-revelar
              style={{ '--retraso-revelar': `${indice * 0.08}s` }}
            >
              <span className="inicio-icono-circulo" aria-hidden="true">
                <Icono size={24} strokeWidth={1.6} />
              </span>
              <h3>{item.titulo}</h3>
              <p>{item.texto}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
