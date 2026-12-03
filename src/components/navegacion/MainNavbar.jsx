import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';

import {
    ShoppingBag,
    LayoutDashboard,
    Menu,
    X,
} from 'lucide-react';

import useIdioma from '../../hooks/useIdioma';
import useCarrito from '../../hooks/useCarrito';

import {
    cerrarSesion,
    consultarSesion,
} from '../../features/usuarios/services/authService';

import NotificacionesBell from '../notificaciones/NotificacionesBell';
import LogoRaizUrbana from '../ui/LogoRaizUrbana';
import InterruptorTema from '../ui/InterruptorTema';
import MenuPerfil from '../ui/MenuPerfil';

import './MainNavbar.css';

// Distancia de scroll (px) a partir de la cual la barra toma fondo y sombra
const UMBRAL_SCROLL = 12;

const MainNavbar = () => {
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { t, idioma, cambiarIdioma } = useIdioma();
    const { abrirDrawer, totalItems, drawerAbierto } = useCarrito();

    const [currentUser, setCurrentUser] = useState(null);
    const [cargandoSesion, setCargandoSesion] = useState(true);
    const [error, setError] = useState('');
    const [cerrando, setCerrando] = useState(false);

    const [conScroll, setConScroll] = useState(
        () => typeof window !== 'undefined' && window.scrollY > UMBRAL_SCROLL
    );
    const [menuAbierto, setMenuAbierto] = useState(false);

    // Lógica de sesión existente (sin cambios)
    useEffect(() => {
        let activo = true;

        consultarSesion()
            .then((usuario) => {
                if (activo) {
                    setCurrentUser(usuario);
                }
            })
            .catch(() => {
                if (activo) {
                    setError('errorSesion');
                }
            })
            .finally(() => {
                if (activo) {
                    setCargandoSesion(false);
                }
            });

        return () => {
            activo = false;
        };
    }, []);

    // Barra sticky: al bajar agrega fondo translúcido y sombra
    useEffect(() => {
        const alHacerScroll = () => {
            setConScroll(window.scrollY > UMBRAL_SCROLL);
        };

        window.addEventListener('scroll', alHacerScroll, { passive: true });

        return () => {
            window.removeEventListener('scroll', alHacerScroll);
        };
    }, []);

    // El menú móvil se cierra con la tecla Escape
    useEffect(() => {
        if (!menuAbierto) return undefined;

        const alPresionarTecla = (evento) => {
            if (evento.key === 'Escape') {
                setMenuAbierto(false);
            }
        };

        document.addEventListener('keydown', alPresionarTecla);

        return () => {
            document.removeEventListener('keydown', alPresionarTecla);
        };
    }, [menuAbierto]);

    const handleLogout = async () => {
        if (cerrando) return;

        setCerrando(true);
        setError('');

        try {
            await cerrarSesion();
            setCurrentUser(null);
            setMenuAbierto(false);
            navigate('/cuenta/inicio-sesion', { replace: true });
        } catch {
            setCurrentUser(null);
            setError('errorCierre');
        } finally {
            setCerrando(false);
        }
    };

    // Cierra el menú móvil al elegir cualquier enlace dentro de él
    const cerrarMenuAlNavegar = (evento) => {
        if (evento.target.closest('a')) {
            setMenuAbierto(false);
        }
    };

    // Texto junto al avatar: "Admin" para el administrador; si no, su rol o su nombre
    const etiquetaPerfil =
        currentUser?.rol === 'Administrador'
            ? 'Admin'
            : currentUser?.rol || currentUser?.nombres || t('navbar.miPerfil');

    const puedeVerDashboard =
        (currentUser?.rol === 'Administrador' ||
            currentUser?.rol === 'Empleado') &&
        Array.isArray(currentUser?.permisos) &&
        currentUser.permisos.includes('Dashboard');

    // En la landing la barra es transparente sobre el hero hasta que se hace scroll
    const esTransparente = pathname === '/inicio' && !conScroll && !menuAbierto;

    const clasesNavbar = [
        'main-navbar',
        conScroll ? 'is-scrolled' : '',
        esTransparente ? 'is-transparent' : '',
        menuAbierto ? 'is-menu-open' : '',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <header className={clasesNavbar}>
            <div className="main-navbar-inner">
                <Link
                    to="/inicio"
                    className="main-navbar-logo"
                    aria-label={t('navbar.irAInicio')}
                >
                    <LogoRaizUrbana alt="Raíz Urbana" />
                </Link>

                <button
                    type="button"
                    className="main-navbar-toggle"
                    aria-expanded={menuAbierto}
                    aria-controls="main-navbar-menu"
                    aria-label={
                        menuAbierto
                            ? t('navbar.cerrarMenu')
                            : t('navbar.abrirMenu')
                    }
                    onClick={() => setMenuAbierto((abierto) => !abierto)}
                >
                    {menuAbierto ? <X size={22} /> : <Menu size={22} />}
                </button>

                <div
                    id="main-navbar-menu"
                    className="main-navbar-collapse"
                    onClick={cerrarMenuAlNavegar}
                >
                    <nav
                        className="main-navbar-links"
                        aria-label={t('navbar.navegacionPrincipal')}
                    >
                        <NavLink to="/inicio">{t('navbar.inicio')}</NavLink>
                        <NavLink to="/catalogo">{t('navbar.colecciones')}</NavLink>
                    </nav>

                    <div className="main-navbar-actions">
                        {/* Interruptor de modo oscuro (componente compartido con el panel) */}
                        <InterruptorTema className="main-navbar-theme" />

                        {/* Selector de idioma */}
                        {/* Selector de idioma: un solo switch; cualquier clic alterna ES ↔ EN */}
                        <button
                            type="button"
                            role="switch"
                            aria-checked={idioma === 'en'}
                            aria-label={
                                idioma === 'es'
                                    ? t('navbar.cambiarAIngles')
                                    : t('navbar.cambiarAEspanol')
                            }
                            title={t('navbar.idioma')}
                            className={`main-navbar-lang main-navbar-lang--${idioma}`}
                            onClick={() => cambiarIdioma(idioma === 'es' ? 'en' : 'es')}
                        >
                            {/* Píldora del idioma activo: se desliza de un lado al otro */}
                            <span className="main-navbar-lang-pildora" aria-hidden="true" />
                            <span
                                className={`main-navbar-lang-opcion${idioma === 'es' ? ' is-activa' : ''}`}
                                aria-hidden="true"
                            >
                                ES
                            </span>
                            <span
                                className={`main-navbar-lang-opcion${idioma === 'en' ? ' is-activa' : ''}`}
                                aria-hidden="true"
                            >
                                EN
                            </span>
                        </button>

                        {/* La campana solo aparece con sesión iniciada (lógica existente) */}
                        {currentUser && (
                            <NotificacionesBell
                                variant="navbar"
                                currentUser={currentUser}
                            />
                        )}

                        {/* Carrito: abre el Drawer lateral global desde cualquier vista pública */}
                        <button
                            type="button"
                            className={`main-navbar-icon-link main-navbar-cart-btn${drawerAbierto ? ' active' : ''}`}
                            aria-label={t('navbar.irAlCarrito')}
                            aria-expanded={drawerAbierto}
                            title={t('navbar.carrito')}
                            onClick={() => {
                                setMenuAbierto(false);
                                abrirDrawer();
                            }}
                        >
                            <ShoppingBag size={19} aria-hidden="true" />
                            <span className="main-navbar-mobile-label">
                                {t('navbar.carrito')}
                            </span>
                            {totalItems > 0 && (
                                <span
                                    // La key cambia con la cantidad: reinicia la animación del contador
                                    key={totalItems}
                                    className="main-navbar-cart-badge"
                                    aria-label={`${totalItems} productos en el carrito`}
                                >
                                    {totalItems > 99 ? '99+' : totalItems}
                                </span>
                            )}
                        </button>

                        <span className="main-navbar-divider" aria-hidden="true" />

                        {cargandoSesion ? (
                            <span role="status" className="main-navbar-status">
                                {t('navbar.cargandoCuenta')}
                            </span>
                        ) : currentUser ? (
                            <div className="main-navbar-user">
                                {puedeVerDashboard && (
                                    <NavLink
                                        to="/dashboard"
                                        className="main-navbar-icon-link"
                                        title={t('navbar.panelAdministracion')}
                                        aria-label={t('navbar.panelAdministracion')}
                                    >
                                        <LayoutDashboard size={18} aria-hidden="true" />
                                        <span className="main-navbar-mobile-label">
                                            {t('navbar.panelAdministracion')}
                                        </span>
                                    </NavLink>
                                )}

                                {/* Avatar con menú: "Mi perfil" y "Salir" (mismo componente del panel) */}
                                <MenuPerfil
                                    usuario={currentUser}
                                    etiqueta={etiquetaPerfil}
                                    textos={{
                                        miPerfil: t('navbar.miPerfil'),
                                        salir: t('navbar.salir'),
                                        cerrando: t('navbar.cerrandoSesion'),
                                        menu: t('navbar.menuPerfil'),
                                    }}
                                    onSalir={handleLogout}
                                    cerrando={cerrando}
                                    className="main-navbar-menu-perfil"
                                />
                            </div>
                        ) : (
                            <div className="main-navbar-auth">
                                <NavLink
                                    to="/cuenta/inicio-sesion"
                                    className="main-navbar-login"
                                >
                                    {t('navbar.iniciarSesion')}
                                </NavLink>

                                <NavLink
                                    to="/cuenta/registro"
                                    className="main-navbar-register"
                                >
                                    {t('navbar.registrarse')}
                                </NavLink>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {error && (
                <span role="alert" className="main-navbar-error">
                    {t(`navbar.${error}`)}
                </span>
            )}
        </header>
    );
};

export default MainNavbar;
