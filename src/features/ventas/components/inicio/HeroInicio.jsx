import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Gem,
  Plus,
  Shirt,
  ShoppingBag,
  Star,
} from 'lucide-react';

import useIdioma from '../../../../hooks/useIdioma';
import useCarrito from '../../../../hooks/useCarrito';
import Destellos from './Destellos';

/*
 * Destellos que ya vienen dibujados en cada imagen de fondo (coordenadas medidas
 * sobre la imagen de 1672×941). Se superponen para que titilen sin duplicarse.
 */
const DESTELLOS_CLARO = [
  { x: 372, y: 469, r: 30 },
  { x: 1257, y: 525, r: 20 },
];

const DESTELLOS_OSCURO = [
  { x: 330, y: 399, r: 26 },
  { x: 1297, y: 460, r: 18 },
];

const AVATARES = [
  '/images/landing/avatar-1.webp',
  '/images/landing/avatar-2.webp',
  '/images/landing/avatar-3.webp',
];

/**
 * Tarjeta flotante con efecto glass.
 * Tiene 3 capas para que las animaciones no choquen entre sí:
 * posición/entrada → flotación continua → giro y hover.
 */
const TarjetaFlotante = ({ variante, icono, titulo, texto, extra }) => (
  <div className={`hero-tarjeta-pos hero-tarjeta-pos--${variante}`}>
    <div className="hero-tarjeta-flota">
      <article className="hero-tarjeta">
        {extra}
        {icono && (
          <span className="hero-tarjeta-icono" aria-hidden="true">
            {icono}
          </span>
        )}
        <h2 className="hero-tarjeta-titulo">{titulo}</h2>
        <p className="hero-tarjeta-texto">{texto}</p>
      </article>
    </div>
  </div>
);

const HeroInicio = () => {
  const { t } = useIdioma();
  const { abrirDrawer } = useCarrito();

  return (
    <section className="inicio-hero" aria-labelledby="inicio-hero-titulo">
      {/* Contenido principal */}
      <div className="inicio-hero-contenido">
        <h1 id="inicio-hero-titulo" className="inicio-hero-titulo">
          <span className="hero-entrada" style={{ '--retraso': '0.1s' }}>
            {t('hero.tituloLinea1')}
          </span>
          <em className="hero-entrada" style={{ '--retraso': '0.25s' }}>
            {t('hero.tituloLinea2')}
          </em>
        </h1>

        <p
          className="inicio-hero-subtitulo hero-entrada"
          style={{ '--retraso': '0.45s' }}
        >
          {t('hero.subtitulo')}
        </p>

        <div
          className="inicio-hero-botones hero-entrada"
          style={{ '--retraso': '0.6s' }}
        >
          <Link
            to="/catalogo"
            className="ru-boton ru-boton--claro"
            aria-label={t('hero.verColeccionAria')}
          >
            <ShoppingBag size={18} aria-hidden="true" />
            <span>{t('hero.verColeccion')}</span>
            <ArrowRight size={17} aria-hidden="true" className="ru-boton-flecha" />
          </Link>

          <button
            type="button"
            className="ru-boton ru-boton--oscuro"
            aria-label={t('hero.miCarritoAria')}
            onClick={abrirDrawer}
          >
            {t('hero.miCarrito')}
          </button>
        </div>
      </div>

      {/*
        Capa visual: cada foto se escala y se ubica para que la cabeza empiece a la
        mitad del hero. Sus destellos van dentro para quedar siempre alineados.
      */}
      <div className="inicio-hero-visual" aria-hidden="true">
        <div className="inicio-hero-fondo inicio-hero-fondo--claro">
          <svg viewBox="0 0 1672 941" focusable="false">
            <g className="hero-destellos">
              <Destellos lista={DESTELLOS_CLARO} clase="hero-destello--claro" />
            </g>
          </svg>
        </div>

        <div className="inicio-hero-fondo inicio-hero-fondo--oscuro">
          <svg viewBox="0 0 1672 941" focusable="false">
            <g className="hero-destellos">
              <Destellos lista={DESTELLOS_OSCURO} clase="hero-destello--oscuro" />
            </g>
          </svg>
        </div>

        <div className="inicio-hero-velo" />

        {/* Líneas que bajan desde las tarjetas inferiores (coordenadas del hero) */}
        <svg
          className="inicio-hero-constelacion"
          viewBox="0 0 1672 941"
          preserveAspectRatio="none"
          focusable="false"
        >
          <path
            className="hero-linea hero-linea--1"
            pathLength="1"
            d="M 285 778 C 300 830 370 852 470 860"
          />
          <path
            className="hero-linea hero-linea--2"
            pathLength="1"
            d="M 1340 818 C 1325 870 1275 905 1190 941"
          />
        </svg>
      </div>

      {/* Tarjetas flotantes glass */}
      <div className="inicio-hero-tarjetas">
        <TarjetaFlotante
          variante="proposito"
          icono={<Shirt size={26} strokeWidth={1.5} />}
          titulo={t('hero.tarjetas.proposito.titulo')}
          texto={t('hero.tarjetas.proposito.texto')}
        />

        <TarjetaFlotante
          variante="comunidad"
          titulo={t('hero.tarjetas.comunidad.titulo')}
          texto={t('hero.tarjetas.comunidad.texto')}
          extra={
            <div className="hero-avatares" aria-hidden="true">
              {AVATARES.map((src) => (
                <img
                  key={src}
                  src={src}
                  alt=""
                  width="40"
                  height="40"
                  decoding="async"
                />
              ))}
              <span className="hero-avatares-mas">
                <Plus size={14} />
              </span>
            </div>
          }
        />

        <TarjetaFlotante
          variante="calidad"
          icono={<Star size={24} strokeWidth={1.5} />}
          titulo={t('hero.tarjetas.calidad.titulo')}
          texto={t('hero.tarjetas.calidad.texto')}
        />

        <TarjetaFlotante
          variante="estilo"
          icono={<Gem size={24} strokeWidth={1.5} />}
          titulo={t('hero.tarjetas.estilo.titulo')}
          texto={t('hero.tarjetas.estilo.texto')}
        />
      </div>
    </section>
  );
};

export default HeroInicio;
