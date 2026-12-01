import '../../styles/LogoRaizUrbana.css';

/**
 * Logo de Raíz Urbana que se adapta al tema.
 * Renderiza las dos versiones (tinta oscura y tinta clara) y el CSS muestra
 * la que corresponde según <html data-theme>. Así el logo cambia al instante
 * aunque el componente que lo usa no tenga el estado del tema.
 */
const LogoRaizUrbana = ({ className = '', alt = 'Raíz Urbana' }) => (
  <span className={`logo-ru ${className}`.trim()}>
    <img
      className="logo-ru-img logo-ru-img--claro"
      src="/images/landing/logo-ru-tinta-oscura.png"
      alt={alt}
      width="302"
      height="241"
      decoding="async"
    />
    <img
      className="logo-ru-img logo-ru-img--oscuro"
      src="/images/landing/logo-ru-tinta-clara.png"
      alt=""
      aria-hidden="true"
      width="291"
      height="239"
      decoding="async"
    />
  </span>
);

export default LogoRaizUrbana;
