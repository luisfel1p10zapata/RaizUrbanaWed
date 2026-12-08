import {
    PanelLeftClose,
    PanelLeftOpen,
} from 'lucide-react';

import { useEffect, useMemo, useState } from 'react';

import {
    consultarSesion,
    EVENTO_SESION_ACTUALIZADA,
    tienePermisoUsuario,
} from '../../features/usuarios/services/authService';
import navigationConfig from './NavigationConfig';
import SidebarSection from './SidebarSection';
import SidebarItem from './SidebarItem';
import OndasMenu from './OndasMenu';

import './AdminSidebar.css';

/*
 * Menú lateral del panel. Filtra las secciones y módulos según los permisos
 * vigentes de la sesión autenticada.
 */
const AdminSidebar = ({ collapsed, setCollapsed }) => {
    const [openSection, setOpenSection] = useState('Principal');
    const [usuario, setUsuario] = useState(null);

    useEffect(() => {
        let activo = true;

        const cargarSesion = () => {
            consultarSesion()
                .then((datos) => {
                    if (activo) setUsuario(datos);
                })
                .catch(() => {
                    if (activo) setUsuario(null);
                });
        };

        cargarSesion();
        window.addEventListener(EVENTO_SESION_ACTUALIZADA, cargarSesion);
        return () => {
            activo = false;
            window.removeEventListener(EVENTO_SESION_ACTUALIZADA, cargarSesion);
        };
    }, []);

    const seccionesVisibles = useMemo(() => {
        if (!usuario) return [];
        return navigationConfig
            .map((section) => ({
                ...section,
                items: section.items.filter(
                    (item) => !item.permiso || tienePermisoUsuario(usuario, item.permiso)
                ),
            }))
            .filter((section) => section.items.length > 0);
    }, [usuario]);

    const toggleSidebar = () => {
        setCollapsed((actual) => !actual);
    };

    const handleSectionToggle = (sectionTitle) => {
        setOpenSection((actual) =>
            actual === sectionTitle ? null : sectionTitle
        );
    };

    return (
        <aside
            className={`admin-sidebar ${collapsed ? 'collapsed' : ''}`}
        >
            <div className="admin-sidebar-header">
                {/* Las dos versiones del logo: el CSS muestra la del tema activo */}
                <div className="admin-sidebar-logo">
                    <img
                        className="admin-sidebar-logo-claro"
                        src="/images/logo-ru.png"
                        alt="Raíz Urbana"
                    />
                    <img
                        className="admin-sidebar-logo-oscuro"
                        src="/images/logoDark.png"
                        alt=""
                        aria-hidden="true"
                    />
                </div>

                {!collapsed && (
                    <span className="admin-sidebar-title" />
                )}

                <button
                    type="button"
                    className="admin-sidebar-toggle"
                    onClick={toggleSidebar}
                    aria-label={
                        collapsed
                            ? 'Expandir menú'
                            : 'Contraer menú'
                    }
                >
                    {collapsed ? (
                        <PanelLeftOpen size={19} />
                    ) : (
                        <PanelLeftClose size={19} />
                    )}
                </button>
            </div>

            {!collapsed && (
                <nav className="admin-sidebar-nav">
                    {seccionesVisibles.map((section) => (
                        <SidebarSection
                            key={section.title}
                            section={section}
                            isOpen={openSection === section.title}
                            onToggle={() =>
                                handleSectionToggle(section.title)
                            }
                        >
                            {section.items.map((item) => (
                                <SidebarItem
                                    key={item.path}
                                    item={item}
                                />
                            ))}
                        </SidebarSection>
                    ))}
                </nav>
            )}

            {collapsed && (
                <nav className="admin-sidebar-nav collapsed-nav">
                    {seccionesVisibles.flatMap((section) =>
                        section.items.map((item) => (
                            <SidebarItem
                                key={item.path}
                                item={item}
                            />
                        ))
                    )}
                </nav>
            )}

            {/* Decoración inferior (no interactiva) */}
            <OndasMenu />
        </aside>
    );
};

export default AdminSidebar;
