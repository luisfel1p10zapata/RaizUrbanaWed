import { Link } from 'react-router-dom';
import { MapPin, Phone, Mail } from 'lucide-react';

import useIdioma from '../../../../hooks/useIdioma';
import LogoRaizUrbana from '../../../../components/ui/LogoRaizUrbana';

/**
 * Footer de la landing. Conserva el diseño y la información del footer anterior;
 * solo cambia: el logo (ahora se adapta al tema), los enlaces de navegación
 * y las redes (se quitaron YouTube y LinkedIn).
 *
 * MARCADORES PENDIENTES: los enlaces con "#" (Políticas,
 * Política de Privacidad y las redes sociales) se reemplazan cuando existan.
 */
const FooterInicio = () => {
  const { t } = useIdioma();

  return (
    <footer className="inicio-footer">
      <div className="inicio-footer-main">
        <div className="inicio-footer-brand">
          <Link to="/inicio" className="inicio-logo" aria-label="Raíz Urbana">
            <LogoRaizUrbana alt="Raíz Urbana" />
          </Link>

          <p>{t('footer.descripcion')}</p>
        </div>

        <nav className="inicio-footer-column" aria-label={t('footer.navegacion')}>
          <h3>{t('footer.navegacion')}</h3>
          <Link to="/inicio">{t('footer.inicio')}</Link>
          <Link to="/catalogo">{t('footer.catalogo')}</Link>
          <Link to="/carrito">{t('footer.carrito')}</Link>
          <Link to="/licencias">{t('footer.licencias')}</Link>
          <Link to="/terminos-y-condiciones">{t('footer.terminos')}</Link>
          {/* Marcador: aún no existe una página de políticas */}
          <a href="#">{t('footer.politicas')}</a>
        </nav>

        <div className="inicio-footer-column inicio-footer-contact">
          <h3>{t('footer.contacto')}</h3>
          <div>
            <MapPin size={17} aria-hidden="true" />
            <span>Calle Principal 123, Ciudad</span>
          </div>

          <div>
            <Phone size={17} aria-hidden="true" />
            <span>+123 456 7890</span>
          </div>

          <div>
            <Mail size={17} aria-hidden="true" />
            <span>hola@raizurbana.com</span>
          </div>
        </div>

        <div className="inicio-social-icons">
          <h3>{t('footer.siguenos')}</h3>
          <div className="inicio-social-icons-list">
            <a href="#" aria-label="Facebook">
              <svg viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                <path d="M14 8h3V4h-3c-3.3 0-5 2-5 5v3H6v4h3v8h4v-8h3l1-4h-4V9c0-.7.3-1 1-1Z" fill="currentColor" />
              </svg>
            </a>

            <a href="#" aria-label="Instagram">
              <svg viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
                <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
                <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
              </svg>
            </a>

            <a href="#" aria-label="TikTok">
              <svg viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                <path d="M15.5 3c.3 2.1 1.5 3.5 3.5 3.7v3.2c-1.5 0-2.8-.5-3.8-1.2v7.1c0 4-2.7 6.2-6.1 6.2-3 0-5.6-2.2-5.6-5.4 0-3.4 2.8-5.6 6-5.6.4 0 .8 0 1.2.1v3.2c-.4-.1-.8-.2-1.2-.2-1.2 0-2.5.8-2.5 2.3 0 1.4 1.1 2.2 2.2 2.2 1.4 0 2.6-.8 2.6-2.8V3h3.7Z" fill="currentColor" />
              </svg>
            </a>

            <a href="#" aria-label="WhatsApp">
              <svg viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                <path d="M20.5 3.5A11.8 11.8 0 0 0 12.1 0C5.6 0 .3 5.3.3 11.8c0 2.1.5 4.1 1.6 5.9L.2 24l6.5-1.7a11.8 11.8 0 0 0 5.4 1.3h.1c6.5 0 11.8-5.3 11.8-11.8 0-3.1-1.2-6.1-3.5-8.3ZM12.1 21.5c-1.7 0-3.3-.5-4.7-1.3l-.3-.2-3.9 1 1-3.8-.2-.3a9.7 9.7 0 1 1 8.1 4.6Zm5.3-7.3c-.3-.2-1.7-.9-2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.2-.4-2.3-1.4-.9-.8-1.5-1.7-1.7-2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.5 0-.6-.1-.2-.7-1.7-1-2.3-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.7s1.1 3.1 1.3 3.3c.2.2 2.2 3.4 5.4 4.8.8.3 1.4.5 1.9.6.8.2 1.5.2 2 .1.6-.1 1.7-.7 2-1.3.2-.6.2-1.1.1-1.3-.1-.1-.3-.2-.6-.3Z" fill="currentColor" />
              </svg>
            </a>
          </div>
        </div>
      </div>

      <div className="inicio-footer-bottom">
        <span>{t('footer.derechos')}</span>

        <div>
          {/* Marcador: aún no existe una página de política de privacidad */}
          <a href="#">{t('footer.politicaPrivacidad')}</a>
          <Link to="/terminos-y-condiciones">{t('footer.terminosUso')}</Link>
        </div>
      </div>
    </footer>
  );
};

export default FooterInicio;
