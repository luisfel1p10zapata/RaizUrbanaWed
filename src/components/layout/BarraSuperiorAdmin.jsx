import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Home } from 'lucide-react';

import {
    cerrarSesion,
    consultarSesion,
} from '../../features/usuarios/services/authService';

import NotificacionesBell from '../notificaciones/NotificacionesBell';
import MenuPerfil from '../ui/MenuPerfil';

import './BarraSuperiorAdmin.css';

// La casita lleva al Dashboard del administrador (ruta existente)
const RUTA_DASHBOARD = '/dashboard';

const TEXTOS_PERFIL = {
    miPerfil: 'Mi perfil',
    salir: 'Salir',
    cerrando: 'Cerrando sesión...',
    menu: 'Menú de perfil',
};

/**
 * Barra superior común a todos los módulos del panel administrativo
 * (casita al Dashboard, notificaciones y perfil; el panel siempre es claro).
 * Se renderiza una sola vez en AdminLayout.
 * En móvil (≤ 768px) se integra en la franja superior del menú lateral.
 */
const BarraSuperiorAdmin = () => {
    const navigate = useNavigate();

    const [currentUser, setCurrentUser] = useState(null);
    const [cerrando, setCerrando] = useState(false);
    const [error, setError] = useState('');

    // Misma consulta de sesión que hacía el menú lateral
    useEffect(() => {
        let activo = true;

        consultarSesion()
            .then((usuario) => {
                if (activo) setCurrentUser(usuario);
            })
            .catch(() => {
                if (activo) setError('No fue posible comprobar la sesión.');
            });

        return () => {
            activo = false;
        };
    }, []);

    // Lógica de cierre de sesión existente (movida desde AdminSidebar)
    const handleLogout = async () => {
        if (cerrando) return;

        setCerrando(true);
        setError('');

        try {
            await cerrarSesion();
            setCurrentUser(null);

            navigate('/cuenta/inicio-sesion', {
                replace: true,
            });
        } catch {
            setCurrentUser(null);

            setError(
                'Se cerró la sesión en este navegador, pero no se pudo confirmar el cierre en el servidor.'
            );
        } finally {
            setCerrando(false);
        }
    };

    const etiquetaRol =
        currentUser?.rol === 'Administrador' ? 'Admin' : currentUser?.rol || 'Admin';

    return (
        <header className="ru-barra-admin">
            <div className="ru-barra-admin-acciones">
                <Link
                    to={RUTA_DASHBOARD}
                    className="ru-barra-admin-icono"
                    aria-label="Ir al dashboard"
                    data-tooltip="Dashboard"
                >
                    <Home size={19} aria-hidden="true" />
                </Link>

                {currentUser && (
                    <NotificacionesBell
                        variant="navbar"
                        currentUser={currentUser}
                    />
                )}

                <span className="ru-barra-admin-separador" aria-hidden="true" />

                {currentUser ? (
                    <MenuPerfil
                        usuario={currentUser}
                        etiqueta={etiquetaRol}
                        textos={TEXTOS_PERFIL}
                        onSalir={handleLogout}
                        cerrando={cerrando}
                    />
                ) : (
                    <span className="ru-menu-perfil-avatar ru-barra-admin-avatar-vacio" aria-hidden="true" />
                )}
            </div>

            {error && (
                <p role="alert" className="ru-barra-admin-error">
                    {error}
                </p>
            )}
        </header>
    );
};

export default BarraSuperiorAdmin;
