import useTheme from '../../../components/hooks/useTheme';
import LogoRaizUrbana from '../../../components/ui/LogoRaizUrbana';

import './cargandosesion.css';

/**
 * Estado visual mientras RutaProtegida comprueba la sesión.
 * Solo es presentación: no consulta nada ni agrega demoras.
 *
 * useTheme aplica en <html data-theme> el tema guardado, para que el
 * cargador respete el modo oscuro aunque la navbar aún no se haya montado.
 */
export default function CargandoSesion() {
    useTheme();

    return (
        <div
            className="ru-session-loading"
            role="status"
            aria-live="polite"
        >
            <div className="ru-session-loading__content">
                <div className="ru-session-loading__logo">
                    <LogoRaizUrbana alt="" />
                </div>

                <span
                    className="ru-session-loading__bar"
                    aria-hidden="true"
                >
                    <span />
                </span>

                <p className="ru-session-loading__text">
                    Preparando tu experiencia...
                </p>

                <span className="ru-session-loading__sr">
                    Estamos comprobando tu sesión.
                </span>
            </div>
        </div>
    );
}
