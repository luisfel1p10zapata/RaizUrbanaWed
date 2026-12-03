import { useMemo, useRef } from 'react';
import {
  CheckCircle2,
  Clock,
  Cloud,
  CodeXml,
  Info,
  Layers,
  Lock,
} from 'lucide-react';

// Paleta, modo oscuro, footer y clases reutilizables de la landing (sin modificarlos)
import './Inicio.css';
import './Licencias.css';

import useIdioma from '../../../hooks/useIdioma';
import useRevelarAlScroll from '../../../hooks/useRevelarAlScroll';
import FooterInicio from './inicio/FooterInicio';
import OndasFondo from './inicio/OndasFondo';
import { LICENSES, LICENSES_EN } from '../data/licenses';

// Ícono y variante de color según la familia de la licencia
const FAMILIAS = {
  abierta: { Icono: CodeXml, clase: 'licencias-icono--abierta' },
  freemium: { Icono: Cloud, clase: 'licencias-icono--freemium' },
  propietaria: { Icono: Lock, clase: 'licencias-icono--propietaria' },
  mixta: { Icono: Layers, clase: 'licencias-icono--mixta' },
};

/*
 * Clasifica el tipo (texto oficial en español) en una familia.
 * Si combina varias (p. ej. "Open Source (GPLv2) / Freemium") o está por
 * definir, se considera mixta.
 */
const obtenerFamilia = (tipo) => {
  const coincidencias = [
    /open source/i.test(tipo) && 'abierta',
    /freemium/i.test(tipo) && 'freemium',
    /propietaria/i.test(tipo) && 'propietaria',
  ].filter(Boolean);

  return coincidencias.length === 1 ? coincidencias[0] : 'mixta';
};

// "Vigente" es el único estado vigente; los demás son pendientes o por confirmar
const esVigente = (estado) => estado === 'Vigente';

/**
 * Página pública /licencias: inventario de licencias de software del proyecto.
 * Se genera a partir de LICENSES (español) y LICENSES_EN (inglés).
 */
const Licencias = () => {
  const { t, idioma } = useIdioma();
  const refPagina = useRef(null);

  // Las tarjetas aparecen al hacer scroll, igual que en la landing
  useRevelarAlScroll(refPagina);

  const licencias = useMemo(
    () =>
      LICENSES.map((licencia) => {
        const textos = idioma === 'en' ? { ...licencia, ...LICENSES_EN[licencia.code] } : licencia;

        return {
          ...textos,
          code: licencia.code,
          familia: obtenerFamilia(licencia.type),
          vigente: esVigente(licencia.status),
        };
      }),
    [idioma]
  );

  const totalVigentes = licencias.filter((licencia) => licencia.vigente).length;

  const contadores = [
    { clave: 'total', valor: licencias.length, texto: t('licencias.total') },
    { clave: 'vigentes', valor: totalVigentes, texto: t('licencias.vigentes') },
    { clave: 'pendientes', valor: licencias.length - totalVigentes, texto: t('licencias.pendientes') },
  ];

  return (
    <main className="inicio-page licencias-page" ref={refPagina}>
      {/* Contenido sobre el mismo fondo con ondas de la landing (el footer queda fuera) */}
      <div className="licencias-cuerpo">
        <OndasFondo />

        <section className="inicio-seccion licencias-cabecera" aria-labelledby="licencias-titulo">
          <div className="licencias-encabezado" data-revelar>
            <span className="inicio-etiqueta">{t('licencias.etiqueta')}</span>

            <h1 id="licencias-titulo" className="inicio-seccion-titulo licencias-titulo">
              {t('licencias.titulo')}
            </h1>

            <p className="licencias-subtitulo">{t('licencias.subtitulo')}</p>
          </div>

          {/* Resumen con contadores */}
          <dl
            className="licencias-resumen"
            aria-label={t('licencias.resumen')}
            data-revelar
            style={{ '--retraso-revelar': '0.12s' }}
          >
            {contadores.map(({ clave, valor, texto }) => (
              <div key={clave} className={`licencias-contador licencias-contador--${clave}`}>
                <dt>{texto}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="inicio-seccion licencias-listado" aria-labelledby="licencias-listado-titulo">
          <h2 id="licencias-listado-titulo" className="licencias-solo-lector">
            {t('licencias.listado')}
          </h2>

          <ul className="licencias-grid">
            {licencias.map((licencia, indice) => {
              const { Icono, clase } = FAMILIAS[licencia.familia];
              const IconoEstado = licencia.vigente ? CheckCircle2 : Clock;

              return (
                <li
                  key={licencia.code}
                  data-revelar
                  style={{ '--retraso-revelar': `${(indice % 3) * 0.08}s` }}
                >
                  <article
                    className="inicio-glass licencias-tarjeta"
                    aria-labelledby={`licencia-${licencia.code}`}
                  >
                    <div className="licencias-tarjeta-cabeza">
                      <span className={`licencias-icono ${clase}`} aria-hidden="true">
                        <Icono size={22} />
                      </span>

                      <span className="licencias-codigo">{licencia.code}</span>
                    </div>

                    <h3 id={`licencia-${licencia.code}`} className="licencias-nombre">
                      {licencia.component}
                    </h3>

                    <p className="licencias-tipo">
                      <span className="licencias-solo-lector">{t('licencias.tipo')}: </span>
                      {licencia.type}
                    </p>

                    <dl className="licencias-detalle">
                      <div>
                        <dt>{t('licencias.derechos')}</dt>
                        <dd>{licencia.rights}</dd>
                      </div>

                      <div>
                        <dt>{t('licencias.restricciones')}</dt>
                        <dd>{licencia.obligations}</dd>
                      </div>
                    </dl>

                    {/* El estado siempre se lee como texto, no solo por el color */}
                    <p
                      className={`licencias-estado ${
                        licencia.vigente ? 'licencias-estado--vigente' : 'licencias-estado--pendiente'
                      }`}
                    >
                      <IconoEstado size={15} aria-hidden="true" />
                      <span className="licencias-solo-lector">{t('licencias.estado')}: </span>
                      {licencia.status}
                    </p>
                  </article>
                </li>
              );
            })}
          </ul>

          <p className="licencias-nota" data-revelar>
            <Info size={18} aria-hidden="true" />
            <span>{t('licencias.nota')}</span>
          </p>
        </section>
      </div>

      <FooterInicio />
    </main>
  );
};

export default Licencias;
