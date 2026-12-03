import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

/**
 * Tarjeta destacada animada (adaptación en JSX + CSS plano de "HighlightCard").
 * Toda la tarjeta es un enlace: se activa con clic o con Enter.
 *
 * Capas decorativas (solo visuales, aria-hidden): brillo diagonal que cruza
 * en hover, dos luces difuminadas que flotan despacio y esquinas que se iluminan.
 *
 * @param {string}   to          Ruta de destino (catálogo filtrado).
 * @param {string}   ariaLabel   Texto accesible del enlace.
 * @param {Function} Icono       Ícono de lucide-react.
 * @param {string}   titulo
 * @param {string}   texto       Descripción (se ajusta en líneas cortas con CSS).
 * @param {string}   accion      Indicador de acción (p. ej. "Ver colección").
 * @param {string}   [imagen]    Foto de fondo opcional (cubre la tarjeta).
 * @param {string}   [altImagen] Texto alternativo de la foto.
 */
const HighlightCard = ({ to, ariaLabel, Icono, titulo, texto, accion, imagen, altImagen = '' }) => (
  <Link
    to={to}
    className={`inicio-highlight${imagen ? ' inicio-highlight--foto' : ''}`}
    aria-label={ariaLabel}
  >
    {/* Foto de fondo con un degradado suave para que el texto se lea */}
    {imagen && (
      <>
        <img
          className="inicio-highlight-foto"
          src={imagen}
          alt={altImagen}
          loading="lazy"
          decoding="async"
        />
        <span className="inicio-highlight-foto-velo" aria-hidden="true" />
      </>
    )}

    {/* Capas decorativas */}
    <span className="inicio-highlight-brillo" aria-hidden="true" />
    <span className="inicio-highlight-luz inicio-highlight-luz--1" aria-hidden="true" />
    <span className="inicio-highlight-luz inicio-highlight-luz--2" aria-hidden="true" />
    <span className="inicio-highlight-esquina inicio-highlight-esquina--sup-izq" aria-hidden="true" />
    <span className="inicio-highlight-esquina inicio-highlight-esquina--sup-der" aria-hidden="true" />
    <span className="inicio-highlight-esquina inicio-highlight-esquina--inf-izq" aria-hidden="true" />
    <span className="inicio-highlight-esquina inicio-highlight-esquina--inf-der" aria-hidden="true" />

    {/* Ícono en círculo glass con anillos */}
    <span className="inicio-highlight-icono" aria-hidden="true">
      <span className="inicio-highlight-anillo" />
      <span className="inicio-highlight-anillo inicio-highlight-anillo--2" />
      <span className="inicio-highlight-circulo">
        <Icono size={30} strokeWidth={1.6} />
      </span>
    </span>

    <h3 className="inicio-highlight-titulo">{titulo}</h3>
    <p className="inicio-highlight-texto">{texto}</p>

    <span className="inicio-highlight-linea" aria-hidden="true" />

    <span className="inicio-highlight-pie" aria-hidden="true">
      <span className="inicio-highlight-puntos">
        <span />
        <span />
        <span />
      </span>

      <span className="inicio-highlight-accion">
        {accion}
        <ArrowRight size={16} />
      </span>
    </span>
  </Link>
);

export default HighlightCard;
