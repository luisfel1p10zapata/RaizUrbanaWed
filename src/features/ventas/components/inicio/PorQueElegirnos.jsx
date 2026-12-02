import { Award, Heart, PenTool, ShieldCheck } from 'lucide-react';

import useIdioma from '../../../../hooks/useIdioma';

import './PorQueElegirnos.css';

// Imagen en public/ con fondo transparente: ruta absoluta (respetar minúsculas)
const MODELO_POR_QUE = '/images/landing/por-que-elegirnos-modelo.png';

// Ícono y animación de hover de cada tarjeta (en el orden de las traducciones)
const ICONOS = [
  { Icono: Award, animacion: 'girar' },
  { Icono: PenTool, animacion: 'inclinar' },
  { Icono: Heart, animacion: 'latir' },
  { Icono: ShieldCheck, animacion: 'rebotar' },
];

// Trazo de un destello de 4 puntas centrado en (0,0) con radio 1 (el mismo de la landing)
const DESTELLO =
  'M0 -1 C0.1 -0.28 0.28 -0.1 1 0 C0.28 0.1 0.1 0.28 0 1 C-0.1 0.28 -0.28 0.1 -1 0 C-0.28 -0.1 -0.1 -0.28 0 -1 Z';

/**
 * Rayitas de destello (tres trazos cortos tipo ráfaga) que se dibujan al entrar.
 * Solo decoración.
 */
const Rayitas = ({ clase }) => (
  <svg
    className={`pq-rayitas ${clase}`}
    viewBox="0 0 60 60"
    data-revelar="trazo"
    aria-hidden="true"
    focusable="false"
  >
    {/* Tres trazos que salen de un mismo punto (abajo a la derecha) hacia arriba a la izquierda */}
    <path pathLength="1" d="M44 38 L36 8" />
    <path pathLength="1" d="M38 44 L12 26" />
    <path pathLength="1" d="M36 52 L8 54" />
  </svg>
);

const formatearNumero = (indice) => String(indice + 1).padStart(2, '0');

/**
 * Sección "Por qué elegirnos" (la última antes del footer).
 * Texto arriba a la izquierda, modelo a la derecha y 4 tarjetas informativas
 * (no son enlaces: llevan número de índice y un destello en lugar de flechas).
 */
const PorQueElegirnos = () => {
  const { t } = useIdioma();
  const items = t('porQue.items');

  return (
    <section className="pq" aria-labelledby="inicio-porque-titulo">
      {/* Decoración detrás del contenido */}
      <div className="pq-decoracion" aria-hidden="true">
        <span className="pq-circulo" data-revelar="zoom" />
        <span className="pq-letra" data-revelar="zoom">R</span>

        <svg className="pq-forma" viewBox="0 0 400 300" focusable="false">
          <circle className="pq-forma-circulo" cx="60" cy="300" r="190" />
          <path
            className="pq-forma-linea"
            d="M -20 210 C 90 150 230 160 400 300"
          />
        </svg>
      </div>

      <div className="pq-contenido">
        <div className="pq-texto">
          <span className="inicio-etiqueta pq-revelar--1" data-revelar>
            {t('porQue.etiqueta')}
          </span>

          <h2 id="inicio-porque-titulo" className="pq-titulo pq-revelar--2" data-revelar>
            {t('porQue.tituloLinea1')}{' '}
            {/* "diferentes" aparece un instante después */}
            <em className="pq-titulo-destacado pq-revelar--3" data-revelar>
              {t('porQue.tituloDestacado')}
            </em>
          </h2>

          <p className="pq-parrafo pq-revelar--4" data-revelar>
            {t('porQue.texto')}
          </p>
        </div>

        <div className="pq-tarjetas-zona">
          <Rayitas clase="pq-rayitas--tarjetas" />

          <ul className="pq-tarjetas">
          {items.map((item, indice) => {
            const { Icono, animacion } = ICONOS[indice];

            return (
              <li
                key={item.titulo}
                className={`pq-entrada pq-entrada--${indice + 1}`}
                data-revelar
              >
                {/* Informativa: tabIndex solo para mostrar el mismo efecto con el teclado */}
                <article
                  className={`pq-tarjeta pq-tarjeta--${animacion}`}
                  tabIndex={0}
                  aria-labelledby={`pq-tarjeta-${indice}`}
                >
                  <span className="pq-numero" aria-hidden="true">
                    {formatearNumero(indice)}
                  </span>

                  <span className="pq-icono" aria-hidden="true">
                    <Icono size={26} strokeWidth={1.6} />
                  </span>

                  <h3 id={`pq-tarjeta-${indice}`} className="pq-tarjeta-titulo">
                    {item.titulo}
                  </h3>
                  <span className="pq-tarjeta-linea" aria-hidden="true" />
                  <p className="pq-tarjeta-texto">{item.texto}</p>

                  <svg className="pq-destello" viewBox="-1.2 -1.2 2.4 2.4" aria-hidden="true" focusable="false">
                    <path d={DESTELLO} />
                  </svg>
                </article>
              </li>
            );
          })}
          </ul>
        </div>
      </div>

      {/* Modelo a la derecha, apoyada en el borde inferior */}
      <div className="pq-modelo" data-revelar>
        <img
          className="pq-modelo-imagen"
          src={MODELO_POR_QUE}
          alt={t('porQue.altModelo')}
          loading="lazy"
          decoding="async"
          width="1024"
          height="1536"
        />
      </div>

      <Rayitas clase="pq-rayitas--modelo" />
    </section>
  );
};

export default PorQueElegirnos;
