import {
    PanelLeftClose,
    PanelLeftOpen,
} from 'lucide-react';

import { useState } from 'react';

import navigationConfig from './NavigationConfig';
import SidebarSection from './SidebarSection';
import SidebarItem from './SidebarItem';
import OndasMenu from './OndasMenu';

import './AdminSidebar.css';

/*
 * Menú lateral del panel. Las notificaciones, el modo oscuro, el perfil y
 * cerrar sesión ahora están en la barra superior (BarraSuperiorAdmin).
 */
const AdminSidebar = ({ collapsed, setCollapsed }) => {
    const [openSection, setOpenSection] = useState('Principal');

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
                    {navigationConfig.map((section) => (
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
                    {navigationConfig.flatMap((section) =>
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
