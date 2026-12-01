import { Moon, Sun } from 'lucide-react';

import useTheme from '../hooks/useTheme';
import useIdioma from '../../hooks/useIdioma';

import '../../styles/InterruptorTema.css';

/**
 * Interruptor de modo claro / oscuro.
 * Es el mismo que tenía la navbar de la tienda: usa la lógica existente de
 * useTheme (localStorage "theme" + <html data-theme>), así que el modo elegido
 * se mantiene al pasar entre la landing y el panel administrativo.
 *
 * @param {string} className  Clases extra según dónde se use (navbar, barra del panel).
 */
const InterruptorTema = ({ className = '' }) => {
    const { theme, toggleTheme } = useTheme();
    const { t } = useIdioma();

    const esOscuro = theme === 'dark';
    const texto = esOscuro ? t('navbar.activarModoClaro') : t('navbar.activarModoOscuro');

    return (
        <button
            type="button"
            role="switch"
            aria-checked={esOscuro}
            className={`ru-interruptor-tema ${className}`.trim()}
            aria-label={texto}
            title={texto}
            onClick={toggleTheme}
        >
            {esOscuro ? (
                <Sun size={17} aria-hidden="true" />
            ) : (
                <Moon size={17} aria-hidden="true" />
            )}

            <span className="ru-interruptor-tema-pista" aria-hidden="true">
                <span className="ru-interruptor-tema-perilla" />
            </span>

            {/* Texto visible solo donde el contenedor lo muestre (menú móvil de la tienda) */}
            <span className="ru-interruptor-tema-etiqueta">
                {t('navbar.modoOscuro')}
            </span>
        </button>
    );
};

export default InterruptorTema;
