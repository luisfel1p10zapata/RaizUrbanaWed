import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

import useIdioma from '../../../../hooks/useIdioma';
import OndasFondo from './OndasFondo';

/*
 * Imágenes en public/ (versiones WebP optimizadas de /images/<categoría>.jpg).
 * Se referencian con ruta absoluta, respetando mayúsculas y minúsculas.
 */
const CATEGORIAS = [
  { clave: 'ropa', imagen: '/images/landing/categoria-ropa.webp' },
  { clave: 'tenis', imagen: '/images/landing/categoria-tenis.webp' },
  { clave: 'bolsos', imagen: '/images/landing/categoria-bolsos.webp' },
  { clave: 'accesorios', imagen: '/images/landing/categoria-accesorios.webp' },
];

const RUTA_CATALOGO = '/catalogo';

/**
 * Sección "Nuestras categorías" de la landing.
 * Encabezado con botón al catálogo y 4 tarjetas con foto que entran escalonadas.
 */
const CategoriasInicio = () => {
  const { t } = useIdioma();

  return (
    <section
      className="inicio-seccion inicio-seccion--ondas inicio-categorias"
      aria-labelledby="inicio-categorias-titulo"
    >
      <OndasFondo />

      {/* Contenedor centrado con ancho máximo (por encima de las ondas) */}
      <div className="inicio-ondas-contenido">
        <div className="inicio-seccion-encabezado inicio-seccion-encabezado--fila">
          <div data-revelar>
            <span className="inicio-etiqueta">{t('categorias.etiqueta')}</span>
            <h2 id="inicio-categorias-titulo" className="inicio-seccion-titulo">
              {t('categorias.titulo')}
            </h2>
          </div>

          <Link
            to={RUTA_CATALOGO}
            className="ru-boton ru-boton--oscuro"
            aria-label={t('categorias.verTodoAria')}
            data-revelar
            style={{ '--retraso-revelar': '0.15s' }}
          >
            <span>{t('categorias.verTodo')}</span>
            <ArrowRight size={17} aria-hidden="true" className="ru-boton-flecha" />
          </Link>
        </div>

        <ul className="inicio-categorias-grid">
          {CATEGORIAS.map(({ clave, imagen }, indice) => {
            const nombre = t(`categorias.items.${clave}`);

            return (
              <li
                key={clave}
                data-revelar
                style={{ '--retraso-revelar': `${0.25 + indice * 0.1}s` }}
              >
                {/* Lleva al catálogo filtrado por esta categoría */}
                <Link
                  to={`${RUTA_CATALOGO}?categoria=${clave}`}
                  className="inicio-categoria"
                  aria-label={`${t('categorias.verColeccion')}: ${nombre}`}
                >
                  <img
                    className="inicio-categoria-imagen"
                    src={imagen}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />

                  {/* Degradado inferior para que el nombre se lea bien */}
                  <span className="inicio-categoria-velo" aria-hidden="true" />

                  <span className="inicio-categoria-badge">{t('categorias.badge')}</span>

                  <div className="inicio-categoria-pie">
                    <h3 className="inicio-categoria-nombre">{nombre}</h3>
                    <span className="inicio-categoria-ver" aria-hidden="true">
                      {t('categorias.verColeccion')}
                      <ArrowRight size={15} />
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};

export default CategoriasInicio;
