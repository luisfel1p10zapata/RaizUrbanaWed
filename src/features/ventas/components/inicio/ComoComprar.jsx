import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Info } from 'lucide-react';

import useIdioma from '../../../../hooks/useIdioma';
import Destellos from './Destellos';
import OndasFondo from './OndasFondo';

import './ComoComprar.css';

/*
 * Foto de cada paso (en public/: ruta absoluta, nombres en minúscula).
 * Orden: explora el catálogo · agrega al carrito · paga · recibe tu pedido.
 */
const FOTOS_PASOS = [
  '/images/landing/comprar-01-explora.png',
  '/images/landing/comprar-02-carrito.png',
  '/images/landing/comprar-03-pago.png',
  '/images/landing/comprar-04-pedido.png',
];

// Destellos de 4 puntas del panel visual (coordenadas del viewBox 400 × 500)
const DESTELLOS_PANEL = [
  { x: 86, y: 132, r: 16 },
  { x: 330, y: 150, r: 11 },
  { x: 300, y: 410, r: 14 },
];

const RUTA_CATALOGO = '/catalogo';

const formatearNumero = (indice) => String(indice + 1).padStart(2, '0');

/**
 * Sección "Cómo comprar": acordeón de pasos a la izquierda y panel visual
 * a la derecha que cambia con un cross-fade al abrir cada paso.
 * Solo un paso abierto a la vez; al cerrar el abierto, el panel conserva
 * el último visual mostrado.
 */
const ComoComprar = () => {
  const { t } = useIdioma();
  const pasos = t('comoComprar.pasos');
  const idBase = useId();

  // El primer paso empieza abierto
  const [abierto, setAbierto] = useState(0);
  const [visual, setVisual] = useState(0);

  // Precarga la foto de un paso al pasar el mouse (o el foco) por su ítem
  const precargadas = useRef(new Set([0]));

  const precargarFoto = (indice) => {
    if (precargadas.current.has(indice)) return;

    precargadas.current.add(indice);

    const imagen = new Image();
    imagen.decoding = 'async';
    imagen.src = FOTOS_PASOS[indice];
  };

  const alternar = (indice) => {
    if (abierto === indice) {
      setAbierto(null);
      return;
    }

    setAbierto(indice);
    setVisual(indice);
  };

  return (
    <section
      className="inicio-seccion inicio-seccion--ondas comprar"
      aria-labelledby="inicio-pasos-titulo"
    >
      <OndasFondo />

      <div className="inicio-ondas-contenido">
        <div className="inicio-seccion-encabezado" data-revelar>
          <span className="inicio-etiqueta">{t('comoComprar.etiqueta')}</span>
          <h2 id="inicio-pasos-titulo" className="inicio-seccion-titulo">
            {t('comoComprar.titulo')}
          </h2>
        </div>

        <div className="comprar-grid">
          <div className="comprar-columna">
            <ol className="comprar-acordeon">
              {pasos.map((paso, indice) => {
                const estaAbierto = abierto === indice;
                const idBoton = `${idBase}-boton-${indice}`;
                const idPanel = `${idBase}-panel-${indice}`;

                return (
                  <li
                    key={paso.titulo}
                    className={`comprar-entrada comprar-entrada--${indice + 1}`}
                    data-revelar
                  >
                    <div className={`comprar-item${estaAbierto ? ' is-open' : ''}`}>
                      <h3 className="comprar-item-encabezado">
                        <button
                          id={idBoton}
                          type="button"
                          className="comprar-item-boton"
                          aria-expanded={estaAbierto}
                          aria-controls={idPanel}
                          onClick={() => alternar(indice)}
                          onMouseEnter={() => precargarFoto(indice)}
                          onFocus={() => precargarFoto(indice)}
                        >
                          <span className="comprar-item-numero">
                            <span className="inicio-solo-lectores">
                              {t('comoComprar.paso')}{' '}
                            </span>
                            {formatearNumero(indice)}
                          </span>

                          <span className="comprar-item-titulo">{paso.titulo}</span>

                          {/* Ícono +/−: la línea vertical rota y se vuelve horizontal */}
                          <span className="comprar-item-signo" aria-hidden="true">
                            <span />
                            <span />
                          </span>
                        </button>
                      </h3>

                      <div
                        id={idPanel}
                        role="region"
                        aria-labelledby={idBoton}
                        className="comprar-item-contenido"
                      >
                        <div className="comprar-item-interior">
                          <p>{paso.texto}</p>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            <div className="comprar-pie" data-revelar>
              <p className="comprar-nota">
                <Info size={16} aria-hidden="true" />
                <span>{t('comoComprar.nota')}</span>
              </p>

              <Link
                to={RUTA_CATALOGO}
                className="ru-boton ru-boton--oscuro comprar-boton"
                aria-label={t('categorias.verTodoAria')}
              >
                <span>{t('categorias.verTodo')}</span>
                <ArrowRight size={17} aria-hidden="true" className="ru-boton-flecha" />
              </Link>
            </div>
          </div>

          {/* Panel visual: una foto por paso con cross-fade */}
          <div className="comprar-visual-entrada" data-revelar>
            <div className="comprar-visual">
              {FOTOS_PASOS.map((foto, indice) => {
                const activa = visual === indice;

                return (
                  <div
                    key={foto}
                    className={`comprar-capa comprar-capa--${indice + 1}${
                      activa ? ' is-activa' : ''
                    }`}
                    // Solo la foto visible se anuncia a los lectores de pantalla
                    aria-hidden={!activa}
                  >
                    <img
                      className="comprar-capa-foto"
                      src={foto}
                      alt={pasos[indice]?.alt ?? ''}
                      loading={indice === 0 ? 'eager' : 'lazy'}
                      decoding="async"
                    />

                    {/* Degradado de la paleta para integrar la foto */}
                    <span className="comprar-capa-velo" aria-hidden="true" />

                    <svg
                      className="comprar-capa-destellos"
                      viewBox="0 0 400 500"
                      preserveAspectRatio="xMidYMid slice"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <Destellos lista={DESTELLOS_PANEL} clase="comprar-destello" />
                    </svg>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ComoComprar;
